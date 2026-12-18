import type {VertexObjectDescription, VO} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';

/**
 * The pool of the instances of a `FeatureMeshes`: it marks an attribute for upload by the name of its
 * feature as well, also where the geometry stores it under a name of its own — `touchVO(instance,
 * 'color')` marks the `instance_color` of a `Tint` beside the vertex colours of a model. @internal
 */
export class FeatureMeshesPool<VOType = VO> extends VertexObjectPool<VOType> {
  readonly #geometryNameOf: ReadonlyMap<string, string>;

  /** @param geometryNameOf the geometry name of each attribute stored under a name of its own, by feature name */
  constructor(description: VertexObjectDescription, capacity: number, geometryNameOf: ReadonlyMap<string, string>) {
    super(description, capacity);
    this.#geometryNameOf = geometryNameOf;
  }

  /**
   * Marks the slot of `vo` for upload, as `VertexObjectPool#touchVO()` does; a name is the attribute
   * name of a feature or of the geometry.
   */
  override touchVO(vo: VO, ...attrNames: string[]): void;
  override touchVO(vo: VO): void {
    // read through `arguments` rather than the rest parameter of the signature, as the pool does:
    // docs/architecture.md, `vertex-objects/`
    // biome-ignore lint/complexity/noArguments: only the count is read, see the comment above
    if (arguments.length === 1) {
      super.touchVO(vo);
      return;
    }
    // biome-ignore lint/complexity/noArguments: see the comment above
    for (let i = 1; i < arguments.length; i++) {
      // biome-ignore lint/complexity/noArguments: see the comment above
      const name = arguments[i] as string;
      super.touchVO(vo, this.#geometryNameOf.get(name) ?? name);
    }
  }
}
