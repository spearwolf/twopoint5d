import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {isObject} from '../utils/isObject.js';
import {isRecord} from '../utils/isRecord.js';
import {isAnimationPlayback} from './animationPlayback.js';
import {type AnimationPlayback, type AnimationTimingOptions, FrameBasedAnimations} from './FrameBasedAnimations.js';
import {TextureAtlas} from './TextureAtlas.js';
import type {TextureCoords} from './TextureCoords.js';
import {type TexturePackerFrameData, TexturePackerJson, type TexturePackerMetaData} from './TexturePackerJson.js';

/** A rectangle in pixels as Aseprite writes it. */
export interface AsepriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A frame entry of an Aseprite json: a TexturePacker entry and the duration of the frame. */
export interface AsepriteJsonFrameData extends TexturePackerFrameData {
  /** Milliseconds. */
  duration: number;
}

/** A frame entry of the layout "Array", which names itself by `filename`. */
export interface AsepriteJsonArrayFrameData extends AsepriteJsonFrameData {
  filename: string;
}

/** Aseprite's four directions of a tag. */
export type AsepriteDirection = 'forward' | 'reverse' | 'pingpong' | 'pingpong_reverse';

/** A frame tag of `meta.frameTags`: the frames `from` to `to` (both included) of the sprite. */
export interface AsepriteFrameTag {
  name: string;
  from: number;
  to: number;
  direction: AsepriteDirection;
  /** How often the tag plays, absent or 0 for ever. Aseprite writes it as a string, `"3"`. */
  repeat?: string | number;
  color?: string;
  data?: string;
}

/** A key of a slice: where the slice lies from the frame `frame` on, up to the next key. */
export interface AsepriteSliceKey {
  frame: number;
  bounds: AsepriteRect;
  center?: AsepriteRect;
  pivot?: {x: number; y: number};
}

/** A slice of `meta.slices`. */
export interface AsepriteSlice {
  name: string;
  color?: string;
  data?: string;
  keys: AsepriteSliceKey[];
}

/** A layer of `meta.layers`; kept as it is, not read. */
export interface AsepriteLayer {
  name: string;
  opacity?: number;
  blendMode?: string;
  group?: string;
  color?: string;
  data?: string;
}

/** The `meta` of an Aseprite json. */
export interface AsepriteMetaData extends TexturePackerMetaData {
  app?: string;
  version?: string;
  format?: string;
  scale?: string;
  frameTags?: AsepriteFrameTag[];
  layers?: AsepriteLayer[];
  slices?: AsepriteSlice[];
}

/** The json of Aseprite's "Export Sprite Sheet", in the layout "Hash" or "Array". */
export interface AsepriteJsonData {
  frames: Record<string, AsepriteJsonFrameData> | AsepriteJsonArrayFrameData[];
  meta: AsepriteMetaData;
}

/**
 * The key of a slice in force at one frame. All in pixels of the untrimmed frame (`sourceSize`),
 * counted from its top left. Frozen, and a copy of the key in force: the frames a key is in force at
 * share one object.
 */
export interface AsepriteFrameSlice {
  /** Where the slice lies in the frame. */
  readonly bounds: AsepriteRect;
  /** The center of a nine-slice, relative to `bounds` as Aseprite writes it. */
  readonly center?: AsepriteRect;
  /** The pivot, relative to `bounds` as Aseprite writes it. */
  readonly pivot?: {x: number; y: number};
}

/** The data of a frame of the atlas `AsepriteJson.parse()` builds: a copy of its json entry, and two fields more. */
export interface AsepriteFrameData extends AsepriteJsonFrameData {
  /** The index of the frame in the sprite: its position in `frames`. */
  index: number;
  /** The slices in force at this frame, by name. */
  slices: Readonly<Record<string, AsepriteFrameSlice>>;
}

/**
 * Whether `data` is the data `AsepriteJson.parse()` gives a frame: an object with a `frame` object, a
 * `duration` that is a finite number above 0, an `index` that is a whole number of 0 or more, and
 * `slices` that are an object and no array. Narrows the `data` of a frame out of a `TextureStore` or a
 * `FrameBasedAnimationInfo`, whose type cannot tell which adapter read it.
 */
