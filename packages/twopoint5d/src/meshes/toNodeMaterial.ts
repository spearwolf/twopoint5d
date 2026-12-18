import {
  type Material,
  MathUtils,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshPhongNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  MeshToonNodeMaterial,
  type NodeMaterial,
} from 'three/webgpu';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {isObject} from '../utils/isObject.js';

// the node class of each material type three's NodeLibrary#fromMaterial converts and a model is lit by
const NODE_CLASSES: Readonly<Record<string, new () => NodeMaterial>> = {
  MeshBasicMaterial: MeshBasicNodeMaterial,
  MeshLambertMaterial: MeshLambertNodeMaterial,
  MeshPhongMaterial: MeshPhongNodeMaterial,
  MeshStandardMaterial: MeshStandardNodeMaterial,
  MeshPhysicalMaterial: MeshPhysicalNodeMaterial,
  MeshToonMaterial: MeshToonNodeMaterial,
};

/**
 * A node material of its own made from `source`, which stays as it is: a node material is cloned, any
 * other material of a type in `NODE_CLASSES` converted as three's `NodeLibrary#fromMaterial` does it —
 * its node class, every enumerable key copied, then a fresh `uuid`. @internal
 *
 * @throws a `TypeError` in the words of `where` for a material of another type
 */
export function toNodeMaterial(source: Material, where: string): NodeMaterial {
  if ((source as Partial<NodeMaterial>).isNodeMaterial === true) return (source as NodeMaterial).clone();
  const NodeClass = isObject(source) && Object.hasOwn(NODE_CLASSES, source.type) ? NODE_CLASSES[source.type] : undefined;
  if (NodeClass === undefined) {
    throw new TypeError(
      `${where}: cannot draw a ${describeThreeValue(source, 'isMaterial')} with features — a node material or one of MeshBasic, MeshLambert, MeshPhong, MeshStandard, MeshPhysical, MeshToon`,
    );
  }
  const material = new NodeClass();
  const from = source as unknown as Record<string, unknown>;
  const to = material as unknown as Record<string, unknown>;
  for (const key in from) {
    // the listeners of the source stay its own: a renderer that drew it listens for its dispose, and a
    // shared map would release the source with the copy
    if (key !== '_listeners') to[key] = from[key];
  }
  // a uuid of its own in place of the one copied, written through the record: @types/three types it read-only
  to['uuid'] = MathUtils.generateUUID();
  return material;
}
