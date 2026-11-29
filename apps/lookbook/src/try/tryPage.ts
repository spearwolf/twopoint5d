// The Probierstube at /try/: a drop of the visitor's own art, one live renderer that draws it, a
// lil-gui panel of the settings and the code that builds the same scene. Every file is read in the
// browser (readDrop.ts); the only requests the page makes are for its own samples.
import {Display} from '@spearwolf/twopoint5d';
import GUI from 'lil-gui';
import type {WebGPURenderer} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import {classifyDrop, type DroppedImage, type TryInput} from './classifyDrop.js';
import {type GridGuess, guessGrid} from './guessGrid.js';
import {type DropAssets, readDrop} from './readDrop.js';
import {spriteScene} from './scenes/spriteScene.js';
import type {TryScene, TrySceneBuilder} from './scenes/types.js';
import {defaultSettings, type TrySettings, type TryView, viewsFor} from './settings.js';
import {tryCode} from './tryCode.js';

/** The views the page can draw so far; `viewsFor()` is filtered by them. */
const BUILDERS: Partial<Record<TryView, TrySceneBuilder>> = {sprite: spriteScene};

// how long the settings rest before the scene is built anew, in ms
const DEBOUNCE = 150;

const VIEW_LABELS: Record<TryView, string> = {
  sprite: 'sprites',
  billboard: 'billboards',
  parallax: 'parallax',
  'tile-grid': 'tile grid',
};

const KIND_LABELS: Record<TryInput['kind'], string> = {
  image: 'an image',
  aseprite: 'an Aseprite sheet',
  'aseprite-layers': 'an Aseprite file split by layers',
  texturepacker: 'a TexturePacker atlas',
  'layer-files': 'layered art',
};

// the option of the animation picker that stands for no tag or sequence: every frame, or one frame
const NO_ANIMATION = '\u0000';

interface CatalogLink {
  href: string;
  title: string;
}

/** A drop the page has read and accepted, and the settings the GUI edits for it. */
interface Drop {
  input: TryInput;
  assets: DropAssets;
  palette?: number[];
  guess?: GridGuess;
  views: TryView[];
  settings: TrySettings;
}

const imagesOf = (input: TryInput): DroppedImage[] => (input.kind === 'layer-files' ? input.images : [input.image]);

// the side of the largest texture WebGPU promises on every device: the code the page writes runs on
// the visitor's own page as well, on whatever device that meets
const PORTABLE_TEXTURE_SIZE = 8192;

