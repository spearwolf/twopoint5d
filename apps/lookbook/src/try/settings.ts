import type {TryInput} from './classifyDrop.js';
import type {GridGuess} from './guessGrid.js';

/** What the Probierstube shows a drop as. */
export type TryView = 'sprite' | 'billboard' | 'parallax' | 'tile-grid';

/** The settings of the GUI: what the scene is built with, and what the code panel writes. */
export interface TrySettings {
  view: TryView;
  /** `display.pixelZoom`; 0 = off */
  pixelZoom: 0 | 1 | 2 | 3 | 4;
  /**
   * The sprite view, with `pixelZoom` 0: the view holds every sprite of the placement, scaled down where
   * the canvas is smaller, in place of one unit per pixel. For art too large for the canvas at any zoom.
   */
  fit?: boolean;
  /** the animation speed factor, 0.25 … 4, default 1 */
  speed: number;
  /** the tag or the sequence played; `undefined` = every frame */
  animation?: string;
  /** a TexturePacker atlas without sequences: the frame shown */
  frame?: string;
  /** 1, 5 or 24 sprites; ignored by parallax and tile-grid */
  placement: 'one' | 'row' | 'crowd';
  /** an image only: its grid; `undefined` = the whole image */
  grid?: {tileWidth: number; tileHeight: number; margin: number; spacing: number};
  /** the row of the palette the sprites are drawn in; 0 = the art as painted */
  paletteRow: number;
  /** parallax: the sway of the camera in artwork pixels, default 48 */
  sway: number;
  /** tile-grid: the scroll speed in pixels per second, default 32 */
  scroll: number;
}

/** The views that fit a drop, the first of them the default. */
export function viewsFor(input: TryInput): TryView[] {
  switch (input.kind) {
    case 'image':
      return ['sprite', 'billboard', 'tile-grid'];
    case 'aseprite':
    case 'texturepacker':
      return ['sprite', 'billboard'];
    case 'aseprite-layers':
    case 'layer-files':
      return ['parallax'];
  }
}

/**
 * The settings a drop starts with: its first view, and the grid, the tag, the sequence or the frame it
 * holds first. An image is cut into the grid of a guess that read it off the file name, the gutters or
 * a strip; a guess of a common size alone leaves it whole.
 */
export function defaultSettings(input: TryInput, guess?: GridGuess): TrySettings {
  const view = viewsFor(input)[0] as TryView;
  const settings: TrySettings = {
    view,
    // the parallax view fits the canvas of the art into the stage, at whatever scale that takes: a
    // pixel zoom would only draw it at a lower resolution
    pixelZoom: view === 'parallax' ? 0 : 2,
    speed: 1,
    placement: 'one',
    paletteRow: 0,
    sway: 48,
    scroll: 32,
  };
  switch (input.kind) {
    case 'image':
      // a common tile size is no evidence of a grid — every image whose sides it divides has one —:
      // such an image opens whole, the GUI holds the guess for one tick of "cut into tiles"
      if (guess && guess.source !== 'whole' && guess.source !== 'common-size') {
        const {tileWidth, tileHeight, margin, spacing} = guess;
        settings.grid = {tileWidth, tileHeight, margin, spacing};
      }
      break;
    case 'aseprite':
      if (input.tags[0] !== undefined) settings.animation = input.tags[0];
      break;
    case 'texturepacker':
      if (input.sequences[0] !== undefined) {
        settings.animation = input.sequences[0];
      } else if (input.frames[0] !== undefined) {
        settings.frame = input.frames[0];
      }
      break;
  }
  return settings;
}
