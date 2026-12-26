import {attribute} from 'three/tsl';
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  DoubleSide,
  LoopOnce,
  LoopRepeat,
  type Material,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  SkinnedMesh,
} from 'three/webgpu';
import type {Atmosphere, N} from './atmosphere';
import {inkMaterial, paintedRegions, plainRegions, toonMaterial} from './toon';

/** what the name of an ink hull starts with */
export const INK = 'ink_';

/** Takes the materials of a glTF figure over into cel shading, each part with an ink line around it. */
export function dress(
  figure: Object3D,
  air: Atmosphere,
  options: {tintOf?: (name: string) => N | undefined; ink?: boolean; culled?: boolean} = {},
): Material[] {
  const made: Material[] = [];
  const dressed = new Map<string, {toon: Material; ink: Material | undefined}>();
  const parts: Mesh[] = [];
  figure.traverse((object) => {
    if (object instanceof Mesh) parts.push(object);
  });
  for (const part of parts) {
    const source = part.material as MeshStandardMaterial;
    const painted = part.geometry.hasAttribute('color');
    const thin = source.side === DoubleSide;
    const key = `${source.uuid}/${painted}/${part.name.split('_')[0]}`;
    let look = dressed.get(key);
    if (look === undefined) {
      const tint = options.tintOf?.(part.name);
      const toon = toonMaterial(air, {
        map: source.map,
        tint,
        regions: painted ? paintedRegions() : plainRegions(),
        side: source.side,
        alphaTest: source.alphaTest,
        unlit: source.name === 'eyes',
      });
      const weight: N = painted ? (attribute('color', 'vec4') as N).a : undefined;
      const ink =
        thin || options.ink === false || source.name === 'eyes' ? undefined : inkMaterial(air, {map: source.map, tint, weight});
      made.push(toon);
      if (ink) made.push(ink);
      look = {toon, ink};
      dressed.set(key, look);
    }
    part.material = look.toon;
    // a skinned figure leaves the sphere of its rest pose; what stands still keeps to it
    part.frustumCulled = options.culled === true;
    if (look.ink === undefined) continue;
    let hull: Mesh;
    if (part instanceof SkinnedMesh) {
      const skin = new SkinnedMesh(part.geometry, look.ink);
      skin.bindMode = part.bindMode;
      skin.bind(part.skeleton, part.bindMatrix);
      hull = skin;
    } else {
      hull = new Mesh(part.geometry, look.ink);
    }
    hull.name = `${INK}${part.name}`;
    hull.position.copy(part.position);
    hull.quaternion.copy(part.quaternion);
    hull.scale.copy(part.scale);
    hull.frustumCulled = false;
    part.parent!.add(hull);
  }
  return made;
}

/** The clips of a figure, blended by weights and set to a phase by hand, so that several figures keep one beat. */
export class ClipBlend {
  readonly mixer: AnimationMixer;
  readonly #actions = new Map<string, AnimationAction>();

  constructor(figure: Object3D, clips: readonly AnimationClip[]) {
    this.mixer = new AnimationMixer(figure);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      action.setEffectiveWeight(0);
      this.#actions.set(clip.name, action);
    }
  }

  has(name: string): boolean {
    return this.#actions.has(name);
  }

  /** Shows `name` at `phase` of its length, 0 to 1, with `weight`. */
  pose(name: string, phase: number, weight: number): void {
    const action = this.#actions.get(name);
    if (action === undefined) return;
    if (weight <= 0.0005) {
      if (action.isRunning() || action.getEffectiveWeight() > 0) {
        action.setEffectiveWeight(0);
        action.stop();
      }
      return;
    }
    if (!action.isRunning()) action.reset().play();
    action.setLoop(phase >= 1 ? LoopOnce : LoopRepeat, Number.POSITIVE_INFINITY);
    action.paused = false;
    action.clampWhenFinished = true;
    action.timeScale = 0;
    action.setEffectiveWeight(weight);
    // a hair before its end, where a loop would wrap to its start
    action.time = Math.min(phase, 0.9999) * action.getClip().duration;
  }

  durationOf(name: string): number {
    return this.#actions.get(name)?.getClip().duration ?? 1;
  }

  /** Writes the blended pose into the bones. */
  apply(): void {
    this.mixer.update(0);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot() as Object3D);
  }
}