export const isAsepriteFrameData = (data: unknown): data is AsepriteFrameData => {
  if (!isObject(data)) return false;
  const {frame, duration, index, slices} = data;
  return (
    isObject(frame) &&
    typeof duration === 'number' &&
    Number.isFinite(duration) &&
    duration > 0 &&
    Number.isInteger(index) &&
    (index as number) >= 0 &&
    isRecord(slices)
  );
};

export interface AsepriteParseOptions {
  /** The coords the frames are laid out in; by default the whole of `meta.size`. */
  parentCoords?: TextureCoords;
  /** An atlas to add the frames to, in place of a new one. */
  target?: TextureAtlas<AsepriteFrameData>;
  /**
   * The playback of a tag by its name, in place of the one its `direction` and `repeat` give: the
   * frames still follow the direction, the repeat is left out. Only own keys name a tag — an inherited
   * one such as `constructor` names none.
   */
  playback?: Readonly<Record<string, AnimationPlayback>>;
}

const DIRECTIONS: readonly string[] = ['forward', 'reverse', 'pingpong', 'pingpong_reverse'];

// Aseprite writes a repeat as a string; a number is read the same. Absent is 0, for ever
const repeatOf = (tag: AsepriteFrameTag): number => {
  const {repeat} = tag;
  if (repeat === undefined) return 0;
  const count = typeof repeat === 'string' && /^\d+$/.test(repeat) ? Number(repeat) : repeat;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
    throw new RangeError(
      `AsepriteJson: the tag ${describeValue(tag.name)} has a repeat of ${describeValue(repeat)} — a repeat is a whole number of 0 or more`,
    );
  }
  return count;
};

// an own key only: `{}` would answer Object.prototype.constructor for a tag named "constructor"
const playbackOf = (options: AsepriteParseOptions | undefined, tagName: string): unknown => {
  const playback = options?.playback;
  return playback != null && Object.hasOwn(playback, tagName) ? playback[tagName] : undefined;
};

/**
 * @internal The indices of the frames a tag shows, and the playback they are played with. A repeat of
 * r ≥ 1 is a one-shot over the frames played r times; a ping-pong counts each direction as one pass,
 * and each pass after the first leaves out the frame it turns on.
 */
export const framesOfTag = (tag: AsepriteFrameTag, playbackOverride: AnimationPlayback | undefined) => {
  const forward = Array.from({length: tag.to - tag.from + 1}, (_, i) => tag.from + i);
  const reversed = tag.direction === 'reverse' || tag.direction === 'pingpong_reverse';
  const pass = reversed ? forward.reverse() : forward;
  const isPingpong = tag.direction === 'pingpong' || tag.direction === 'pingpong_reverse';

  if (playbackOverride !== undefined) return {indices: pass, playback: playbackOverride};

  const repeat = repeatOf(tag);
  if (repeat === 0) return {indices: pass, playback: (isPingpong ? 'pingpong' : 'loop') as AnimationPlayback};
  // a ping-pong pass over one frame adds nothing after the first: the frame it turns on is left out
  if (isPingpong && pass.length === 1) return {indices: pass, playback: 'once' as AnimationPlayback};

  const indices: number[] = [];
  let current = pass;
  for (let i = 0; i < repeat; i++) {
    if (!isPingpong) {
      indices.push(...pass);
    } else if (i === 0) {
      indices.push(...current);
    } else {
      current = current.slice().reverse();
      indices.push(...current.slice(1));
    }
  }
  return {indices, playback: 'once' as AnimationPlayback};
};

// A rectangle of a slice key: x and y are any finite number (a slice may reach over the edge of the canvas),
// w and h are not below 0.
const assertSliceRect = (value: unknown, field: string, where: string): void => {
  if (!isObject(value)) {
    const verb = field === 'bounds' ? 'are' : 'is';
    throw new TypeError(
      `AsepriteJson: the ${field} of ${where} ${verb} ${describeValue(value)} — a rectangle of a slice is an object {x, y, w, h}`,
    );
  }
  for (const side of ['x', 'y'] as const) {
    assertFinite(value[side], 'AsepriteJson', `the ${side} of the ${field} of ${where}`);
  }
  for (const side of ['w', 'h'] as const) {
    assertFiniteAtLeast(value[side], 'AsepriteJson', `the ${side} of the ${field} of ${where}`, 0);
  }
};

