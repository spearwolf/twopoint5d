import {BufferAttribute, BufferGeometry, DynamicDrawUsage, LineBasicMaterial, LineSegments} from 'three/webgpu';
import type {Box} from './boxes';

const MOST_BOXES = 48;
const CORNERS = 8;

/** The boxes the blows are judged by, drawn over the figures: cyan a body, yellow the reach of a fist. */
export class HitBoxes {
  readonly lines: LineSegments;

  readonly #positions = new BufferAttribute(new Float32Array(MOST_BOXES * CORNERS * 3), 3).setUsage(DynamicDrawUsage);
  readonly #colors = new BufferAttribute(new Float32Array(MOST_BOXES * CORNERS * 3), 3).setUsage(DynamicDrawUsage);
  readonly #geometry = new BufferGeometry();
  readonly #material = new LineBasicMaterial({vertexColors: true, depthTest: false, transparent: true, fog: false});
  #count = 0;

  constructor(renderOrder: number) {
    this.#geometry.setAttribute('position', this.#positions);
    this.#geometry.setAttribute('color', this.#colors);
    this.lines = new LineSegments(this.#geometry, this.#material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = renderOrder;
    this.lines.visible = false;
  }

  begin(): void {
    this.#count = 0;
  }

  add({left, right, bottom, top}: Box, x: number, y: number, strikes: boolean): void {
    if (this.#count >= MOST_BOXES) return;
    const corners = [left, bottom, right, bottom, right, bottom, right, top, right, top, left, top, left, top, left, bottom];
    for (let i = 0; i < CORNERS; i++) {
      const at = this.#count * CORNERS + i;
      this.#positions.setXYZ(at, x + (corners[i * 2] ?? 0), y + (corners[i * 2 + 1] ?? 0), 8);
      if (strikes) this.#colors.setXYZ(at, 1, 0.8, 0.1);
      else this.#colors.setXYZ(at, 0.1, 0.9, 1);
    }
    this.#count += 1;
  }

  end(): void {
    this.#positions.needsUpdate = true;
    this.#colors.needsUpdate = true;
    this.#geometry.setDrawRange(0, this.#count * CORNERS);
  }

  dispose(): void {
    this.lines.removeFromParent();
    this.#geometry.dispose();
    this.#material.dispose();
  }
}
