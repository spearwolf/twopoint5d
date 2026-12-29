# Display: resolution and frame rate

What a frame costs the GPU is, above all, its pixels: every pass of a frame — the scene, the
shadows, every step of a bloom, the copy onto the canvas — shades each pixel of a render target
that follows the size of the drawing buffer. The `Display` decides how many there are. The same
phone screen can cost 2.6 million pixels a pass or a tenth of a million, depending on four or five
settings:

![One phone screen of 412 × 915 CSS pixels at a devicePixelRatio of 2.625, drawn four ways: at every
device pixel (2.6 M pixels a pass), with the defaults (1.5 M), with adaptive resolution at a scale
of 0.75 (0.85 M) and as pixel art at a zoom of 2 (0.1
M)](images/display/display-setups-on-a-phone.svg)

This guide starts from what you want to draw — pixel art, a display that holds its frame rate, or
a display as sharp as the screen allows — and gives each a recipe to copy. A cheat sheet of every
setting follows, then the reference: how each setting works and how they play together.

- [Which setup?](#which-setup)
- [Pixel art](#pixel-art)
- [A fast display: adaptive resolution](#a-fast-display-adaptive-resolution)
- [A premium display: every device pixel](#a-premium-display-every-device-pixel)
- [Fullscreen](#fullscreen)
- [Drawing on demand](#drawing-on-demand)
- [Cheat sheet](#cheat-sheet)
- [Reference](#reference)

## Which setup?

![A decision tree: pixel art that lives entirely on the grid of the art takes a display pixelZoom;
pixel art beside smooth layers takes pixelSnap on the projection; smooth images and 3D take
adaptiveResolution where the detail may give way, and maxPixelRatio 0 where the frame rate
may](images/display/display-choose-a-setup.svg)

| you want | the one setting | what you get |
| --- | --- | --- |
| pixel art, as cheap as it gets | `display.pixelZoom` | a drawing buffer at the resolution of the art, scaled up `pixelated` by the browser |
| pixel art beside smooth content | `pixelSnap: true` in the fit of the projection | pixel art at whole pixels of a full-resolution buffer |
| a steady frame rate | `adaptiveResolution: true` | a controller that lowers the resolution when frames get expensive, and raises it again |
| the sharpest image | `maxPixelRatio: 0` | one pixel of the buffer per device pixel |

There is no preset object to pass: each setup is a handful of settings, and the recipes below are
the presets. The recipes that set up a stage are complete programs — a `Display`, a `Stage2D` and
a `StageRenderer` that draws the stage into the display, as in [stages](stages.md); the others
build the `Display` alone, since their settings concern the display and nothing else.

## Pixel art

### Pixel art in three settings

```ts check
import {Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

// <canvas resize-to="window"></canvas>: the canvas fills the window
const display = new Display(document.querySelector('canvas')!);

// every pixel of the art 3 CSS pixels large
display.pixelZoom = 3;

// one unit of the stage is one pixel of the art, with the edges of the view on whole units
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));
new StageRenderer(display).add(stage);

await display.start();

export {display, stage};
```

Three settings do the work:

- **`display.pixelZoom`** puts the art into the drawing buffer at its own resolution — one pixel of
  the buffer is one pixel of the art — and the browser scales the canvas up, `pixelated`. It is
  the cheapest setup there is: a phone of 1080 × 2400 device pixels with the art drawn 5 device
  pixels large shades 216 × 480 pixels a frame, and every pass after the scene works on that small
  image too.
- **`{pixelZoom: 1}`** on the projection makes one unit of the stage one pixel of the buffer, so
  the positions and the sizes of sprites count pixels of the art.
- **`pixelSnap: true`** puts the edges of the view on whole units. Without it, a buffer of an odd
  width centres the view on half a pixel, and every texel sits half a pixel off the grid.

Textures of pixel art want `nearest` filtering, which is what a `TextureFactory` applies when it is
told nothing else — see [textures](textures.md).

### How large: picking the zoom

`pixelZoom` counts CSS pixels per pixel of the art, and the display rounds it **down to whole
device pixels**: a zoom of 2 is 4 device pixels at a ratio of 2 and 5 at a ratio of 2.625, where
5.25 would draw the pixels 5 and 6 device pixels wide by turns. `devicePixelZoom` reads what the
rounding made of it.

![A strip of 26 device pixels at a devicePixelRatio of 2.625: at 5.25 device pixels per pixel of
the art the widths come out 5, 5, 5, 6, 5; rounded down to 5, every pixel is 5 device pixels wide
and the strip ends one device pixel short](images/display/display-pixel-zoom-rounding.svg)

Rounded down, a pixel is never larger than asked for. So a zoom worked out from the size of the
screen and the view you need is the largest whole zoom at which at least that view fits, whatever
the ratio of the screen:

| you want | write | on a 1920 × 1080 window at a ratio of 1 |
| --- | --- | --- |
| every pixel of the art the same size, the view grows with the window | `display.pixelZoom = 3` | 640 × 360 pixels of the art |
| at least 400 × 240 pixels of the art, as large as fits | `display.pixelZoom = Math.min(innerWidth / 400, innerHeight / 240)` | zoom 4.5 → 4: 480 × 270 |
| at least 180 lines, any width | `display.pixelZoom = innerHeight / 180` | zoom 6: 320 × 180 |

The zoom that follows the window is set again with every resize:

```ts check
import {Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

// <canvas resize-to="window">: the window is the size source, and the zoom is worked out from it
const display = new Display(document.querySelector<HTMLCanvasElement>('canvas[resize-to="window"]')!);

// as large as fits at least 400 × 240 pixels of the art on the screen
const fit = () => {
  display.pixelZoom = Math.min(window.innerWidth / 400, window.innerHeight / 240);
};
fit();
// a new zoom takes effect with the next measurement, which emits the resize again
display.onResize(fit);

const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));
new StageRenderer(display).add(stage);

// how much of the art the screen shows: display.width × display.height pixels of the art
display.onResize(({width, height}) => console.log(`${width} × ${height}`));

await display.start();

export {display, stage};
```

What follows from the zoom:

- `width` and `height` count pixels of the buffer — of the art —, as many whole ones as fit into
  the size source. The canvas takes just their size, up to one pixel of the art short of the size
  source on its right and bottom edge: stretched to the full size, the pixels would be uneven
  again. Give the page behind the canvas the clear colour of the stage, and the strip goes unseen.
  A canvas that is its own size source keeps the size it had without the zoom as that source,
  through every change of the zoom.
- `pixelRatio` is `1`; `maxPixelRatio`, `resolutionScale` and `adaptiveResolution` do not apply.
  `maxPixels` raises the zoom instead, to the smallest whole zoom at which the buffer stays within
  the budget.
- A pixel of the art is `devicePixelZoom / devicePixelRatio` CSS pixels large. A pointer position
  divides by that, not by `pixelZoom`:

  ```ts check
  import {Display} from '@spearwolf/twopoint5d';

  const canvas = document.querySelector('canvas')!;
  const display = new Display(canvas);
  display.pixelZoom = 2;

  canvas.addEventListener('pointermove', (event) => {
    const x = (event.offsetX * display.devicePixelRatio) / display.devicePixelZoom;
    const y = (event.offsetY * display.devicePixelRatio) / display.devicePixelZoom;
  });

  export {display};
  ```

- `styleImageRendering` pins `image-rendering` to `'pixelated'` or `'auto'`; without it the
  display writes `pixelated` while the zoom is above `0`.
- A `pixelZoom` that is not a positive finite number — `NaN`, `Infinity`, a negative one — counts
  as `0`.

### Pixel art through a projection: `pixelSnap`

A display zoom draws everything at the resolution of the art: a turned sprite turns in pixels of
the art, a text of a smooth font comes out as blocky as the sprites, a scroll moves in whole
pixels of the art. Where that is too coarse, the art goes into a drawing buffer at the full pixel
ratio, and the projection zooms it. That costs as many pixels as any smooth scene, and it stays
crisp only where every pixel of the art covers the same whole number of pixels of the buffer, and
where the edges of its texels fall on the edges of those pixels. `pixelSnap: true` beside the fit
of an `OrthographicProjection` or a `ParallaxProjection` takes care of both:

![Three strips of pixels of the drawing buffer. A zoom of 2.5 buffer pixels samples texels 2 and
3 pixels wide by turns; pixelSnap rounds it to 2. A view 7 units wide centred on the camera puts
texel edges through every third pixel centre at a zoom of 3; pixelSnap moves the left edge to −3
and the texel edges onto the pixel edges](images/display/display-pixel-snap.svg)

- **The zoom counts pixels of the buffer.** A `StageRenderer` hands the `pixelRatio` of its display
  on to its stages with their size, and the projection rounds the zoom times that ratio to a whole
  number — down for `pixelZoom` and `contain`, so at least the asked-for view stays visible; up for
  `cover`, so the view still covers the canvas; never below 1. The zoom in CSS pixels is then in
  general no whole number: 3 pixels of the buffer at a ratio of 1.25 are 2.4 CSS pixels.
- **The edges of the frustum lie on whole units.** The left and the bottom edge of the view sit at
  `-Math.floor(width / 2)` and `-Math.floor(height / 2)` units from the point the camera looks at,
  so the middle of the view lies up to a unit right of and above that point.
  `getViewRect()` reports that shift in `offsetX` and `offsetY` — `0` without `pixelSnap`.

```ts check
import {Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);

// the largest whole zoom at which at least 480 × 288 pixels of the art fit
const projection = new OrthographicProjection('xy|bottom-left', {
  fit: 'contain',
  width: 480,
  height: 288,
  pixelSnap: true,
});
const stage = new Stage2D(projection);
new StageRenderer(display).add(stage);

// a pointer position in units of the view, measured from the point the camera looks at
canvas.addEventListener('pointermove', (event) => {
  const view = projection.getViewRect();
  const x = (event.offsetX - canvas.clientWidth / 2) / view.pixelRatioX + view.offsetX;
  const y = (canvas.clientHeight / 2 - event.offsetY) / view.pixelRatioY + view.offsetY;
});

export {display, stage};
```

`contain` shows at least the view it names, and more where the screen has another shape; `cover`
with a `height` alone — `{fit: 'cover', height: 180, pixelSnap: true}` — fills the canvas with at
most 180 lines of the art. The platformer of the lookbook adds `maxPixelZoom: 1`: its art is fine enough
for one CSS pixel per pixel, and a taller window shows more of the sky.

What follows from it:

- Sprites and the camera keep the texels whole as long as they sit on whole units — the strict
  look of a retro game — or on multiples of `1 / zoom` units, one pixel of the buffer.
- A `ParallaxProjection` shifts the window of its camera with `setViewOffset()` and leaves the
  camera, its field of view and `getParallaxFactor()` as they are. Only the projection plane is
  pixel-exact: a layer in front of or behind it is drawn `getScaleFactor()` times as large. Under
  `pixelSnap` the projection owns the view offset of the cameras it places; without it, it clears
  only an offset it wrote itself.
- Under a display `pixelZoom` the buffer already holds the art, the ratio is `1`, and `pixelSnap`
  makes every unit a whole number of pixels of the buffer on top of it — the cheapest pixel-exact
  setup, the one of [pixel art in three settings](#pixel-art-in-three-settings).
- The buffer has to reach the screen one to one for the pixels to stay even there. A
  `maxPixelRatio` below the `devicePixelRatio` scales the buffer up — a ratio of 2 on a screen of
  3 by 1.5 —, and so does a `resolutionScale` below `1`. A display for `pixelSnap` on a screen
  above a ratio of 2 takes `maxPixelRatio: 0`.
- `adaptiveResolution` does not go together with `pixelSnap`: every step of the scale changes the
  pixel ratio, the whole zoom follows it, and the visible part of the world grows or shrinks
  mid-game. Pixel art that has to save pixels takes a display `pixelZoom`, under which the
  controller holds still.
- A stage driven without a `StageRenderer` gets the ratio as the third argument of
  `stage.resize(width, height, pixelRatio)`, a projection of its own as that of
  `updateViewRect(width, height, pixelRatio)`; without it, the ratio is `1`.
- `minPixelZoom` and `maxPixelZoom` hold the zoom before it is rounded, so the rounded zoom can
  lie beyond one of them by less than one pixel of the buffer.

The zoom of a projection **without** `pixelSnap` — `OrthographicProjection` with `{pixelZoom: 2}`
on a display without a zoom — draws the art as large, but its texels come out uneven wherever the
pixel ratio is no whole number, and it shades four times the pixels of a display zoom of 2, at the
same look.

### A display zoom or `pixelSnap`?

| | display `pixelZoom` | `pixelSnap` on the projection |
| --- | --- | --- |
| drawing buffer | the resolution of the art | the full pixel ratio |
| cost | the lowest of all setups | that of a smooth scene |
| a turned or scaled sprite | turns in pixels of the art | turns in pixels of the screen |
| text of a smooth font, gradients, 3D | blocky, at the resolution of the art | sharp |
| the smallest step of a scroll | one pixel of the art | one pixel of the buffer |
| `adaptiveResolution` | holds still | does not go together with it |
| `maxPixelRatio` | does not apply | `0`, so the buffer reaches the screen one to one |

### Pixel-art presets

| preset | display | projection | shows |
| --- | --- | --- | --- |
| retro, fixed zoom | `pixelZoom = 3` | `{pixelZoom: 1, pixelSnap: true}` | more of the world on a larger window |
| at least a view | `pixelZoom = Math.min(innerWidth / 400, innerHeight / 240)`, again on every resize | `{pixelZoom: 1, pixelSnap: true}` | at least 400 × 240, as large as fits |
| fixed number of lines | `pixelZoom = innerHeight / 180`, again on every resize | `{pixelZoom: 1, pixelSnap: true}` | at least 180 lines |
| full resolution, at least a view | `{maxPixelRatio: 0}` | `{fit: 'contain', width: 480, height: 288, pixelSnap: true}` | at least 480 × 288 |
| full resolution, the screen covered | `{maxPixelRatio: 0}` | `{fit: 'cover', height: 180, pixelSnap: true}` | at most 180 lines |

### Where the art comes from

Everything the library reads for sprites, tiles and text works with pixel art; the guides of each
show how.

| source | read by | guide |
| --- | --- | --- |
| a plain image — PNG, WebP, any format the browser decodes | `TextureFactory`, `TextureStore`, `nearest` unless told otherwise | [textures](textures.md) |
| Aseprite "Export Sprite Sheet", json "Hash" or "Array", tags become animations | `AsepriteJson.parse()`, the `'aseprite'` adapter of a `TextureStore` | [sprites: Aseprite sheets](sprites.md#aseprite-sheets) |
| TexturePacker and free-tex-packer, json "Hash" or "Array" | `TexturePackerJson`, the `'texturepacker'` adapter | [sprites: frames out of an atlas](sprites.md#frames-out-of-an-atlas) |
| a tile set cut out of a plain image | `TileSet` | [tile maps](map2d.md) |
| a set of frames picked by number — tiles, digits, poses | `FrameTable`, `tableFrame()` | [sprites: frames out of a table](sprites.md#frames-out-of-a-table-tableframe) |
| a bitmap font, AngelCode BMFont as text, XML or json | `BitmapFont.parse()` | [text](text.md#bitmap-fonts) |
| images drawn or packed at run time | `DynamicAtlas` | [sprites: atlases built at run time](sprites.md#atlases-built-at-run-time-dynamicatlas) |

### What keeps pixel art crisp

- A whole number of pixels per pixel of the art: a display `pixelZoom` rounds to whole device
  pixels by itself, a projection zoom needs `pixelSnap`.
- Sprites and the camera on whole units, or on multiples of `1 / zoom` units under `pixelSnap`.
- `nearest` filtering for every texture of the art.
- `antialias` off, which it is by default: it smooths edges of geometry and does nothing for pixel
  art but cost.
- Under `pixelSnap`, a buffer that reaches the screen one to one: no `maxPixelRatio` below the
  `devicePixelRatio`, no `resolutionScale` below `1`, no `adaptiveResolution`.

## A fast display: adaptive resolution

### A steady frame rate in one option

```ts check
import {Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!, {adaptiveResolution: true});

const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 800, height: 600}));
new StageRenderer(display).add(stage);

await display.start();

export {display, stage};
```

`adaptiveResolution: true` builds a controller that holds **60 frames per second** — or the
`maxFps` of the display where that is lower — by `resolutionScale`, a factor on the pixel ratio:
down a step of an eighth where a frame costs more than the target allows, up a step where there is
room for the pixels of it, between `0.5` and `1`. Stages, cameras and layout notice nothing but a
smaller drawing buffer, which the browser scales up smoothly: the image gets softer, the frame rate
holds.

![A schematic of the controller under gpu-time: a scene of 42 ms a frame takes the scale from 1 to
0.75 and on to 0.5 in two windows, the frames drop below the budget of 13.3 ms; when the scene gets
lighter, the scale goes up a step after three windows with room, and holds at 0.75 where 0.875
would not fit](images/display/display-adaptive-resolution.svg)

### The settings, simply

| setting | turn it when | for example |
| --- | --- | --- |
| `targetFps` | 60 is too much to ask — a heavy scene, a phone that is to last | `{adaptiveResolution: {targetFps: 30}}` |
| `minScale` | the image may get softer still — or must not, because there is text to read | `0.25` lets it go down to a sixteenth of the pixels; `0.75` keeps more than half |
| `maxScale` | there is room left: above `1` the controller supersamples while frames are cheap | `{maxScale: 1.5}`, bounded by `maxPixels` |
| `maxFps` | the frame rate itself is to be capped — the target follows it | `{maxFps: 30, adaptiveResolution: true}` holds 30 |
| `maxPixelRatio` | the scale is to start from a cheaper ratio — the default bound is `2` | `{maxPixelRatio: 1.5}` |
| `maxPixels` | a hard ceiling of pixels, whatever the screen: a 4K monitor costs no more than a laptop | `{maxPixels: 2_000_000}` |
| `pauseOutsideViewport` | a canvas that scrolls out of view is to draw nothing at all | `{pauseOutsideViewport: true}` |

`antialias` stays off: under a `RenderPipeline` it renders four samples per pixel before the bloom
even starts, the most expensive way there is to smooth an edge.

### Watching it work

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!, {adaptiveResolution: true});

const adaptive = display.adaptiveResolution!;
adaptive.method; //   'gpu-time' or 'frame-pacing'; undefined before the first frame, after dispose()
adaptive.scale; //    the resolutionScale it has set
adaptive.gpuTime; //  the median GPU time of the frames it judged last, in ms
adaptive.enabled = false; // hold it still, and give back the scale the display had before it

// every step it takes is a resize of the display
display.onResize(({pixelRatio}) => console.log(`drawing at ${pixelRatio} device pixels per CSS pixel`));

export {display};
```

The swaying grass of the lookbook shows the drawing buffer, the scale, the method and the GPU time
in its `output` folder.

### Fast presets

| preset | options |
| --- | --- |
| hold 60, the defaults | `{adaptiveResolution: true}` |
| battery saver | `{maxFps: 30, adaptiveResolution: true}` |
| heavy scene, large screens | `{maxPixels: 3_000_000, adaptiveResolution: {minScale: 0.25}}` |
| text that must stay readable | `{adaptiveResolution: {minScale: 0.75}}` |
| a quality menu instead of a controller | `display.resolutionScale = 0.5`, `0.75` or `1` by hand |

## A premium display: every device pixel

### Every device pixel in one option

```ts check
import {Display} from '@spearwolf/twopoint5d';

// one pixel of the buffer per device pixel; four samples per pixel for the edges of geometry
const display = new Display(document.querySelector('canvas')!, {maxPixelRatio: 0, antialias: true});

export {display};
```

`maxPixelRatio: 0` lifts the bound of 2 device pixels per CSS pixel, and the display draws at the
full `devicePixelRatio`: one pixel of the buffer per device pixel, nothing scaled by the browser.
On a phone of a ratio of 3 that shades 2.25 times the pixels of the default.

`antialias: true` is for geometry alone: the polygons of a mesh, lines, a turned quad whose texture
is opaque up to its border. It does nothing for pixel art, nothing for sprites cut out by the alpha
test — grass, leaves — and little for sprites blended over a transparent border, which texture
filtering smooths already. It is read once, by the constructor: it is an option of the renderer.

### Sharper than the screen: supersampling

A `resolutionScale` above `1` draws beyond `maxPixelRatio`: a scale of 1.5 shades 2.25 times the
pixels, and the browser scales the canvas down. It smooths what multisampling does not reach — the
inside of textures, thin lines of a shader. `maxPixels` keeps it from running away on a large
screen, and `Display.MaxResolution` (8192) bounds each axis in any case:

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!, {maxPixelRatio: 0, maxPixels: 8_000_000});
display.resolutionScale = 1.5;

export {display};
```

A laptop of 1440 × 900 CSS pixels at a ratio of 2 asks for a ratio of 3; the budget holds it to
2.48, rounded down to 2.375 — a buffer of 3420 × 2137.

### Premium with a safety net

```ts check
import {Display} from '@spearwolf/twopoint5d';

// every device pixel, more while frames are cheap, never below three quarters of the ratio
const display = new Display(document.querySelector('canvas')!, {
  maxPixelRatio: 0,
  maxPixels: 8_000_000,
  adaptiveResolution: {minScale: 0.75, maxScale: 1.5},
});

export {display};
```

The controller starts at a scale of 1, goes up toward 1.5 where the GPU has room and down to 0.75
where it has none: a sharp image on a fast machine, a steady frame rate on a slow one.

### Premium presets

| preset | options |
| --- | --- |
| every device pixel | `{maxPixelRatio: 0}` |
| smooth geometry | `{maxPixelRatio: 0, antialias: true}` |
| supersampled stills, a product view | `{maxPixelRatio: 0, maxPixels: 8_000_000}` and `resolutionScale = 1.5` |
| premium with a safety net | `{maxPixelRatio: 0, maxPixels: 8_000_000, adaptiveResolution: {minScale: 0.75, maxScale: 1.5}}` |

## Fullscreen

### A fullscreen button

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('#game')!);
const button = document.querySelector<HTMLButtonElement>('#fullscreen')!;

// shown where a fullscreen can succeed at all
button.hidden = !display.fullscreen.isAvailable;

// synchronously in the click handler: the browser grants fullscreen only to a user gesture
button.addEventListener('click', () => {
  void display.fullscreen.toggle();
});

// Escape and the back gesture of a phone end the fullscreen as well; the event tells the button
display.onFullscreenChange(({isActive}) => {
  button.setAttribute('aria-pressed', String(isActive));
});

export {display};
```

`display.fullscreen` asks the browser for its own fullscreen, the one that hides the address bar
and, on Android, the navigation bar. `request()`, `exit()` and `toggle()` never reject: each
resolves with `isActive` afterwards, `false` where the browser refused. A refusal is told once per
page on the console — almost always a call that did not come straight from a click, a key or a
tap. Anything awaited before the call — a fetch, a timeout, the renderer — loses the gesture.
Where the browser offers no native fullscreen at all and `fallback` is not set, `request()`
resolves `false` as well, and a second warning, also once per page, says that native fullscreen is
not available here and names `fallback: 'pseudo'`. Calls made while the browser is still
answering an earlier one do not race: the last call wins. An `exit()` before the browser has
granted a `request()` ends outside the fullscreen, a `request()` while it is still being left ends
inside, `toggle()` goes by what the event last told the page, and every call of such a burst
resolves with the state it ends in.

The event `OnDisplayFullscreenChange` carries `isActive`, `mode` and `isArmed`, the `display`, and
the `element`: the element in fullscreen, or the target of the next request while not active. It
is retained: a button attached later hears the state it has to show. Every listener hears it, even
behind one that throws; a listener that throws is reported on the console and changes neither the
fullscreen nor what the three calls resolve with.

After `display.dispose()` the getter `display.fullscreen` throws. A reference to the controller
taken before the dispose stays usable: its three calls resolve `false` and do nothing, and so does
a call still open when the display is disposed; a fullscreen the browser grants after the dispose
is left again. A component that holds on to such a reference asks its `isDisposed` first, and
`isAvailable` is `false` from then on.

### Fullscreen when the phone turns sideways

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('#game')!, {
  fullscreen: {onLandscape: true},
});

// where the browser wants a tap first, the display waits for it: a hint helps
const hint = document.querySelector<HTMLElement>('#tap-for-fullscreen')!;
display.onFullscreenChange(({isArmed}) => {
  hint.hidden = !isArmed;
});

export {display};
```

With `onLandscape`, turning the phone sideways enters fullscreen, and turning it back leaves it.
Some browsers let the turn itself count as a gesture; the others refuse, and then the next tap on
the target enters fullscreen — `isArmed` is `true` while the display waits for it, and the tap
still reaches the game. Once the target is in fullscreen, whoever put it there, `isArmed` is
`false`. So it is while another element of the page is in fullscreen — a video that went fullscreen
on its own, inside the target or anywhere else: the display takes no fullscreen from anyone, and
turning the phone sideways asks for nothing then. It only acts on devices whose primary input is a
finger (`(pointer: coarse) and (hover: none)`): a desktop window that is wider than tall does
nothing, a tablet does the same as a phone.

A phone that is sideways already when `onLandscape` is switched on — through the option of the
constructor or through `display.fullscreen.onLandscape = true` — has made no turn that could count
as a gesture: the display arms at once and waits for the next tap. Where only the pseudo fallback
is there, which needs no gesture, it enters the pseudo mode right away.

Whoever leaves a fullscreen while the phone is still sideways — the one of the turn, one the page
asked for with `request()`, or the one of a video; through Escape, the back gesture or a button of
the page — stays out of fullscreen until the phone has turned upright and back. A fullscreen the
page entered with `request()` stays when the phone turns upright, and so does one the display
entered sideways once the page has called `request()` on it; `exitOnPortrait: false` keeps the one
of `onLandscape` as well.

Where the browser refuses the tap as well, the display stays armed for the next one. A phone turned
sideways again while the fullscreen is still being left enters it again once that is through, or
arms where the browser wants a tap. Neither happens after an `exit()` the page has called while
sideways in the meantime: that counts as leaving.

A game that only plays sideways locks the screen:

```ts check
import {Display} from '@spearwolf/twopoint5d';

// once in fullscreen, the screen stays sideways where the browser grants the lock
const display = new Display(document.querySelector('#game')!, {
  fullscreen: {onLandscape: true, orientationLock: 'landscape'},
});

export {display};
```

The lock is a wish: browsers grant it in fullscreen only, and many — on the iPhone, on a desktop —
not at all. While it holds, the phone cannot turn upright, and `exitOnPortrait` is `false`. Where
the browser refuses it, and in the pseudo fallback, which never locks, turning the phone upright
leaves the fullscreen as it does without a lock. A portrait lock does not go with `onLandscape`:
the display warns once and does not lock. An `exitOnPortrait: true` set beside a landscape lock and
`onLandscape` warns once as well, since it has no effect while the lock holds.

### Without native fullscreen: the pseudo fallback

`isSupported` says whether the browser offers fullscreen for elements here. It does not in an
iframe without `allow="fullscreen"`, and not on the iPhone: Safari there keeps fullscreen for
videos and offers neither `requestFullscreen` nor `fullscreenEnabled` (iOS 27). It reads the
unprefixed Fullscreen API alone, so it is `false` as well in a browser that knows only the prefixed
one — Safari on the Mac and the iPad before 16.4. There, `fallback: 'pseudo'` lets the target cover
the viewport through CSS:

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('#game')!, {
  fullscreen: {onLandscape: true, fallback: 'pseudo'},
});

// 'native' or 'pseudo' while active
display.onFullscreenChange(({mode}) => {
  document.body.dataset['fullscreen'] = mode ?? '';
});

export {display};
```

A browser with native fullscreen always gets the native one. The pseudo mode needs no gesture:
`request()` enters it at once, and so does the turn of `onLandscape`. Escape leaves it, the page
behind it does not scroll, and `mode` is `'pseudo'`. It cannot hide the bars of the browser. It
covers the viewport only where no ancestor of the target has a `transform`, `filter`, `perspective`
or `contain` — any of them makes that ancestor the box a fixed element covers — and it stays below
an ancestor's stacking context. A target directly in `<body>` meets none of these.

On an iPhone that matters most in landscape. The address bar and the tab bar of Safari take about a
quarter of the height there — on an iPhone 17 the pseudo mode covers 874 × 292 of 874 × 402
points. A swipe on the page collapses the bars, but a swipe on the pseudo box does not: bars that
stand when the pseudo mode begins stay while it holds. `onLandscape` begins it at the turn, so the
bars stand. A page that wants the whole screen runs from the home screen instead: a web app
manifest with `"display": "fullscreen"` or `"standalone"`, linked from the page, and the page added
through *Share → Add to Home Screen*.

### Which element goes fullscreen

By default the element around the canvas: the element a display was built in. A canvas handed in,
or the canvas of a renderer handed in, gives its parent at the time of the request, and a canvas
without a parent goes fullscreen itself. HTML beside the canvas — a HUD, a menu — stays on the
screen with it, and the display measures the fullscreen element, so the drawing buffer takes the
size of the screen. Two size sources stay as they are: `resize-to="window"` measures the window,
which the fullscreen fills anyway, and a `resizeTo` callback keeps answering the size itself.
`fullscreen: {element}` names another target; a new `display.fullscreen.element` takes effect with
the next request.

The canvas itself is a poor target. The browser stretches an element in fullscreen to the screen
with `object-fit: contain` and over every size the page gives it: under a `pixelZoom` the pixels of
the art lose their whole size, and HTML beside the canvas leaves the screen.

A canvas that measures itself and shares its parent with other elements gets the size of the
parent in fullscreen, not its position: elements in front of it push it partly off the screen.
`resize-to="window"` on the canvas, or a display built in a host element of its own, avoids that.
Leaving the fullscreen gives the canvas back the size it had.

A video or a dialog inside the target that goes fullscreen itself lies on top of it: `isActive` is
`false` while it holds, the lock stays, and `onLandscape` neither asks for the target nor arms — the
target would cover the video. Once it is left, the fullscreen is the display's again, as before:
`exitOnPortrait` acts on the next turn, and `dispose()` leaves it. A `request()` the page calls
while the video lies on top makes the fullscreen the page's, and a turn upright keeps it, as it
keeps one of `onLandscape` the page has called `request()` on (see "Fullscreen when the phone turns
sideways"). A turn while the video lies on top is not caught up afterwards: a phone turned upright
meanwhile keeps the fullscreen until it turns sideways and back.

A video that goes fullscreen while the target is not — inside the target or anywhere on the page —
is no fullscreen of the display: `isActive` stays `false`, `onLandscape` neither asks for the target
nor arms while it holds, and leaving it sideways counts as leaving (see "Fullscreen when the phone
turns sideways"). A `request()` of the page still asks: the page decides over its own fullscreens.

`resize-to="fullscreen"`, and `":fullscreen"` with its colon, is a deprecated alias of
`resize-to="window"`: it means the window and has nothing to do with the fullscreen of the browser.
It works as `"window"` does and warns once per page; write `"window"`. Deprecated with it is
`Display.CssRulesPrefixFullscreen`, the base of the class the canvas carries under
`resize-to="window"`: `twopoint5d-canvas--fullscreen`, followed by a random suffix. With the
removal of the alias it is renamed to `CssRulesPrefixWindow`, and the class to
`twopoint5d-canvas--window`.

### Fullscreen presets

| preset | `fullscreen` option |
| --- | --- |
| a button, nothing automatic | none — `display.fullscreen.toggle()` in the click handler |
| a phone game | `{onLandscape: true, fallback: 'pseudo'}` |
| sideways only | `{onLandscape: true, orientationLock: 'landscape', fallback: 'pseudo'}` |
| keep the navigation bar of Android | `{navigationUI: 'show'}` |

## Drawing on demand

A display draws every frame — also the ten thousandth frame of a title screen on which nothing
moves. Drawing on demand takes the draw out of the frames that would show the same picture again.
The frame loop runs on: `updateFrame()`, transitions and your own per-frame code keep pace with
the clock. What becomes conditional is the draw, and a canvas that is not drawn to keeps the
picture of the frame before.

![36 frames of a screen at 60 Hz. The frame loop runs in every one of them. Drawn are the first
frame, one frame after a click that called invalidate(), every frame while a door opens and one
more for its end pose, and every second frame while a fire burns that answers 'steady'; in the
stretches between nothing is drawn: 16 of 36 frames](images/display/display-drawing-on-demand.svg)

A point-and-click game measured it on Chromium, under WebGPU and under WebGL 2: on a title screen
that stands still the CPU share of the page fell to a tenth, with no frame drawn; in a room with a
fire that burns on, it fell by a quarter, at 30 frames drawn a second instead of 60.

There are two ways to it:

- **A `StageDirector` with `drawing: 'on-demand'`** — the way for most apps. The director owns a
  pacer, `director.frames`, and draws a frame of the display only when something changed. It knows
  most changes by itself: the stack, a transition, a freeze, the clear color, a texture the library
  loads.
- **A `FramePacer` of your own** beside a renderer you draw from a frame handler — a
  `StageRenderer` or a `StageDirector` without a host, see
  [driving the frame loop yourself](stages.md#driving-the-frame-loop-yourself). It knows nothing by
  itself but the resize and the restart of the display; every other change is yours to report.

A `StageRenderer` handed the display draws every frame and asks no pacer.

### On a StageDirector

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector, crossfade} from '@spearwolf/twopoint5d';
import {Color, Mesh, MeshBasicMaterial, PlaneGeometry} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const hall = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const cellar = new Stage2D(new OrthographicProjection('xy|bottom-left'));

const lamp = new Mesh(new PlaneGeometry(24, 24), new MeshBasicMaterial({color: '#ffd27f'}));
hall.scene.add(lamp);

const director = new StageDirector(display, {drawing: 'on-demand'}).setClearColor(new Color('#102030'));
director.show(hall); // a change of the stack: the director draws it by itself

// a change the director cannot see — your own scene, your own state — is yours to report
document.querySelector('#lamp')!.addEventListener('click', () => {
  lamp.visible = !lamp.visible;
  director.frames.invalidate();
});

// a transition draws every one of its frames, the one it ends in included
const fade = crossfade();
document.querySelector('#stairs')!.addEventListener('click', () => {
  if (!director.has(hall)) return;
  director.replace(hall, cellar, {effect: fade, duration: 0.6});
});

await display.start();

export {director};
```

The director updates its layers in every frame of the display — transitions, `OnStageUpdateFrame`
and the frame steps keep pace with the clock — and draws only the frames that show something new.
It draws by itself:

- **the first frame**, the first frame under a new renderer, a resize, and the restart of the
  display after a pause;
- **a change of the stack and of its layers** — `show()`, `hide()`, `replace()`, `push()`, `pop()`,
  `setStack()`, `add()`, `remove()` —, of a mask, of a freeze or a `run()`;
- **every frame of a running transition**, and the frame it ends in;
- **a new clear color or `outputRenderTarget`** of the director, a new clear color, pipeline,
  `renderOrder` or `outputRenderTarget` of a `StageRenderer` among its layers, and a new camera,
  scene or `postProcess` of a stage;
- **a texture the library loads** — through a `TextureStore`, a `TextureResource` or the
  `load()` and `loadAsync()` of a `TextureFactory` — in the frame after it arrived;
- **a frame you render yourself** with `display.renderFrame()`, for a screenshot: it always draws.
  An app that calls `display.renderFrame()` from a `requestAnimationFrame()` of its own, without
  `display.start()`, gets every frame drawn: the frame loop never emits a frame, so each one counts
  as one of the app's own.

[A director that draws on demand](stages.md#a-director-that-draws-on-demand) in the guide of stages has the whole list.
Everything else that changes the picture is yours to report: a mesh you add, move or hide, a
material you change, a model your own loader brought. Code that moves something over several frames
answers as a frame step, `director.frames.onFrame(step, stage)`; a single change calls
`director.frames.invalidate()`. The recipes below show both on a pacer of your own, and they read the
same on `director.frames`.

`director.frames` is a `FramePacer`, and every director has one, in `'continuous'` mode as well:
its steps run in every frame there too, so a building block registers its step the same way in
both modes, and the option can be switched without touching one. A director that draws continuously
never asks its pacer, and `frames.frames` and `frames.draws` stay at 0. A step registered with a
stage counts only while that stage is in the stack and not frozen: the steps of a level that is not
shown yet, or no more, ask for no frames.

A director that draws on demand needs a host — a `Display`, or [a host of your
own](stages.md#a-host-of-your-own). It refuses a parent `StageRenderer` with an error, in the
constructor, through `parent =` and `attach()`, through the `add()` of the parent, and as a layer of
another director: the parent would draw it every frame. A director that draws continuously under a
parent renderer runs no frame steps either — the parent draws it, not a host —, so register the
steps on the director at the top.

### A scene that stands still

Without a director, a renderer you draw yourself takes a pacer of its own. The frame handler asks
it once per frame whether to draw:

```ts check
import {Display, FramePacer, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const sr = new StageRenderer().setClearColor(new Color('#102030')).add(stage); // no host

const frames = new FramePacer(display);

display.onRenderFrame((frame) => {
  sr.resize(frame.width, frame.height, frame.pixelRatio);
  sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo); // every frame
  if (frames.shouldDraw(frame)) sr.renderTo(frame.renderer); // only when the picture changed
});

// something changed the picture outside the frame loop: the next frame draws
document.querySelector('#next-room')!.addEventListener('click', () => {
  // … swap a texture, move a sprite, show another scene …
  frames.invalidate();
});

await display.start();

export {display, frames, stage};
```

The frame handler asks `shouldDraw(frame)` once per frame and draws when it answers `true`. Three
things make it answer `true` here:

- **the first frame** — a new pacer starts with a draw pending;
- **a resize, and the restart after a pause** — a resize clears the canvas, and a display back
  from a hidden tab may have lost its picture. The pacer hears both from the display by itself;
- **`invalidate()`** — your word that something changed. One call draws one frame, however many
  calls come in before it; a call during a frame that was already drawn draws the next one.

Everything else is a frame that costs the frame loop and nothing more.

### A motion that ends

Code that moves something over several frames registers as a **frame step**: a function the pacer
runs once per frame, whose answer says whether it changed the picture.

```ts check
import {Display, FramePacer, OrthographicProjection, Stage2D, StageRenderer, untilSettled} from '@spearwolf/twopoint5d';
import {Mesh, MeshBasicMaterial, PlaneGeometry} from 'three/webgpu';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const door = new Mesh(new PlaneGeometry(80, 160), new MeshBasicMaterial({color: '#a0522d'}));
stage.scene.add(door);
const sr = new StageRenderer().add(stage);

const frames = new FramePacer(display);

display.onRenderFrame((frame) => {
  sr.resize(frame.width, frame.height, frame.pixelRatio);
  sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
  if (frames.shouldDraw(frame)) sr.renderTo(frame.renderer);
});

// a click opens the door within 0.4 seconds
let openedAt = Number.POSITIVE_INFINITY;
canvas.addEventListener('click', () => {
  openedAt = display.now;
});

const settled = untilSettled();

frames.onFrame(({now}) => {
  const t = Math.min(1, Math.max(0, (now - openedAt) / 0.4));
  door.rotation.y = (t * Math.PI) / 2;
  // true while the door swings, and once more for the frame that wrote its end pose
  return settled(t > 0 && t < 1);
});

await display.start();

export {display, frames};
```

A step answers a `Motion`:

| answer | meaning | drawn |
| --- | --- | --- |
| `false`, `undefined`, no `return` | nothing it shows has changed | nothing |
| `true` | it moved something visible | the frame it ran in |
| `'steady'` | it animates on and on | 30 frames a second, see [below](#an-animation-that-never-ends) |

The answers of a frame add up to the highest of them: one step that moved draws the frame.

**The end of a motion is the frame after it.** A step that sets a pose from the clock knows
whether its motion still runs — and in the frame the motion comes to rest it writes the end pose
and answers "not moving". Left at that, the end pose would never be drawn, and the door would stand
a hair short of open until something else moves. `untilSettled()` hands out a function that
remembers one frame: `true` while its argument is `true`, and once more in the frame it turns
`false`. Every motion gets one of its own.

The steps of a frame run before `shouldDraw()` answers for it, whichever came first — the pacer or
your `onRenderFrame()` handler: what a step moves in a frame, that frame draws. Where the handler
subscribed first, `shouldDraw()` runs the steps itself, once.

`onFrame()` returns the unsubscribe of the step. Steps run in the order they were registered, and
what one of them throws comes out after all of them have run: out of the frame loop, or out of
`shouldDraw()` where it ran them.

### A camera that moves

The `step()` of a [`CameraRig`](stages.md#moving-the-camera) is a frame step as it stands: it
advances the clocks of the camera and answers `true` while the camera of the frame differs from the
one before — during a move, and in the frame the move arrives — and `false` while the camera stands.
A camera that stands costs no draw, and the end pose of a move is drawn without an `untilSettled()`:
the frame that writes it is a frame that answers `true`.

```ts check
import {CameraRig, Display, FramePacer, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const sr = new StageRenderer().add(stage); // no host

const rig = new CameraRig(stage);
const frames = new FramePacer(display);

// the rig takes its time from the frame, so a paused display pauses the camera
frames.onFrame((frame) => rig.step(frame.deltaTime), stage);

display.onRenderFrame((frame) => {
  sr.resize(frame.width, frame.height, frame.pixelRatio);
  sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
  if (frames.shouldDraw(frame)) sr.renderTo(frame.renderer);
});

// a click flies the camera to the right: every frame of the flight is drawn, the arrival included
canvas.addEventListener('click', () => {
  void rig.moveTo({position: [320, 0], zoom: 1.5}, 0.8);
});

await display.start();

export {display, frames, rig};
```

The camera is written in the frame of the stage, so it does not matter whether `step()` runs before
or after `updateFrame()`. Register the step with its `stage` when the pacer knows which stages are
[live](#a-layer-behind-an-overlay): the camera of a frozen layer then asks for no frames.

### Painted layers that move

The `takeChanged()` of a [`StageArt`](stage-art.md) is a frame step as it stands: a step poses the
layers — sets, tracks, the frame of a tag — and answers whether the picture of the art changed. A
pose set to the value a layer has already, a frame a strip keeps and a hidden layer that moves
answer `false`, so a still scene costs no draw and a strip of steam at 8 frames a second draws 8
frames a second.

```ts
frames.onFrame(({now}) => {
  art.apply('carafe5', pour, now - pouredAt);
  steam.frame = art.layer('steam').frameAt('puff', now);
  art.set('steam', steam);
  return art.takeChanged();
}, stage);
```

Call `art.update()` before the render of a frame that is drawn. The art writes in the step itself,
so the step reports what it writes; a write through `layer.sprite` goes past the art and is yours
to report. [Drawing on demand](stage-art.md#drawing-on-demand) in the guide of stage art has the
whole page.

### Particles

The `step()` of a [`ParticleEmitter`](sprites.md#particles) answers in the words of a frame step:
`'steady'` while particles are alive, `true` in the frame the last of them goes, so that frame draws
the picture without them, and `false` while nothing is alive. A breath that puffs every four seconds
draws at the steady rate for the second its puff lives, and not at all in between.

```ts
frames.onFrame(({deltaTime}) => breath.step(deltaTime, stage.camera), stage);
```

`emitter.busy` says whether anything is alive, a held rate or puffs emit, a burst is still to come,
the interval after the last puff of an emitter let go still runs, or particles taken by
`clearParticles()` still stand in the mesh — for a host that sleeps while nothing happens: it calls
`step()` as long as `busy` is `true`. While only the interval runs, `step()` answers `false` and asks
for no draw; the step after `clearParticles()` empties the mesh and answers `true`.

### An animation that never ends

A fire, a pendulum, a meadow that sways: there is no frame in which nothing changes. Such a step
answers `'steady'`, and the pacer draws it at 30 frames a second while nothing asks for more:

```ts
frames.onFrame(({now}) => {
  fire.setUniform('time', now); // AnimatedFrames and wave() play by this uniform, bendByWind() by wind.update()
  return 'steady';
});
```

30 frames a second are 30 on every screen: the pacer measures the pace of the frames and draws
every second frame at 60 Hz, every fourth at 120 Hz — [the steady stride](#the-steady-stride) has
the table. As soon as something answers `true`, the frame is drawn at once, fire included, and
the full frame rate lasts as long as the motion does. `steadyFps` picks another rate:
`new FramePacer(display, {steadyFps: 20})`.

### A layer behind an overlay

A `StageDirector` freezes the layers under a pause menu: they keep their last picture and are
drawn from it. What moves in a frozen layer does not reach the canvas, so its steps must not ask
for frames. Register such a step with its stage.

On a director that draws on demand, that is all there is to it: `director.frames` knows which
stages are in the stack and which are frozen, and the `push()` and `pop()` of the menu draw by
themselves.

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const level = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const pauseMenu = new Stage2D(new OrthographicProjection('xy|bottom-left'));

const director = new StageDirector(display, {drawing: 'on-demand'});
director.show(level);

// the torches of the level: drawn at 30 frames a second, and not at all under the menu
director.frames.onFrame(() => 'steady', level);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (director.has(pauseMenu)) {
    director.pop();
  } else {
    director.push(pauseMenu, {below: 'freeze'});
  }
});

await display.start();

export {director};
```

A pacer of your own learns which stages are live from its `live` option, and the frame handler
passes what it knows of the transitions as `busy`:

```ts check
import {Display, FramePacer, type IStage, OrthographicProjection, Stage2D, StageDirector} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const level = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const pauseMenu = new Stage2D(new OrthographicProjection('xy|bottom-left'));

const director = new StageDirector(); // no host
const frames = new FramePacer(display, {live: (stage: IStage) => !director.isFrozen(stage)});

display.onRenderFrame((frame) => {
  // read before updateFrame(): the frame a transition ends in still draws
  const transitioning = director.transitions.length > 0;
  director.resize(frame.width, frame.height, frame.pixelRatio);
  director.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
  if (frames.shouldDraw(frame, transitioning)) director.renderTo(frame.renderer);
});

// the torches of the level: drawn at 30 frames a second, and not at all under the menu
frames.onFrame(() => 'steady', level);

director.show(level);
frames.invalidate();

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (director.has(pauseMenu)) {
    director.pop();
  } else {
    director.push(pauseMenu, {below: 'freeze'});
  }
  // a change of the stack without a transition is a change of the picture
  frames.invalidate();
});

await display.start();

export {display, frames};
```

The second argument of `shouldDraw()` is `busy`: `true` draws the frame whatever the reports say.
It is for what the frame handler knows without a step — here, a transition that runs. The step of
a stage that is not live runs on, so its state keeps pace with the clock; only its answer counts
for nothing. `report()` and `invalidate()` name no stage and always count.

### Busy for a while: `hold()`

Some stretches of an app change the picture in every frame from code that is no frame step: a
cutscene of your own, a simulation that writes the scene from its own timer, a post-process that
settles over a few frames. `hold()` keeps every frame drawing until you release it:

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector} from '@spearwolf/twopoint5d';

declare const intro: {play(): Promise<void>}; // moves the scene by itself until it ends

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const director = new StageDirector(display, {drawing: 'on-demand'});
director.show(stage);
await display.start();

const release = director.frames.hold(); // every frame draws from here on
try {
  await intro.play();
} finally {
  release(); // back to drawing on demand
}
```

The holds add up: the frames draw until every one of them is released, and `frames.holds` says
how many are open. A release counts once, however often it is called. A pacer of your own has
`hold()` as well — it is the `busy` of `shouldDraw()` without a flag threaded into the frame
handler. After `dispose()` a release does nothing, `hold()` hands out one that does nothing, and
`holds` keeps the count it had.

### Pitfalls of drawing on demand

A piece of code that forgets to report throws nothing: its part of the picture just stands still.
These are the places where that happens.

- **An animation on the GPU.** `AnimatedFrames` and `wave()` play by the uniform `time`, and a
  write to a uniform changes the picture without moving anything on the CPU. The step that writes
  `time` answers `'steady'` — or `true`, for the full frame rate. Without it the sprites freeze
  on the frame they were drawn with last. The library does not report for a `time` it does not
  write: whether one runs is the app's decision. The same holds for `bendByWind()` and the `update()` of its `Wind`.
- **A post-process that reads the frame before** — a temporal anti-aliasing, a feedback, a motion
  blur — needs the frames in a row. Give its stage a frame step that answers `'steady'` while the
  effect is on, or `hold()` the pacer while the effect settles.
- **A listener of `OnStageUpdateFrame` that changes the scene.** The event cannot carry an answer.
  On a director, `updateFrame()` runs before the pacer is asked, so the listener calls
  `director.frames.invalidate()` and that very frame draws. A frame step is the better form: it
  answers in the words of a `Motion` and, registered with its layer, is silent while the layer is
  frozen.
- **A step reports what it writes itself.** A step that reads state set elsewhere and writes it
  into the scene in its own frame answers `true` for that frame. An `invalidate()` at the place the
  state was set may draw the frame before the step has written into it, and nothing draws the
  frame after.
- **Loading of your own.** The loads of the library draw by themselves on a director. A loader of
  your own — a `GLTFLoader`, a `TextureLoader` — calls `invalidate()` when its result is in the
  scene. On a pacer of your own every load does: after `await store.getAsync(…)`, in the `onLoad`
  of a loader.
- **A clear color changed in place.** `color.set('#000')` on the `Color` the director holds is no
  change it sees, and neither is assigning that same object to `clearColor` again: call
  `frames.invalidate()`, or hand it in through `setClearColor()`, which always draws.
- **Changes outside a step** — `scene.add()`, a mesh moved or hidden, a material changed — go with
  an `invalidate()`. On a pacer of your own so do a `show()` or `hide()` of a director without a
  transition, a new clear color and a new pipeline.
- **One thing draws to the canvas.** The director — or the renderer a pacer of your own paces —
  should be the only code that draws to the canvas: a canvas something else draws to does not keep
  the director's picture, and `AdaptiveResolution` then judges none of the frames the pacer
  skipped, although something else drew in them.
- **`shouldDraw()` once per frame.** It counts the frame and measures the pace of the frames; a
  second call in the same frame counts a frame that was none. A director asks its pacer itself.

`frames.frames` and `frames.draws` count the frames asked about and the frames drawn. They show a
forgotten report in a test — a room that stands still draws nothing, a click draws one frame — and
on a debug overlay. In development, [the verify mode](#checking-it-the-verify-mode) of a director
finds the forgotten report for you.

After `frames.dispose()` the pacer has given its subscriptions back to the display, and
`shouldDraw()` answers `true` for every frame: a frame handler that outlives its pacer draws
continuously rather than never. `onFrame()` throws from then on, `report()` and `invalidate()` do
nothing. The display stays yours. `director.dispose()` disposes `director.frames` with it.

`adaptiveResolution` goes with drawing on demand: the controller judges only the frames a pacer
drew, so frames that drew nothing do not push the scale up —
[adaptive resolution in detail](#adaptive-resolution-in-detail) has the rule.

### Checking it: the verify mode

A forgotten report throws nothing, and on a still screen it shows nothing either — until the one
time the thing it forgot moves. In development, let the director look for it:

```ts check
import {Display, StageDirector} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);

// development only: it draws every layer once more, off screen, in many frames
const director = new StageDirector(display, {drawing: 'on-demand', verify: true});

export {director};
```

After every drawn frame the director draws each live layer once more into a small target of its
own and reads it back. In a frame it skipped, it draws the layers again and compares: a layer whose
picture changed although nobody reported it warns on the console, once, by name:

```text
StageDirector: on-demand drawing skipped a frame although layer "level" changed; report it from a frame step or call invalidate()
```

Name your layers (`stage.name = 'level'`) and the warning points at the culprit. What to know:

- **It costs.** Every drawn frame draws each live layer once more, and so does a skipped frame it
  checks; it allocates in every such frame, and the first capture builds pipelines of its own, a
  hitch of its own. Keep it out of production.
- **It is coarse.** The target is 128 pixels on the long side, in the aspect of the director, and a
  change is a difference of more than 2 in a colour channel of any pixel. A thin line or a small
  detail the target loses goes unseen, and so does a change below the threshold. The targets hold 8
  bits per channel, so values above 1 — a glow under a bloom — are clamped before the compare.
- **One check at a time.** A skipped frame starts a check only while none is on its way, and only
  for layers with a reference from the last drawn frame. A frame that draws drops a check still on
  its way: its reference is stale.
- **No check while a steady animation runs.** The frames between two draws of `'steady'` are
  skipped by design while the steps move the picture, so no check runs while a `'steady'` report is
  pending: a change no one reported during a steady phase is checked only once the steady phase
  ends.
- **Each layer warns once while it stays live.** A second change of the same layer stays silent;
  another layer warns. A layer that leaves the stack or is frozen and comes back is checked anew,
  and may warn again.
- **Not checked:** frozen layers, which show their last picture by design; mask stages, which draw
  into a mask and not into the picture; a layer with an `outputRenderTarget` of its own.
- **A temporal post-process may warn falsely.** The check draws the layer's `postProcess` once more,
  and an effect that reads its frame before sees one frame too many.
- **A read-back that fails** warns once per director, and the layer it failed on is not checked.

`verify` takes `drawing: 'on-demand'`: `new StageDirector(display, {verify: true})` throws, since a
director that draws every frame skips none to check.

## Cheat sheet

### The settings of the display

An *option* goes to the constructor, a *property* may be written at any time and takes effect with
the next measurement — at the start of the next frame, or right away with a `resize()` of your own.

| setting | kind | default | what it does | pixel art | fast | premium |
| --- | --- | --- | --- | --- | --- | --- |
| `pixelZoom` | property | `0`, off | the buffer at the resolution of the art, a whole number of device pixels per pixel | the key | `0` | `0` |
| `maxPixelRatio` | option, property | `2` | the device pixels per CSS pixel at most; `0` is no bound | does not apply; `0` under `pixelSnap` | `2` or `1.5` | `0` |
| `maxPixels` | option, property | `0`, off | a budget of pixels for the buffer | raises the zoom | `2`–`3` million | a guard, `8` million |
| `resolutionScale` | property | `1` | a factor on the pixel ratio; above `1` supersampling | does not apply | set by the controller | `1`–`1.5` |
| `adaptiveResolution` | option | off | a controller that sets `resolutionScale` by the cost of every drawn frame | holds still; not with `pixelSnap` | `true` | `{minScale: 0.75, maxScale: 1.5}` |
| `antialias` | option | `false` | four samples per pixel in the renderer and the scene pass of a `RenderPipeline` | off | off | on for geometry |
| `maxFps` | option | none | the frames per second at most, and the target of the controller below 60; `0` is no limit, a value that is no finite number of 0 or more throws a `RangeError` | — | `30` saves power | — |
| `pauseOutsideViewport` | option | `false` | no frames while the canvas is out of view | — | `true` | — |
| `styleImageRendering` | property | follows `pixelZoom` | pins `image-rendering` to `'pixelated'` or `'auto'` | — | — | — |
| `Display.MaxResolution` | static | `8192` | the buffer per axis at most | — | — | raise before the first display, if the GPU allows |
| `Display.DefaultMaxPixelRatio` | static | `2` | the `maxPixelRatio` of the displays built afterwards | — | — | — |

### The fullscreen

The options go into `fullscreen: {…}` of the constructor; each is a property of
`display.fullscreen` as well and may be written at any time.

| setting | default | what it does |
| --- | --- | --- |
| `element` | the element around the canvas | the target; a new one takes effect with the next request |
| `navigationUI` | `'hide'` | passed to the browser; `'show'` keeps the navigation bar of Android |
| `onLandscape` | `false` | turning a phone sideways enters fullscreen, or arms the next tap |
| `exitOnPortrait` | `true`, `false` while a landscape lock holds | turning back leaves what `onLandscape` entered |
| `orientationLock` | none | locks the screen in native fullscreen, where the browser grants it |
| `fallback` | `false` | `'pseudo'` covers the viewport through CSS where native fullscreen is not there |

| read or call | answers |
| --- | --- |
| `request()`, `exit()`, `toggle()` | enter, leave, switch; each resolves with `isActive` and never rejects; `false` after `dispose()` |
| `isSupported` | the browser offers fullscreen for elements here |
| `isAvailable` | a request can succeed: `isSupported`, or the pseudo fallback; `false` after `dispose()` |
| `isDisposed` | the display is disposed; the calls resolve `false`. Read on a reference taken before: `display.fullscreen` throws after `dispose()` |
| `isActive`, `mode` | in fullscreen right now, `'native'` or `'pseudo'` |
| `isArmed` | `onLandscape` waits for a tap; never while the target or another element is in fullscreen |
| `display.onFullscreenChange(listener)` | every change of `isActive`, `mode` and `isArmed`, with those three, the `display` and the `element` in fullscreen or to request; retained |

### Drawing on demand

A `StageDirector` on the display:

| call or read | what it does |
| --- | --- |
| `new StageDirector(display, {drawing: 'on-demand'})` | draws a frame only when the pacer asks for it, or when the director knows the picture changed; the default `'continuous'` draws every frame. Needs a host: a parent `StageRenderer` is refused |
| `{verify: true}` | beside `drawing: 'on-demand'`, in development: warns once per layer when a skipped frame changed it |
| `director.frames` | the `FramePacer` of the director, in either mode; a step registered with a stage counts only while that stage is in the stack and not frozen |
| `director.drawing` | `'continuous'` or `'on-demand'`, as the constructor took it |
| `director.frames.invalidate()` | a change the director cannot see: the next frame draws — this one, from a listener of `OnStageUpdateFrame` |

A `FramePacer` beside a renderer drawn from a frame handler, and the pacer of a director:

| call or read | what it does |
| --- | --- |
| `new FramePacer(display, {steadyFps?, live?})` | subscribes to the frames, the resize and the restart of the display; `steadyFps` defaults to `30` (`FramePacer.DefaultSteadyFps`), `live(stage)` tells which stages are drawn live |
| `shouldDraw(frame, busy?)` | asked once per frame, before the draw: `true` when a report is pending or `busy` is `true`. The steps of the frame have run when it answers. A draw takes every pending report |
| `onFrame(step, stage?)` | runs `step(frame)` every frame and takes its answer as a report; with a `stage`, only while `live(stage)`. Returns the unsubscribe |
| `report(motion)` | a report from outside a step: `true`, `'steady'`, or nothing |
| `invalidate()` | the next frame draws; the same as `report(true)` |
| `hold()` | every frame draws until the release it returns is called; the holds add up |
| `holds` | the holds not released yet |
| `untilSettled()` | a function for a step: `true` while its argument is, and once more as it turns `false` |
| `frames`, `draws` | the frames asked about, and those drawn |
| `steadyFps` | the rate `'steady'` draws at |
| `dispose()`, `isDisposed` | gives the subscriptions back; afterwards `shouldDraw()` answers `true` |

### The fit of a projection

`OrthographicProjection` and `ParallaxProjection` take the same fit:

| spec | the view |
| --- | --- |
| `{fit: 'fill'}`, the default | one unit per CSS pixel — per pixel of the art under a display `pixelZoom` |
| `{pixelZoom: z}` | `z` CSS pixels per unit |
| `{fit: 'contain', width, height}` | at least `width` × `height` units, the rest of the canvas shows more |
| `{fit: 'cover', width, height}` | the canvas covered, at most `width` × `height` units visible |
| `minPixelZoom`, `maxPixelZoom` | bounds of the zoom of `contain` and `cover` |
| `pixelSnap: true` | the zoom a whole number of pixels of the buffer, the edges of the view on whole units |

### What to read

| read | answers |
| --- | --- |
| `display.width`, `display.height` | the size in CSS pixels — in pixels of the art under a `pixelZoom` |
| `display.pixelRatio` | the device pixels per CSS pixel the display draws at; `1` under a `pixelZoom` |
| `display.devicePixelRatio` | the ratio of the screen |
| `display.devicePixelZoom` | the whole device pixels per pixel of the art; `0` without a zoom |
| `display.adaptiveResolution` | the controller: `scale`, `method`, `gpuTime`, `enabled` |
| `projection.getViewRect()` | the view in units, its pixels per unit, and the shift of `pixelSnap` |
| `display.onResize(listener)` | every change of size, ratio or zoom — a step of the controller as well |

### What goes together

| combination | result |
| --- | --- |
| `pixelZoom` + `pixelSnap` | the cheapest pixel-exact setup |
| `pixelZoom` + `adaptiveResolution` | the controller holds still: pixel art keeps its size |
| `pixelZoom` + `maxPixels` | the budget raises the zoom, the pixels of the art get larger |
| `pixelSnap` + `adaptiveResolution` | **no**: every step changes the zoom, the view grows and shrinks mid-game |
| `pixelSnap` + `maxPixelRatio` below the screen | **no**: the browser scales the buffer, the pixels come out uneven |
| projection `pixelZoom` without `pixelSnap` | uneven texels at a fractional ratio, and the pixels of a full buffer |
| `resolutionScale` above `1` + `maxPixels` | supersampling up to the budget |
| `antialias` + pixel art | cost without effect |
| `FramePacer` + `maxFps` | the steady stride follows the frames the display emits: under `maxFps: 30`, `'steady'` draws every frame |
| `FramePacer` + `adaptiveResolution` | the controller judges only the frames the pacer drew |

### The pixel ratio, put together

![The pixel ratio as a chain: the devicePixelRatio, bounded by maxPixelRatio and by the budget of
maxPixels, times resolutionScale, bounded by the budget once more and rounded down to an eighth
where the budget or the scale made it; with three worked examples, and a pixelZoom that replaces
the chain](images/display/display-pixel-ratio.svg)

Without a `pixelZoom`, the display draws at

```text
min(min(devicePixelRatio, maxPixelRatio, sqrt(maxPixels / cssArea)) × resolutionScale, sqrt(maxPixels / cssArea))
```

device pixels per CSS pixel, each bound only where it is set. The budget comes in twice: before the
scale and after it, so a scale above `1` draws beyond `maxPixelRatio` but never beyond `maxPixels`.
For a scale up to `1` the second bound changes nothing. Where the budget or the scale has made the
ratio, it is rounded **down to a step of an eighth**, at least an eighth: three builds every render
target of a pipeline anew with every new size, and in steps the sizes change less often and come
back to the same values. Where neither has, the ratio stays exact — `devicePixelRatio` itself, or
`maxPixelRatio` — so a canvas at the ratio of its screen maps one pixel of the buffer onto one
device pixel. `Display.MaxResolution` (8192) bounds the buffer per axis in the end.

A change of any of these settings takes effect with the next measurement — at the start of the
next frame, or right away with a `resize()` of your own — and emits `OnDisplayResize`. `width` and
`height` stay in CSS pixels: stages, cameras and layout notice nothing but a smaller buffer.

## Reference

### The defaults

A `Display` that is told nothing draws at most at **2 device pixels per CSS pixel**
(`Display.DefaultMaxPixelRatio`) and builds its renderer **without multisampling**. Beyond a ratio
of 2 a phone screen shows hardly more detail, but a ratio of 3 shades 2.25 times as many pixels.
Multisampling under a `RenderPipeline` is expensive: the scene pass renders four samples per pixel
into half floats and resolves them before the bloom even starts.

### A budget of pixels

`maxPixelRatio` bounds the density, not the cost: a 4K screen at a ratio of 1 has 8.3 million
pixels, and no ratio bound touches it. `maxPixels` bounds the pixels themselves — the display draws
at a ratio of at most `sqrt(maxPixels / (width × height))`, width and height in CSS pixels:

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!, {maxPixels: 3_000_000});

export {display};
```

A budget of 3 million leaves a phone of 412 × 915 CSS pixels at its ratio of 2 — 1.5 million
pixels — and draws a 4K screen at a ratio of 0.5, rounded down from 0.6. Where the ratio falls below
`1`, the browser scales the canvas up, smoothly: that is dynamic resolution, fine for smooth images,
not for pixel art, which takes a `pixelZoom` instead. The budget holds after a `resolutionScale`
above `1` as well: the 4K screen stays at 0.5 at a scale of 2.

### Resolution scale

`resolutionScale` multiplies the pixel ratio the bounds leave: `0.75` shades 56 % of the pixels.
It is what `adaptiveResolution` moves, and it may be set by hand — a quality setting, say. It does
not apply under a `pixelZoom`.

Above `1` it is supersampling: the display draws beyond `maxPixelRatio` — a scale of 1.5 shades 2.25
times the pixels — but within `maxPixels`. A `maxScale` above `1` lets `adaptiveResolution` go
there.

### Adaptive resolution in detail

Options of its own instead of `true`:

```ts check
import {Display} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!, {
  adaptiveResolution: {targetFps: 30, minScale: 0.25, maxScale: 1},
});

export {display};
```

Each of the three is a finite number above 0; anything else throws a `RangeError` before the
controller takes the display over, and a value left out, or `undefined`, is the default.

The controller reads the cost of a frame in one of two ways, see `adaptive.method`:

- **`gpu-time`**: the time the GPU spent on the frame, through the timestamp queries of three —
  `timestamp-query` under WebGPU, `EXT_disjoint_timer_query_webgl2` under WebGL 2. A `GPUTimer` of
  three runs from the first listener of `OnDisplayRenderFrame` to the last. The GPU may take
  80 % of the frame interval, 13.3 ms at 60 frames per second. A window of 12 measured frames is
  judged by its median, which a single spike does not move: above the budget the scale goes down a
  step, above 1.5 times the budget two. It goes up a step where the time of the window, scaled by
  the pixels the display would draw at that step, stays below 90 % of the budget three windows in
  a row. A step up that the next window takes back makes the next one wait twice as many windows,
  up to 300.
- **`frame-pacing`**: where the renderer measures no GPU time. It reads the intervals between the
  animation frames of the page, so a frame that `maxFps` holds back is not late. 3 frames of 30
  that come later than 1.5 frame intervals take the scale down a step. A frame on time shows no
  headroom, so after 180 clean frames the controller tries a step up and keeps it where the next
  two windows stay clean; a try that fails goes back, and the next try waits twice as long, up to
  3600 frames.

  Where a descent down to `minScale` brought frames that came at a steady pace no sooner — a
  `requestAnimationFrame` that a power-saving mode or a 30 Hz screen holds to 30 frames — the
  pixels are not what holds the frame rate. The controller goes back to the scale the descent
  began at and measures against that pace from then on: a frame is late where it comes more than
  half a target interval after it. It takes that one descent, and the return, to find out: with
  the default scales four steps of 60 frames each — 30 that settle and a window of 30 —, 240
  frames at a lower resolution, eight seconds at 30 frames per second. Once the frames come sooner
  again, the target counts again.

A step that leaves the pixel ratio as it is — `maxPixels` or the rounding of the ratio to an eighth
draws two scales at the same ratio — is skipped: for every ratio the controller sets the highest
scale that draws at it.

After every resize — the ones of its own steps included —, a start and a restart, the controller
lets 30 frames pass before it judges again: shaders compile and the render targets are built anew
in them, and a measurement that started before is dropped. So is a measurement still in flight
when the controller is disabled, or when the display goes over to a `pixelZoom`.

What to know about it:

- `gpu-time` needs no option of the renderer, one handed to the constructor included: it runs where
  the device has timestamp queries. A WebGPU adapter without `timestamp-query` and a WebGL 2 without
  the timer extension — Android Chrome often hides it — leave `frame-pacing`. A frame without a
  render call in its listeners has no GPU time, and a draw outside of `OnDisplayRenderFrame` is not
  measured. So a renderer that draws nothing there or resolves no GPU time for 60 frames in a row —
  a loading screen that draws nothing — takes the controller over to `frame-pacing`, after it has
  measured as well, and `gpuTime` answers `undefined`. It goes on measuring that renderer, and the
  first measurement of a frame that drew brings it back to `gpu-time`; both changes let 30 frames
  settle. While the controller holds still under a `pixelZoom`, after `adaptive.enabled = false` and
  after `adaptive.dispose()` the renderer measures nothing.
- `frame-pacing` cannot tell the GPU from the CPU. A load of the JavaScript takes the scale down as
  well, which helps nothing. Where it holds every frame to the same slower pace, the descent down
  to `minScale` brings the frames no sooner, and the controller goes back as above: the descent,
  the return, and the pace it found to measure against. Where the load comes and goes, the frames
  come at no steady pace, and the scale stays down — `minScale` is how far that goes — until clean
  frames bring it back through the tries up: the first after 180 clean frames, and twice as
  many after each try that failed, up to 3600.
- Under a `pixelZoom` the controller holds still: pixel art keeps its size.
- Beside [drawing on demand](#drawing-on-demand) — a director with `drawing: 'on-demand'` on the
  display, or a `FramePacer` built on it — the controller judges **only the frames a pacer drew**.
  A skipped frame is no sample: it counts toward no window and resets none. `gpu-time` samples
  every drawn frame, at any stride. `frame-pacing` judges only a frame drawn right after a drawn
  one, since the interval before the first draw after a skip is the length of a silence, not of a
  frame. So a steady animation drawn every second frame, on a renderer that measures no GPU time,
  is never judged by its pace, and the scale stays where it is. Two pacers on one display count a
  frame as drawn when either drew it; a display without a pacer is judged in every frame.
- A frame that a display renders while it is not running — paused, or not started yet: a
  `renderFrame()` of your own — has no interval between animation frames: `frame-pacing` judges none
  of them. Nor does `gpu-time` in a pause: three reads its queries back in its animation loop, which
  stands still then.
- `adaptive.enabled = false` holds it still and gives the display back the `resolutionScale` it had
  when the controller took over last; `true` takes over again, counting the windows toward the next
  step up from 0 while the pace it found and the waits it doubled stay. It takes over a scale that
  is no positive finite number as `1`, and gives `1` back. `adaptive.dispose()` lets go for good,
  and gives that scale back as well. A disposed display lets go of its controller, and
  `adaptive.isDisposed` says whether it has let go.
- A display carries one controller at a time. `new AdaptiveResolution(display)` throws while
  another one holds the display, enabled or not, and on a disposed display.
  `display.adaptiveResolution` names the controller that holds the display — the one of the option
  or one of your own — and answers `undefined` once that one or the display is disposed.

The controller works without the option as well, on a display of one's own renderer:

```ts check
import {AdaptiveResolution, Display} from '@spearwolf/twopoint5d';
import {WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!});
const display = new Display(renderer);
const adaptive = new AdaptiveResolution(display, {targetFps: 30});
display.adaptiveResolution; // adaptive: the controller that holds the display

export {adaptive};
```

### The steady stride

`'steady'` draws every n-th frame. The pacer measures the gap between two frames — by the
`rawDeltaTime` of the frame, so by the frames the display emits, `maxFps` included — as a moving
average, and picks the stride that comes closest to `steadyFps` without falling more than a quarter
of a frame short of it:

| screen | stride at `steadyFps: 30` | drawn per second |
| --- | --- | --- |
| 60 Hz | every 2nd frame | 30 |
| 75 Hz | every 2nd | 37.5 |
| 90 Hz | every 3rd | 30 |
| 100 Hz | every 3rd | 33.3 |
| 120 Hz | every 4th | 30 |
| 144 Hz | every 5th | 28.8 |
| 165 Hz | every 5th | 33 |
| 240 Hz | every 8th | 30 |
| `maxFps: 30`, or a screen below 30 Hz | every frame | as many as there are |

A stride that stands holds on: it moves only once 30 frames in a row have measured another one,
so neither the jitter of single frames nor a few dropped frames flip an animation between two
rates — 144 Hz lies close to the edge between every 4th and every 5th frame. A new pace of the
frames — another screen, a new `maxFps` — reaches its stride within a second or two. A gap of a
quarter second and more — a hidden tab, a breakpoint — is no frame rate and measures nothing, and
until the first gap is measured `'steady'` draws every frame.

A `'steady'` that comes in after a still stretch draws with the next frame, and one that was
answered once and never again still draws once: the last state of an animation that stopped
reaches the canvas.

### A listener that throws

Every listener of `onRenderFrame()` and of `onResize()` hears its event, also behind one that
throws — the controller of the adaptive resolution judges such a frame as well. A resize listener
that throws holds up neither the frame nor the size: the new one is retained, and a listener that
subscribes later gets it. The error comes out of `renderFrame()` or `resize()` after every listener
has had the event, several of them as an `AggregateError`. Out of the frame loop the browser
reports it on the console, and the other displays of the page draw their frame.

### The canvas after `dispose()`

`display.dispose()` releases the renderer a moment after it returns: the one the display built,
and a `WebGPURenderer` handed to its constructor, which the display adopts. The canvas stays
where you put it — a canvas you handed in, and the `domElement` of a renderer you handed in — and
carries a new display. A `Display` built on it, or around a new `WebGPURenderer({canvas})`,
waits for the release and then starts the init of its renderer, the moment the old display is
disposed or any time after:

```ts check
import {Display} from '@spearwolf/twopoint5d';
import {WebGPURenderer} from 'three/webgpu';

const canvas = document.querySelector('canvas')!;

const first = new Display(new WebGPURenderer({canvas}));
await first.start();
first.dispose();

// waits for the release of the first renderer, and brings the WebGL context of the canvas back
const second = new Display(new WebGPURenderer({canvas}));
await second.start();

export {second};
```

Under WebGL a canvas has one context for good, and the release leaves it lost but restorable.
Only a `Display` brings it back: a `WebGPURenderer` or a `getContext('webgl2')` of your own on
that canvas, without a display around it, gets the lost context.

The renderer goes with its display, the canvas does not. `new Display()` refuses a renderer a
display holds or has released, so one you keep around — a memoized one under React StrictMode,
which mounts, unmounts and mounts again — is refused at the second mount. Build a new
`WebGPURenderer({canvas})` for each mount, or hand in the canvas itself.

### Pipelines

Every render target of a `RenderPipeline` — the scene pass, the half and smaller targets of a
bloom — follows the size of the drawing buffer, so every setting above counts for all of them. The
`StageRenderer` leaves its own clear of the target a pipeline draws into to three where
`renderer.autoClear` covers it: on the canvas that clear would cost a full-screen draw of its own.
See [stages: what a pipeline costs](stages.md#what-a-pipeline-costs).

### Measured

The swaying grass of the lookbook — sprites cut out by the alpha test, their shadows and a bloom —
on an AMD Radeon 610M under WebGL 2, the CSS size of a Pixel 7, 412 × 915 at a ratio of 2.625:

| setup | drawing buffer | GPU per frame |
| --- | --- | --- |
| full ratio, four samples | 1081 × 2401 | 9.5 ms |
| full ratio, no samples | 1081 × 2401 | 5.2 ms |
| the same, without the clear of the stage renderer | 1081 × 2401 | 4.3 ms |
| ratio 2, the defaults | 824 × 1830 | 2.5 ms |
| ratio 1.5 | 618 × 1372 | 1.7 ms |

At 4K and a ratio of 2 the same meadow takes 42 ms a frame; `adaptiveResolution` goes down to its
`minScale` of 0.5 in two windows — the first one two steps at once — and holds 11.4 ms there,
below the budget of 13.3 ms. With the timer extension taken away, `frame-pacing` gets there in four
steps of about two seconds each.

### Trying it on a phone

WebGPU needs a secure context: a page from `http://192.168.…` of the lookbook's dev server runs
under WebGL 2. `localhost` counts as secure, so the phone reaches WebGPU through
`adb reverse tcp:4321 tcp:4321` and `http://localhost:4321/lookbook/`. The swaying grass shows
the drawing buffer, the scale, the method and the GPU time in its `output` folder; the sine
scroller fits its pixel art with a display zoom, the platformer with `pixelSnap`.
