// The subscriptions behind `on()`, `getAsync()` and `acquireAsync()` of a `TextureStore`, and the
// settling of the promises of the last two.

import {on, once} from '@spearwolf/eventize';
import {articleOf, describeValue} from '../utils/describeValue.js';
import {changeRefCount, loadFailureFor, subTypesOutOfReach, type TextureResourceLoadFailure} from './internals.js';
import type {ResourceFollower} from './ResourceFollower.js';
import type {TextureFactory} from './TextureFactory.js';
import {
  type AnyTextureResource,
  type TextureResource,
  TextureResourceEvents,
  type TextureResourceSubType,
} from './TextureResource.js';
import type {TextureStoreLease} from './TextureStore.js';

// one message for a promise whose resource was disposed directly while it waited on it
const resourceDisposedError = (what: string, id: string): Error =>
  new Error(`TextureStore: ${what} was cancelled: the resource ${describeValue(id)} has been disposed`);

// one message for a getAsync() whose resource reported a failure that keeps a value it asks for
// from arriving, naming the step that failed and the url it failed on, if there is one
const resourceFailedError = (what: string, failure: TextureResourceLoadFailure): Error => {
  const {source, error} = failure;
  const url = 'url' in failure ? failure.url : undefined;
  return new Error(`TextureStore: ${what} failed at the ${source} step${url != null ? `: ${describeValue(url)}` : ''}`, {
    cause: error,
  });
};

// one message for a getAsync() after a subtype its resource never builds: by the type of the
// resource — which wins where the type and the data both rule a subtype out — or by the animation
// data it lacks
const outOfReachError = (what: string, resource: TextureResource, subTypes: readonly TextureResourceSubType[]): Error => {
  const {id, type} = resource;
  const byType = resource[subTypesOutOfReach](subTypes, 'type');
  if (byType.length) {
    return new Error(
      `TextureStore: ${what} cannot resolve: ${describeValue(id)} is ${articleOf(type)} ${describeValue(type)} resource, which never builds ${byType.join(', ')}`,
    );
  }
  if (type === 'tileset') {
    return new Error(`TextureStore: ${what} cannot resolve: ${describeValue(id)} carries no frameBasedAnimations data`);
  }
  return new Error(
    `TextureStore: ${what} cannot resolve: ${describeValue(id)} carries no frameBasedAnimations data, and its atlas adapter read none out of its json`,
  );
};

// a lease on `resource`, which holds it from here until its release(); a second release() does nothing
const leaseOn = <V>(value: V, resource: TextureResource): TextureStoreLease<V> => {
  resource[changeRefCount](1);
  let released = false;
  return {
    value,
    release: () => {
      if (released) return;
      released = true;
      resource[changeRefCount](-1);
    },
  };
};

// The listeners one promise of getOnce() installs, given back at once when it settles. A
// listener booked after that is given back right away: on() can deliver a retained value
// synchronously, before it has returned its unsubscribe function, and a subscription booked into
// a settled promise would otherwise stay
class Settlement {
  #settled = false;
  readonly #teardown: Array<() => void> = [];

  get settled(): boolean {
    return this.#settled;
  }

