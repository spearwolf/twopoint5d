// Reads the files of a drop in the browser, and nowhere else: an image through createImageBitmap(),
// a JSON through File#text(), and the URL a texture loads from through URL.createObjectURL(). No
// byte of a dropped file leaves the page, and nothing is stored.
import {type DroppedFile, FOLDER} from './classifyDrop.js';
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

// the colours as the file has them: the palette is matched against the texels of the texture
const decode = (file: File): Promise<ImageBitmap> =>
  createImageBitmap(file, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});

const readImage = async (file: File): Promise<DroppedFile> => {
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(file);
  } catch {
    throw new Error(`${file.name} is no image this browser can read.`);
  }
  const {width, height} = bitmap;
  bitmap.close();
  return {name: file.name, image: {name: file.name, width, height}};
};

/**
 * What the pixels of a dropped image tell, read once for the one image a drop is guessed and
 * matched by — not for each of its files; `undefined` for an image too large to read or one that no
 * longer decodes.
 */
export async function readImagePixels(file: File): Promise<DropPixels | undefined> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(file);
  } catch {
    return undefined;
  }
  try {
    return readPixels(bitmap);
  } finally {
    bitmap.close();
  }
}

/**
 * Whether a file of no type is a folder in disguise: a browser without the entries of a drop hands a
 * dropped folder on as a file, and reading one byte of it fails.
 */
const isFolder = async (file: File): Promise<boolean> => {
  if (file.type !== '') return false;
  try {
    await file.slice(0, 1).arrayBuffer();
    return false;
  } catch {
    return true;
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
 * Reads the files of a drop: every image decoded for its size, every JSON parsed, every other file
 * passed on by its name for `classifyDrop()` to refuse. Rejects with a message for the visitor when an
 * image does not decode, or a file turns out to be a folder.
 */
export async function readDrop(files: readonly File[]): Promise<{dropped: DroppedFile[]; assets: DropAssets}> {
  const dropped = await Promise.all(
    files.map(async (file): Promise<DroppedFile> => {
      if (IMAGE_EXTENSION.test(file.name)) return readImage(file);
      if (/\.json$/i.test(file.name)) return readJson(file);
      if (await isFolder(file)) throw new Error(FOLDER);
      return {name: file.name};
    }),
  );
  return {dropped, assets: makeAssets(files)};
}

const fileOf = (entry: FileSystemFileEntry): Promise<File> =>
  new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });

/** The files right inside a dropped folder, in the order its reader hands them; hidden files and folders left out. */
const filesOfFolder = async (folder: FileSystemDirectoryEntry): Promise<File[]> => {
  const reader = folder.createReader();
  const entries: FileSystemEntry[] = [];
  // a reader hands its entries in batches, the last one empty
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    entries.push(...batch);
  }
  // a hidden file — the .DS_Store of a Finder window — is no part of the art
  const files = entries.filter((entry): entry is FileSystemFileEntry => entry.isFile && !entry.name.startsWith('.'));
  return Promise.all(files.map(fileOf));
};

/**
 * The files of a drop on the page, the files of a dropped folder in its place — one level deep. Call it
 * in the drop event: it takes the entries of the drop before its first `await`, as they are gone once
 * the event is over. Without entries the files are the ones the browser hands on, and a folder among
 * them is told by {@link readDrop}. Rejects with a message for the visitor when a folder cannot be read
 * or holds no file.
 */
export async function filesOfDrop(transfer: DataTransfer): Promise<File[]> {
  const plain = [...transfer.files];
  const entries = [...transfer.items]
    .filter((item) => item.kind === 'file')
    .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null));
  if (!entries.some((entry) => entry?.isDirectory)) return plain;
  let lists: File[][];
  try {
    lists = await Promise.all(
      entries.map(async (entry) => {
        if (entry === null) throw new Error('the drop has an item without an entry');
        return entry.isDirectory
          ? filesOfFolder(entry as FileSystemDirectoryEntry)
          : [await fileOf(entry as FileSystemFileEntry)];
      }),
    );
  } catch {
    throw new Error(FOLDER);
  }
  const files = lists.flat();
  // a folder of nothing but folders and hidden files
  if (files.length === 0) throw new Error(FOLDER);
  return files;
}
