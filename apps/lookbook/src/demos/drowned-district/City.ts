import {
  attribute,
  faceDirection,
  float,
  mix,
  mx_noise_float,
  normalWorld,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {DoubleSide, Mesh, MeshBasicNodeMaterial, type Scene, type Texture, Vector3} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {CityLight} from './CityLight';
import {ALWAYS, cell, type InAges, Kit, NEON_RANGE, type Patch, type Weathering} from './Kit';
import {forEachLight} from './neon';
import {BARRIER, BED, BRIDGES, CANALS, FLOOR, inside, SIGNS, type Sign, TOWERS, type Tower} from './plan';
import type {Caster} from './SunMap';
import type {N, TimeSweep} from './TimeSweep';

/** Where each sign lies in the picture, in its pixels of 1200 × 800: the left edge and the width. */
const SIGN_COLUMNS = [
  [12, 138],
  [163, 135],
  [312, 135],
  [460, 135],
  [609, 136],
  [758, 137],
  [908, 136],
  [1056, 133],
] as const;
/** the width of a sign to its height */
const SIGN_SHAPE = 0.176;

const RUIN: InAges = [0, 1, 1];
const NEON: InAges = [1, 0, 0];
const STANDING: InAges = [1, 0, 1];

/** cells of the painted sheets */
const LIT = [0, 1, 2, 3];
const DARK = [4, 5, 5, 6, 7];
const CONCRETE = 8;
const PIPES = 9;
const RIBBED = 10;
const WALLS = [8, 8, 9, 10, 11, 12, 13, 14, 15];
/** the glass within the painted frame of a window */
const PANE: Patch = [0.12, 0.135, 0.78, 0.735];
/** plain dark steel, off the frame of the first window */
const STEEL = cell(0, [0.2, 0.02, 0.6, 0.06]);
const PIPE = cell(PIPES, [0.12, 0.1, 0.1, 0.8]);

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A smooth value of a place, 0 to 1, for the crowns of the ruins. */
const wobble = (x: number, z: number, seed: number): number =>
  0.5 + 0.25 * Math.sin(x * 0.61 + seed) * Math.sin(z * 0.47 + seed * 2.3) + 0.25 * Math.sin((x - z) * 0.29 + seed * 1.7);

/** The neon and the ruin of the whole plan. */
class Fate implements Weathering {
  /** where something has struck a tower: x, y, z and how far it tore the wall away */
  readonly #bites: {readonly place: Vector3; readonly reach: number}[] = [];
  tower: {readonly plan: Tower; readonly seed: number} | undefined;

  constructor(random: SeededRandom) {
    for (const {x0, z0, x1, z1, floors, left} of TOWERS) {
      const top = BED + floors * FLOOR * left;
      for (let i = 0; i < 6; i++) {
        const side = random.next();
        const [along, across] = [random.next(), random.next() < 0.5 ? 0 : 1];
        const place =
          side < 0.65 ? at(across ? x1 : x0, 0, z0 + (z1 - z0) * along) : at(x0 + (x1 - x0) * along, 0, across ? z1 : z0);
        place.y = 5 + random.next() * Math.max(4, top - 7);
        this.#bites.push({place, reach: random.range(2.6, 6.2)});
      }
    }
    // the middle of each bridge has fallen
    for (const {x0, x1, y, z} of BRIDGES)
      this.#bites.push({place: at((x0 + x1) / 2 + random.range(-3, 3), y, z), reach: random.range(2, 4)});
  }

  neonAt(point: Vector3, normal: Vector3, into: Vector3): void {
    forEachLight(point.x, point.y, point.z, ([r, g, b], strength, dx, dy, dz) => {
      const facing = Math.max(0, dx * normal.x + dy * normal.y + dz * normal.z) * 0.75 + 0.25;
      into.x += r * strength * facing;
      into.y += g * strength * facing;
      into.z += b * strength * facing;
    });
  }

  goneAt(point: Vector3): number {
    let gone = -1;
    if (this.tower !== undefined) {
      const {plan, seed} = this.tower;
      const crown = BED + plan.floors * FLOOR * (plan.left + (wobble(point.x, point.z, seed) - 0.5) * 0.55);
      gone = (point.y - crown) / FLOOR;
    }
    for (const {place, reach} of this.#bites) gone = Math.max(gone, (reach - point.distanceTo(place)) / FLOOR);
    return gone;
  }
}

/** The four walls of a storey, each as the way along it and the way out of it. */
const SIDES = [
  {along: at(1, 0, 0), out: at(0, 0, 1)},
  {along: at(0, 0, -1), out: at(1, 0, 0)},
  {along: at(-1, 0, 0), out: at(0, 0, -1)},
  {along: at(0, 0, 1), out: at(-1, 0, 0)},
] as const;

/** Above and below: a pilaster goes on in the storey over it. */
const ENDS = [at(0, 1, 0), at(0, -1, 0)];

/** Whether nothing stands at a place at a height. */
function isOpen(x: number, y: number, z: number): boolean {
  return !TOWERS.some((tower) => inside(tower, x, z) && y < BED + tower.floors * FLOOR);
}

/** Whether a wall is seen from the water: a canal lies before it, and nothing between them. */
function isFront(middle: Vector3, out: Vector3): boolean {
  for (let away = 2; away <= 14; away += 3) {
    const [x, z] = [middle.x + out.x * away, middle.z + out.z * away];
    if (!isOpen(x, middle.y, z)) return false;
    if (CANALS.some((canal) => inside(canal, x, z))) return true;
  }
  return false;
}

/**
 * The district: the same towers in three ages. One geometry holds the pieces of all of them — bays, slabs, signs,
 * bridges —, and the front of time lets each piece grow or shrink as it passes; what the ruin took from the walls is
 * cut out of them in the fragment stage, and behind the holes lie the floors.
 */
export class City {
  /** What throws shadows. */
  readonly casters: Caster[] = [];
  readonly meshes: Mesh[] = [];
  readonly #flicker = uniform(1);
  readonly #seconds = uniform(0);

  constructor(scene: Scene, store: {walls: readonly Texture[]; signs: Texture}, sweep: TimeSweep, light: CityLight) {
    const random = new SeededRandom(2091);
    const fate = new Fate(random);
    const walls = new Kit(fate);
    TOWERS.forEach((tower, i) => {
      fate.tower = {plan: tower, seed: i * 1.37};
      this.#raise(walls, tower, random);
    });
    fate.tower = undefined;
    const {x0, x1, z0, z1, top} = BARRIER;
    for (let x = x0; x < x1; x += FLOOR) {
      walls.piece(at(x + 1.5, 0, z0), ALWAYS, true).box(x, BED - 1, z0, x + FLOOR, top, z1, cell(CONCRETE));
      walls.box(x + 1.2, BED - 1, z1, x + 1.8, top + 0.5, z1 + 0.7, cell(RIBBED));
    }
    this.#bridge(walls, random);
    this.#string(walls, random);
    const signs = new Kit(fate);
    for (const sign of SIGNS) this.#hang(signs, walls, sign, random);

    this.#add(scene, walls.build(), this.#paintWalls(store.walls, sweep, light), sweep, true);
    this.#add(scene, signs.build(), this.#paintSigns(store.signs, sweep, light), sweep, false);
  }

  /** `calm` keeps the tubes from flickering. */
  update(seconds: number, calm: boolean): void {
    this.#seconds.value = seconds;
    this.#flicker.value = calm ? 0 : 1;
  }

  dispose(): void {
    for (const {geometry, material} of this.meshes) {
      geometry.dispose();
      (material as MeshBasicNodeMaterial).dispose();
    }
    for (const {outline, mesh} of this.casters) {
      outline.dispose();
      mesh.removeFromParent();
    }
  }

  #add(scene: Scene, geometry: Mesh['geometry'], material: MeshBasicNodeMaterial, sweep: TimeSweep, casts: boolean): void {
    // a piece grows out of its middle, and one that goes sinks a little as it shrinks
    const centre: N = attribute('centre', 'vec3');
    const there: N = sweep.presence((attribute('ages', 'vec4') as N).xyz, centre).toVar();
    const place = centre.add((positionLocal as N).sub(centre).mul(there)).sub(vec3(0, there.oneMinus().mul(4), 0));
    material.positionNode = place;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    this.meshes.push(mesh);
    if (!casts) return;
    const outline = new MeshBasicNodeMaterial({side: DoubleSide, fog: false});
    outline.positionNode = place;
    outline.maskNode = this.#stands(sweep.weights(positionWorld));
    this.casters.push({mesh, outline});
  }

  /** Whether a point of a wall still stands. */
  #stands(ages: N): N {
    const gone: N = (attribute('marks', 'vec4') as N).w.mul(2).sub(1);
    const p: N = positionWorld;
    const crumbs = mx_noise_float(p.mul(0.62))
      .mul(0.5)
      .add(mx_noise_float(p.mul(2.3)).mul(0.22));
    return gone.add(crumbs).lessThan(0.12).or(ages.x.greaterThan(0.5));
  }

  #paintWalls(sheets: readonly Texture[], sweep: TimeSweep, light: CityLight): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({side: DoubleSide});
    const ages: N = sweep.weights(positionWorld).toVar();
    const marks: N = attribute('marks', 'vec4');
    const [neon, dead, solar] = sheets.map((sheet) => (texture(sheet, uv()) as N).rgb) as [N, N, N];
    const paint: N = neon.mul(ages.x).add(dead.mul(ages.y)).add(solar.mul(ages.z)).toVar();
    // the back of a wall is seen through its holes: raw and dark
    const front = step(0, faceDirection as N);
    const normal: N = (normalWorld as N).mul(faceDirection);
    const lit = light.shade({
      albedo: paint.mul(light.tide(ages)).mul(mix(0.45, 1, front)),
      normal,
      neon: marks.xyz.mul(NEON_RANGE),
      open: (attribute('ages', 'vec4') as N).w.mul(mix(0.5, 1, front)),
      ages,
    });
    // a lit window is what is bright and coloured on the first sheet; each has a brightness of its own
    const bay: N = (attribute('centre', 'vec3') as N)
      .dot(vec3(12.7, 7.3, 3.1))
      .sin()
      .mul(43.7)
      .fract();
    const most = neon.r.max(neon.g).max(neon.b);
    const least = neon.r.min(neon.g).min(neon.b);
    const window = smoothstep(0.12, 0.4, most.sub(least)).mul(step(0.5, (uv() as N).y));
    const lamps = neon.mul(window).mul(ages.x).mul(bay.mul(1.5).add(0.5)).mul(front);
    const lanterns = solar
      .mul(smoothstep(0.35, 0.8, solar.r.sub(solar.b)))
      .mul(step(0.5, (uv() as N).y))
      .mul(ages.z)
      .mul(0.35);
    material.maskNode = this.#stands(ages);
    material.colorNode = vec4(lit.add(lanterns), 1);
    (material as {emissiveNode?: N}).emissiveNode = lamps.mul(1.25).add(light.seam());
    return material;
  }

  #paintSigns(art: Texture, sweep: TimeSweep, light: CityLight): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial();
    const ages: N = sweep.weights(positionWorld).toVar();
    const tube: N = (texture(art, uv()) as N).rgb;
    const glyph = tube.r.max(tube.g).max(tube.b);
    const rust = mix(vec3(0.05, 0.045, 0.035), vec3(0.24, 0.17, 0.1), glyph).mul(
      mx_noise_float((positionWorld as N).mul(1.7))
        .mul(0.5)
        .add(0.8),
    );
    const panel = mix(rust, vec3(0.012, 0.012, 0.03), ages.x);
    material.colorNode = vec4(
      light.shade({albedo: panel, normal: normalWorld, neon: (attribute('marks', 'vec4') as N).xyz, ages}),
      1,
    );
    // now and then a tube stutters, each sign at its own time
    const own: N = (attribute('centre', 'vec3') as N).dot(vec3(1.3, 0.7, 2.9));
    const beat = sin((this.#seconds as N).mul(31).add(own)).mul(sin((this.#seconds as N).mul(0.83).add(own.mul(3.1))));
    const steady = float(1).sub(step(0.86, beat).mul(0.75).mul(this.#flicker));
    (material as {emissiveNode?: N}).emissiveNode = tube.mul(ages.x).mul(steady).mul(1.9).add(light.seam());
    return material;
  }

  #raise(kit: Kit, tower: Tower, random: SeededRandom): void {
    const {floors, setback} = tower;
    // each tower has a rhythm of its own: which columns of bays are glass, and where a pilaster runs
    const glass = random.range(0.35, 0.8);
    const rhythm = 2 + Math.floor(random.next() * 2);
    const ledge = 3 + Math.floor(random.next() * 3);
    const wall = WALLS[Math.floor(random.next() * WALLS.length)]!;
    for (let floor = 0; floor < floors; floor++) {
      const inset = setback !== undefined && floor >= setback.floor ? setback.inset : 0;
      const [x0, x1, z0, z1] = [tower.x0 + inset, tower.x1 - inset, tower.z0 + inset, tower.z1 - inset];
      const y = BED + floor * FLOOR;
      const corners = [at(x0, y, z1), at(x1, y, z1), at(x1, y, z0), at(x0, y, z0)];
      SIDES.forEach(({along, out}, side) => {
        const corner = corners[side]!;
        const bays = Math.round((side % 2 === 0 ? x1 - x0 : z1 - z0) / FLOOR);
        const middle = corner.clone().addScaledVector(along, (bays * FLOOR) / 2);
        if (!isOpen(middle.x + out.x * 2, y + 1, middle.z + out.z * 2)) return;
        if (!isFront(middle, out)) {
          // the side of an alley, or a back: seen at a glance or through a hole, bare walls will do
          for (let bay = 0; bay < bays; bay++) {
            const foot = corner.clone().addScaledVector(along, bay * FLOOR);
            const end = foot.clone().addScaledVector(along, FLOOR);
            kit
              .piece(
                foot
                  .clone()
                  .lerp(end, 0.5)
                  .setY(y + 1.5),
              )
              .open(0.7);
            kit.quad(
              foot,
              end,
              end.clone().setY(y + FLOOR),
              foot.clone().setY(y + FLOOR),
              cell((bay + floor) % 5 === 0 ? 7 : CONCRETE),
            );
          }
          kit.open(1);
          return;
        }
        for (let bay = 0; bay < bays; bay++) {
          const foot = corner.clone().addScaledVector(along, bay * FLOOR);
          const isGlass = ((bay * 7 + side * 3) % 10) / 10 < glass;
          const lit = random.next() < 0.3;
          const from = isGlass ? (lit ? LIT : DARK) : random.next() < 0.7 ? [wall] : WALLS;
          this.#bay(kit, foot, along, out, from[Math.floor(random.next() * from.length)]!, random);
          if (bay % rhythm === 0) this.#pilaster(kit, foot, along, out);
        }
        // the last pilaster closes the corner
        this.#pilaster(kit, corner.clone().addScaledVector(along, bays * FLOOR - 0.5), along, out);
        if (floor % ledge === 0 && floor > 0) {
          for (let bay = 0; bay < bays; bay++) {
            const from = corner.clone().addScaledVector(along, bay * FLOOR);
            this.#beam(
              kit,
              from,
              along,
              out,
              FLOOR,
              -0.18,
              0.2,
              0.72,
              cell(CONCRETE),
              3,
              bay > 0 && bay < bays - 1 ? [along, along.clone().negate()] : [],
            );
          }
        }
      });
      this.#floor(kit, tower, x0, x1, y, z0, z1, floor);
      if (setback !== undefined && floor === setback.floor) this.#roof(kit, tower, y, random, setback.inset);
    }
    this.#roof(kit, tower, BED + floors * FLOOR, random, setback?.inset ?? 0);
  }

  /** One bay of 3 × 3 m: a wall, or a frame with its window set back in it. */
  #bay(kit: Kit, foot: Vector3, along: Vector3, out: Vector3, art: number, random: SeededRandom): void {
    const place = (x: number, y: number, z: number) =>
      foot
        .clone()
        .addScaledVector(along, x)
        .addScaledVector(out, z)
        .setY(foot.y + y);
    kit.piece(place(1.5, 1.5, 0)).open(1);
    const isWindow = art < 8 || art === 12;
    const flip = random.next() < 0.5;
    if (!isWindow) {
      kit.quad(place(0, 0, 0), place(3, 0, 0), place(3, 3, 0), place(0, 3, 0), cell(art), flip);
    } else {
      const [l, b, w, h] = PANE;
      const [x0, x1, y0, y1] = [l * 3, (l + w) * 3, b * 3, (b + h) * 3];
      const deep = -0.42;
      const part = (x: number, y: number, width: number, height: number) =>
        kit.quad(
          place(x * 3, y * 3, 0),
          place((x + width) * 3, y * 3, 0),
          place((x + width) * 3, (y + height) * 3, 0),
          place(x * 3, (y + height) * 3, 0),
          cell(art, [x, y, width, height]),
        );
      part(0, 0, 1, b);
      part(0, b + h, 1, 1 - b - h);
      part(0, b, l, h);
      part(l + w, b, 1 - l - w, h);
      // the reveal lies in the shade of the frame
      kit.open(0.45);
      kit.quad(place(x0, y0, 0), place(x1, y0, 0), place(x1, y0, deep), place(x0, y0, deep), STEEL);
      kit.quad(place(x0, y1, deep), place(x1, y1, deep), place(x1, y1, 0), place(x0, y1, 0), STEEL);
      kit.quad(place(x0, y0, 0), place(x0, y0, deep), place(x0, y1, deep), place(x0, y1, 0), STEEL);
      kit.quad(place(x1, y0, deep), place(x1, y0, 0), place(x1, y1, 0), place(x1, y1, deep), STEEL);
      kit.open(0.8);
      kit.quad(place(x0, y0, deep), place(x1, y0, deep), place(x1, y1, deep), place(x0, y1, deep), cell(art, PANE));
      kit.open(1);
      if (random.next() < 0.16) this.#balcony(kit, foot, along, out);
    }
    if (foot.y > 1 && random.next() < (isWindow ? 0.08 : 0.2)) {
      // an air conditioner on its bracket, gone with those who needed it
      const y = random.range(0.4, 1.6);
      kit.piece(place(0.7, y, 0.3), NEON);
      this.#beam(kit, place(0.2, 0, 0), along, out, 1.1, y, 0.8, 0.6, cell(12, [0.06, 0.08, 0.88, 0.84]), 1.1);
    }
    if (!isWindow && random.next() < 0.3) {
      kit.piece(place(2.5, 1.5, 0.2), STANDING);
      this.#beam(kit, place(2.35, 0, 0), along, out, 0.3, 0, 3, 0.36, PIPE, 3, ENDS);
    }
  }

  #pilaster(kit: Kit, foot: Vector3, along: Vector3, out: Vector3): void {
    kit
      .piece(
        foot
          .clone()
          .addScaledVector(along, 0.25)
          .setY(foot.y + 1.5),
      )
      .open(1);
    this.#beam(kit, foot.clone().addScaledVector(along, -0.02), along, out, 0.54, 0, FLOOR, 0.5, cell(CONCRETE), 3, ENDS);
  }

  /** A box that stands `deep` out of a wall, `width` along it, from `y` on `height` high. */
  #beam(
    kit: Kit,
    foot: Vector3,
    along: Vector3,
    out: Vector3,
    width: number,
    y: number,
    height: number,
    deep: number,
    patch: Patch,
    step = 3,
    hidden: readonly Vector3[] = [],
  ): void {
    const end = foot.clone().addScaledVector(along, width).addScaledVector(out, deep);
    const [x0, x1] = [Math.min(foot.x, end.x), Math.max(foot.x, end.x)];
    const [z0, z1] = [Math.min(foot.z, end.z), Math.max(foot.z, end.z)];
    kit.box(x0, foot.y + y, z0, x1, foot.y + y + height, z1, patch, step, [out.clone().negate(), ...hidden]);
  }

  #balcony(kit: Kit, foot: Vector3, along: Vector3, out: Vector3): void {
    const place = (x: number, y: number, z: number) =>
      foot
        .clone()
        .addScaledVector(along, x)
        .addScaledVector(out, z)
        .setY(foot.y + y);
    kit.piece(place(1.5, 0.4, 0.6), STANDING);
    this.#beam(kit, place(0.1, 0, 0), along, out, 2.8, 0.02, 0.2, 1.25, cell(CONCRETE));
    for (const y of [0.55, 0.85, 1.15]) {
      kit.rod(place(0.15, y, 1.2), place(2.85, y, 1.2), 0.03, STEEL);
      kit.rod(place(0.15, y, 0), place(0.15, y, 1.2), 0.03, STEEL).rod(place(2.85, y, 0), place(2.85, y, 1.2), 0.03, STEEL);
    }
    for (const x of [0.15, 1.05, 1.95, 2.85]) kit.rod(place(x, 0.1, 1.2), place(x, 1.18, 1.2), 0.035, STEEL);
  }

  /** The slab and the pillars of a storey, where the ruin will have laid them bare. */
  #floor(kit: Kit, tower: Tower, x0: number, x1: number, y: number, z0: number, z1: number, floor: number): void {
    if (floor === 0) return;
    const fate = new Vector3();
    for (let x = x0; x < x1 - 0.1; x += FLOOR) {
      for (let z = z0; z < z1 - 0.1; z += FLOOR) {
        fate.set(x + 1.5, y, z + 1.5);
        const gone = this.#goneAt(tower, fate);
        // the floors reach out further than the walls did, and what stays hidden behind a wall is not built
        if (gone < -1.6 || gone > 0.6) continue;
        const [w, e] = [Math.max(x, x0 + 0.5), Math.min(x + FLOOR, x1 - 0.5)];
        const [n, s] = [Math.max(z, z0 + 0.5), Math.min(z + FLOOR, z1 - 0.5)];
        kit.piece(fate, RUIN, true).open(0.7);
        kit.box(w, y - 0.32, n, e, y, s, cell(CONCRETE));
        // nothing out here may seem to float: each slab stands on a pillar, and the lowest one that is built on a long one,
        // since the wall before it may have broken off some storeys further down
        const long = gone < -0.6 ? FLOOR * 6 : FLOOR;
        kit.box(w, Math.max(BED, y - long), n, w + 0.5, y - 0.3, n + 0.5, cell(CONCRETE));
        // bent steel sticks out of the broken edge
        if (gone > 0.1) {
          for (let i = 0; i < 4; i++) {
            const [bx, bz] = [w + ((i * 0.77) % 1) * 3, n + ((i * 0.43 + 0.2) % 1) * 3];
            const tip = at(bx + Math.sin(i * 5 + x) * 0.7, y + 0.5 + ((i * 0.37 + z) % 1) * 1.1, bz + Math.cos(i * 3 + z) * 0.7);
            kit.rod(at(bx, y - 0.1, bz), tip, 0.035, STEEL);
          }
        }
      }
    }
    kit.open(1);
  }

  #goneAt(tower: Tower, point: Vector3): number {
    const seed = TOWERS.indexOf(tower) * 1.37;
    const crown = BED + tower.floors * FLOOR * (tower.left + (wobble(point.x, point.z, seed) - 0.5) * 0.55);
    return (point.y - crown) / FLOOR;
  }

  #roof(kit: Kit, tower: Tower, y: number, random: SeededRandom, inset: number): void {
    const top = y >= BED + tower.floors * FLOOR - 0.1;
    const lip = top ? inset : 0;
    const [x0, x1, z0, z1] = [tower.x0 + lip, tower.x1 - lip, tower.z0 + lip, tower.z1 - lip];
    for (let x = x0; x < x1 - 0.1; x += FLOOR) {
      for (let z = z0; z < z1 - 0.1; z += FLOOR) {
        kit.piece(at(x + 1.5, y, z + 1.5));
        kit.quad(at(x, y, z + 3), at(x + 3, y, z + 3), at(x + 3, y, z), at(x, y, z), cell(CONCRETE));
      }
    }
    // the parapet
    for (const [a, b, c, d] of [
      [x0 - 0.2, z0 - 0.2, x1 + 0.2, z0 + 0.3],
      [x0 - 0.2, z1 - 0.3, x1 + 0.2, z1 + 0.2],
      [x0 - 0.2, z0, x0 + 0.3, z1],
      [x1 - 0.3, z0, x1 + 0.2, z1],
    ] as const) {
      kit.piece(at((a + c) / 2, y, (b + d) / 2)).box(a, y - 0.3, b, c, y + 0.9, d, cell(CONCRETE));
    }
    if (!top) return;
    // tanks, plant rooms and masts break the outline
    for (let i = 0; i < 4; i++) {
      const [w, h, d] = [random.range(2, 5), random.range(2, 6), random.range(2, 5)];
      const [x, z] = [random.range(x0 + 1, x1 - 1 - w), random.range(z0 + 1, z1 - 1 - d)];
      kit.piece(at(x + w / 2, y, z + d / 2), NEON).box(x, y, z, x + w, y + h, z + d, cell(i % 2 === 0 ? RIBBED : 12));
      const mast = random.range(5, 13);
      kit.rod(at(x + 1, y + h, z + 1), at(x + 1, y + h + mast, z + 1), 0.09, STEEL);
      kit.rod(at(x + 0.2, y + h + mast * 0.7, z + 1), at(x + 1.8, y + h + mast * 0.7, z + 1), 0.05, STEEL);
    }
  }

  #bridge(kit: Kit, random: SeededRandom): void {
    for (const {x0, x1, y, z} of BRIDGES) {
      for (let x = x0; x < x1 - 0.1; x += FLOOR) {
        kit.piece(at(x + 1.5, y, z));
        kit.box(x, y - 0.5, z - 1.3, x + FLOOR, y, z + 1.3, cell(RIBBED));
        kit.box(x, y - 1, z - 1.2, x + FLOOR, y - 0.5, z - 0.9, STEEL).box(x, y - 1, z + 0.9, x + FLOOR, y - 0.5, z + 1.2, STEEL);
        for (const side of [-1.25, 1.25]) {
          kit.rod(at(x, y, z + side), at(x, y + 1.25, z + side), 0.05, STEEL);
          kit.rod(at(x, y, z + side), at(x + FLOOR, y + 1.25, z + side), 0.035, STEEL);
          for (const h of [0.65, 1.25]) kit.rod(at(x, y + h, z + side), at(x + FLOOR, y + h, z + side), 0.045, STEEL);
        }
        // hoses and cables hang from it
        const sag = random.range(0.6, 2.2);
        this.#cable(kit, at(x, y - 0.9, z + 1), at(x + FLOOR, y - 0.9, z + 1), sag, 0.05, 4);
      }
    }
  }

  #cable(kit: Kit, from: Vector3, to: Vector3, sag: number, radius: number, pieces: number): void {
    const on = (t: number) =>
      from
        .clone()
        .lerp(to, t)
        .setY(from.y + (to.y - from.y) * t - sag * 4 * t * (1 - t));
    for (let i = 0; i < pieces; i++) kit.rod(on(i / pieces), on((i + 1) / pieces), radius, STEEL);
  }

  /** Cables from wall to wall, over all the canals that run north. */
  #string(kit: Kit, random: SeededRandom): void {
    for (const {x0, x1, z0, z1} of CANALS.slice(0, 3).filter((canal) => canal.z1 - canal.z0 > 100)) {
      for (let z = z0 + 4; z < z1 - 14; z += random.range(3, 9)) {
        const [y, slope, skew] = [random.range(8, 24), random.range(-4, 4), random.range(-7, 7)];
        // the square leaves them nothing to hang from
        if (x1 > 0 && z + skew < -34 && z + skew > -73) continue;
        const [from, to] = [at(x0, y, z), at(x1, y + slope, z + skew)];
        kit.piece(from.clone().lerp(to, 0.5), ALWAYS, true);
        this.#cable(kit, from, to, random.range(1, 3.4), random.range(0.035, 0.075), 10);
      }
    }
  }

  #hang(kit: Kit, brackets: Kit, {x, y, z, height, art, blade}: Sign, random: SeededRandom): void {
    const [left, width] = SIGN_COLUMNS[art]!;
    const patch: Patch = [left / 1200, 14 / 800, width / 1200, 770 / 800];
    const half = (height * SIGN_SHAPE) / 2;
    const thick = 0.16;
    const black: Patch = [0.126, 0.5, 0.004, 0.004];
    // a third of them has fallen by the time the city is dead, and the last ones are taken down for the gardens
    kit.piece(at(x, y, z), random.next() < 0.7 ? [1, 1, 0] : NEON, true);
    const [y0, y1] = [y - height / 2, y + height / 2];
    if (blade) {
      kit.quad(
        at(x - half, y0, z + thick),
        at(x + half, y0, z + thick),
        at(x + half, y1, z + thick),
        at(x - half, y1, z + thick),
        patch,
      );
      kit.quad(
        at(x + half, y0, z - thick),
        at(x - half, y0, z - thick),
        at(x - half, y1, z - thick),
        at(x + half, y1, z - thick),
        patch,
      );
      kit.quad(
        at(x + half, y0, z + thick),
        at(x + half, y0, z - thick),
        at(x + half, y1, z - thick),
        at(x + half, y1, z + thick),
        black,
      );
      kit.quad(
        at(x - half, y0, z - thick),
        at(x - half, y0, z + thick),
        at(x - half, y1, z + thick),
        at(x - half, y1, z - thick),
        black,
      );
      kit.quad(
        at(x - half, y0, z - thick),
        at(x + half, y0, z - thick),
        at(x + half, y0, z + thick),
        at(x - half, y0, z + thick),
        black,
      );
      // the arms that hold it
      const toWall = x < -45 ? -1 : x < -20 ? 1 : Math.sign(x);
      brackets.piece(at(x, y, z), [1, 1, 0], true);
      for (const arm of [y0 + height * 0.12, y1 - height * 0.12]) {
        brackets.rod(at(x + half * toWall, arm, z), at(x + (half + 1.4) * toWall, arm, z), 0.08, STEEL);
      }
    } else {
      kit.quad(at(x, y0, z - half), at(x, y0, z + half), at(x, y1, z + half), at(x, y1, z - half), patch);
      kit.quad(at(x, y0, z + half), at(x, y0, z - half), at(x, y1, z - half), at(x, y1, z + half), patch);
    }
  }
}
