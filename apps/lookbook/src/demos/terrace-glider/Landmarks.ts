import {
  type GroundShadowMap,
  Map2D,
  Map2DTileRenderer,
  ObjectSquares,
  type ObjectSquare,
  type PlantingBudget,
  RectangularVisibilityArea,
} from '@spearwolf/twopoint5d';
import {vec4, positionWorld, vec3} from 'three/tsl';
import {CatmullRomCurve3, type Material, Mesh, MeshBasicNodeMaterial, type Object3D, TubeGeometry, Vector3} from 'three/webgpu';
import type {Daylight, N} from './daylight';
import {at, gorge} from './gorge';
import {type Land, type LandName, STOREY} from './lands';
import {painted} from './paint';

/** the side of a square, and of the ground around the glider that has its landmarks */
const SQUARE = 256;
const VIEW = 4100;
/** the cables hang from their arms this high above the foot of a pylon, and this far beside its middle */
const ARM = 30;
const APART = 3.4;
const THINGS = ['turbine', 'rotor', 'tower', 'farm', 'pylon', 'cabin'] as const;
type Thing = (typeof THINGS)[number];

/** What the glider flies into: an upright post around a place, up to a height. */
export interface Post {
  x: number;
  z: number;
  radius: number;
  top: number;
}

/** how wide and how high the solid part of a thing is, in metres */
const SOLID: Partial<Record<Thing, [number, number]>> = {turbine: [1.4, 48], tower: [8.5, 63], farm: [5.5, 11], pylon: [3.6, 29]};

interface Cabin {
  model: Object3D;
  line: CatmullRomCurve3;
  /** the part of the way it has gone at the start, and where it goes */
  from: number;
  pace: number;
}

/**
 * What stands on a land in ones and twos: wind turbines on the crests, tower gardens, farms, and cable cars across the
 * gorge. `ObjectSquares` sets them down ahead of the glider and takes them back behind it.
 */
export class Landmarks {
  readonly squares: ObjectSquares;
  readonly #map = new Map2D();
  readonly #tiles: Map2DTileRenderer;
  readonly #models: Record<Thing, Mesh>;
  readonly #materials: Material[] = [];
  readonly posts = new Set<Post>();
  readonly #rotors = new Set<Object3D>();
  readonly #cabins = new Set<Cabin>();
  readonly #cable: Material;
  readonly #land: Land;
  readonly #shadows: GroundShadowMap;

  constructor(
    things: Object3D,
    name: LandName,
    land: Land,
    day: Daylight,
    budget: PlantingBudget,
    shadows: GroundShadowMap,
    sunAt: (position: N) => N,
  ) {
    this.#land = land;
    this.#shadows = shadows;
    this.#models = Object.fromEntries(
      THINGS.map((thing) => {
        const part = things.getObjectByName(thing) as Mesh;
        const material = painted(day, part, sunAt);
        this.#materials.push(material);
        return [thing, new Mesh(part.geometry, material)];
      }),
    ) as Record<Thing, Mesh>;
    const cable = new MeshBasicNodeMaterial({fog: false});
    cable.colorNode = vec4(day.haze(vec3(0.03, 0.035, 0.04), positionWorld), 1);
    this.#cable = cable;
    this.#materials.push(cable);

    const make = {terraces: this.#farmland, city: this.#town, badland: this.#ruins}[name];
    this.squares = new ObjectSquares(make, {budget, seed: 5});
    this.#tiles = new Map2DTileRenderer(this.squares);
    this.#map.tileWidth = this.#map.tileHeight = SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(VIEW, VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  #stand(
    square: ObjectSquare,
    thing: Thing,
    x: number,
    z: number,
    yaw: number,
    y = this.#land.heightAt(x, z),
    casts = true,
  ): Mesh {
    const model = this.#models[thing].clone();
    model.position.set(x, y, z);
    model.rotation.y = yaw;
    square.group.add(model);
    const solid = SOLID[thing];
    if (solid) {
      const post = {x, z, radius: solid[0], top: y + solid[1]};
      this.posts.add(post);
      square.onFree(() => this.posts.delete(post));
    }
    if (casts) {
      model.updateMatrixWorld();
      this.#shadows.addMesh(model);
      square.onFree(() => this.#shadows.removeMesh(model));
    }
    return model;
  }

  #turbine(square: ObjectSquare, x: number, z: number, y: number, yaw: number, turn: number): void {
    this.#stand(square, 'turbine', x, z, yaw, y);
    const rotor = this.#stand(square, 'rotor', x + Math.sin(yaw) * 2.6, z + Math.cos(yaw) * 2.6, yaw, y + 47.6, false);
    rotor.rotation.order = 'YXZ';
    rotor.rotation.z = turn;
    this.#rotors.add(rotor);
    square.onFree(() => this.#rotors.delete(rotor));
  }

  /** The highest of a few places of a square, in from its edges. */
  #crest({x, z, width, depth, random}: ObjectSquare): [number, number, number] {
    let best: [number, number, number] = [x, z, Number.NEGATIVE_INFINITY];
    for (let i = 0; i < 8; i++) {
      const [px, pz] = [x + width * (0.08 + 0.84 * random()), z + depth * (0.08 + 0.84 * random())];
      const height = this.#land.bulk(px, pz);
      if (height > best[2]) best = [px, pz, height];
    }
    return best;
  }

