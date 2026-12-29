import {batch, createEffect, createSignal, touch} from '@spearwolf/signalize';
import {describeValue} from '../utils/describeValue.js';
import {isObject} from '../utils/isObject.js';
import {type AnimationPlayback, FrameBasedAnimations} from './FrameBasedAnimations.js';
import {fetchAtlasJson} from './fetchAtlasJson.js';
import {type AtlasAdapter, builtInAtlasAdapters, pickAtlasAdapter} from './atlasAdapters.js';
import {atlasAdapterPicker, shapeContext} from './internals.js';
import type {AtlasJsonResponse} from './isAtlasJsonResponse.js';
import {TextureAtlas} from './TextureAtlas.js';
import {
  animationDataShape,
  cmpShallow,
  DERIVED_FROM_IMAGE_PRIORITY,
  refuseInputsOfOtherShapes,
  reportError,
  TextureResource,
  wrongAnimationDataError,
} from './textureResourceBase.js';
import type {TexturePackerJsonData} from './TexturePackerJson.js';
import type {FrameBasedAnimationsDataMap} from './types.js';

// what an atlas adapter answers, as the resource checks it
interface AtlasAdapterResultShape {
  atlas: unknown;
  animations: unknown;
}

// An atlas resource takes the name of its image from its json. Writing that name from
// outside would put the texture on one file while the atlas keeps describing another, and
// nothing would ever bring the two back together: the json still names what it named, so
// the atlas effect finds no reason to publish again and no error is raised either. TypeScript
// refuses the write, `imageUrl` of an atlas is read-only; for JavaScript, which would quietly
// create an own property the resource never reads, the setter on the prototype throws this.
const derivedImageUrlError = (resource: TextureResource): TypeError =>
  new TypeError(
    `TextureResource ${describeValue(resource.id)} is an "atlas" resource and takes its "imageUrl" from the atlas json ` +
      `— write "overrideImageUrl" instead`,
  );

// The image a json names. A json written from outside is typed, not checked: a `meta` that is no
// object, or a `meta.image` that is no string, names no image
const imageNamedBy = (json: TexturePackerJsonData): string | undefined => {
  const meta: unknown = json.meta;
  if (!isObject(meta)) return undefined;
  const image = meta['image'];
  return typeof image === 'string' ? image : undefined;
};

// What of a json written from outside cannot be read at all — it is typed, not checked. A `meta`
// that is no object is answered whatever stands beside it; a `meta.image` that is set but is no
// string only while no override takes its place, since beside one it is not read. A json without
// `meta.image` names no image and is no error
const unreadableAtlasJsonError = (
  id: string,
  json: TexturePackerJsonData,
  overrideImageUrl: string | undefined,
): TypeError | undefined => {
  const meta: unknown = json.meta;
  if (!isObject(meta)) {
    return new TypeError(
      `TextureResource: the atlasJson of resource ${describeValue(id)} has a meta of ${describeValue(meta)} — an atlas json carries its meta as an object {image, size}`,
    );
  }
  const image = meta['image'];
  if (overrideImageUrl == null && image !== undefined && typeof image !== 'string') {
    return new TypeError(
      `TextureResource: the atlasJson of resource ${describeValue(id)} has a meta.image of ${describeValue(image)} — an atlas json names its image by url, as a string`,
    );
  }
  return undefined;
};

// a resource on its own picks among the built-in adapters by `meta.app`
const BUILT_IN_ATLAS_ADAPTERS = builtInAtlasAdapters();
const pickBuiltInAtlasAdapter = (json: TexturePackerJsonData): AtlasAdapter => pickAtlasAdapter(BUILT_IN_ATLAS_ADAPTERS, json);

// `url` is the url this json came from — `atlasUrl` may already name the next one
interface FetchedAtlasJson {
  readonly json: AtlasJsonResponse;
  readonly url: string;
}