// Everything slicesAt() reads of meta.slices. An absent slice list and absent keys mean none; a center and
// a pivot are optional, so null and undefined mean they are missing.
const assertSlices = (slices: unknown): void => {
  if (!Array.isArray(slices)) {
    throw new TypeError(`AsepriteJson: meta.slices is ${describeValue(slices)} — Aseprite writes the slices as a list`);
  }
  const sliceNames = new Set<string>();
  for (const [i, slice] of slices.entries()) {
    if (!isObject(slice)) {
      throw new TypeError(`AsepriteJson: the slice ${i} is ${describeValue(slice)} — a slice is an object`);
    }
    const name = slice['name'];
    if (typeof name !== 'string') {
      throw new TypeError(`AsepriteJson: the slice ${i} has a name of ${describeValue(name)} — a slice is named by a string`);
    }
    if (sliceNames.has(name)) {
      throw new Error(`AsepriteJson: two slices are named ${describeValue(name)} — rename one of them in Aseprite`);
    }
    sliceNames.add(name);
    const keys = slice['keys'];
    if (keys == null) continue;
    if (!Array.isArray(keys)) {
      throw new TypeError(
        `AsepriteJson: the slice ${describeValue(name)} has keys of ${describeValue(keys)} — Aseprite writes the keys of a slice as a list`,
      );
    }
    for (const [k, key] of keys.entries()) {
      if (!isObject(key)) {
        throw new TypeError(
          `AsepriteJson: the key ${k} of the slice ${describeValue(name)} is ${describeValue(key)} — a key of a slice is an object`,
        );
      }
      assertWholeNumber(key['frame'], 'AsepriteJson', `the frame of the key ${k} of the slice ${describeValue(name)}`, 0);
      const where = `the key ${k} of the slice ${describeValue(name)}`;
      assertSliceRect(key['bounds'], 'bounds', where);
      if (key['center'] != null) assertSliceRect(key['center'], 'center', where);
      const pivot = key['pivot'];
      if (pivot != null) {
        if (!isObject(pivot)) {
          throw new TypeError(`AsepriteJson: the pivot of ${where} is ${describeValue(pivot)} — a pivot is an object {x, y}`);
        }
        // any sign: Aseprite sets a pivot outside the bounds as well
        assertFinite(pivot['x'], 'AsepriteJson', `the x of the pivot of ${where}`);
        assertFinite(pivot['y'], 'AsepriteJson', `the y of the pivot of ${where}`);
      }
    }
  }
};

// a key named __proto__ stays an entry of its own — defineProperty defines, an assignment would set
// the prototype —, as BitmapFont keeps one
function setOwn<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, {value, enumerable: true, writable: true, configurable: true});
}

// the fields assertSlices() checked and nothing else of the json, copied and frozen: a frame shares no
// object with the json handed in
const frozenRect = ({x, y, w, h}: AsepriteRect): AsepriteRect => Object.freeze({x, y, w, h});

const frozenSlice = ({bounds, center, pivot}: AsepriteSliceKey): AsepriteFrameSlice =>
  Object.freeze({
    bounds: frozenRect(bounds),
    ...(center ? {center: frozenRect(center)} : {}),
    ...(pivot ? {pivot: Object.freeze({x: pivot.x, y: pivot.y})} : {}),
  });

// the key of every slice in force at the frame `index`: the last key at or before it. `frozen` holds the copy
// of each key made so far, so the frames a key is in force at share one object
const slicesAt = (
  slices: readonly AsepriteSlice[],
  index: number,
  frozen: Map<AsepriteSliceKey, AsepriteFrameSlice>,
): Record<string, AsepriteFrameSlice> => {
  const inForce: Record<string, AsepriteFrameSlice> = {};
  for (const slice of slices) {
    let key: AsepriteSliceKey | undefined;
    for (const candidate of slice.keys ?? []) {
      if (candidate.frame <= index && (key === undefined || candidate.frame >= key.frame)) key = candidate;
    }
    if (key === undefined) continue;
    let copy = frozen.get(key);
    if (copy === undefined) {
      copy = frozenSlice(key);
      frozen.set(key, copy);
    }
    setOwn(inForce, slice.name, copy);
  }
  return inForce;
};

