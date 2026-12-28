import type {GroundTracks, GroundPress} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {Group, Mesh} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import {Comber, type Hunt} from './Comber';
import type {Gait, Paint} from './paint';
import {heightAt} from './plan';
import type {PrintName} from './prints';

/** how deep a comber ducks in full grown grass, so that the tips of its quills stay just under the tips of the blades */
const DUCK = 0.86;
/** the metres between two prints of a lane */
const STRIDE = 0.5;

interface Body {
  readonly comber: Comber;
  readonly figure: Group;
  readonly gait: Gait;
  /** what stands in the grass now: the wedge of the head before it, and the body */
  readonly head: GroundPress;
  readonly trunk: GroundPress;
  way: number;
  tip: number;
}

/** The pack: every comber parts the grass before it, lays it down behind it, and shows a back now and then. */
export class Combers {
  readonly figure = new Group();
  readonly pack: readonly Comber[];
  readonly #bodies: readonly Body[];
  readonly #tracks: GroundTracks<PrintName>;

  constructor(count: number, gltf: GLTF, paint: Paint, tracks: GroundTracks<PrintName>) {
    this.#tracks = tracks;
    const model = gltf.scene.getObjectByName('comber');
    if (!(model instanceof Mesh)) throw new Error('tall-grass: comber.glb has no mesh named "comber"');
    this.#bodies = Array.from({length: count}, (_, i): Body => {
      const gait: Gait = {x: 0, y: 0, z: 0, beat: 0, stretch: 0};
      const figure = new Group();
      const mesh = paint.dress(model.clone());
      mesh.userData = gait;
      figure.add(mesh, paint.inked(mesh));
      this.figure.add(figure);
      return {
        comber: new Comber(new SeededRandom(71 + i * 13), (i % 2 ? 1 : -1) * (14 + i * 3), -14 - i * 9),
        figure,
        gait,
        head: tracks.press({radius: 0.42, push: 1, crush: 0}),
        trunk: tracks.press({radius: 0.5, push: 0.75, crush: 0.55}),
        way: 0,
        tip: 0,
      };
    });
    this.pack = this.#bodies.map(({comber}) => comber);
  }

  /** Moves them. Answers the one that got its prey, if there is one. */
  update(seconds: number, hunt: Hunt): Comber | undefined {
    let caught: Comber | undefined;
    for (const body of this.#bodies) {
      const {comber, figure, gait, head, trunk} = body;
      if (comber.update(seconds, hunt)) caught = comber;
      const {x, z, yaw, speed, leap, rise} = comber;
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];

      const over = Math.sin(leap * Math.PI);
      const cover = hunt.growthAt(x, z);
      const ground = heightAt(x, z);
      figure.position.set(x, ground - DUCK * (1 - rise * 0.62) * (1 - over) + over * 0.95, z);
      // it dives in head first, as it lies on the slope it runs over
      const slope = Math.atan2(heightAt(x + sin, z + cos) - heightAt(x - sin, z - cos), 2);
      body.tip += (-slope - Math.cos(leap * Math.PI) * (leap > 0 ? 0.55 : 0) - body.tip) * (1 - Math.exp(-9 * seconds));
      figure.rotation.set(body.tip, yaw, 0, 'YXZ');
      Object.assign(gait, {x, y: ground, z});
      gait.beat = comber.beat;
      gait.stretch = Math.min(1, speed / 6.5) * (leap > 0 ? 0.5 : 1);

      const presses = leap > 0.12 && leap < 0.88 ? 0 : 1;
      head.x = x + sin * 1.1;
      head.z = z + cos * 1.1;
      trunk.x = x;
      trunk.z = z;
      head.push = presses;
      trunk.push = 0.75 * presses;
      trunk.crush = 0.55 * presses;
      body.way += speed * seconds;
      if (presses && body.way > STRIDE && cover > 0.1) {
        this.#tracks.leave('run', {x: x - sin * 0.6, z: z - cos * 0.6, yaw, length: body.way});
        body.way = 0;
      }
    }
    return caught;
  }
}
