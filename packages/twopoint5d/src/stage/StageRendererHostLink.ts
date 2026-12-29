// The holder of a `StageRenderer` — a host whose frame and resize it subscribes to, or a parent
// renderer that drives it — and every move between holders: the subscriptions at a host, together
// with the size a host hands in as the renderer subscribes, the events of a move
// (`OnRemoveFromParent`, `OnAddToParent`), the `remove()` through which a parent renderer lets go,
// and the two hooks a subclass hangs on a move (`watcher`, `parentGuard`). The parent's side of a
// nested renderer — the list of its stages — stays with `StageRenderer#add()` and `#remove()`. This
// module is not in `public-api.ts`: only `StageRenderer.ts` reaches it.

import {emitStrict} from '@spearwolf/eventize';
import {OnAddToParent, OnRemoveFromParent} from '../events.js';
import type {IStageRendererHost, StageRendererHostUnsubscribe} from './IStageRendererHost.js';
import type {StageRenderer, StageRendererParentType} from './StageRenderer.js';
import {StageRendererDrawInternals} from './StageRendererDraw.js';
import {StageRendererInternals} from './StageRendererTargets.js';

/** @internal */
export class StageRendererHostLink {
  readonly #owner: StageRenderer;

  #holder?: StageRendererParentType;

  // the subscriptions #addToHost() took at the host that drives the renderer. When the
  // host refuses one of them, #addToHost() gives back at once what the host handed out;
  // otherwise leave() gives them up before OnRemoveFromParent goes out, and no listener of
  // OnRemoveFromParent does: a listener that disposes the renderer takes every listener with it
  // that the event has not reached yet
  #hostSubscriptions: StageRendererHostUnsubscribe[] = [];

  /** Told of every join of a host and every leave, see `StageRendererInternals.watchHost()`. */
  watcher?: (host: IStageRendererHost | undefined) => void;

  /** Asked by `add()` of a parent before the renderer moves; see `StageRendererInternals.guardParent()`. */
  parentGuard?: (parent: StageRenderer) => void;

  constructor(owner: StageRenderer) {
    this.#owner = owner;
  }

  /** The host or the `StageRenderer` that holds the renderer, `undefined` for none. */
  get holder(): StageRendererParentType | undefined {
    return this.#holder;
  }

