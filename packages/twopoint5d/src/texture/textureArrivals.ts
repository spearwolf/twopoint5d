// An internal broadcast: the library's own texture loads (`TextureResource`, `TextureFactory`)
// announce that a texture has arrived, and a `StageDirector` that draws on demand listens, so the
// next frame draws it. Not exported from any `public-api.ts`.

const listeners = new Set<() => void>();

/** Tells every listener that a texture of the library has arrived. A listener that throws is reported to `console.error` and the others still hear it. */
export function announceTextureArrival(): void {
  // a Set iterates live: a listener that unsubscribes during the broadcast is skipped if it has
  // not run yet, and the others are not shifted
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      // biome-ignore lint/suspicious/noConsole: a listener error must not reach the loader, and the library has no logger to hand it to
      console.error('textureArrivals: a listener threw while a texture arrived', error);
    }
  }
}

/** Subscribes `listener` to the arrivals of textures; the returned function unsubscribes it. */
export function onTextureArrival(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** How many listeners hear the arrivals; for the specs, which hold a director to its subscription. */
export function textureArrivalListenerCount(): number {
  return listeners.size;
}
