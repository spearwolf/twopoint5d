import type {AsepriteJsonData, TexturePackerJsonData} from '@spearwolf/twopoint5d';

/** The size and the name of a dropped image, as read from the file. */
export interface DroppedImage {
  name: string;
  width: number;
  height: number;
}

/** One dropped file after reading: an image, or a JSON that did or did not parse. */
export interface DroppedFile {
  name: string;
  image?: DroppedImage;
  json?: unknown;
  jsonError?: string;
}

export type TryInput =
  | {kind: 'image'; image: DroppedImage}
  | {kind: 'aseprite'; image: DroppedImage; jsonName: string; json: AsepriteJsonData; tags: string[]}
  | {kind: 'aseprite-layers'; image: DroppedImage; jsonName: string; json: AsepriteJsonData; layers: string[]}
  | {
      kind: 'texturepacker';
      image: DroppedImage;
      jsonName: string;
      json: TexturePackerJsonData;
      sequences: string[];
      frames: string[];
    }
  | {kind: 'layer-files'; images: DroppedImage[]};

export interface TryRefusal {
  kind: 'refused';
  message: string;
}

/** What the page reads; the tail of most refusals. */
export const READS =
  'This page reads a sprite sheet or a single image (one PNG), an Aseprite export (JSON and PNG, also split by layers), a TexturePacker atlas (JSON and PNG) and layered art (several full-canvas PNGs).';

/** The answer to a dropped folder the page cannot look into. */
export const FOLDER = 'Drop the files inside the folder, not the folder itself.';

const refuse = (message: string): TryRefusal => ({kind: 'refused', message});

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
};

const baseName = (path: string): string => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const MAP_EXTENSIONS = new Set(['.tmx', '.tsx', '.tmj', '.tsj', '.ldtk', '.ldtkl']);
const IMAGE_EXTENSIONS = new Set(['.png', '.webp', '.jpg', '.jpeg']);

const get = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);

const names = (list: unknown): string[] =>
  Array.isArray(list)
    ? list.flatMap((item) => {
        const name = get(item, 'name');
        return typeof name === 'string' ? [name] : [];
      })
    : [];

const isMapJson = (json: unknown): boolean =>
  (isRecord(json) && 'tiledversion' in json) || get(get(json, '__header__'), 'app') === 'LDtk';

/** The frame names of an atlas JSON, in file order: a hash by its keys, an array by its `filename`s. */
const frameNamesOf = (frames: unknown): string[] => {
  if (Array.isArray(frames)) {
    return frames.map((f) => {
      const filename = get(f, 'filename');
      return typeof filename === 'string' ? filename : '';
    });
  }
  return isRecord(frames) ? Object.keys(frames) : [];
};

/** The layers an Aseprite export is split by: every frame is `<layer>#<digits>`. Empty when it is not. */
const splitLayersOf = (frameNames: string[], layerNames: string[]): string[] => {
  if (layerNames.length === 0 || frameNames.length === 0) return [];
  const used = new Set<string>();
  for (const frameName of frameNames) {
    const layer = /^(.*)#\d+$/.exec(frameName)?.[1];
    if (layer === undefined || !layerNames.includes(layer)) return [];
    used.add(layer);
  }
  // group layers have no frames of their own; the list keeps the order of meta.layers
  return layerNames.filter((n) => used.has(n));
};

