import type {WebGPURenderer} from 'three/webgpu';

import {DynamicAtlas, type DynamicAtlasFilter, type DynamicAtlasSize, packsInto} from '../texture/DynamicAtlas.js';
import {readMaxTextureSize} from '../texture/readMaxTextureSize.js';
import {resolveRelativeUrl} from '../texture/resolveRelativeUrl.js';
import {describeValue} from '../utils/describeValue.js';
import type {LayerBox} from './artLayout.js';
import {frameNameOfFile, type LayerFileResult, layerFileName, parseLayerFileName} from './artSources.js';
import {trimLayerImage} from './trimLayerImage.js';

/** The clear texels around each picture in the atlas of a files source (stage-art-layers.md §5.1). */
export const FILES_ATLAS_PADDING = 2;
/**
 * How far the edge of each picture is repeated outwards there: linear filtering at the edge reads the
 * picture and not its neighbourhood. An atlas read with `'nearest'` keeps it, so that the pictures
 * are packed alike under either filter.
 */
export const FILES_ATLAS_EXTRUDE = 1;
/** The largest size of that atlas while the limit of the renderer is not known. */
export const FILES_ATLAS_MAX_SIZE = 4096;
/**
 * How many files of a files source are decoded and trimmed at a time: a full-canvas file holds its
 * decoded bitmap and, while it is trimmed, its pixels once more.
 */
export const FILES_DECODED_AT_ONCE = 4;

/**
 * The url of a file of a files source: the file under `baseUrl`, a `#` written `%23` — a numbered
 * frame `steam#3.png` is a file, not a fragment of `steam`.
 */
export const urlOfLayerFile = (file: string, baseUrl: string | undefined): string =>
  resolveRelativeUrl(file.replaceAll('#', '%23'), baseUrl);

/** What a load of the files of a files source made of them. */
export interface LayerFilesOutcome {
  /** The size of the first file that loaded; `undefined` where none did. */
  canvas: {width: number; height: number} | undefined;
  /** What became of each file, in the order of the list. */
  results: LayerFileResult[];
  /** The atlas the pictures are packed into, now the caller's; `undefined` where there is none to draw. */
  atlas?: DynamicAtlas;
  /** Why the pictures were not packed: they do not fit into the largest atlas allowed. */
  refusal?: string;
}

interface Decoded {
  // the size of the file, the canvas it was painted on
  width: number;
  height: number;
  // its trimmed box, undefined for a file without a pixel
  box: LayerBox | undefined;
  // the picture in the box, cropped out of the file; undefined for a file without a pixel and a pivot marker
  picture: ImageBitmap | undefined;
}

/** The message of a thrown value: its message for an Error, else the value as describeValue() writes it. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : describeValue(error));

/**
 * One load of the files of a files source (stage-art-layers.md §4.2): every url fetched at once — one
 * request per file — and each `File` taken as it is, never fetched; the files decoded through
 * `createImageBitmap()` and trimmed to their alpha boxes {@link FILES_DECODED_AT_ONCE} at a time, in
 * the order of the list, the picture in each box cropped out and the bitmap of the whole file closed
 * at once — a file without a pixel and a pivot marker keep nothing but their box —; once every file
 * has landed or failed, the pictures are packed into a `DynamicAtlas` of the next power of two that
 * holds them, read with the filter of the source, and closed. {@link drop} gives the load up.
 */
export class LayerFilesLoad {
  readonly #abort = new AbortController();
  // the bitmaps decoded and not closed yet
  readonly #open = new Set<ImageBitmap>();
  #dropped = false;

