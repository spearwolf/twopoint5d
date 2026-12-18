import type {ImpostorSheet} from '@spearwolf/twopoint5d';
import {color, float, sRGBTransferOETF, texture, uv, vec4} from 'three/tsl';
import {MeshBasicNodeMaterial, type Node, QuadMesh, RenderTarget, type WebGPURenderer} from 'three/webgpu';
import type {SheetCells} from './diagnostics';
import {PICTURE_INKS} from './palmInks';

/** what the empty texels of a sheet show: the pale sand */
const GROUND = '#ead2b4';

/**
 * A small view of the sheets in a 2D canvas: each sheet is drawn once after its bake into a picture of the
 * size of the canvas and read back, and the three cells a palm is blended from are marked over it, each in
 * the ink of the weights view, filled by its weight. The canvas has to be square, with a side whose bytes
 * fill whole rows of 256 bytes — a multiple of 64 pixels — as WebGPU reads a texture back.
 */
export class SheetView {
  readonly #canvas: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  #pictures: ImageData[] = [];
  #views = 0;
  #shown = '';

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('SheetView: the canvas gives no 2D context');
    this.#context = context;
  }

  /**
   * Draws each of `sheets` into a picture of the canvas and keeps it; nothing of it stays on the GPU. Stops
   * where `gone()` says the page has let go of the renderer and the sheets meanwhile.
   */
  async load(renderer: WebGPURenderer, sheets: readonly ImpostorSheet[], gone: () => boolean): Promise<void> {
    this.clear();
    const side = this.#canvas.width;
    const target = new RenderTarget(side, side);
    const material = new MeshBasicNodeMaterial();
    const quad = new QuadMesh(material);
    // WebGL reads the rows back from the bottom up
    const upsideDown = (renderer.backend as {isWebGLBackend?: boolean}).isWebGLBackend === true;
    const pictures: ImageData[] = [];
    try {
      for (const sheet of sheets) {
        if (gone()) return;
        // the sheet is read at the mip level of the size it is shown at, premultiplied over the ground
        const level = Math.max(0, Math.log2((sheet.views * sheet.cellSize) / side));
        const texel = texture(sheet.options.textures.impostorColor, uv()).level(float(level));
        const over = texel.rgb.add(color(GROUND).mul(texel.a.oneMinus())) as unknown as Node<'vec3'>;
        // a target of its own is written linear: the picture is encoded as the canvas shows it
        material.colorNode = vec4(sRGBTransferOETF(over) as unknown as Node<'vec3'>, 1);
        material.needsUpdate = true;
        const before = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        try {
          quad.render(renderer);
        } finally {
          renderer.setRenderTarget(before);
        }
        const read = await renderer.readRenderTargetPixelsAsync(target, 0, 0, side, side);
        if (gone()) return;
        const pixels = new Uint8ClampedArray(read.buffer, read.byteOffset, read.byteLength);
        const picture = new ImageData(side, side);
        for (let row = 0; row < side; row++) {
          const from = (upsideDown ? side - 1 - row : row) * side * 4;
          picture.data.set(pixels.subarray(from, from + side * 4), row * side * 4);
        }
        pictures.push(picture);
      }
    } finally {
      target.dispose();
      material.dispose();
    }
    this.#pictures = pictures;
    this.#views = sheets[0]?.views ?? 0;
  }

  /** Shows the sheet of `growth` with the three `cells` marked, or nothing for no growth. */
  show(growth: number | undefined, cells?: SheetCells): void {
    const picture = growth === undefined ? undefined : this.#pictures[growth];
    const key =
      picture === undefined || cells === undefined ? '' : `${growth} ${cells.cells} ${cells.weights.map((w) => w.toFixed(2))}`;
    if (key === this.#shown) return;
    this.#shown = key;
    const context = this.#context;
    const side = this.#canvas.width;
    context.clearRect(0, 0, side, side);
    if (picture === undefined || cells === undefined) return;
    context.putImageData(picture, 0, 0);
    const cell = side / this.#views;
    const line = Math.max(2, Math.round(side / 160));
    context.lineWidth = line;
    cells.cells.forEach(([i, j], k) => {
      context.globalAlpha = 0.15 + 0.5 * cells.weights[k]!;
      context.fillStyle = PICTURE_INKS[k]!;
      context.fillRect(i * cell, j * cell, cell, cell);
      context.globalAlpha = 1;
      context.strokeStyle = PICTURE_INKS[k]!;
      context.strokeRect(i * cell + line / 2, j * cell + line / 2, cell - line, cell - line);
    });
  }

  /** Forgets the pictures, as their sheets are about to go. */
  clear(): void {
    this.#pictures = [];
    this.show(undefined);
  }
}
