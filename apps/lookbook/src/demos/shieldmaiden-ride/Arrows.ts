import type {Terrain} from '@spearwolf/twopoint5d';
import {attribute, color, float, Fn, smoothstep, uniform, uv, vec3, vec4} from 'three/tsl';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  RingGeometry,
  Vector3,
} from 'three/webgpu';
import type {Atmosphere, N} from './atmosphere';
import {type ArrowStart, arrowAt, landingTime} from './flight';

/** the arrows on the land at a time; the oldest is picked up for the next shot */
const QUIVER = 40;
/** the seconds of flight the ribbon behind an arrow shows, and its points */
const TAIL_SECONDS = 0.55;
const TAIL_POINTS = 28;
/** the dots of the arc shown while the bow is drawn */
const ARC_POINTS = 48;

/** Something an arrow can hit: a disc that faces along `yaw`. */
export interface Disc {
  readonly center: Vector3;
  readonly yaw: number;
  readonly radius: number;
}

interface Flying {
  readonly arrow: Object3D;
  start: ArrowStart;
  time: number;
  /** the seconds until it meets the ground */
  end: number;
  stuck: boolean;
  /** seconds since it struck, for the tremble of the shaft */
  struck: number;
  readonly way: Vector3;
}

const place = new Vector3();
const before = new Vector3();
const way = new Vector3();
const side = new Vector3();
const eye = new Vector3();

/** A strip of light laid along points in the air, always broad towards the eye. */
class Ribbon {
  readonly mesh: Mesh<BufferGeometry, Material>;
  readonly #position: BufferAttribute;
  readonly #share: BufferAttribute;
  readonly #points: number;