  /**
   * Makes `host` the holder, subscribes to its resize, frame and restart, and sends `OnAddToParent`
   * once the host holds the renderer. A host that refuses a subscription holds nothing of it and is
   * no holder; a listener of the size the host handed in that disposes the renderer or gives it
   * another holder ends the join before `OnAddToParent`. What the host, a stage that refuses the
   * size or a listener throws goes into `errors`.
   */
  joinHost(host: IStageRendererHost, errors: unknown[]): void {
    this.#holder = host;
    if (!this.#addToHost(host, errors)) {
      // a host that refused a subscription does not hold this renderer
      this.#holder = undefined;
      return;
    }
    // a listener of the size the host handed in can have disposed the renderer or given it another
    // holder: the join ends there, and OnAddToParent is that holder's to send
    if (this.#holder === host) this.watcher?.(host);
    if (!this.#owner.isDisposed && this.#holder === host) this.announceJoin(errors);
  }

  /** Makes `parent` the holder: a parent renderer drives its child from its own frame, and nothing is subscribed. */
  joinRenderer(parent: StageRenderer): void {
    this.#holder = parent;
  }

  /**
   * Sends `OnAddToParent` from the renderer once it has joined its holder — a parent renderer or a
   * host; what a listener throws goes into `errors`.
   */
  announceJoin(errors: unknown[]): void {
    try {
      emitStrict(this.#owner, OnAddToParent);
    } catch (error) {
      errors.push(error);
    }
  }

  /**
   * Lets go of the holder: gives up every subscription at a host, tells the watcher, sends
   * `OnRemoveFromParent` and has a parent renderer let go through its `remove()`. What an
   * unsubscribe, a listener or that `remove()` throws goes into `errors`. Answers whether the
   * renderer is free to join a holder now — neither disposed nor given another holder by a listener
   * of the move out; with no holder to leave, whether it is not disposed.
   */
  leave(errors: unknown[]): boolean {
    const holder = this.#holder;
    if (holder != null) {
      // cleared before the event goes out and before the parent hears about it: a remove() coming
      // back in from the other side finds nothing left to detach, and so the recursion between the
      // two halves — this one and the `remove()` of a renderer that held this one — stops after one
      // pass
      this.#holder = undefined;

      // the host lets go before anyone hears of the move, so a listener that disposes this
      // renderer or gives it another holder finds it off the old host already
      this.#unsubscribeFromHost(errors);
      this.watcher?.(undefined);

      // every listener hears it, even behind one that throws. The error goes to the caller
      // once its call has run to its end
      try {
        emitStrict(this.#owner, OnRemoveFromParent);
      } catch (error) {
        errors.push(error);
      }

      // a holder that has let go already — its remove() is what brought the renderer here, or a
      // listener of that remove() has the renderer join again — is not asked a second time: a remove()
      // that reaches a holder is always one that has something to take out, or one of the caller
      if (StageRendererDrawInternals.isStageRenderer(holder) && holder.hasStage(this.#owner)) {
        try {
          holder.remove(this.#owner);
        } catch (error) {
          errors.push(error);
        }
      }
    }
    return !this.#owner.isDisposed && this.#holder === undefined;
  }

  // gives up every subscription booked at the host. Each handle is asked on its own,
  // and what one throws waits for the caller like the error of a listener
  #unsubscribeFromHost(errors: unknown[]): void {
    const hostSubscriptions = this.#hostSubscriptions;
    this.#hostSubscriptions = [];
    for (const unsubscribe of hostSubscriptions) {
      try {
        unsubscribe();
      } catch (error) {
        errors.push(error);
      }
    }
  }

  // each handle is booked as soon as the host hands it out. A host that throws on
  // any of its subscriptions gets back what it handed out and holds nothing of this
  // renderer; its error waits for the caller, and so does the error of a stage that refuses
  // the size the host handed in while it subscribed. Answers whether the host took them all
  #addToHost(host: IStageRendererHost, errors: unknown[]): boolean {
    // plain locals, no object: nothing is allocated per resize of the host
    let joining = true;
    let replayed = false;
    let replayedWidth = 0;
    let replayedHeight = 0;
    let replayedPixelRatio = 1;
    try {
      // a host that hands its last size to a new subscriber — a Display retains its resize event —
      // hands it in during onResize(), and eventize catches what a listener throws there. Held
      // until every subscription is booked, the size reaches resize() outside of the subscription:
      // a stage that refuses it reaches the caller, and a listener of this resize that disposes the
      // renderer or attaches it elsewhere finds every subscription booked
      this.#hostSubscriptions.push(
        host.onResize(({width, height, pixelRatio}) => {
          if (joining) {
            replayed = true;
            replayedWidth = width;
            replayedHeight = height;
            replayedPixelRatio = pixelRatio;
            return;
          }
          this.#owner.resize(width, height, pixelRatio);
        }),
      );
      this.#hostSubscriptions.push(
        host.onRenderFrame((frame) => {
          StageRendererInternals.frameFromHost(this.#owner, frame);
        }),
      );
      if (host.onRestart) {
        this.#hostSubscriptions.push(
          host.onRestart(() => {
            StageRendererInternals.restartFromHost(this.#owner);
          }),
        );
      }
    } catch (error) {
      // the size a host handed in goes with the handles: the renderer holds nothing of that host
      errors.push(error);
      this.#unsubscribeFromHost(errors);
      return false;
    } finally {
      joining = false;
    }
    if (replayed) {
      try {
        this.#owner.resize(replayedWidth, replayedHeight, replayedPixelRatio);
      } catch (error) {
        errors.push(error);
      }
    }
    return true;
  }
}