  /** A line of pylons over the gorge, where it runs through the middle of a square; two cabins on their way. */
  #cableway(square: ObjectSquare, reach: number): void {
    let [x, z] = [square.x + square.width / 2, square.z + square.depth / 2];
    for (let i = 0; i < 4; i++) {
      const off = gorge(x, z);
      x -= off * at.z;
      z += off * at.x;
    }
    const inside = x >= square.x && x < square.x + square.width && z >= square.z && z < square.z + square.depth;
    if (!inside) return;
    gorge(x, z);
    const [acrossX, acrossZ] = [at.z, -at.x];
    const yaw = Math.atan2(acrossX, acrossZ);
    const feet = [-2.3 * reach, -reach, reach, 2.3 * reach].map((way) => {
      const [px, pz] = [x + acrossX * way, z + acrossZ * way];
      // on the uphill side of its terrace, so that the foot does not hang over the edge
      return new Vector3(px, this.#land.heightAt(px, pz), pz);
    });
    for (const foot of feet) this.#stand(square, 'pylon', foot.x, foot.z, yaw, foot.y);
    for (const side of [-1, 1]) {
      const points: Vector3[] = [];
      feet.forEach((foot, i) => {
        const here = foot.clone().add(new Vector3(acrossZ * APART * side, ARM, -acrossX * APART * side));
        if (i > 0) {
          const last = points.at(-1)!;
          const sag = last.distanceTo(here) * 0.055;
          for (const t of [0.25, 0.5, 0.75])
            points.push(
              last
                .clone()
                .lerp(here, t)
                .add(new Vector3(0, -4 * sag * t * (1 - t), 0)),
            );
        }
        points.push(here);
      });
      const line = new CatmullRomCurve3(points, false, 'centripetal');
      const geometry = new TubeGeometry(line, 90, 0.16, 4);
      square.group.add(new Mesh(geometry, this.#cable));
      square.onFree(() => geometry.dispose());
      const cabin: Cabin = {model: this.#models.cabin.clone(), line, from: square.random(), pace: side * 11};
      cabin.model.rotation.y = yaw;
      square.group.add(cabin.model);
      this.#cabins.add(cabin);
      square.onFree(() => this.#cabins.delete(cabin));
    }
  }

  readonly #farmland = (square: ObjectSquare): void => {
    const {x, z, width, depth, random, col, row} = square;
    const [cx, cz, top] = this.#crest(square);
    const windy = random();
    const wind = 0.5 + 0.4 * random();
    if (top > 190 && windy < 0.62) this.#turbine(square, cx, cz, this.#land.heightAt(cx, cz), wind, random() * 6);
    if ((col + row) % 3 === 0) this.#cableway(square, 118);
    // farms and towers on the floor of a terrace that is wide enough
    const face = new Float32Array(4);
    const wanted: Thing[] = random() < 0.4 ? ['tower', 'farm', 'farm'] : ['farm', 'farm'];
    for (const thing of wanted) {
      for (let tries = 0; tries < 7; tries++) {
        const [px, pz, turn] = [x + width * random(), z + depth * random(), random()];
        const height = this.#land.bulk(px, pz);
        const [slopeX, slopeZ] = [this.#land.bulk(px + 4, pz) - height, this.#land.bulk(px, pz + 4) - height];
        const steep = Math.hypot(slopeX, slopeZ) / 4;
        this.#land.face(px, pz, height, face);
        if (height < 12 || height > 300 || face[2]! < 0.99 || steep > (thing === 'tower' ? 0.36 : 0.42)) continue;
        // it looks down the slope, its floor as high as the terrace behind it
        const yaw = Math.atan2(-slopeX, -slopeZ) + (turn - 0.5) * 0.3;
        this.#stand(square, thing, px, pz, yaw, STOREY * Math.floor(height / STOREY + 0.3));
        break;
      }
    }
  };

  readonly #town = (square: ObjectSquare): void => {
    const {random, col, row} = square;
    const [cx, cz, top] = this.#crest(square);
    const wind = 0.5 + 0.4 * random();
    if (random() < 0.5 && top > 60) this.#turbine(square, cx, cz, this.#land.heightAt(cx, cz), wind, random() * 6);
    if ((col + row) % 3 === 0) this.#cableway(square, 96);
  };

  /** The badland keeps the pylons; the cables are gone. */
  readonly #ruins = (square: ObjectSquare): void => {
    const {x, z, width, depth, random} = square;
    const [px, pz, lean, turn, there] = [x + width * random(), z + depth * random(), random() - 0.5, random() * 6, random()];
    if (there > 0.35 || Math.abs(gorge(px, pz)) < 80) return;
    const pylon = this.#stand(square, 'pylon', px, pz, turn, this.#land.heightAt(px, pz) - 1, false);
    pylon.rotation.z = lean * 0.5;
    pylon.updateMatrixWorld();
    this.#shadows.addMesh(pylon);
    square.onFree(() => this.#shadows.removeMesh(pylon));
  };

  follow(x: number, z: number): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
  }

  update(seconds: number, time: number): void {
    for (const rotor of this.#rotors) rotor.rotation.z += seconds * 1.35;
    for (const {model, line, from, pace} of this.#cabins) {
      const way = from + (time * pace) / 700;
      const there = 1 - Math.abs(way - 2 * Math.floor(way / 2) - 1); // to the end and back
      line.getPoint(0.02 + there * 0.96, model.position);
      model.position.y -= 6.2;
    }
  }

  dispose(): void {
    this.squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    for (const material of this.#materials) material.dispose();
  }
}