  track(unsubscribe: () => void): void {
    if (this.#settled) unsubscribe();
    else this.#teardown.push(unsubscribe);
  }

  // true for the call that settles, false for every one after it
  settle(): boolean {
    if (this.#settled) return false;
    this.#settled = true;
    for (const unsubscribe of this.#teardown) unsubscribe();
    this.#teardown.length = 0;
    return true;
  }
}

/** What the subscriptions of a `TextureStore` take from the store they subscribe for. @internal */
export interface SubscriptionHost {
  /** Whether `dispose()` of the store has run. */
  isDisposed(): boolean;
  /** Whether the store carries a resource under `id`. */
  has(id: string): boolean;
  /** A follower of the resource the store carries under `id`, see `ResourceFollower`. */
  followerOf(id: string): ResourceFollower;
  /** Hears the next `ready` of the store once, the one going out right now included; answers the way to take it back. */
  onReadyOnce(hear: () => void): () => void;
  /** Hears the `dispose` event of the store once; answers the way to take it back. */
  onDispose(hear: () => void): () => void;
  /** Gives a resource the image source and the atlas adapter pick of the store, where it has none of its own. */
  equip(resource: AnyTextureResource): void;
  /** The texture factory of the store, `undefined` while it has no renderer. */
  textureFactory(): TextureFactory | undefined;
  /** The error a promise of `what` rejects with on a disposed store. */
  disposedError(what: string): Error;
  /** The error a promise rejects with for an id the store carries no resource under, with the reason of a refused item. */
  noResourceError(id: string): Error;
}

/**
 * The subscriptions of a `TextureStore`: `on()`, `getAsync()` and `acquireAsync()` subscribe through
 * it, one per store.
 * @internal
 */
export class TextureStoreSubscriptions {
  readonly #host: SubscriptionHost;

  // whether a subscription that waits for a renderer has said so on the console already
  #warnedAboutRenderer = false;

  constructor(host: SubscriptionHost) {
    this.#host = host;
  }

  // The body of on(), which getAsync() and acquireAsync() subscribe through as well: `callback` is
  // handed the resource the value came from beside it, so that acquireAsync() holds exactly that
  // one. Only on() warns about a subtype the type of its resource never builds — the promises
  // reject on it instead. `what` is the call as the messages write it
  subscribe<V>(
    id: string,
    type: TextureResourceSubType | readonly TextureResourceSubType[],
    callback: (value: V, resource: TextureResource) => void,
    warnOutOfReach: boolean,
    what: string,
  ): () => void {
    if (this.#host.isDisposed()) return () => {};

    const follower = this.#host.followerOf(id);

    // the follower starts with the first ready: the values of a subscription come while ready goes
    // out, ahead of the resource:<id> events
    const unsubscribeFromReady = this.#host.onReadyOnce(() => {
      follower.follow((resource, hold) => this.#subscribeToResource<V>(id, type, callback, warnOutOfReach, what, resource, hold));
    });

    const unsubscribe = (): void => {
      follower.dispose();
      // the handle releases exactly this subscription; off(store, OnReady, …) would take the
      // store's retained ready value with it and leave every later subscriber waiting
      unsubscribeFromReady();
      unsubscribeFromDispose();
    };
    const unsubscribeFromDispose = this.#host.onDispose(unsubscribe);

    return unsubscribe;
  }

  // the body of getAsync() and of acquireAsync(); every message names the method the caller
  // wrote, so that it leads back to the line it came from. With `asLease` the promise
  // resolves with a lease that holds the resource the value came from
  getOnce<V, H extends boolean>(
    method: 'getAsync' | 'acquireAsync',
    id: string,
    type: TextureResourceSubType | readonly TextureResourceSubType[],
    options: {signal?: AbortSignal} | undefined,
    asLease: H,
  ): Promise<H extends true ? TextureStoreLease<V> : V> {
    const signal = options?.signal;
    const what = `${method}(${describeValue(id)}, ${describeValue(type)})`;
    return new Promise((resolve, reject) => {
      if (this.#host.isDisposed()) {
        reject(this.#host.disposedError(what));
        return;
      }
      if (signal?.aborted) {
        reject(new DOMException(`TextureStore: ${what} aborted before subscription`, 'AbortError'));
        return;
      }

      const settlement = new Settlement();

      // the one way this promise rejects; once it has settled, this does nothing
      const giveUp = (error: Error) => {
        if (settlement.settle()) reject(error);
      };

      const onAbort = () => giveUp(new DOMException(`TextureStore: ${what} aborted`, 'AbortError'));

      settlement.track(
        this.subscribe<V>(
          id,
          type,
          (value, resource) => {
            if (!asLease) {
              settlement.settle();
              resolve(value as never);
              return;
            }
            // the hold goes on before settle() gives back the count of the subscription of this
            // promise, so the resource is held all the way through
            const lease = leaseOn(value, resource);
            settlement.settle();
            resolve(lease as never);
          },
          false,
          what,
        ),
      );

      // a failure the resource reported before this call counts like one that arrives while
      // waiting: the step that failed does not run again by itself. A value on() delivers
      // synchronously wins, because on() subscribes first: a settled promise disposes the
      // follower before it starts
      const subTypes = (Array.isArray(type) ? type : [type]) as readonly TextureResourceSubType[];
      const follower = this.#host.followerOf(id);
      settlement.track(() => follower.dispose());
      follower.follow((resource, hold) => this.#watchResource(what, id, subTypes, resource, hold, giveUp));

      settlement.track(this.#host.onDispose(() => giveUp(this.#host.disposedError(what))));

      // on() keeps waiting for a later parse(); getAsync() answers like whenResource() and gives
      // up once the first ready has gone by without the id showing up
      settlement.track(
        this.#host.onReadyOnce(() => {
          if (this.#host.has(id)) return;
          giveUp(this.#host.noResourceError(id));
        }),
      );

      // the promise may already have settled synchronously; a listener installed now would sit
      // on the caller's signal until that signal aborts — one per such getAsync() on a long-lived
      // AbortController
      if (signal && !settlement.settled) {
        signal.addEventListener('abort', onAbort, {once: true});
        settlement.track(() => signal.removeEventListener('abort', onAbort));
      }
    });
  }

  // What a subscription does with each instance its follower hands it: the instance gets the image
  // source and the atlas adapter picker of this store and its factory, is activated and held, and
  // the subtypes are subscribed. Everything that has to be given back is booked through `hold`, so
  // the follower gives it back when the instance goes
  #subscribeToResource<V>(
    id: string,
    type: TextureResourceSubType | readonly TextureResourceSubType[],
    callback: (value: V, resource: TextureResource) => void,
    warnOutOfReach: boolean,
    what: string,
    resource: AnyTextureResource,
    hold: (release: () => void) => void,
  ): void {
    this.#host.equip(resource);
    resource.activate();
    const factory = this.#host.textureFactory();
    if (factory && !resource.textureFactory) {
      resource.textureFactory = factory;
    }

    const subTypes = (Array.isArray(type) ? type : [type]) as readonly TextureResourceSubType[];

    // here and not at the call: only now is there a resource, and the subscription begins to wait.
    // A resource with a `textureFactory` of its own does not wait for the renderer of the store.
    // Once per store, whichever call it was
    if (!this.#warnedAboutRenderer && subTypes.includes('texture') && !resource.textureFactory) {
      this.#warnedAboutRenderer = true;
      // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
      console.warn(
        `TextureStore: ${what} waits for a renderer: the store has none, and builds no texture until store.renderer is set`,
      );
    }

    // by the type alone: a later parse() may still bring the animation data, and on() lives that
    // long. The follower hands over each instance once, so each is named once — and a resource of
    // another type that takes the place of this one is asked again
    if (warnOutOfReach) {
      const never = resource[subTypesOutOfReach](subTypes, 'type');
      if (never.length) {
        // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
        console.warn(
          `TextureStore: ${what} is never called for ${describeValue(id)}: it is ${articleOf(resource.type)} ${describeValue(resource.type)} resource, which never builds ${never.join(', ')}`,
        );
      }
    }

    resource[changeRefCount](1);
    hold(() => {
      resource[changeRefCount](-1);
    });

    if (!Array.isArray(type)) {
      hold(
        on(resource, type as TextureResourceSubType, (val) => {
          // the same filter the tuple path applies: a signal that is cleared and notifies
          // would otherwise hand the callback an undefined where its type promises a
          // value — and getAsync() would resolve with it
          if (val == null) return;
          callback(val as V, resource);
        }),
      );
      return;
    }

    // the tuple this instance last delivered, so the several events of one batch deliver it once
    let lastValues: unknown[] | undefined;
    for (const subType of subTypes) {
      hold(
        on(resource, subType, () => {
          // the tuple is read off the resource, not collected from the values the
          // events carried: values that belong together are written in one batch,
          // while the events announcing them arrive one after the other. A tuple
          // assembled from the last event of each subtype would pair a fresh atlas
          // with the texture of the image before it.
          //
          // The other half of that contract lives in the resource: the effects that
          // derive from an image run at a higher priority than the bridges that emit,
          // so no event of such a batch finds a value of the run before it
          const valuesArg = subTypes.map((t) => resource[t]).filter((v) => v != null);
          if (valuesArg.length !== subTypes.length) return;
          // and because every event of such a batch reads the same finished tuple,
          // the callback would otherwise be called once per event with it
          if (lastValues?.every((value, index) => value === valuesArg[index])) return;
          lastValues = valuesArg;
          callback(valuesArg as V, resource);
        }),
      );
    }
  }

  // What a getAsync() watches on each instance of its resource the follower hands it, and gives up
  // on: a failure that keeps a value it asks for from arriving, a subtype the instance never builds,
  // a dispose of the instance. Every listener is booked through `hold`
  #watchResource(
    what: string,
    id: string,
    subTypes: readonly TextureResourceSubType[],
    resource: AnyTextureResource,
    hold: (release: () => void) => void,
    giveUp: (error: Error) => void,
  ): void {
    const rejectIfHeldBack = () => {
      const failure = resource[loadFailureFor](subTypes);
      if (failure != null) giveUp(resourceFailedError(what, failure));
    };
    // a subtype the resource never builds would leave the promise waiting for good
    const rejectIfOutOfReach = () => {
      if (resource[subTypesOutOfReach](subTypes, 'now').length) giveUp(outOfReachError(what, resource, subTypes));
    };
    hold(on(resource, TextureResourceEvents.Error, rejectIfHeldBack));
    rejectIfHeldBack();
    rejectIfOutOfReach();
    // whether the adapter of an atlas reads animations out of its json is known once the atlas
    // is there: the resource writes the atlas and the animations of the adapter in one batch
    if (resource.type === 'atlas' && subTypes.includes('frameBasedAnimations')) {
      hold(on(resource, TextureResourceEvents.Atlas, rejectIfOutOfReach));
    }
    // a dispose of the store goes out before its resources are disposed, so its message comes first
    hold(once(resource, TextureResourceEvents.Dispose, () => giveUp(resourceDisposedError(what, id))));
  }
}
