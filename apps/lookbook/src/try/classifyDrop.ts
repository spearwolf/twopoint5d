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
 * The order layer files go to the art in. A drop carries no paint order — the browser hands the files
 * over as it likes —, and the art reads `<layer>-<n>` as a frame of `<layer>` only after the file of
 * `<layer>` in the list: by name without the extension, numbers by value, so `motes` comes before
 * `motes-1` and `motes-2` before `motes-10`, a layer before its `.pivot` marker.
 */
const byLayerName = (a: DroppedImage, b: DroppedImage): number => NUMERIC_ORDER.compare(stemOf(a.name), stemOf(b.name));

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
  return {kind: 'layer-files', images: [...images].sort(byLayerName)};
}