  /**
   * Gives the load up: aborts the requests on their way, closes the bitmaps decoded so far, and one
   * that lands later the moment it lands; {@link run} then answers `undefined`.
   */
  drop(): void {
    if (this.#dropped) return;
    this.#dropped = true;
    this.#abort.abort();
    for (const bitmap of this.#open) bitmap.close();
    this.#open.clear();
  }

  /**
   * Loads `files`, a url under `baseUrl` and a `File` as it is, and packs them: the atlas up to the
   * limit of the device of `renderer`, 4096 while it is not known, read with `filter` — linearly
   * without one. Answers `undefined` once dropped. A file that fails is a
   * problem in its result; a set of pictures that does not fit into the largest atlas allowed is a
   * `refusal`, and nothing is packed.
   */
  async run(
    files: readonly (string | File)[],
    baseUrl: string | undefined,
    renderer: WebGPURenderer | undefined,
    filter?: DynamicAtlasFilter,
  ): Promise<LayerFilesOutcome | undefined> {
    // a File is not fetched, so it has no url: its name stands in for it in the results
    const urls = files.map((file) => (typeof file === 'string' ? urlOfLayerFile(file, baseUrl) : file.name));
    // every request goes out at once; the decoding — a bitmap of the whole canvas, and its pixels while
    // it is trimmed — takes FILES_DECODED_AT_ONCE files at a time, in the order of the list
    const blobs = files.map((file, index) => this.#fetch(file, urls[index]!));
    const decoded: (Decoded | string)[] = [];
    let next = 0;
    const decodeNext = async (): Promise<void> => {
      while (!this.#dropped && next < files.length) {
        const index = next++;
        const blob = await blobs[index]!;
        decoded[index] = typeof blob === 'string' ? blob : await this.#decode(blob, layerFileName(files[index]!));
      }
    };
    await Promise.all(Array.from({length: Math.min(FILES_DECODED_AT_ONCE, files.length)}, decodeNext));
    if (this.#dropped) return undefined;
    try {
      return this.#pack(files, urls, decoded, renderer, filter);
    } finally {
      for (const entry of decoded) if (typeof entry !== 'string') entry.picture?.close();
      this.#open.clear();
    }
  }

  // the file fetched from its url, or the File itself; or the problem that kept it out. It never rejects:
  // a request that fails while its file waits for its turn to be decoded is read only then
  async #fetch(entry: string | File, url: string): Promise<Blob | string> {
    if (typeof entry !== 'string') return entry;
    const file = layerFileName(entry);
    try {
      const response = await fetch(url, {signal: this.#abort.signal});
      if (!response.ok) return `the file ${describeValue(file)} did not load: the server answered ${response.status}`;
      return await response.blob();
    } catch (error) {
      return `the file ${describeValue(file)} did not load: ${messageOf(error)}`;
    }
  }

  // the blob of the file `file` decoded, trimmed and its picture cropped out, or the problem that kept it out
  async #decode(blob: Blob, file: string): Promise<Decoded | string> {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(blob);
    } catch (error) {
      return `the file ${describeValue(file)} could not be decoded as an image: ${messageOf(error)}`;
    }
    if (this.#dropped) {
      bitmap.close();
      return 'the load was dropped';
    }
    this.#open.add(bitmap);
    const {width, height} = bitmap;
    let box: LayerBox | undefined;
    let picture: ImageBitmap | undefined;
    try {
      box = trimLayerImage(bitmap);
      // a full-canvas file of 1920 × 1080 holds 8 MiB: of a file to draw only its box is kept, of an
      // empty file and a pivot marker nothing but the box
      if (box !== undefined && parseLayerFileName(frameNameOfFile(file)).pivotOf === undefined) {
        picture = await createImageBitmap(bitmap, box.x, box.y, box.w, box.h);
      }
    } catch (error) {
      return `the pixels of the file ${describeValue(file)} could not be read: ${messageOf(error)}`;
    } finally {
      bitmap.close();
      this.#open.delete(bitmap);
    }
    if (picture !== undefined) {
      if (this.#dropped) {
        picture.close();
        return 'the load was dropped';
      }
      this.#open.add(picture);
    }
    return {width, height, box, picture};
  }

  #pack(
    files: readonly (string | File)[],
    urls: readonly string[],
    decoded: readonly (Decoded | string)[],
    renderer: WebGPURenderer | undefined,
    filter: DynamicAtlasFilter | undefined,
  ): LayerFilesOutcome {
    const results: LayerFileResult[] = [];
    let canvas: {width: number; height: number} | undefined;
    let canvasFile = '';
    // the pictures to draw: a file of a name taken before stays out, as the reader takes the first
    const toPack: {index: number; name: string; picture: ImageBitmap; box: LayerBox}[] = [];
    const names = new Set<string>();
    decoded.forEach((entry, index) => {
      const url = urls[index]!;
      const file = layerFileName(files[index]!);
      if (typeof entry === 'string') {
        results.push({url, problem: entry});
        return;
      }
      const {width, height, box, picture} = entry;
      if (canvas === undefined) {
        canvas = {width, height};
        canvasFile = file;
      } else if (width !== canvas.width || height !== canvas.height) {
        results.push({
          url,
          problem: `the file ${describeValue(file)} is ${width} × ${height}, and the canvas — the size of ${describeValue(canvasFile)}, the first file that loaded — is ${canvas.width} × ${canvas.height}`,
        });
        return;
      }
      // the frame of a picture to draw follows once it is packed
      results.push(box === undefined ? {url, box: undefined} : {url, box});
      const name = frameNameOfFile(file);
      if (box === undefined || picture === undefined || names.has(name)) return;
      names.add(name);
      toPack.push({index, name, picture, box});
    });
    if (toPack.length === 0) return {canvas, results};

    const sizes: DynamicAtlasSize[] = toPack.map(({box}) => ({width: box.w, height: box.h}));
    const limit = renderer === undefined ? undefined : readMaxTextureSize(renderer);
    const max = limit ?? FILES_ATLAS_MAX_SIZE;
    let size = 0;
    let largest = 1;
    for (let edge = 1; edge <= max; edge *= 2) {
      largest = edge;
      if (packsInto(edge, edge, FILES_ATLAS_PADDING, FILES_ATLAS_EXTRUDE, sizes)) {
        size = edge;
        break;
      }
    }
    if (size === 0) {
      const count = `${toPack.length} file${toPack.length === 1 ? '' : 's'}`;
      const which =
        limit !== undefined
          ? 'the largest the renderer allows — '
          : renderer !== undefined
            ? 'the largest before the device of the renderer is known — await renderer.init() before the art loads for the limit of its device, or '
            : 'the largest before a renderer is known — hand the art its renderer (options.renderer) for the limit of its device, or ';
      return {
        canvas,
        results,
        refusal: `the trimmed pictures of the ${count} to draw do not fit into an atlas of ${largest} × ${largest} with padding ${FILES_ATLAS_PADDING} and extrude ${FILES_ATLAS_EXTRUDE}, ${which}split the files between two arts, each with a renderOrder of its own`,
      };
    }

    const atlas = new DynamicAtlas({
      width: size,
      height: size,
      padding: FILES_ATLAS_PADDING,
      extrude: FILES_ATLAS_EXTRUDE,
      filter,
    });
    try {
      for (const {index, name, picture, box} of toPack) {
        const frame = atlas.add(
          name,
          (context) => {
            context.drawImage(picture, 0, 0);
          },
          {width: box.w, height: box.h},
        );
        results[index] = {url: urls[index]!, box, frame};
      }
    } catch (error) {
      atlas.dispose();
      throw error;
    }
    return {canvas, results, atlas};
  }
}