// the json as parse() reads it: its frames in their order, each by its name, and the frame tags
// and slices of its meta — the tags checked to be a list, the slices not yet checked
interface AsepriteSheet {
  readonly isArray: boolean;
  readonly entries: [name: string, frameData: AsepriteJsonFrameData][];
  readonly tags: readonly unknown[];
  readonly slices: unknown;
}

// the json read as a sheet, refused when it is no object {frames, meta}, its frames no object or list, its meta no
// object or its frame tags no list
const readSheet = (data: AsepriteJsonData): AsepriteSheet => {
  if (!isObject(data)) {
    throw new TypeError(`AsepriteJson: the json is ${describeValue(data)} — Aseprite writes an object {frames, meta}`);
  }
  const jsonFrames: unknown = data.frames;
  if (!Array.isArray(jsonFrames) && !isObject(jsonFrames)) {
    throw new TypeError(
      `AsepriteJson: the json has frames of ${describeValue(jsonFrames)} — Aseprite writes the frames as an object ("Hash") or a list ("Array")`,
    );
  }
  const meta: unknown = data.meta;
  if (!isObject(meta)) {
    throw new TypeError(`AsepriteJson: the json has a meta of ${describeValue(meta)} — Aseprite writes meta as an object`);
  }
  const isArray = Array.isArray(jsonFrames);
  // a filename is only read from an object: an entry that is no object is refused by assertAsepriteFrames(), by its index, and
  // a filename that is no string likewise
  const entries: [name: string, frameData: AsepriteJsonFrameData][] = Array.isArray(jsonFrames)
    ? jsonFrames.map((frameData: unknown) => [
        (isObject(frameData) ? frameData['filename'] : undefined) as string,
        frameData as AsepriteJsonFrameData,
      ])
    : Object.entries(jsonFrames as Record<string, AsepriteJsonFrameData>);
  const tags: unknown = meta['frameTags'] ?? [];
  const slices: unknown = meta['slices'] ?? [];

  if (!Array.isArray(tags)) {
    throw new TypeError(`AsepriteJson: meta.frameTags is ${describeValue(tags)} — Aseprite writes the frame tags as a list`);
  }
  return {isArray, entries, tags, slices};
};

// refuses a frame that is no object, a frame of "Array" without a string filename, a frame name twice and a frame
// without a duration above zero, in that order
const assertAsepriteFrames = ({isArray, entries}: AsepriteSheet): void => {
  for (const [index, [name, frameData]] of entries.entries()) {
    if (!isObject(frameData)) {
      throw new TypeError(
        isArray
          ? `AsepriteJson: the frame ${index} of the "Array" frames is ${describeValue(frameData)} — a frame of the json is an object`
          : `AsepriteJson: the frame ${describeValue(name)} is ${describeValue(frameData)} — a frame of the json is an object`,
      );
    }
    // only a frame of the layout "Array" can miss its name: a key of the layout "Hash" is a string
    if (isArray && typeof name !== 'string') {
      throw new TypeError(
        `AsepriteJson: the frame ${index} of the "Array" frames has a filename of ${describeValue(name)} — a frame of that layout is named by its filename, a string`,
      );
    }
  }
  const frameNames = new Set<string>();
  // A name twice in "Array" would overwrite its first frame in framesWithSlices(); Aseprite
  // writes it when the filename format has no {frame}
  for (const [name] of entries) {
    if (frameNames.has(name)) {
      throw new Error(
        `AsepriteJson: the frame name ${describeValue(name)} appears twice — export with a filename format that contains {frame}`,
      );
    }
    frameNames.add(name);
  }
  // every frame, not only those of a tag: the frames of the atlas are typed to carry their duration
  for (const [name, {duration}] of entries) {
    assertPositiveFinite(duration, 'AsepriteJson', `the duration of the frame ${describeValue(name)}`);
  }
};

// refuses a frame tag that is no object and one without a string name
const assertFrameTagObjects = (tags: readonly unknown[]): void => {
  for (const [index, tag] of tags.entries()) {
    if (!isObject(tag)) {
      throw new TypeError(`AsepriteJson: the frame tag ${index} is ${describeValue(tag)} — a frame tag is an object`);
    }
    if (typeof tag['name'] !== 'string') {
      throw new TypeError(
        `AsepriteJson: the frame tag ${index} has a name of ${describeValue(tag['name'])} — a frame tag is named by a string`,
      );
    }
  }
};