/** The layers of `meta.layers` that hold cels: every one no other layer names as its group. */
const imageLayersOf = (list: unknown): string[] => {
  const groups = new Set(Array.isArray(list) ? list.map((layer) => get(layer, 'group')) : []);
  return names(list).filter((name) => !groups.has(name));
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether an Aseprite export looks split by layers under frame names other than `<layer>#<n>`: two
 * image layers or more, a frame count that is a multiple of theirs, and names that either repeat —
 * a name format without `{layer}` — or each name one layer, every layer as often as the others —
 * Aseprite's default `{title} ({layer}) {frame}`. A sheet of the layers merged, whose names are its
 * frames alone, does not.
 */
const isSplitWithoutLayerNames = (frameNames: string[], imageLayers: string[]): boolean => {
  const count = imageLayers.length;
  if (count < 2 || frameNames.length === 0 || frameNames.length % count !== 0) return false;
  if (new Set(frameNames).size < frameNames.length) return true;
  // a layer is named as a word of its own; of two that match, the longer name wins (`sky glow` over `sky`)
  const words = imageLayers.map((layer) => ({
    layer,
    word: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(layer)}(?![\\p{L}\\p{N}])`, 'u'),
  }));
  const named = new Map<string, number>();
  for (const frameName of frameNames) {
    const match = words.filter(({word}) => word.test(frameName)).sort((a, b) => b.layer.length - a.layer.length)[0];
    if (!match) return false;
    named.set(match.layer, (named.get(match.layer) ?? 0) + 1);
  }
  return imageLayers.every((layer) => named.get(layer) === frameNames.length / count);
};

/**
 * What follows the stem in the name of a numbered frame — a separator, the number, an extension —, as
 * the source of a `RegExp` that ends the name: `run-1`, `run_02`, `run 3.png`. The stems of
 * {@link classifyDrop} and the frame query the code panel writes are built from it.
 */
export const FRAME_NUMBER_SUFFIX = '[-_ ]?\\d+(?:\\.\\w+)?$';

const SEQUENCE_FRAME = new RegExp(`^(.*?)${FRAME_NUMBER_SUFFIX}`);

// the natural order of names the library sorts frames by (numericOrder in stage-art/artSources.ts)
const NUMERIC_ORDER = new Intl.Collator('en', {numeric: true});

const stemOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? name : name.slice(0, dot);
};

/**
 * The order layer files go to the art in: the order of the drop — the stack, bottom first —, except that
 * the art reads `<layer>-<suffix>` (and `<layer>#<n>`) as a frame of `<layer>` only after the file of
 * `<layer>` in the list. Where a frame comes before the file of its layer, as in a folder dropped by name
 * (`motes-1.png` sorts before `motes.png`), or the frames are out of order, the layer and its frames move
 * together to the place of the first of them, the frames by name with numbers by value (`motes-2` before
 * `motes-10`). Everything else keeps its place, `.pivot` markers included: they match by name.
 */
function orderLayerFiles(images: readonly DroppedImage[]): DroppedImage[] {
  const stems = images.map(({name}) => stemOf(name));
  const present = new Set(stems);
  // the layer a file is a frame of: the longest stem in the drop before a `-` or a `#` of its own
  const layerOf = (stem: string): string | undefined => {
    if (stem.endsWith('.pivot')) return undefined;
    let layer: string | undefined;
    for (let i = 1; i < stem.length; i++) {
      if ((stem[i] === '-' || stem[i] === '#') && present.has(stem.slice(0, i))) layer = stem.slice(0, i);
    }
    return layer;
  };
  const frames = new Map<string, number[]>();
  stems.forEach((stem, i) => {
    const layer = layerOf(stem);
    if (layer !== undefined) frames.set(layer, [...(frames.get(layer) ?? []), i]);
  });

  // the blocks that move, by the index they take the place of; the indices they leave
  const blocks = new Map<number, number[]>();
  const moved = new Set<number>();
  for (const [layer, indices] of frames) {
    const own = stems.indexOf(layer);
    const sorted = [...indices].sort((a, b) => NUMERIC_ORDER.compare(stems[a] as string, stems[b] as string));
    const inOrder = indices.every((i, k) => i > own && i === sorted[k]);
    // a layer that is itself a frame of another moves with that one
    if (inOrder || moved.has(own) || indices.some((i) => moved.has(i))) continue;
    const block = [own, ...sorted];
    blocks.set(Math.min(own, indices[0] as number), block);
    for (const i of block) moved.add(i);
  }
  return images.flatMap((image, i) => {
    const block = blocks.get(i);
    if (block) return block.map((k) => images[k] as DroppedImage);
    return moved.has(i) ? [] : [image];
  });
}

/** The stems of the frame names with two or more numbers (`run-1`, `run-2` give `run`), first seen first. */
const sequencesOf = (frameNames: string[]): string[] => {
  const counts = new Map<string, number>();
  for (const name of frameNames) {
    const stem = SEQUENCE_FRAME.exec(name)?.[1];
    if (stem) counts.set(stem, (counts.get(stem) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).map(([stem]) => stem);
};

const classifyAtlas = (
  fileName: string,
  data: Record<string, unknown>,
  meta: Record<string, unknown>,
  images: DroppedImage[],
): TryInput | TryRefusal => {
  const imageName = meta['image'];
  const named = typeof imageName === 'string' ? baseName(imageName) : undefined;

  let image: DroppedImage | undefined;
  if (named === undefined) {
    image = images.length === 1 ? images[0] : undefined;
    if (!image) return refuse(`${fileName} names no image; drop it together with exactly one image.`);
  } else {
    image = images.find((i) => i.name === named);
    if (!image) return refuse(`${fileName} names the image ${imageName}; drop it together with the JSON.`);
  }

  const frames = frameNamesOf(data['frames']);
  const app = meta['app'];
  if (typeof app === 'string' && /aseprite/i.test(app)) {
    const json = data as unknown as AsepriteJsonData;
    const layers = splitLayersOf(frames, names(meta['layers']));
    if (layers.length > 0) return {kind: 'aseprite-layers', image, jsonName: fileName, json, layers};
    if (isSplitWithoutLayerNames(frames, imageLayersOf(meta['layers']))) {
      return refuse(
        `${fileName} holds its layers split, but its frame names do not say which layer they belong to; export with --split-layers and --filename-format '{layer}#{frame}'.`,
      );
    }
    return {kind: 'aseprite', image, jsonName: fileName, json, tags: names(meta['frameTags'])};
  }
  const json = data as unknown as TexturePackerJsonData;
  return {kind: 'texturepacker', image, jsonName: fileName, json, sequences: sequencesOf(frames), frames};
};

/** Tells what a drop on the Probierstube holds, or why the page cannot read it. */
export function classifyDrop(files: readonly DroppedFile[]): TryInput | TryRefusal {
  // 1. Tiled and LDtk
  if (files.some((f) => MAP_EXTENSIONS.has(extensionOf(f.name)) || isMapJson(f.json))) {
    return refuse(`Tiled and LDtk maps are coming. ${READS}`);
  }
  // 2. neither image nor JSON
  for (const f of files) {
    const ext = extensionOf(f.name);
    if (!IMAGE_EXTENSIONS.has(ext) && ext !== '.json') return refuse(`${f.name} is no image or JSON. ${READS}`);
  }
  const jsons = files.filter((f) => extensionOf(f.name) === '.json');
  // 3. a JSON that does not parse
  for (const f of jsons) {
    if (f.jsonError !== undefined) return refuse(`${f.name} is no valid JSON: ${f.jsonError}`);
  }
  // 4. more than one atlas
  if (jsons.length > 1) return refuse('Drop one atlas at a time: its JSON and its image.');

  const images = files.flatMap((f) => (f.image ? [f.image] : []));
  const [atlas] = jsons;
  if (atlas) {
    // 5. and 6.
    const data = atlas.json;
    const meta = get(data, 'meta');
    if (isRecord(data) && 'frames' in data && isRecord(meta)) return classifyAtlas(atlas.name, data, meta, images);
    return refuse(`${atlas.name} is no Aseprite or TexturePacker JSON. ${READS}`);
  }
  const [first] = images;
  if (!first) return refuse(READS); // 9. nothing
  // 7. one image
  if (images.length === 1) return {kind: 'image', image: first};
  // 8. layered art
  const other = images.find((i) => i.width !== first.width || i.height !== first.height);
  if (other) {
    return refuse(
      `Layered art wants full-canvas images of one size: ${first.name} is ${first.width}×${first.height}, ${other.name} is ${other.width}×${other.height}.`,
    );
  }
  return {kind: 'layer-files', images: orderLayerFiles(images)};
}
