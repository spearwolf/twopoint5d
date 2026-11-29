// Reads the files of a drop in the browser, and nowhere else: an image through createImageBitmap(),
// a JSON through File#text(), and the URL a texture loads from through URL.createObjectURL(). No
// byte of a dropped file leaves the page, and nothing is stored.
import type {DroppedFile} from './classifyDrop.js';
import {extractPalette} from './palette.js';

/** The files of a drop by their names, and the object URLs they are loaded from. */
export interface DropAssets {
  files: ReadonlyMap<string, File>;
  /** The object URL of the file of that name, made on the first call and kept until {@link revoke}. */
  urlOf(name: string): string;
  /** Revokes every object URL {@link urlOf} has made. */
  revoke(): void;
}

/** What the pixels of a dropped image tell: its fully transparent columns and rows, and its palette where it has one. */
export interface DropPixels {
  emptyColumns: boolean[];
  emptyRows: boolean[];
  palette?: number[];
}

const IMAGE_EXTENSION = /\.(png|webp|jpe?g)$/i;

// an image larger than this is read for its size only: no grid guess, no palette — 4096 × 4096
const MAX_PIXELS_READ = 4096 * 4096;

const makeAssets = (files: readonly File[]): DropAssets => {
  const byName = new Map(files.map((file) => [file.name, file]));
  const urls = new Map<string, string>();
  return {
    files: byName,
    urlOf(name) {
      let url = urls.get(name);
      if (url === undefined) {
        const file = byName.get(name);
        if (!file) throw new Error(`The drop holds no file named ${name}.`);
        url = URL.createObjectURL(file);
        urls.set(name, url);
      }
      return url;
    },
    revoke() {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
};

const readPixels = (bitmap: ImageBitmap): DropPixels | undefined => {
  const {width, height} = bitmap;
  if (width * height > MAX_PIXELS_READ) return undefined;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) return undefined;
  context.drawImage(bitmap, 0, 0);
  const rgba = context.getImageData(0, 0, width, height).data;
  const emptyColumns = new Array<boolean>(width).fill(true);
  const emptyRows = new Array<boolean>(height).fill(true);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] !== 0) {
        emptyColumns[x] = false;
        emptyRows[y] = false;
      }
    }
  }
  const palette = extractPalette(rgba);
  return palette ? {emptyColumns, emptyRows, palette} : {emptyColumns, emptyRows};
};

const readImage = async (file: File): Promise<{dropped: DroppedFile; pixels?: DropPixels}> => {
  let bitmap: ImageBitmap;
  try {
    // the colours as the file has them: the palette is matched against the texels of the texture
    bitmap = await createImageBitmap(file, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  } catch {
    throw new Error(`${file.name} is no image this browser can read.`);
  }
  try {
    const pixels = readPixels(bitmap);
    return {dropped: {name: file.name, image: {name: file.name, width: bitmap.width, height: bitmap.height}}, pixels};
  } finally {
    bitmap.close();
  }
};

const readJson = async (file: File): Promise<DroppedFile> => {
  const text = await file.text();
  try {
    return {name: file.name, json: JSON.parse(text)};
  } catch (error) {
    return {name: file.name, jsonError: error instanceof Error ? error.message : String(error)};
  }
};

/**
 * Reads the files of a drop: every image decoded for its size and its pixels, every JSON parsed,
 * every other file passed on by its name for `classifyDrop()` to refuse. Rejects with a message for
 * the visitor when an image does not decode.
 */
export async function readDrop(files: readonly File[]): Promise<{
  dropped: DroppedFile[];
  assets: DropAssets;
  pixels: ReadonlyMap<string, DropPixels>;
}> {
  const pixels = new Map<string, DropPixels>();
  const dropped = await Promise.all(
    files.map(async (file): Promise<DroppedFile> => {
      if (IMAGE_EXTENSION.test(file.name)) {
        const image = await readImage(file);
        if (image.pixels) pixels.set(file.name, image.pixels);
        return image.dropped;
      }
      if (/\.json$/i.test(file.name)) return readJson(file);
      return {name: file.name};
    }),
  );
  return {dropped, assets: makeAssets(files), pixels};
}