// refuses a tag by its name, its range, its direction, its repeat, its playback and its frame count, tag by tag, and
// answers the playback each tag named in `options` has of its own
const checkFrameTags = (
  frameTags: readonly AsepriteFrameTag[],
  frameCount: number,
  options: AsepriteParseOptions | undefined,
): Map<string, AnimationPlayback> => {
  const tagNames = new Set<string>();
  const overrides = new Map<string, AnimationPlayback>();
  for (const tag of frameTags) {
    if (tagNames.has(tag.name)) {
      throw new Error(`AsepriteJson: two tags are named ${describeValue(tag.name)} — rename one of them in Aseprite`);
    }
    tagNames.add(tag.name);
    const inRange = (index: number) => Number.isInteger(index) && index >= 0 && index < frameCount;
    if (!inRange(tag.from) || !inRange(tag.to)) {
      throw new RangeError(
        `AsepriteJson: the tag ${describeValue(tag.name)} runs from frame ${describeValue(tag.from)} to frame ${describeValue(tag.to)}, outside the ${frameCount} frames of the sheet`,
      );
    }
    if (tag.from > tag.to) {
      throw new RangeError(
        `AsepriteJson: the tag ${describeValue(tag.name)} runs from frame ${tag.from} back to frame ${tag.to} — export the sheet again from Aseprite`,
      );
    }
    if (!DIRECTIONS.includes(tag.direction)) {
      throw new TypeError(
        `AsepriteJson: the tag ${describeValue(tag.name)} has the direction ${describeValue(tag.direction)} — Aseprite's directions are forward, reverse, pingpong and pingpong_reverse`,
      );
    }
    // checked for every tag, one with a playback of its own as well
    const repeat = repeatOf(tag);
    const override = playbackOf(options, tag.name);
    if (override !== undefined && !isAnimationPlayback(override)) {
      throw new TypeError(
        `AsepriteJson: parse() got a playback of ${describeValue(override)} for the tag ${describeValue(tag.name)} — a playback is 'loop', 'once' or 'pingpong'`,
      );
    }
    const n = tag.to - tag.from + 1;
    if (override !== undefined) overrides.set(tag.name, override);
    // counted, not built: framesOfTag() would otherwise lay out every frame of a repeat before
    // anything refused it. A playback of its own leaves the repeat out and plays one pass; a
    // ping-pong pass after the first leaves out the frame it turns on
    const isPingpong = tag.direction === 'pingpong' || tag.direction === 'pingpong_reverse';
    const count = override !== undefined || repeat === 0 ? n : isPingpong ? n + (repeat - 1) * (n - 1) : repeat * n;
    if (count > FrameBasedAnimations.MaxTextureSize) {
      // the advice follows the cause: a lower repeat helps only where one pass of the tag fits
      throw new RangeError(
        n <= FrameBasedAnimations.MaxTextureSize
          ? `AsepriteJson: the tag ${describeValue(tag.name)} plays ${count} frames with a repeat of ${describeValue(tag.repeat)} — an animation holds at most ${FrameBasedAnimations.MaxTextureSize} frames, more fit into no data texture; lower its repeat`
          : `AsepriteJson: the tag ${describeValue(tag.name)} spans ${n} frames — an animation holds at most ${FrameBasedAnimations.MaxTextureSize} frames, more fit into no data texture; split it into shorter tags`,
      );
    }
  }
  return overrides;
};

interface TagAnimationPlan {
  name: string;
  timing: AnimationTimingOptions;
  frameNames: string[];
}

