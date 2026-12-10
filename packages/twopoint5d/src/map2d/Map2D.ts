import {Group} from 'three/webgpu';
import {assertFinite} from '../utils/assertFinite.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {Map2DTileStreamer} from './Map2DTileStreamer.js';
import type {IMap2DTileRenderer, IMap2DVisibilitor} from './types.js';

/**
 * A tile map in the scene graph: a `Group` the nodes of its tile renderers hang under, which lays
 * out the tiles of the current view in them on every {@link update}. The grid, the view center and
 * the visibilitor are held by the tile streamer underneath, and this class passes them through.
 * Moved onto another {@link tileStreamer}, the map takes the view center along, and the visibilitor
 * when it has one; the grid stays with the streamer that carries it. The tile renderers, the
 * visibilitor and a streamer handed to the constructor stay the caller's — see {@link dispose}.
 */
export class Map2D extends Group {
  #renderers: Set<IMap2DTileRenderer> = new Set();
  #tileStreamer: Map2DTileStreamer;

  /**
   * The tile streamer that lays out the tiles of this map.
   *
   * Assigning another one moves the map onto it. Every tile renderer of the map comes off the
   * streamer that leaves — empty, its tiles given back — and goes to the one taking over, and so
   * does the view center. The visibilitor goes with the map as well and serves one streamer at a
   * time: when the map has one, the streamer that leaves gives it up and the one taking over holds
   * it, in place of any visibilitor it brought along; when the map has none, the streamer taking
   * over keeps its own. The tile grid stays with the streamer that carries it, and the next
   * {@link update} lays out the whole tile set in that grid.
   *
   * When the `clearTiles()` of a renderer throws as it comes off the streamer that leaves, the map
   * stays on that streamer with every renderer on it — those taken off before the throw go back
   * onto it empty, and the next {@link update} lays out the whole tile set in them again — and the
   * error goes on unchanged. Assigning the streamer again takes the move up.
   */
  get tileStreamer(): Map2DTileStreamer {
    return this.#tileStreamer;
  }

