import {
  attribute,
  cameraPosition,
  color,
  dot,
  float,
  fog,
  mix,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import {
  DataTexture,
  DirectionalLight,
  HemisphereLight,
  MeshToonNodeMaterial,
  NearestFilter,
  type OrthographicCamera,
  RedFormat,
  type Side,
  type Texture,
  Vector3,
} from 'three/webgpu';

export type N = any;

/** The colours of the picture. One of them is poison. */
export const PALETTE = {
  acid: '#b4ff0a',
  sun: '#ffd58a',
  blaze: '#ff7a1c',
  haze: '#d9501a',
  dusk: '#5b1f1c',
  ink: '#140a08',
} as const;

/** towards the light, 12° above the end of the road: lower, and every shadow would reach out of sight */
export const SUN_WAY = new Vector3(0.24, 0.22, -1).normalize();
/** where one sees the sun: lower than it shines, half behind the rocks */
export const SUN_SEEN = new Vector3(0.24, 0.088, -1).normalize();
/** metres around the place the shadows are drawn for, and how high they reach */
const [SHADOW_REACH, SHADOW_HEIGHT] = [112, 34];
const SHADOW_MAP = {width: 4096, height: 4096};

export interface Finish {
  map?: Texture | null;
  /** the vertex colours hold the shade of the model */
  shaded?: boolean;
  alphaTest?: number;
  side?: Side;
  tint?: string;
  /** what shines by itself, on top of the light */
  glow?: N;
}

/**
 * The light of the last hour of the day, and the cel shading everything stands in: a hard step from light to shade, a
 * burning rim on what stands against the sun, a haze that takes the colour of the sky behind it.
 */
export class Look {
  readonly time = uniform(0);
  readonly sun = new DirectionalLight('#ffd3a0', 3.7);
  readonly sky = new HemisphereLight('#c9a08c', '#8c6a58', 1.25);
  /** from behind the viewer and without a shadow: the sides that face away from the sun keep their paint */
  readonly fill = new DirectionalLight('#ffe4c8', 1.0);
  readonly fog: N;
  readonly #ramp: DataTexture;

  constructor() {
    // four steps from the far side of a thing to the side that faces the light
    this.#ramp = new DataTexture(new Uint8Array([0, 0, 150, 255]), 4, 1, RedFormat);
    this.#ramp.minFilter = this.#ramp.magFilter = NearestFilter;
    this.#ramp.needsUpdate = true;

    const {sun} = this;
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP.width, SHADOW_MAP.height);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    const eye = sun.shadow.camera as OrthographicCamera;
    eye.left = -SHADOW_REACH;
    eye.right = SHADOW_REACH;
    eye.top = SHADOW_HEIGHT;
    eye.bottom = -SHADOW_HEIGHT * 0.75;
    eye.near = 1;
    eye.far = 480;
    this.fill.position.set(-0.5, 0.7, 1);

    const away: N = (positionWorld as N).sub(cameraPosition);
    const far: N = away.length();
    this.fog = fog(this.airAt(normalize(away)), smoothstep(60, 460, far).pow(1.25).mul(0.94));
  }

  /** The colour of the air just above the horizon, along `way`: ablaze below the sun, dusk behind the viewer. */
  airAt(way: N): N {
    const toSun: N = dot(normalize(vec3(way.x, 0, way.z)), normalize(vec3(SUN_WAY.x, 0, SUN_WAY.z)));
    const near = toSun.mul(0.5).add(0.5);
    return mix(
      mix(color(PALETTE.dusk), color(PALETTE.haze), smoothstep(0.1, 0.8, near)),
      color('#ff9a35'),
      pow(near, 14).mul(0.8),
    );
  }

  /** Moves the shadows along: they are drawn around `x`, `z`, in whole texels, or their edges would crawl. */
  follow(x: number, z: number): void {
    const texel = (2 * SHADOW_REACH) / SHADOW_MAP.width;
    const step = texel * 32;
    const [sx, sz] = [Math.round(x / step) * step, Math.round(z / step) * step];
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.copy(SUN_WAY).multiplyScalar(240).add(this.sun.target.position);
    this.sun.target.updateMatrixWorld();
    this.fill.target.position.set(0, 0, 0);
  }

  toon({map, shaded = false, alphaTest = 0, side, tint = '#ffffff', glow}: Finish): MeshToonNodeMaterial {
    const material = new MeshToonNodeMaterial({gradientMap: this.#ramp, alphaTest, ...(side === undefined ? {} : {side})});
    const texel: N = map ? texture(map, uv()) : vec3(1);
    const paint: N = shaded ? attribute('color', 'vec4').rgb : vec3(1);
    const painted = texel.rgb.mul(paint).mul(color(tint));
    material.colorNode = painted;
    if (map && alphaTest > 0) material.opacityNode = texel.a;
    const look = normalize((cameraPosition as N).sub(positionWorld));
    const edge = float(1).sub(dot(normalWorld, look).abs());
    const against = dot(look.negate(), vec3(SUN_WAY)).max(0);
    // only what the sun reaches around: the upper edges and the sides turned to it
    const reached = smoothstep(-0.35, 0.25, dot(normalWorld, vec3(SUN_WAY)).add((normalWorld as N).y.mul(0.3)));
    const rim = smoothstep(0.76, 0.82, edge).mul(reached).mul(against.mul(0.85).add(0.15));
    material.emissiveNode = color('#ff8a2a')
      .mul(rim.mul(0.85))
      .mul(painted.add(0.35))
      .add(glow ?? 0) as N;
    return material;
  }

  dispose(): void {
    this.#ramp.dispose();
    this.sun.dispose();
    this.sky.dispose();
    this.fill.dispose();
  }
}

/** How much of the poison a texel holds, 0 to 1: the paint of the signs glows, the steel around it does not. */
export const poisonOf = (texel: N): N =>
  smoothstep(0.12, 0.4, texel.g.sub(texel.b).sub(smoothstep(0.75, 1.1, texel.r.div(texel.g.max(0.001)))));