// the animation of every tag, in the order of the tags: its timing from the durations of its frames, and the names of
// its frames; refused when a tag plays too many frames of differing durations
const planTagAnimations = (
  frameTags: readonly AsepriteFrameTag[],
  entries: AsepriteSheet['entries'],
  overrides: ReadonlyMap<string, AnimationPlayback>,
): TagAnimationPlan[] => {
  const plans: TagAnimationPlan[] = [];
  for (const tag of frameTags) {
    const {indices, playback} = framesOfTag(tag, overrides.get(tag.name));
    const durations = indices.map((index) => entries[index]![1].duration / 1000);
    const even = durations.every((duration) => duration === durations[0]);
    if (!even && indices.length > FrameBasedAnimations.MaxFramesWithDurations) {
      const n = tag.to - tag.from + 1;
      throw new RangeError(
        n <= FrameBasedAnimations.MaxFramesWithDurations
          ? `AsepriteJson: the tag ${describeValue(tag.name)} plays ${indices.length} frames with their own durations — an animation with per-frame durations holds at most ${FrameBasedAnimations.MaxFramesWithDurations} frames; lower its repeat`
          : `AsepriteJson: the tag ${describeValue(tag.name)} spans ${n} frames with their own durations — an animation with per-frame durations holds at most ${FrameBasedAnimations.MaxFramesWithDurations} frames; give its frames one duration or split it into shorter tags`,
      );
    }
    plans.push({
      name: tag.name,
      timing: even ? {duration: durations.reduce((sum, duration) => sum + duration, 0), playback} : {durations, playback},
      frameNames: indices.map((index) => entries[index]![0]),
    });
  }
  return plans;
};

// refuses a playback in `options` for a tag the sheet does not carry
const assertPlaybackOfKnownTags = (options: AsepriteParseOptions | undefined, frameTags: readonly AsepriteFrameTag[]): void => {
  const tagNames = new Set(frameTags.map(({name}) => name));
  for (const tagName of Object.keys(options?.playback ?? {})) {
    if (!tagNames.has(tagName)) {
      throw new Error(
        `AsepriteJson: parse() got a playback for the tag ${describeValue(tagName)}, which the sheet does not carry — its tags are: ${[...tagNames].map(describeValue).join(', ') || '(none)'}`,
      );
    }
  }
};

// the frames of the sheet by their names, each a copy of its json entry — its rectangles copied too —
// with its index and its slices
const framesWithSlices = (
  entries: AsepriteSheet['entries'],
  slices: readonly AsepriteSlice[],
): Record<string, AsepriteFrameData> => {
  // the json entries stay as they are: every frame gets a copy with its index and its slices
  const frames: Record<string, AsepriteFrameData> = {};
  const frozenSlices = new Map<AsepriteSliceKey, AsepriteFrameSlice>();
  entries.forEach(([name, frameData], index) => {
    const data: AsepriteFrameData = {...frameData, index, slices: Object.freeze(slicesAt(slices, index, frozenSlices))};
    // the rectangles are copied as well: TexturePackerJson and frameTrimMargins() read them out of the
    // data of the frame later, and a change to the json handed in reaches no atlas. What is no object
    // stays as it is, for TexturePackerJson.parse() to refuse
    if (isObject(data.frame)) data.frame = {...data.frame};
    if (isObject(data.spriteSourceSize)) data.spriteSourceSize = {...data.spriteSourceSize};
    if (isObject(data.sourceSize)) data.sourceSize = {...data.sourceSize};
    setOwn(frames, name, data);
  });
  return frames;
};

// the meta of the json each atlas was built from, written by parse() for the atlas it fills
const metaOfAtlas = new WeakMap<TextureAtlas<unknown>, AsepriteMetaData>();

/**
 * @internal The `meta` of the Aseprite json `AsepriteJson.parse()` last filled `atlas` from — the
 * object `parse()` answers —, or `undefined` for an atlas it did not fill. Reaches the `meta` of an
 * atlas of a `TextureStore` as well, whose `'aseprite'` adapter calls `parse()` and hands out only
 * the atlas.
 */
export const asepriteMetaOf = (atlas: TextureAtlas<unknown>): AsepriteMetaData | undefined => metaOfAtlas.get(atlas);

/**
 * Reads the json of Aseprite's "Export Sprite Sheet" — the layout "Hash" or "Array".
 */