  constructor(points: number, material: Material) {
    this.#points = points;
    const geometry = new BufferGeometry();
    this.#position = new BufferAttribute(new Float32Array(points * 6), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.#share = new BufferAttribute(new Float32Array(points * 4), 2);
    const index: number[] = [];
    for (let i = 0; i < points; i++) {
      this.#share.setXY(i * 2, i / (points - 1), -1);
      this.#share.setXY(i * 2 + 1, i / (points - 1), 1);
      if (i < points - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    geometry.setAttribute('position', this.#position);
    geometry.setAttribute('ribbon', this.#share);
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  lay(camera: Camera, width: number, at: (share: number, out: Vector3) => void): void {
    camera.getWorldPosition(eye);
    for (let i = 0; i < this.#points; i++) {
      at(i / (this.#points - 1), place);
      // along the strip: from the point before, at the start towards the next one
      if (i === 0) {
        at(1 / (this.#points - 1), way);
        way.sub(place);
      } else {
        way.copy(place).sub(before);
      }
      side
        .copy(eye)
        .sub(place)
        .cross(way)
        .setLength(width * Math.max(1, eye.distanceTo(place) * 0.05));
      if (!Number.isFinite(side.x)) side.set(0, 0, 0);
      this.#position.setXYZ(i * 2, place.x - side.x, place.y - side.y, place.z - side.z);
      this.#position.setXYZ(i * 2 + 1, place.x + side.x, place.y + side.y, place.z + side.z);
      before.copy(place);
    }
    this.#position.needsUpdate = true;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}

/**
 * The arrows: shot in a high arc, turned along their way, with a ribbon of light behind them. They stick where they
 * come down, in the ground or in a target, and the arc is shown while the bow is drawn.
 */
export class Arrows extends Group {
  readonly #land: Terrain;
  readonly #model: Object3D;
  readonly #flying: Flying[] = [];
  readonly #tails: Ribbon[] = [];
  readonly #arc: Ribbon;
  readonly #mark: Mesh<RingGeometry, MeshBasicNodeMaterial>;
  readonly #materials: Material[] = [];
  readonly #pull = uniform(0);
  readonly #discs: ReadonlySet<Disc>;
  #next = 0;
  /** called where an arrow comes down; `disc` is the target it hit and `ring` how near the middle, 1 the very middle */
  onStrike: ((at: Vector3, disc: Disc | undefined, ring: number) => void) | undefined;

  constructor(land: Terrain, air: Atmosphere, model: Object3D, discs: ReadonlySet<Disc>) {
    super();
    this.#land = land;
    this.#model = model;
    this.#discs = discs;

    const glow = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
      blending: AdditiveBlending,
    });
    const share: N = attribute('ribbon', 'vec2');
    const core = smoothstep(1, 0.1, share.y.abs());
    glow.colorNode = vec4(vec3(0.75, 0.95, 1.25).mul(share.x.mul(share.x)).mul(core), 1);
    const dots = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: DoubleSide, fog: false});
    dots.colorNode = Fn(() => {
      const run = share.x.mul(30).sub(air.time.mul(3)).fract().sub(0.5).abs();
      const dash = smoothstep(0.32, 0.22, run).mul(core);
      const fade = smoothstep(0, 0.08, share.x).mul(smoothstep(1.02, 0.7, share.x));
      return vec4(vec3(1.25, 1.2, 0.95), dash.mul(fade).mul(this.#pull.mul(0.75)));
    })() as never;
    const ring = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: DoubleSide,
      fog: false,
    });
    const out = uv().sub(0.5).length().mul(2) as N;
    ring.colorNode = vec4(color('#fff3c0'), smoothstep(0.76, 0.82, out).mul(float(0.85)).mul(this.#pull));
    this.#materials.push(glow, dots, ring);
    this.#mark = new Mesh(new RingGeometry(0.5, 0.72, 40).rotateX(-Math.PI / 2), ring);
    this.#mark.visible = false;
    this.#arc = new Ribbon(ARC_POINTS, dots);
    this.add(this.#arc.mesh, this.#mark);
    for (let i = 0; i < 6; i++) {
      const tail = new Ribbon(TAIL_POINTS, glow);
      this.#tails.push(tail);
      this.add(tail.mesh);
    }
  }

  /** Lets an arrow fly. */
  shoot(start: ArrowStart): void {
    let flying = this.#flying[this.#next];
    if (flying === undefined) {
      const arrow = this.#model.clone(true);
      arrow.visible = true;
      arrow.traverse((part) => {
        part.visible = true;
      });
      this.add(arrow);
      flying = {arrow, start, time: 0, end: 0, stuck: false, struck: 0, way: new Vector3()};
      this.#flying[this.#next] = flying;
    }
    this.#next = (this.#next + 1) % QUIVER;
    flying.start = {...start};
    flying.time = 0;
    flying.struck = 0;
    flying.stuck = false;
    flying.arrow.scale.setScalar(1);
    flying.end = landingTime(start, (x, z) => this.#land.height(x, z));
    this.#turn(flying, 0);
  }

  /** Shows the arc an arrow of `start` would fly, or hides it. */
  preview(camera: Camera, start: ArrowStart | undefined, drawn: number): void {
    this.#pull.value = drawn;
    this.#mark.visible = this.#arc.mesh.visible = start !== undefined && drawn > 0;
    if (start === undefined || drawn <= 0) return;
    const end = landingTime(start, (x, z) => this.#land.height(x, z));
    this.#arc.lay(camera, 0.02, (share, out) => {
      const {x, y, z} = arrowAt(start, share * end);
      out.set(x, y, z);
    });
    const {x, z} = arrowAt(start, end);
    this.#mark.position.set(x, this.#land.height(x, z) + 0.7, z);
    this.#mark.scale.setScalar(1 + 0.12 * Math.sin(performance.now() * 0.006));
  }

  /** the arrow in the air shot last, for a camera that follows it */
  get latest(): Object3D | undefined {
    const flying = this.#flying[(this.#next + QUIVER - 1) % QUIVER];
    return flying && !flying.stuck ? flying.arrow : undefined;
  }

  update(delta: number, camera: Camera): void {
    let tail = 0;
    for (const flying of this.#flying) {
      if (flying === undefined) continue;
      if (flying.stuck) {
        flying.struck += delta;
        // the shaft trembles as it stops
        if (flying.struck < 0.8) {
          const swing = Math.sin(flying.struck * 62) * 0.07 * Math.exp(-flying.struck * 7);
          flying.arrow.lookAt(way.copy(flying.arrow.position).add(flying.way));
          flying.arrow.rotateX(swing);
        }
      } else {
        const from = flying.time;
        flying.time = Math.min(flying.time + delta, flying.end);
        const hit = this.#hit(flying.start, from, flying.time);
        if (hit !== undefined) {
          flying.time = hit.time;
          this.#turn(flying, flying.time);
          flying.stuck = true;
          this.onStrike?.(flying.arrow.position, hit.disc, hit.ring);
        } else {
          this.#turn(flying, flying.time);
          if (flying.time >= flying.end) {
            flying.stuck = true;
            this.onStrike?.(flying.arrow.position, undefined, 0);
          }
        }
      }
      const since = flying.stuck ? flying.struck : 0;
      if (since < TAIL_SECONDS && tail < this.#tails.length) {
        const head = flying.time;
        const seen = Math.max(0, TAIL_SECONDS - since);
        this.#tails[tail++]!.lay(camera, 0.013, (share, out) => {
          const {x, y, z} = arrowAt(flying.start, Math.max(0, head - seen * (1 - share)));
          out.set(x, y, z);
        });
      }
    }
    for (; tail < this.#tails.length; tail++) this.#tails[tail]!.mesh.visible = false;
  }

  /** Whether the arrow goes through a target between two moments of its flight. */
  #hit(start: ArrowStart, from: number, to: number): {disc: Disc; ring: number; time: number} | undefined {
    const a = arrowAt(start, from);
    const b = arrowAt(start, to);
    for (const disc of this.#discs) {
      const {center, yaw, radius} = disc;
      if (Math.hypot(center.x - b.x, center.z - b.z) > 40) continue;
      const nx = Math.sin(yaw);
      const nz = Math.cos(yaw);
      const da = (a.x - center.x) * nx + (a.z - center.z) * nz;
      const db = (b.x - center.x) * nx + (b.z - center.z) * nz;
      if (da * db > 0 || da === db) continue;
      const share = da / (da - db);
      const x = a.x + (b.x - a.x) * share;
      const y = a.y + (b.y - a.y) * share;
      const z = a.z + (b.z - a.z) * share;
      const off = Math.hypot(x - center.x, y - center.y, z - center.z);
      if (off <= radius) return {disc, ring: 1 - off / radius, time: from + (to - from) * share};
    }
    return undefined;
  }

  #turn({arrow, start, way: along}: Flying, t: number): void {
    const {x, y, z, vy} = arrowAt(start, t);
    along.set(start.vx, vy, start.vz).normalize();
    // the origin of the arrow is its nock: the head stands ahead of it, a hand deep in the ground at the end
    arrow.position.set(x - along.x * 0.62, y - along.y * 0.62, z - along.z * 0.62);
    arrow.lookAt(place.copy(arrow.position).add(along));
    arrow.updateMatrixWorld();
  }

  override dispose(): void {
    for (const tail of this.#tails) tail.dispose();
    this.#arc.dispose();
    this.#mark.geometry.dispose();
    for (const material of this.#materials) material.dispose();
    this.removeFromParent();
  }
}
