import {AABB2, type PlantingBudget} from '@spearwolf/twopoint5d';
import type {Drive} from './Drive';
import type {Horde} from './Horde';
import {crossroadAt, highwayAt, SQUARE} from './highways';
import type {Kind} from './places';
import type {Solid, Standing, Wasteland} from './Wasteland';

const [ACID, AMBER, GLASS] = ['180, 255, 10', '255, 138, 40', '#0a0f04'];
/** metres from the car to the edges of the map: a little more than its squares reach */
const REACH = 468;
/** a second of the display has so many pictures: it is an old one */
const RATE = 20;
/** how long a square flares up as it comes, and glows after it went, in seconds */
const [FLARE, AFTERGLOW] = [0.9, 1.3];
const BARS = 72;
/** how much larger than life a thing is drawn, or nobody would see it */
const LARGER = 1.9;
/** the column of the readings, in 26ths of the height */
const COLUMN = 13.4;

const BUILT: ReadonlySet<Kind> = new Set<Kind>(['station', 'motel', 'shack', 'water_tower', 'billboard', 'motel_sign']);
const MINOR: ReadonlySet<Kind> = new Set<Kind>([
  'pole',
  'lamp',
  'road_sign',
  'barrels',
  'tyres',
  'rock_a',
  'rock_b',
  'rock_c',
  'drum',
]);