export class AsepriteJson {
  /**
   * Builds the atlas of the frames, and one animation per frame tag.
   *
   * The frames go through `TexturePackerJson.parse()`, so a frame the exporter turned or trimmed is
   * drawn as `TexturePackerJson` draws it. Every frame's `data` is a copy of its json entry with its
   * `index` — its position in `frames` — and the `slices` in force at it, each the last key of the
   * slice at or before the frame; a frame before the first key of a slice carries none of it. The
   * json handed in is left as it is: the `frame`, `spriteSourceSize` and `sourceSize` of the data of a
   * frame and its slices are copies, so a change to the json after the call reaches no atlas, and two
   * atlases parsed from one json share none of them.
   *
   * The frame indices of a tag — `from`, `to` — and of a slice key are positions in `frames`, as
   * Aseprite's default export writes them, one entry per frame of the sprite: a sheet exported with
   * "Split Layers" or "Split Tags" lists more entries than frames, and its tags point at the wrong ones.
   *
   * A tag becomes the animation of its name, its frames `from` to `to` — backwards for `reverse` and
   * `pingpong_reverse` — played as a `'loop'` or, for both ping-pongs, a `'pingpong'`. A `repeat` of
   * `r` ≥ 1 makes it a `'once'` over the frames played `r` times; a ping-pong counts each direction as
   * one pass and leaves out the frame it turns on. The frames keep their durations, in seconds — as
   * `durations` when they differ, as one `duration` when they are all alike. `options.playback` names
   * the playback of a tag outright; its frames still follow the direction, and its repeat is left out.
   * It is read by its own keys only: an inherited one such as `constructor` names no tag.
   *
   * Refused, with the tag named: with a `RangeError` a range outside the frames or running
   * backwards, a repeat that is no whole number of 0 or more, a tag that plays more than
   * `FrameBasedAnimations.MaxFramesWithDurations` frames of differing durations, and a tag that plays
   * more than `FrameBasedAnimations.MaxTextureSize` frames at all — through its repeat, or over a
   * range that long, with a playback of its own as well —; with a `TypeError` an unknown direction
   * and a playback that is none of `'loop'`, `'once'` and `'pingpong'`; with an `Error` two tags of
   * one name and a playback for a tag the sheet does not carry.
   * Either refusal of too many frames advises a lower `repeat` only where one pass of the tag fits,
   * and a split of the tag otherwise. Refused as well: a frame name twice in the layout "Array";
   * a frame — in a tag or outside every tag — without a duration above zero, with a `RangeError`
   * naming the frame; a frame or a frame tag that is no object, and `meta.frameTags` that is no
   * list, with a `TypeError`; and what `TexturePackerJson.parse()` refuses of a frame and of
   * `meta.size`. A json, its `frames` or its `meta` that is no object, a frame of the layout
   * "Array" without a string `filename` and a tag without a string `name` are refused with a
   * `TypeError` as well, and so are `meta.slices` that is no list, a slice that is no object or has
   * no string `name`, keys that are no list, a key that is no object, and a `bounds`, `center` or
   * `pivot` that is no object. A `frame` of a slice key that is no whole number of 0 or more, and a
   * coordinate of a `bounds`, `center` or `pivot` that is no finite number or, as `w` or `h`, lies
   * below 0, are refused with a `RangeError`; two slices of one name with an `Error`. Every check
   * runs before the first frame is added: a refused sheet leaves `options.target` as it was.
   */
  static parse(
    data: AsepriteJsonData,
    options?: AsepriteParseOptions,
  ): [atlas: TextureAtlas<AsepriteFrameData>, meta: AsepriteMetaData, animations: FrameBasedAnimations] {
    const sheet = readSheet(data);
    // Everything is checked and every animation planned before the first frame is added, so a
    // refused sheet leaves the target as it was
    assertAsepriteFrames(sheet);
    assertFrameTagObjects(sheet.tags);
    const frameTags = sheet.tags as AsepriteFrameTag[];
    const overrides = checkFrameTags(frameTags, sheet.entries.length, options);
    const plans = planTagAnimations(frameTags, sheet.entries, overrides);
    assertPlaybackOfKnownTags(options, frameTags);
    assertSlices(sheet.slices);

    const frames = framesWithSlices(sheet.entries, sheet.slices as AsepriteSlice[]);
    // TexturePackerJson refuses a name twice in the json or taken in the target before it adds a frame
    const [atlas] = TexturePackerJson.parse(
      {frames, meta: data.meta},
      options?.parentCoords,
      options?.target ?? new TextureAtlas<AsepriteFrameData>(),
    );

    // every plan was checked against what add() refuses: no add() below throws
    const animations = new FrameBasedAnimations();
    for (const {name, timing, frameNames: names} of plans) {
      animations.add(name, timing, atlas, names);
    }

    metaOfAtlas.set(atlas, data.meta);
    return [atlas, data.meta, animations];
  }
}