/**
 * A texture atlas json and the image it names. It builds `imageCoords`, a `texture`, an `atlas` and
 * `frameBasedAnimations`, but never a `tileSet`.
 *
 * - `atlasUrl` names the json to fetch; the resource writes what it fetched to `atlasJson`.
 * - `atlasJson` is input and output both: the json fetched from `atlasUrl`, or one written from
 *   outside.
 * - `overrideImageUrl` names another image than the one the json names.
 * - `atlasAdapter` reads the json into the atlas and its animations.
 * - `playback` names the playback of an animation the adapter reads, by its name.
 * - `frameBasedAnimationsData` names the animations over the frames of the atlas.
 *
 * `imageUrl` is an output here: the resource takes it from `overrideImageUrl ?? atlasJson.meta.image`.
 * TypeScript refuses a write to it, and in JavaScript the write throws a `TypeError` —
 * `overrideImageUrl` is the way to send the resource to another image, and it keeps the atlas and
 * the texture together.
 *
 * It has no input of another shape: TypeScript refuses a write to one, and in JavaScript the write
 * throws a `TypeError`, while reading one answers `undefined`.
 */
export class AtlasTextureResource extends TextureResource {
  declare readonly type: 'atlas';

  readonly #context = this[shapeContext];

  readonly #atlasAdapter = createSignal<AtlasAdapter | undefined>(undefined, {attach: this});
  // compared by content: the same catalog parsed again writes a new object of the same playbacks,
  // and keeps the atlas built with them
  readonly #playback = createSignal<Readonly<Record<string, AnimationPlayback>> | undefined>(undefined, {
    compare: cmpShallow,
    attach: this,
  });
  readonly #atlasUrl = createSignal<string | undefined>(undefined, {attach: this});
  readonly #atlasJson = createSignal<TexturePackerJsonData | undefined>(undefined, {attach: this});
  // the json as `atlasUrl` delivered it, with a relative `meta.image` resolved against that url,
  // but without the `overrideImageUrl` put in its place
  readonly #fetchedAtlasJson = createSignal<FetchedAtlasJson | undefined>(undefined, {attach: this});
  readonly #overrideImageUrl = createSignal<string | undefined>(undefined, {attach: this});

  // the atlas fetch of the current run of the fetch effect, under way or answered: that run sets
  // it and its cleanup lets go of it; the cleanup and the `atlasJson` setter cut the run short,
  // also while it takes the values of the url before back
  #atlasFetch?: AbortController;

  // whether activate() starts the fetch of `atlasUrl`: a url that changes makes it due, and an
  // `atlasJson` written after it takes its place, as it cuts short a fetch under way. Read by
  // activate() alone — once the effects are registered, a new url starts its fetch by itself
  #atlasFetchDue = false;

  constructor(id: string) {
    super(id, 'atlas');
  }

  override get tileSet(): undefined {
    return undefined;
  }

  /**
   * The url of the atlas json. A change fetches the json at the new url.
   *
   * A cleared url takes the json fetched from it back, and with it the `imageUrl`, the
   * `imageCoords`, the `texture` — released —, the `atlas` and the `frameBasedAnimations`, as a
   * cleared `imageUrl` does on an image or a tile set resource; an `atlasJson` written from outside
   * has no url and stays.
   *
   * A new url that cannot be fetched, or answers no atlas json, takes back the same, before the
   * `error` event goes out; while its fetch runs, the old values stay. A failure of the url the
   * values came from leaves them standing. Write `resource.atlasJson = resource.atlasJson` before a
   * new url to keep them whatever becomes of it.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get atlasUrl(): string | undefined {
    return this.#context.isDisposed() ? undefined : this.#atlasUrl.value;
  }

  set atlasUrl(value: string | undefined) {
    if (this.#context.isDisposed()) return;
    if (value !== this.#atlasUrl.value) this.#atlasFetchDue = true;
    this.#atlasUrl.set(value);
  }

  /**
   * The atlas json of the resource.
   *
   * - For a json fetched from `atlasUrl`, `meta.image` names the image the texture is built from:
   *   the `overrideImageUrl` while one is set, the image the json names otherwise — a relative
   *   name resolved against `atlasUrl`, so it names the file next to the json. The
   *   `overrideImageUrl` is taken as written.
   * - A json written from outside replaces the fetched one and a fetch of `atlasUrl` that failed,
   *   and it cuts short a fetch that is still under way: neither the json nor a failure of that
   *   fetch arrives after the write. It has no url of its own and keeps its `meta.image` as
   *   written, and the image loader resolves a relative one against the document.
   * - Written before {@link TextureResource.activate}, it takes the place of the fetch of the
   *   `atlasUrl` it was written after.
   * - While it is cleared, the resource offers no `atlas` and no `frameBasedAnimations`.
   * - A json fetched from `atlasUrl` that names no image, while no `overrideImageUrl` is set, is not
   *   offered: `atlasJson` answers `undefined`, and the failure is an `error` with `source: 'atlas'`.
   * - A json that its atlas adapter cannot read — or an adapter that answers no `TextureAtlas`, or
   *   animations that are no `FrameBasedAnimations` — takes both back as well and is reported as an
   *   `error` with `source: 'texture'` once the image it names is there; writing it does not throw.
   * - A json whose `meta` is no object is reported as an `error` with `source: 'texture'` once it
   *   is written, beside an `overrideImageUrl` as well, and builds no atlas. A `meta.image` that is
   *   set but is no string is reported the same way while no `overrideImageUrl` stands beside it,
   *   which takes its place unread. Without an `overrideImageUrl` either names no image, as a json
   *   without `meta.image` does — which is not reported.
   * - The animations an adapter reads out of the json — the frame tags of an Aseprite json — are the
   *   `frameBasedAnimations` of the resource, and the entries of `frameBasedAnimationsData` are added
   *   to a copy of them; an entry named like one of them is skipped and reported.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get atlasJson(): TexturePackerJsonData | undefined {
    return this.#context.isDisposed() ? undefined : this.#atlasJson.value;
  }

  set atlasJson(value: TexturePackerJsonData | undefined) {
    if (this.#context.isDisposed()) return;
    // a fetch of `atlasUrl` that is still under way, and a fetch that activate() has yet to
    // start, would replace this json once it arrives — through `#fetchedAtlasJson` and the atlas
    // image effect — and its failure would hold back what this json brings
    this.#atlasFetch?.abort();
    this.#atlasFetch = undefined;
    this.#atlasFetchDue = false;
    // a json written from outside replaces the fetched one: a later change of the
    // `overrideImageUrl` must not bring the fetched json back in its place
    this.#fetchedAtlasJson.set(undefined);
    // and a fetch that failed holds nothing back any more; its effect hangs off `atlasUrl`
    // alone and would not run again to clear the record
    this.#context.clearFailure('atlasFetch');
    this.#atlasJson.set(value);
  }

  /**
   * The url of the image to build the texture from instead of the one the atlas json names.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get overrideImageUrl(): string | undefined {
    return this.#context.isDisposed() ? undefined : this.#overrideImageUrl.value;
  }

  set overrideImageUrl(value: string | undefined) {
    if (this.#context.isDisposed()) return;
    this.#overrideImageUrl.set(value);
  }

  /**
   * The adapter that reads the `atlasJson` into the `atlas` and, if the json names any, its
   * animations — `undefined` to pick one by `meta.app` of the json: among the adapters of the
   * `TextureStore` the resource belongs to, among `texturePackerAtlasAdapter` and
   * `asepriteAtlasAdapter` for a resource on its own. A change reads the json again.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get atlasAdapter(): AtlasAdapter | undefined {
    return this.#context.isDisposed() ? undefined : this.#atlasAdapter.value;
  }

  set atlasAdapter(value: AtlasAdapter | undefined) {
    if (this.#context.isDisposed()) return;
    this.#atlasAdapter.set(value);
  }

  /**
   * The playback of an animation the atlas adapter reads out of the json, by its name — an Aseprite
   * tag —, in place of the one the json gives it. Handed to the adapter as `options.playback`:
   * `asepriteAtlasAdapter` refuses a tag the sheet lacks, `texturePackerAtlasAdapter` every one, and
   * a refusal is reported as an `error` with `source: 'texture'`, the atlas not built.
   *
   * - It is compared by content: playbacks equal to the current ones — the same catalog parsed
   *   again — keep the atlas, and no event goes out. A change reads the json again.
   * - The object is kept as it was written: a change to it after the write reaches the resource only
   *   with playbacks that differ from it.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get playback(): Readonly<Record<string, AnimationPlayback>> | undefined {
    return this.#context.isDisposed() ? undefined : this.#playback.value;
  }

  set playback(value: Readonly<Record<string, AnimationPlayback>> | undefined) {
    if (this.#context.isDisposed()) return;
    this.#playback.set(value);
  }

  /**
   * The animations over the frames of the atlas, by name: each entry names its frames by
   * `frameNameQuery`. They are added to a copy of the animations the atlas adapter reads out of the
   * json.
   *
   * - It is compared by content: data equal to the current — the same catalog parsed again, for
   *   one — keeps the animations, and no event goes out. A `RegExp` equals one of the same `source`
   *   and `flags`.
   * - The object is kept as it was written: a change to it after the write reaches the resource
   *   only with data that differs from it.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get frameBasedAnimationsData(): FrameBasedAnimationsDataMap | undefined {
    return this.#context.isDisposed() ? undefined : this.#context.frameBasedAnimationsData.value;
  }

  set frameBasedAnimationsData(value: FrameBasedAnimationsDataMap | undefined) {
    if (this.#context.isDisposed()) return;
    this.#context.frameBasedAnimationsData.set(value);
  }

  /**
   * How this resource picks an atlas adapter for a json by its `meta.app` while no `atlasAdapter`
   * is written. The store it belongs to injects the pick among its registered adapters; a resource
   * on its own picks among the built-in ones.
   *
   * @internal
   */
  [atlasAdapterPicker]?: (json: TexturePackerJsonData) => AtlasAdapter;

  /** @internal */
  protected override registerShapeEffects(): void {
    const context = this.#context;
    const atlasUrlSignal = this.#atlasUrl;
    const atlasJsonSignal = this.#atlasJson;
    const fetchedAtlasJsonSignal = this.#fetchedAtlasJson;
    const overrideImageUrlSignal = this.#overrideImageUrl;
    const atlasAdapterSignal = this.#atlasAdapter;
    const playbackSignal = this.#playback;

    // The fetched json goes back together with `atlasJson` and `imageUrl`, and with it what is
    // built from them: the image effect takes the coordinates and the texture back and releases the
    // texture, the atlas effect the atlas and the animations
    const takeBackFetched = () => {
      batch(() => {
        fetchedAtlasJsonSignal.set(undefined);
        atlasJsonSignal.set(undefined);
        context.imageUrl.set(undefined);
      });
    };

    createEffect(
      () => {
        context.clearFailure('atlasFetch');
        const atlasUrl = this.atlasUrl;
        if (!atlasUrl) {
          // A cleared url takes the json fetched from it back, and with it what is built from it, as
          // a cleared `imageUrl` does. A json written from outside has no url and stays — its setter
          // has let go of the fetched one
          if (fetchedAtlasJsonSignal.value !== undefined) takeBackFetched();
          return;
        }
        const ac = new AbortController();
        this.#atlasFetch = ac;
        // No closing .catch() here either: fetchAtlasJson() never rejects, and after it nothing
        // throws any more — the fail() of a fetch without a result and the `error` of a throw while
        // publishing both go out with emitSafe()
        void (async () => {
          // the fetch alone: writing the json publishes whatever it brings — with its image already
          // there, the atlas within this very call — and a subscriber that throws there is no
          // failure of the fetch
          const result = await fetchAtlasJson(atlasUrl, ac.signal);
          // cut short: by the cleanup of this run, by an `atlasJson` written meanwhile, or by dispose().
          // fetchAtlasJson() looks at the signal last before its own return, and this continuation runs
          // at least one microtask later: an `atlasJson` written in that window aborts the fetch after
          // its answer has arrived, so the signal is read again here
          if (!result || ac.signal.aborted) return;
          if ('failure' in result) {
            // the json of another url goes back before the error goes out; a failure of the same url
            // leaves what that url has delivered, and a json from outside has no url. While the fetch
            // runs, the old values stay, as they do for an image
            const fetched = fetchedAtlasJsonSignal.value;
            if (fetched !== undefined && fetched.url !== atlasUrl) takeBackFetched();
            // the release calls the dispose listeners of the texture, and one that writes another
            // url or an `atlasJson`, or disposes the resource, leaves this failure behind
            if (ac.signal.aborted) return;
            context.fail('atlasFetch', result.failure);
            return;
          }
          try {
            fetchedAtlasJsonSignal.set({json: result.json, url: atlasUrl});
          } catch (error) {
            // signalize hands the throw of a subscriber to the writer once every effect has
            // run: the json and what is built from it are published, so no record is kept
            reportError(this, {source: 'texture', id: this.id, error});
          }
        })();
        return () => {
          ac.abort();
          if (this.#atlasFetch === ac) this.#atlasFetch = undefined;
        };
      },
      [atlasUrlSignal],
      {attach: this},
    );

    // The two effects below take values back within their own run, and the release calls the dispose
    // listeners of the texture. A listener that writes an input of the effect runs it again right
    // there, inside the run that released: no cleanup of that run exists yet, so each effect counts
    // its runs and one that is no longer the last leaves its failure behind — the run that overtook
    // it has reported its own. A listener that disposes the resource runs neither effect again, so
    // each asks for that as well
    let atlasImageRuns = 0;
    let atlasJsonRuns = 0;

    createEffect(
      () => {
        const run = ++atlasImageRuns;
        const atlasFetch = this.#atlasFetch;
        context.clearFailure('atlasImage');
        const fetched = fetchedAtlasJsonSignal.value;
        if (!fetched) return;
        const {json, url} = fetched;
        const imageUrl = this.overrideImageUrl ?? json.meta.image;
        if (typeof imageUrl !== 'string') {
          // The json and `imageUrl` go back together, so nothing on the resource names the image of
          // an override that is gone — the state of a fetched json without an image that never had
          // an override. The atlas effect then takes the atlas and the animations back, the image
          // effect the coordinates and the texture. The effect that derives `imageUrl` from the json
          // ends in the same state whichever of the two runs first: before this one it writes the
          // old value again, after it it finds no json
          batch(() => {
            atlasJsonSignal.set(undefined);
            context.imageUrl.set(undefined);
          });
          // a new `atlasUrl` starts its fetch without running this effect again: the json that failed
          // is taken back already, and the resource is on its way to another
          if (run !== atlasImageRuns || context.isDisposed() || this.#atlasFetch !== atlasFetch) return;
          context.fail('atlasImage', {
            source: 'atlas',
            url,
            error: new Error(
              `TextureResource: the response of ${describeValue(url)} names no image and no overrideImageUrl was given`,
            ),
          });
          return;
        }
        // the resolved url goes into the published json: `atlasJson` is typed as
        // `TexturePackerJsonData`, whose `meta.image` is a `string`, so the resolved url has to land
        // in the json itself rather than in a cast that would let the getter lie. The
        // fetched json, without the override, stays in `#fetchedAtlasJson`, so an override that is
        // cleared again gives the image back to the one the json names. Written straight onto the
        // signal, because the public setter treats a write as a json from outside and drops the
        // fetched one
        atlasJsonSignal.set({...json, meta: {...json.meta, image: imageUrl}});
      },
      [fetchedAtlasJsonSignal, overrideImageUrlSignal],
      {attach: this},
    );

    // A json that cannot be read is reported here: this effect runs once per write of the json or
    // of the override, while the atlas effect also runs for every new image and would report the
    // same json again
    createEffect(
      () => {
        const run = ++atlasJsonRuns;
        context.clearFailure('atlasJson');
        const atlasJson = this.atlasJson;
        if (atlasJson) {
          // straight onto the signal: on this shape of resource `imageUrl` is what the
          // json says, and has no setter
          context.imageUrl.set(this.overrideImageUrl ?? imageNamedBy(atlasJson));
          // a new `atlasUrl` alone leaves the failure standing: a json written from outside stays on
          // the resource until the one of that url is there, which may never come. A fetched json
          // has no failure here — it is published with a `meta` that names its image
          if (run !== atlasJsonRuns || context.isDisposed()) return;
          const error = unreadableAtlasJsonError(this.id, atlasJson, this.overrideImageUrl);
          if (error) context.fail('atlasJson', {source: 'texture', id: this.id, error});
        }
      },
      [atlasJsonSignal, overrideImageUrlSignal],
      {attach: this},
    );

    createEffect(
      () => {
        context.clearFailure('atlasParse');
        const atlasJson = this.atlasJson;
        // Nothing on the resource may have been built from a json other than the current
        // one. The animations go back here as well, for the same reason as in the tile set
        // effect: inside a batch the animation effect runs after this one, and an error
        // listener reading the resource would still find them. The texture stays.
        const takeBack = () => {
          context.atlas.set(undefined);
          context.adapterAnimations.set(undefined);
          context.frameBasedAnimations.set(undefined);
        };
        if (!atlasJson) {
          takeBack();
          return;
        }
        // reported by the effect that derives `imageUrl`, once per json; an adapter would read
        // `meta.app` of it
        if (!isObject(atlasJson.meta)) {
          takeBack();
          return;
        }
        const imageCoords = this.imageCoords;
        if (!imageCoords) {
          // without an image nothing is built from one
          takeBack();
          return;
        }
        // an atlas describes the image its json names. While the image effect is still
        // on its way to that image, the atlas of the one before stays published — it is
        // not cleared, because a subscriber would get an `undefined` where the event
        // type promises a TextureAtlas. The run this skips is taken up again as soon as
        // the image arrives: that is what `imageUrlOfCoords` sits in the dependencies
        // for. An image that fails to load takes the coordinates back, and this effect
        // the atlas with them
        if (context.imageUrlOfCoords.value !== (this.overrideImageUrl ?? imageNamedBy(atlasJson))) return;
        let atlas: TextureAtlas;
        let adapterAnimations: FrameBasedAnimations | undefined;
        try {
          const adapter = atlasAdapterSignal.value ?? (this[atlasAdapterPicker] ?? pickBuiltInAtlasAdapter)(atlasJson);
          const playback = playbackSignal.value;
          const result: unknown = adapter(atlasJson, imageCoords, playback === undefined ? {} : {playback});
          const answered = (typeof result === 'object' && result !== null ? result : {}) as Partial<AtlasAdapterResultShape>;
          if (!(answered.atlas instanceof TextureAtlas)) {
            throw new Error(
              `TextureResource: the atlas adapter of resource ${describeValue(this.id)} answered no atlas — an adapter answers {atlas, animations?}`,
            );
          }
          if (answered.animations !== undefined && !(answered.animations instanceof FrameBasedAnimations)) {
            throw new Error(
              `TextureResource: the atlas adapter of resource ${describeValue(this.id)} answered animations that are no FrameBasedAnimations — an adapter answers a FrameBasedAnimations or none`,
            );
          }
          atlas = answered.atlas;
          adapterAnimations = answered.animations;
        } catch (error) {
          // reported instead of thrown: thrown, it would reach whoever wrote the json — the
          // `atlasJson` setter, a `TextureStore#parse()` — or the image effect, whose load
          // would then end as a texture failure
          takeBack();
          context.fail('atlasParse', {source: 'texture', id: this.id, error});
          return;
        }
        // one batch: the animations effect reads both, and runs once for the pair
        const built = atlas;
        batch(() => {
          context.adapterAnimations.set(adapterAnimations);
          context.atlas.set(built);
        });
      },
      [atlasJsonSignal, atlasAdapterSignal, playbackSignal, context.imageCoords, context.imageUrlOfCoords],
      {attach: this, priority: DERIVED_FROM_IMAGE_PRIORITY},
    );

    context.registerAnimationsEffect(
      context.atlas,
      (animations, name, data, atlas) => {
        const shape = animationDataShape(data);
        if (shape !== 'frameNameQuery') throw wrongAnimationDataError(this, name, shape);
        // the entry goes in as the timing: add() reads its duration or frameRate, and it is the one
        // place that refuses an entry carrying neither, with the name of the animation
        if ('frameNameQuery' in data) animations.add(name, data, atlas, data.frameNameQuery);
      },
      context.adapterAnimations,
    );

    // activate() takes up what the resource holds at this call as if it were written right after
    // it. These effects have static dependencies and run on a change alone: a json written before
    // the call builds its atlas once touched, and the fetch of `atlasUrl` starts only while it is
    // due — an `atlasJson` written after that url takes its place, as it cuts short a fetch under
    // way
    if (atlasJsonSignal.value !== undefined) touch(atlasJsonSignal);
    if (this.#atlasFetchDue) touch(atlasUrlSignal);
  }
}

refuseInputsOfOtherShapes(AtlasTextureResource, ['tileSetOptions']);

// `imageUrl` of an atlas is read-only for TypeScript; the getter of the base alone would make a
// write from JavaScript throw a TypeError that says nothing of `overrideImageUrl`
Object.defineProperty(AtlasTextureResource.prototype, 'imageUrl', {
  configurable: true,
  get: Object.getOwnPropertyDescriptor(TextureResource.prototype, 'imageUrl')?.get,
  set(this: AtlasTextureResource, _value: unknown) {
    if (this[shapeContext].isDisposed()) return;
    throw derivedImageUrlError(this);
  },
});