/** The world as the page keeps it, on the screen of an old field display: which squares stand, what is in them, and what they cost. */
export class FieldMap {
  readonly #canvas: HTMLCanvasElement;
  readonly #pen: CanvasRenderingContext2D;
  readonly #seen = new Map<Standing, number>();
  readonly #left: {col: number; row: number; at: number}[] = [];
  readonly #near: Solid[] = [];
  readonly #area = new AABB2();
  readonly #spent = new Float32Array(BARS);
  #bar = 0;
  #peak = 0;
  #next = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#pen = canvas.getContext('2d')!;
  }

  /** Notes what the squares cost in a frame, in milliseconds, seen or not. */
  note(spent: number): void {
    this.#peak = Math.max(this.#peak, spent);
  }

  draw(time: number, world: Wasteland, horde: Horde, car: Drive, budget: PlantingBudget): void {
    if (time < this.#next) return;
    this.#next = time + 1 / RATE;
    this.#spent[this.#bar] = this.#peak;
    this.#bar = (this.#bar + 1) % BARS;
    this.#peak = 0;
    for (const standing of world.standing) if (!this.#seen.has(standing)) this.#seen.set(standing, time);
    for (const standing of this.#seen.keys()) {
      if (world.standing.has(standing)) continue;
      this.#seen.delete(standing);
      this.#left.push({col: standing.col, row: standing.row, at: time});
    }
    while (this.#left[0] && time - this.#left[0].at > AFTERGLOW) this.#left.shift();

    const {width, height} = this.#canvas;
    const pen = this.#pen;
    const scale = height / 2 / REACH;
    const column = (height / 26) * COLUMN;
    const [middleX, middleY] = [column + (width - column) / 2, height * 0.5];
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = GLASS;
    pen.fillRect(0, 0, width, height);
    // the car in the middle, north up: the squares are a grid, and a grid that turns is hard to read
    pen.setTransform(scale, 0, 0, scale, middleX - car.x * scale, middleY - car.z * scale);
    const hair = 1 / scale;

    for (const [{col, row, count}, since] of this.#seen) {
      const flare = Math.max(0, 1 - (time - since) / FLARE);
      pen.fillStyle = `rgba(${ACID}, ${0.13 + Math.min(0.13, count * 0.009) + 0.7 * flare * flare})`;
      pen.fillRect(col * SQUARE + hair, row * SQUARE + hair, SQUARE - 2 * hair, SQUARE - 2 * hair);
    }
    pen.lineWidth = hair * 1.5;
    for (const {col, row, at} of this.#left) {
      const glow = 1 - (time - at) / AFTERGLOW;
      pen.strokeStyle = `rgba(${AMBER}, ${0.8 * glow})`;
      pen.strokeRect(col * SQUARE + 3, row * SQUARE + 3, SQUARE - 6, SQUARE - 6);
    }

    pen.strokeStyle = `rgba(${ACID}, 0.55)`;
    const [highway, crossroad] = [highwayAt(car.x), crossroadAt(car.z)];
    const far = 440;
    pen.beginPath();
    for (const aside of [-7, 7]) {
      pen.moveTo(highway + aside, car.z - far);
      pen.lineTo(highway + aside, car.z + far);
      pen.moveTo(car.x - far, crossroad + aside);
      pen.lineTo(car.x + far, crossroad + aside);
    }
    pen.stroke();

    this.#things(world, car, hair, (width - column) / scale / 2);
    pen.fillStyle = `rgb(${AMBER})`;
    for (const {x, z, awake} of horde.walkers) {
      const size = (awake ? 3.4 : 2.4) * hair;
      pen.fillRect(x - size / 2, z - size / 2, size, size);
    }

    pen.save();
    pen.translate(car.x, car.z);
    pen.rotate(-car.yaw);
    pen.fillStyle = '#f4ffd8';
    pen.beginPath();
    pen.moveTo(0, 26);
    pen.lineTo(15, -18);
    pen.lineTo(0, -8);
    pen.lineTo(-15, -18);
    pen.fill();
    pen.restore();
    this.#readings(world, horde, budget, height);
  }

  #things(world: Wasteland, car: Drive, hair: number, reachX: number): void {
    const pen = this.#pen;
    world.solids.findWithin(this.#area.set(car.x - reachX, car.z - REACH, 2 * reachX, 2 * REACH), this.#near);
    for (const {thing, x, z, yaw, halfX, halfZ} of this.#near) {
      const {kind} = thing;
      if (kind === 'crate' || kind === 'fuel') {
        pen.strokeStyle = `rgb(${ACID})`;
        pen.lineWidth = hair * 2;
        const size = 2.6 * hair;
        pen.beginPath();
        pen.moveTo(x - size, z - size);
        pen.lineTo(x + size, z + size);
        pen.moveTo(x + size, z - size);
        pen.lineTo(x - size, z + size);
        pen.stroke();
        continue;
      }
      pen.fillStyle = `rgba(${ACID}, ${BUILT.has(kind) ? 0.9 : MINOR.has(kind) ? 0.4 : 0.7})`;
      // nothing is smaller than two pixels, or it would go under in the noise
      const [w, h] = [Math.max(halfX * LARGER, hair), Math.max(halfZ * LARGER, hair)];
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      pen.beginPath();
      for (const [a, b] of [
        [-w, -h],
        [w, -h],
        [w, h],
        [-w, h],
      ] as const) {
        pen.lineTo(x + a * cos + b * sin, z + b * cos - a * sin);
      }
      pen.fill();
    }
    pen.lineWidth = hair * 2;
    for (const {x, z} of world.sirens) {
      pen.strokeStyle = `rgb(${AMBER})`;
      pen.beginPath();
      pen.arc(x, z, 15, 0, 7);
      pen.moveTo(x + 8, z);
      pen.arc(x, z, 8, 0, 7);
      pen.stroke();
    }
  }

  #readings(world: Wasteland, horde: Horde, budget: PlantingBudget, height: number): void {
    const pen = this.#pen;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    let things = 0;
    for (const {count} of world.standing) things += count;
    const unit = height / 26;
    pen.fillStyle = GLASS;
    pen.fillRect(0, 0, unit * COLUMN, height);
    pen.font = `500 ${unit * 1.5}px "IBM Plex Mono", monospace`;
    pen.textBaseline = 'top';
    const line = (row: number, label: string, value: string | number): void => {
      pen.fillStyle = `rgba(${ACID}, 0.6)`;
      pen.textAlign = 'left';
      pen.fillText(label, unit * 0.9, unit * row);
      pen.fillStyle = `rgb(${ACID})`;
      pen.textAlign = 'right';
      pen.fillText(String(value), unit * (COLUMN - 1), unit * row);
    };
    line(1.2, 'SQUARES', world.standing.size);
    line(3.2, 'THINGS', things);
    line(5.2, 'DEAD', horde.walkers.size);
    line(7.2, 'LAMPS', world.lamps.size);

    // what the squares took of each frame, against the budget they have
    const [left, foot, high] = [unit * 0.9, height - unit * 1.2, unit * 7];
    const most = budget.ms * 1.6;
    let worst = 0;
    for (let i = 0; i < BARS; i++) {
      const spent = this.#spent[(this.#bar + i) % BARS]!;
      worst = Math.max(worst, spent);
      const tall = Math.min(1, spent / most) * high;
      pen.fillStyle = spent > budget.ms ? `rgb(${AMBER})` : `rgb(${ACID})`;
      pen.fillRect(left + (i * unit * (COLUMN - 1.9)) / BARS, foot - tall, (unit * (COLUMN - 1.9)) / BARS - 1, Math.max(1, tall));
    }
    pen.fillStyle = `rgba(${AMBER}, 0.9)`;
    pen.fillRect(left, foot - (budget.ms / most) * high, unit * (COLUMN - 1.9), Math.max(1, unit / 12));
    line(13.4, 'BUDGET', `${budget.ms} ms`);
    line(15.4, 'WORST', `${worst.toFixed(1)} ms`);
  }
}
