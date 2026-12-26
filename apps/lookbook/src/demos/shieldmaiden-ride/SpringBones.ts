import {type Bone, type Object3D, Quaternion, Vector3} from 'three/webgpu';

/** A ball the strands do not fall into, fixed to a bone. */
export interface SpringBall {
  readonly bone: Object3D;
  readonly offset: Vector3;
  readonly radius: number;
}

export interface SpringSettings {
  /** how strongly a strand returns to its modelled shape: the acceleration per metre it is off, so it swings at √stiffness radians a second */
  readonly stiffness: number;
  /** how fast its swing against the figure dies down, per second */
  readonly damping: number;
  /** the pull of the earth beyond what the modelled shape already hangs by, in m/s² */
  readonly gravity: number;
  /** the acceleration per metre a second of wind */
  readonly wind: number;
}

interface Joint {
  readonly bone: Bone;
  readonly rest: Quaternion;
  /** from the bone to its tip, in the space of the bone */
  readonly axis: Vector3;
  readonly length: number;
  readonly settings: SpringSettings;
  readonly balls: readonly SpringBall[];
  /** 0 at the root of the chain, 1 at its tip */
  readonly along: number;
  readonly phase: number;
  /** from the bone to its tip, in the world: now and a step ago */
  readonly reach: Vector3;
  readonly before: Vector3;
  /** where the bone was a frame ago, its speed then, and the push of its change of speed in this frame */
  readonly root: Vector3;
  readonly speed: Vector3;
  readonly push: Vector3;
}

const STEP = 1 / 90;
/** how much of a change of speed of its bone a strand feels, and the most of it, in m/s² */
const INERTIA = 0.4;
const MAX_PUSH = 45;
const NAME = /^spring_(.+)_(\d+)$/;

const head = new Vector3();
const next = new Vector3();
const want = new Vector3();
const center = new Vector3();
const parentTurn = new Quaternion();
const restTurn = new Quaternion();
const swing = new Quaternion();
const axisWorld = new Vector3();
const scale = new Vector3();

/**
 * Hair, manes, tails and capes: the bones named `spring_<chain>_<index>` of a figure hang on springs. Each bone's tip
 * keeps its own momentum, is drawn back to the shape it was modelled in, falls, catches the wind, keeps its length
 * and stays out of the balls. Runs after the mixer of the figure has posed the rest.
 */
export class SpringBones {
  readonly #joints: Joint[] = [];
  #rest = 0;

  constructor(
    figure: Object3D,
    settingsOf: (chain: string) => {settings: SpringSettings; balls?: readonly SpringBall[]} | undefined,
  ) {
    figure.updateWorldMatrix(true, true);
    const chains = new Map<string, Bone[]>();
    figure.traverse((object) => {
      const match = NAME.exec(object.name);
      if (match === null || !(object as Bone).isBone) return;
      const bones = chains.get(match[1]!) ?? [];
      bones[Number(match[2])] = object as Bone;
      chains.set(match[1]!, bones);
    });
    let count = 0;
    for (const [chain, sparse] of chains) {
      const bones = sparse.filter((bone) => bone !== undefined);
      const wanted = settingsOf(chain);
      if (wanted === undefined) continue;
      bones.forEach((bone, i) => {
        // the last bone has no child: it reaches as far as the one before it
        const child = bones[i + 1];
        const axis = child
          ? child.position.clone()
          : bone.position.lengthSq() > 1e-8
            ? bone.position.clone()
            : new Vector3(0, 0.1, 0);
        if (!child && i > 0) axis.set(0, axis.length(), 0);
        const at = bone.getWorldPosition(new Vector3());
        const reach = bone.localToWorld(axis.clone()).sub(at);
        this.#joints.push({
          bone,
          rest: bone.quaternion.clone(),
          axis: axis.clone().normalize(),
          length: reach.length(),
          settings: wanted.settings,
          balls: wanted.balls ?? [],
          along: (i + 1) / bones.length,
          phase: count * 1.7,
          reach,
          before: reach.clone(),
          root: at,
          speed: new Vector3(),
          push: new Vector3(),
        });
      });
      count++;
    }
  }

  /** the chains found, for a page that wants to know */
  get jointCount(): number {
    return this.#joints.length;
  }

  /** Lets every strand hang where its figure stands now, without the pull of the way there. */
  reset(): void {
    for (const {bone, rest, axis, length, reach, before, root, speed, push} of this.#joints) {
      bone.quaternion.copy(rest);
      bone.updateWorldMatrix(true, false);
      reach.copy(axis).multiplyScalar(length).applyQuaternion(bone.getWorldQuaternion(swing));
      before.copy(reach);
      bone.getWorldPosition(root);
      speed.set(0, 0, 0);
      push.set(0, 0, 0);
    }
  }

  /** `wind` is a speed over the ground, in metres a second. */
  update(delta: number, time: number, wind: Vector3): void {
    this.#rest = Math.min(this.#rest + delta, STEP * 4);
    const steps = Math.floor(this.#rest / STEP);
    this.#rest -= steps * STEP;
    // a frame shorter than a step still carries the strands along with their bones
    for (let step = 0; step < Math.max(steps, 1); step++) {
      this.#step(steps > 0 ? STEP : 0, step === 0 ? delta : 0, time + step * STEP, wind);
    }
  }

  /**
   * One step of `dt` seconds. Everything is reckoned against the bone a strand hangs on, so that the ride itself never
   * tugs at it, only its changes of speed do; those are taken once a frame, `frame` its seconds, 0 for the steps after the first.
   */
  #step(dt: number, frame: number, time: number, wind: Vector3): void {
    for (const {bone, rest, axis, length, settings, balls, along, phase, reach, before, root, speed, push} of this.#joints) {
      bone.parent!.matrixWorld.decompose(center, parentTurn, scale);
      head.copy(bone.position).applyMatrix4(bone.parent!.matrixWorld);
      restTurn.copy(parentTurn).multiply(rest);
      axisWorld.copy(axis).applyQuaternion(restTurn);

      if (frame > 0) {
        next.copy(head).sub(root).divideScalar(frame);
        push
          .copy(speed)
          .sub(next)
          .multiplyScalar(INERTIA / frame)
          .clampLength(0, MAX_PUSH);
        speed.copy(next);
        root.copy(head);
      }
      if (dt > 0) {
        const flutter = Math.sin(time * 7.3 + phase + along * 3) * 0.3 + Math.sin(time * 3.1 + phase * 2) * 0.35;
        const catches = settings.wind * along * (1 + flutter);
        next
          .copy(reach)
          .sub(before)
          .multiplyScalar(Math.exp(-settings.damping * dt));
        want
          .copy(axisWorld)
          .multiplyScalar(length)
          .sub(reach)
          .multiplyScalar(settings.stiffness * (1.25 - along * 0.6));
        want.addScaledVector(wind, catches).add(push);
        want.y -= settings.gravity;
        next.addScaledVector(want, dt * dt).add(reach);
        before.copy(reach);
        reach.copy(next);
      }
      reach.setLength(length);
      for (const {bone: holder, offset, radius} of balls) {
        center.copy(offset).applyMatrix4(holder.matrixWorld).sub(head);
        const gap = reach.distanceTo(center);
        if (gap < radius) reach.sub(center).setLength(radius).add(center).setLength(length);
      }

      want.copy(reach).normalize();
      swing.setFromUnitVectors(axisWorld, want).multiply(restTurn);
      bone.quaternion.copy(parentTurn.invert().multiply(swing));
      bone.updateMatrix();
      bone.matrixWorld.multiplyMatrices(bone.parent!.matrixWorld, bone.matrix);
    }
  }
}