  set tileStreamer(streamer: Map2DTileStreamer) {
    if (this.#tileStreamer === streamer) return;

    const previous = this.#tileStreamer;

    // every renderer comes off the streamer that leaves before anything else moves. When the
    // clearTiles() of one throws, the renderers taken off before it go back onto that streamer and
    // the error goes on: the map stays where it was, every renderer on exactly one streamer, and the
    // next assignment takes the move up. The renderer that threw is still on the streamer, as
    // Map2DTileStreamer#removeTileRenderer() leaves it
    const takenOff: IMap2DTileRenderer[] = [];
    try {
      for (const renderer of this.#renderers) {
        // map.tileStreamer.removeTileRenderer() takes a renderer off the streamer without taking it
        // out of the map: one the streamer no longer holds is not put back onto it
        if (!previous.renderers.has(renderer)) continue;
        previous.removeTileRenderer(renderer);
        takenOff.push(renderer);
      }
    } catch (error) {
      for (const renderer of takenOff) previous.addTileRenderer(renderer);
      throw error;
    }

    this.#tileStreamer = streamer;

    // the view center belongs to the map: whoever set it through Map2D reads it back through
    // Map2D, whichever streamer carries it underneath
    streamer.centerX = previous.centerX;
    streamer.centerY = previous.centerY;

    // the visibilitor goes with the map as the view center does, and it serves one streamer at a
    // time: the streamer that leaves gives it up. A streamer taking over from one that had none
    // keeps the visibilitor it brings along
    const visibilitor = previous.visibilitor;
    if (visibilitor) {
      previous.visibilitor = undefined;
      streamer.visibilitor = visibilitor;
    }

    for (const renderer of this.#renderers) {
      streamer.addTileRenderer(renderer);
    }

    // the renderers came off the streamer that left empty. The visibilitor handed on last answered
    // for the tile list of that streamer, and the list of the streamer taking over is no ground for
    // its answer: clearing has the next update() hand it an empty one and lay out the whole set in
    // the grid of the streamer taking over
    streamer.clearTiles();
  }

  /**
   * The visibilitor of the tile streamer underneath. Assigning one hands it to the streamer,
   * which has the tiles built again when it replaces another one. `undefined` takes the
   * visibilitor away, and the next {@link update} empties every tile renderer.
   */
  get visibilitor(): IMap2DVisibilitor | undefined {
    return this.#tileStreamer.visibilitor;
  }

  set visibilitor(v: IMap2DVisibilitor | undefined) {
    this.#tileStreamer.visibilitor = v;
  }

  /**
   * The view center on the map plane, handed to the visibilitor on every {@link update}. What it
   * does is the visibilitor's to say:
   *
   * - `CameraBasedVisibility` with `lookAtCenter = false` (the default): the view center **shifts
   *   the map under the camera** — the camera sees the map point that lies `(centerX, centerY)`
   *   away from where it looks on the plane. The camera's own position already drives visibility,
   *   so for a map fixed in the world under a moving camera, leave both at `0`: feeding the camera
   *   position in here scrolls the ground with the camera, on top of the camera's own motion. Use
   *   it as a scroll or pan offset under a fixed camera.
   * - `CameraBasedVisibility` with `lookAtCenter = true`: the map point that appears where the
   *   camera looks — the tiles are laid out around `(centerX, centerY)` wherever the camera points.
   * - `RectangularVisibilityArea`: the map point the visible rectangle is laid out around — its
   *   center. The rectangle appears at the origin of the map node, so `(centerX, centerY)` is the
   *   map point shown there.
   *
   * Takes a finite number; anything else throws a `RangeError` and leaves the view center as it
   * was.
   */
  get centerX(): number {
    return this.#tileStreamer.centerX;
  }

  // The six setters of the grid and the view center check here as well as in the streamer, so the
  // message names the class the caller holds in its hands.
  set centerX(x: number) {
    assertFinite(x, 'Map2D', 'centerX');
    this.#tileStreamer.centerX = x;
  }

  /**
   * The view center on the map plane, along the same axis as the rows of the tile grid. See
   * {@link centerX} for what the value means under each visibilitor — it always describes one
   * point `(centerX, centerY)` together with it. Takes a finite number; anything else throws a
   * `RangeError` and leaves the view center as it was.
   */
  get centerY(): number {
    return this.#tileStreamer.centerY;
  }

  set centerY(y: number) {
    assertFinite(y, 'Map2D', 'centerY');
    this.#tileStreamer.centerY = y;
  }

  /**
   * The width of a cell of the grid, in the units of the map: a finite number above 0, or a
   * `RangeError` is thrown and the grid stays as it was. Another value has the tiles built again.
   */
  get tileWidth(): number {
    return this.#tileStreamer.tileWidth;
  }

  set tileWidth(width: number) {
    assertPositiveFinite(width, 'Map2D', 'tileWidth');
    this.#tileStreamer.tileWidth = width;
  }

  /**
   * The height of a cell of the grid, in the units of the map: a finite number above 0, or a
   * `RangeError` is thrown and the grid stays as it was. Another value has the tiles built again.
   */
  get tileHeight(): number {
    return this.#tileStreamer.tileHeight;
  }

  set tileHeight(height: number) {
    assertPositiveFinite(height, 'Map2D', 'tileHeight');
    this.#tileStreamer.tileHeight = height;
  }

  /**
   * Where the tile grid starts on the x axis in map-plane coordinates, before the visibilitor's
   * translation and the map node's world transform. A tile `(c, r)` covers
   * `[c · tileWidth + xOffset, (c + 1) · tileWidth + xOffset)` on X. The tile quad starts at that
   * corner — it is **not** centered on its coordinates — so a tile at `(0, 0)` spans
   * `[xOffset, xOffset + tileWidth)`, and the `xOffset` that centers the grid on the map-plane
   * origin is `-tileWidth / 2`. Defaults to `0`, and changing it has the tiles built again. A
   * finite number; writing anything else throws a `RangeError` and leaves the offset as it was.
   */
  get xOffset(): number {
    return this.#tileStreamer.xOffset;
  }

  set xOffset(offset: number) {
    assertFinite(offset, 'Map2D', 'xOffset');
    this.#tileStreamer.xOffset = offset;
  }

  /**
   * Where the tile grid starts on the axis of the rows in map-plane coordinates, before the
   * visibilitor's translation and the map node's world transform. A tile `(c, r)` covers
   * `[r · tileHeight + yOffset, (r + 1) · tileHeight + yOffset)` there — corner-anchored like
   * {@link xOffset}, not centered. Defaults to `0`, and changing it has the tiles built again. A
   * finite number; writing anything else throws a `RangeError` and leaves the offset as it was.
   */
  get yOffset(): number {
    return this.#tileStreamer.yOffset;
  }

  set yOffset(offset: number) {
    assertFinite(offset, 'Map2D', 'yOffset');
    this.#tileStreamer.yOffset = offset;
  }

  /**
   * A map over `tileStreamer`, or over a streamer of its own on a grid of 1 × 1 from `(0, 0)`. The
   * map takes the streamer as it is — its grid, its view center and its visibilitor —, and places
   * no tile renderer under itself until {@link addTileRenderer}.
   */
  constructor(tileStreamer: Map2DTileStreamer = new Map2DTileStreamer()) {
    super();
    this.#tileStreamer = tileStreamer;
  }

  /**
   * Puts a tile renderer on this map: its node goes under the map, and the tile streamer lays out
   * the tiles in it from the next {@link update} on. The renderer stays the caller's. A renderer the
   * map holds already is left as it is.
   */
  addTileRenderer(renderer: IMap2DTileRenderer): void {
    if (!this.#renderers.has(renderer)) {
      this.#renderers.add(renderer);
      this.#tileStreamer.addTileRenderer(renderer);
      this.add(renderer.node);
    }
  }

  /**
   * Takes a tile renderer off this map: its node leaves the map, and the tile streamer has it give
   * back the tiles laid out in it. The renderer comes off empty and is not disposed — it belongs
   * to the caller, and it can be added again. When its `clearTiles()` throws, the renderer stays on
   * the map — node, streamer and all — and the error goes on; a second call takes it off.
   */
  removeTileRenderer(renderer: IMap2DTileRenderer): void {
    if (this.#renderers.has(renderer)) {
      // the streamer first: when the clearTiles() of the renderer throws, the map stays as it was,
      // and the renderer does not go on taking tiles nobody sees
      this.#tileStreamer.removeTileRenderer(renderer);
      this.remove(renderer.node);
      this.#renderers.delete(renderer);
    }
  }

  /**
   * Lays out the tiles of the current view in every tile renderer, through the tile streamer;
   * call it once per frame, after the center or the camera moved. What the visibilitor throws in
   * `computeVisibleTiles()` comes out of this call unchanged — `RectangularVisibilityArea` throws a
   * `RangeError` over `maxVisibleTiles` unless its `atLimit` is `'cap'` —, and so does what a
   * renderer or its factory throws, after which the next call lays out the whole set again.
   */
  update(): void {
    // this node's `matrixWorld` is left to the streamer, which brings it in order with
    // `updateWorldMatrix(true, false)` — walking the parent chain up first — on every update in
    // which it has a visibilitor and a tile renderer to lay out tiles for. An update that is missing
    // either of the two touches no matrix at all, and nothing here needs one: the renderer nodes
    // are placed in `beginUpdatingTiles()`, which that update does not reach either, and the
    // three.js renderer brings the scene graph up to date before it draws.
    this.#tileStreamer.update(this);
  }

  /**
   * Has every tile renderer give back its tiles on the next {@link update}, which then lays out the
   * whole set again — for data that changed under the tiles the renderers hold. Nothing is cleared
   * before that update.
   */
  clearTiles(): void {
    this.#tileStreamer.clearTiles();
  }

  /**
   * Takes every tile renderer off this map and leaves the scene graph. Every renderer goes as
   * {@link removeTileRenderer} leaves it — empty, its tiles given back to its factory, not disposed.
   *
   * Releases nothing: the tile renderers, the visibilitor and a `Map2DTileStreamer` handed to
   * the constructor all belong to the caller, and whoever wants a renderer disposed disposes it.
   * Every member answers afterwards as it did before — `tileStreamer` included — because nothing
   * was given up. When the `clearTiles()` of a renderer throws, the error goes on, and that
   * renderer and those not reached yet stay on the map; a second call takes off what is left.
   * Every call that gets through fires three's `dispose` event, as `Object3D.dispose()` does;
   * beyond that a second call does nothing.
   */
  override dispose(): void {
    // this map is a scene-graph node itself: it goes before it lets its renderers go,
    // so nothing reaches a half-emptied group in the next frame
    this.removeFromParent();

    for (const renderer of this.#renderers) {
      this.removeTileRenderer(renderer);
    }

    super.dispose();
  }
}