/** The largest texture the page loads: what the device behind `renderer` takes, at most {@link PORTABLE_TEXTURE_SIZE}. */
const maxTextureSizeOf = (renderer: WebGPURenderer): number => {
  const backend = renderer.backend as unknown as {
    device?: {limits?: {maxTextureDimension2D?: number}} | null;
    gl?: WebGL2RenderingContext;
  };
  const limit: unknown = backend.device?.limits?.maxTextureDimension2D ?? backend.gl?.getParameter(backend.gl.MAX_TEXTURE_SIZE);
  return typeof limit === 'number' && limit > 0 ? Math.min(limit, PORTABLE_TEXTURE_SIZE) : PORTABLE_TEXTURE_SIZE;
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const query = <E extends Element>(root: ParentNode, selector: string): E => {
  const element = root.querySelector<E>(selector);
  if (!element) throw new Error(`tryPage: the page has no ${selector}`);
  return element;
};

/** Starts the Probierstube in the element that carries `data-try`. */
export function mountTryPage(root: HTMLElement): void {
  const stageEl = query<HTMLElement>(root, '[data-try-stage]');
  const canvas = query<HTMLCanvasElement>(stageEl, 'canvas');
  const guiEl = query<HTMLElement>(stageEl, '[data-try-gui]');
  const alertEl = query<HTMLElement>(stageEl, '[data-try-alert]');
  const alertText = query<HTMLElement>(alertEl, '[data-try-alert-text]');
  const codeEl = query<HTMLElement>(root, '[data-try-code]');
  const copyButton = query<HTMLButtonElement>(root, '[data-try-copy]');
  const linksEl = query<HTMLElement>(root, '[data-try-links]');
  const summaryEl = query<HTMLElement>(root, '[data-try-summary]');
  const catalog = JSON.parse(root.dataset['catalog'] ?? '{}') as Record<string, CatalogLink>;

  // --- the one display ------------------------------------------------------------------------

  const display = new Display(canvas);
  const ready = display.start();

  // `since` is the time of the display when the scene was swapped in: the scene's time starts there
  let shown: {drop: Drop; scene: TryScene; since: number} | undefined;
  // the drop read last; its assets stay until another one takes its place
  let latest: Drop | undefined;

  display.onResize(({width, height}) => shown?.scene.resize(width, height));
  display.onRenderFrame(({renderer, now, deltaTime}) => {
    if (!shown) return;
    if (Number.isNaN(shown.since)) shown.since = now;
    shown.scene.renderFrame(renderer, now - shown.since, deltaTime);
  });

  // --- messages -------------------------------------------------------------------------------

  const showAlert = (message: string) => {
    alertText.textContent = message;
    alertEl.hidden = false;
  };
  const hideAlert = () => {
    alertEl.hidden = true;
    alertText.textContent = '';
  };
  query<HTMLButtonElement>(alertEl, '[data-try-alert-close]').addEventListener('click', hideAlert);

  /** Revokes the object URLs of a drop that is neither shown nor the one read last. */
  const releaseUnused = (drop: Drop) => {
    if (drop !== shown?.drop && drop !== latest) drop.assets.revoke();
  };

  // --- the code panel -------------------------------------------------------------------------

  const writeCode = (drop: Drop, settings: TrySettings) => {
    const {code, refs} = tryCode(drop.input, settings, drop.palette);
    codeEl.textContent = code;
    linksEl.replaceChildren(
      ...refs.flatMap((ref) => {
        const link = catalog[ref];
        if (!link) return [];
        const item = document.createElement('li');
        const anchor = document.createElement('a');
        anchor.href = link.href;
        anchor.textContent = link.title;
        item.append(anchor);
        return [item];
      }),
    );
    const names = imagesOf(drop.input).map((image) => image.name);
    if ('jsonName' in drop.input) names.unshift(drop.input.jsonName);
    summaryEl.textContent = `${names.join(' + ')} — ${KIND_LABELS[drop.input.kind]}, shown as ${VIEW_LABELS[settings.view]}`;
  };

  copyButton.addEventListener('click', () => {
    void navigator.clipboard.writeText(codeEl.textContent ?? '').then(
      () => {
        copyButton.textContent = 'Copied';
        setTimeout(() => {
          copyButton.textContent = 'Copy';
        }, 1500);
      },
      () => showAlert('The browser did not let the page write to the clipboard.'),
    );
  });

  // --- building and swapping ------------------------------------------------------------------

  let buildNo = 0;

  async function build(drop: Drop): Promise<void> {
    const no = ++buildNo;
    const settings = structuredClone(drop.settings);
    const builder = BUILDERS[settings.view];
    await ready;
    const renderer = display.renderer;
    if (!builder || !renderer || display.isDisposed) return;
    let scene: TryScene;
    try {
      scene = await builder({
        renderer,
        input: drop.input,
        assets: drop.assets,
        settings,
        palette: drop.palette,
        width: display.width,
        height: display.height,
      });
    } catch (error) {
      if (no === buildNo) {
        showAlert(`The page could not draw this drop: ${messageOf(error)}`);
        if (drop === latest && drop !== shown?.drop) latest = shown?.drop;
      }
      releaseUnused(drop);
      return;
    }
    // a later build, or the end of the page, has overtaken this one
    if (no !== buildNo || display.isDisposed) {
      scene.dispose();
      releaseUnused(drop);
      return;
    }
    const previous = shown;
    display.pixelZoom = settings.pixelZoom;
    scene.resize(display.width, display.height);
    shown = {drop, scene, since: Number.NaN};
    previous?.scene.dispose();
    if (previous && previous.drop !== drop) releaseUnused(previous.drop);
    if (previous?.drop !== drop) buildGui(drop);
    writeCode(drop, settings);
    hideAlert();
    root.dataset['state'] = 'shown';
  }

  let debounce: ReturnType<typeof setTimeout> | undefined;
  const rebuildSoon = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      if (shown) void build(shown.drop);
    }, DEBOUNCE);
  };

  // --- the settings ---------------------------------------------------------------------------

  let gui: GUI | undefined;

  function buildGui(drop: Drop): void {
    gui?.destroy();
    const panel = new GUI({container: guiEl, title: 'Settings'});
    gui = panel;
    const s = drop.settings;
    const {input} = drop;
    const visibility: (() => void)[] = [];
    const changed = () => {
      for (const update of visibility) update();
      rebuildSoon();
    };

    if (drop.views.length > 1) {
      panel
        .add(s, 'view', Object.fromEntries(drop.views.map((view) => [VIEW_LABELS[view], view])))
        .name('view')
        .onChange(changed);
    }
    panel.add(s, 'pixelZoom', {off: 0, '1×': 1, '2×': 2, '3×': 3, '4×': 4}).name('pixel zoom').onChange(changed);

    const sprites = () => s.view === 'sprite' || s.view === 'billboard';
    const animated = (): boolean => {
      if (!sprites()) return false;
      if (input.kind === 'image') return s.grid !== undefined;
      if (input.kind === 'texturepacker') return s.animation !== undefined;
      return input.kind === 'aseprite';
    };

    if (input.kind === 'aseprite' || (input.kind === 'texturepacker' && input.sequences.length > 0)) {
      const names = input.kind === 'aseprite' ? input.tags : input.sequences;
      const proxy = {animation: s.animation ?? NO_ANIMATION};
      const options = Object.fromEntries([
        ...names.map((name) => [name, name]),
        [input.kind === 'aseprite' ? 'every frame' : 'one frame', NO_ANIMATION],
      ]);
      const picker = panel
        .add(proxy, 'animation', options)
        .name(input.kind === 'aseprite' ? 'animation' : 'sequence')
        .onChange((value: string) => {
          if (value === NO_ANIMATION) delete s.animation;
          else s.animation = value;
          changed();
        });
      visibility.push(() => picker.show(sprites()));
    }
    if (input.kind === 'texturepacker') {
      s.frame ??= input.frames[0];
      const picker = panel.add(s, 'frame', input.frames).name('frame').onChange(changed);
      visibility.push(() => picker.show(sprites() && s.animation === undefined));
    }

    const speed = panel.add(s, 'speed', 0.25, 4, 0.25).name('speed').onChange(changed);
    visibility.push(() => speed.show(animated()));

    const placement = panel
      .add(s, 'placement', {'one sprite': 'one', 'a row of five': 'row', 'a crowd of 24': 'crowd'})
      .name('placement')
      .onChange(changed);
    visibility.push(() => placement.show(sprites()));

    if (drop.palette) {
      const row = panel
        .add(s, 'paletteRow', {'as painted': 0, 'hue +90°': 1, 'hue +180°': 2, 'hue +270°': 3})
        .name('palette')
        .onChange(changed);
      visibility.push(() => row.show(sprites()));
    }

    if (input.kind === 'image') {
      const {width, height} = input.image;
      const folder = panel.addFolder('grid');
      const fallback = drop.guess && drop.guess.source !== 'whole' ? drop.guess : undefined;
      const grid = {
        tiles: s.grid !== undefined,
        ...(s.grid ?? {
          tileWidth: fallback?.tileWidth ?? Math.min(width, 64),
          tileHeight: fallback?.tileHeight ?? Math.min(height, 64),
          margin: fallback?.margin ?? 0,
          spacing: fallback?.spacing ?? 0,
        }),
      };
      const apply = () => {
        if (grid.tiles) {
          const {tileWidth, tileHeight, margin, spacing} = grid;
          s.grid = {tileWidth, tileHeight, margin, spacing};
        } else {
          delete s.grid;
        }
        changed();
      };
      folder.add(grid, 'tiles').name('cut into tiles').onChange(apply);
      const fields = [
        folder.add(grid, 'tileWidth', 1, width, 1).name('tile width'),
        folder.add(grid, 'tileHeight', 1, height, 1).name('tile height'),
        folder.add(grid, 'margin', 0, Math.floor(Math.min(width, height) / 2), 1).name('margin'),
        folder.add(grid, 'spacing', 0, Math.floor(Math.min(width, height) / 2), 1).name('spacing'),
      ];
      for (const field of fields) field.onChange(apply);
      visibility.push(() => {
        for (const field of fields) field.show(grid.tiles);
      });
    }

    const sway = panel.add(s, 'sway', 0, 200, 1).name('sway').onChange(changed);
    visibility.push(() => sway.show(s.view === 'parallax'));
    const scroll = panel.add(s, 'scroll', 0, 256, 1).name('scroll').onChange(changed);
    visibility.push(() => scroll.show(s.view === 'tile-grid'));

    for (const update of visibility) update();
    // a phone has no room beside the panel: it starts closed there
    if (window.matchMedia('(width < 40rem)').matches) panel.close();
  }

  // --- a drop ---------------------------------------------------------------------------------

  let dropNo = 0;

  async function take(files: File[]): Promise<void> {
    if (files.length === 0) return;
    const no = ++dropNo;
    let read: Awaited<ReturnType<typeof readDrop>>;
    try {
      read = await readDrop(files);
    } catch (error) {
      if (no === dropNo) showAlert(messageOf(error));
      return;
    }
    if (no !== dropNo) return;
    const result = classifyDrop(read.dropped);
    if (result.kind === 'refused') {
      showAlert(result.message);
      return;
    }
    const views = viewsFor(result).filter((view) => BUILDERS[view] !== undefined);
    if (views.length === 0) {
      showAlert(`This is ${KIND_LABELS[result.kind]}, which the page shows as parallax; that view is not on the page yet.`);
      return;
    }
    await ready;
    const max = display.renderer ? maxTextureSizeOf(display.renderer) : PORTABLE_TEXTURE_SIZE;
    const tooLarge = imagesOf(result).find((i) => i.width > max || i.height > max);
    if (tooLarge) {
      showAlert(
        `${tooLarge.name} is ${tooLarge.width}×${tooLarge.height} pixels; a texture may be at most ${max} pixels on a side.`,
      );
      return;
    }

    const firstImage = imagesOf(result)[0];
    const pixels = firstImage ? read.pixels.get(firstImage.name) : undefined;
    const guess = result.kind === 'image' ? guessGrid({...result.image, ...pixels}) : undefined;
    const settings = defaultSettings(result, guess);
    if (!views.includes(settings.view)) settings.view = views[0] as TryView;
    const drop: Drop = {input: result, assets: read.assets, palette: pixels?.palette, guess, views, settings};
    const before = latest;
    latest = drop;
    if (before) releaseUnused(before);
    await build(drop);
  }

  // every drop on the page lands here: a file dropped beside the stage would otherwise replace the page
  window.addEventListener('dragover', (event) => {
    event.preventDefault();
    stageEl.dataset['dragging'] = '';
  });
  window.addEventListener('dragleave', (event) => {
    if (event.relatedTarget === null) delete stageEl.dataset['dragging'];
  });
  window.addEventListener('drop', (event) => {
    event.preventDefault();
    delete stageEl.dataset['dragging'];
    void take([...(event.dataTransfer?.files ?? [])]);
  });

  for (const input of root.querySelectorAll<HTMLInputElement>('input[type="file"]')) {
    input.addEventListener('change', () => {
      void take([...(input.files ?? [])]);
      // the same files chosen again are a change as well
      input.value = '';
    });
  }

  // the samples are the page's own files: fetched from the site, then read like a drop
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-try-sample]')) {
    const view = button.dataset['view'] as TryView | undefined;
    if (view && BUILDERS[view] === undefined) {
      button.hidden = true;
      continue;
    }
    button.addEventListener('click', async () => {
      const paths = JSON.parse(button.dataset['files'] ?? '[]') as string[];
      try {
        const files = await Promise.all(
          paths.map(async (path) => {
            const response = await fetch(assetsUrl(path));
            if (!response.ok) throw new Error(`${path} did not load (${response.status}).`);
            const blob = await response.blob();
            return new File([blob], path.slice(path.lastIndexOf('/') + 1), {type: blob.type});
          }),
        );
        await take(files);
      } catch (error) {
        showAlert(messageOf(error));
      }
    });
  }

  if (new URLSearchParams(location.search).get('debug') === '1') {
    Object.assign(window, {
      __try: {
        display,
        get renderer() {
          return display.renderer;
        },
        get scene() {
          return shown?.scene;
        },
        get settings() {
          return shown?.drop.settings;
        },
      },
    });
  }
}
