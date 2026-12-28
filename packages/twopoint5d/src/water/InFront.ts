import type {Material, Mesh, Object3D} from 'three/webgpu';

/** The drawing order of a water: after every opaque object of its group. */
export const WATER_ORDER = 1e6;
/** What an object drawn after every water has on top of its own order. */
const LIFT = 1e9;

const isOpaqueMesh = (object: Object3D): boolean => {
  const material = (object as Partial<Mesh>).material as Material | Material[] | undefined;
  if (material === undefined) return false;
  return Array.isArray(material) ? material.some(({transparent}) => !transparent) : !material.transparent;
};

/**
 * Keeps an object, with all it holds and all that is hung into it later, drawn after the waters. The order goes onto the
 * meshes: three.js sorts by the order of the nearest `Group` first, and one inside the object starts again at 0. It is
 * added to the order a mesh has, so the parts keep their order among each other, and two waters that both lift an
 * object undo each its own.
 *
 * Transparent meshes are left alone: they come after all opaque ones anyway, and another order would shuffle them.
 */
export class InFront {
  readonly #root: Object3D;
  readonly #lifted = new Set<Object3D>();

  constructor(root: Object3D) {
    this.#root = root;
    this.#lift(root);
  }

  release(): void {
    this.#drop(this.#root);
  }

  readonly #onAdded = ({child}: {child: Object3D}): void => this.#lift(child);
  readonly #onRemoved = ({child}: {child: Object3D}): void => this.#drop(child);

  #lift(object: Object3D): void {
    object.traverse((part) => {
      part.addEventListener('childadded', this.#onAdded);
      part.addEventListener('childremoved', this.#onRemoved);
      if (this.#lifted.has(part) || !isOpaqueMesh(part)) return;
      this.#lifted.add(part);
      part.renderOrder += LIFT;
    });
  }

  #drop(object: Object3D): void {
    object.traverse((part) => {
      part.removeEventListener('childadded', this.#onAdded);
      part.removeEventListener('childremoved', this.#onRemoved);
      // an order the page has written since is the page's
      if (this.#lifted.delete(part) && part.renderOrder > LIFT / 2) part.renderOrder -= LIFT;
    });
  }
}
