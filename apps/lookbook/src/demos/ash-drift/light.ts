import {
  abs,
  asin,
  atan,
  cameraPosition,
  clamp,
  color,
  dot,
  exp,
  float,
  max,
  mix,
  normalize,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {Color, type Texture, Vector2, Vector3} from 'three/webgpu';

/** TSL chains lose their type at every swizzle; the shaders of this demo name their nodes plainly */
export type N = any;

export const VOLT = new Color('#d2ff14');
export const CORAL = new Color('#ff4d5e');

/** towards the city, whose fire is the only sun: low enough that every rut has a lit wall and a dark one */
export const GLOW = new Vector3(-0.34, 0.5, -0.8).normalize();

/** the picture of the sky starts 1° below the horizon and rises over 64° */
const [BELOW, RISE] = [1, 64];

/** What lights the scene: the painted sky all around, the glow of the city, the head lamp of the bike and the haze. */
export class Light {
  readonly time = uniform(0);
  /** 0 the scene, 1 the drawing: the ground goes dark and the tracks light up */
  readonly reveal = uniform(0);
  readonly lampAt = uniform(new Vector2());
  readonly lampTo = uniform(new Vector2(0, -1));
  readonly lamp = uniform(1);
  readonly #sky: Texture;

  constructor(sky: Texture) {
    this.#sky = sky;
  }

  /** What is seen in the sky along `ray`, a unit vector. */
  skyAt = (ray: N): N => {
    // no derivative across the seam behind the viewer: the picture has one level
    const u: N = atan(ray.x, ray.z.negate())
      .div(Math.PI * 2)
      .add(0.5);
    const v: N = asin(clamp(ray.y, -1, 1))
      .mul(180 / Math.PI)
      .add(BELOW)
      .div(RISE);
    const painted: N = texture(this.#sky, vec2(u, clamp(v, 0.002, 0.998))).level(float(0)).rgb;
    return mix(painted, color('#04303c'), smoothstep(0.8, 1, v));
  };

  /** Fades what is far away into the glow over the ground: warm towards the city, cold away from it. */
  haze = (paint: N, at: N = positionWorld): N => {
    const way: N = at.sub(cameraPosition);
    const far: N = way.length();
    const towards: N = dot(normalize(way.xz), vec2(0, -1)).mul(0.5).add(0.5);
    const air: N = mix(color('#0d2a3a'), color('#7a2c4a'), towards.mul(towards).mul(towards));
    // the drawing is looked at from high up: no haze between
    return mix(
      paint,
      air,
      float(1)
        .sub(exp(far.mul(far).mul(-0.0000095)))
        .mul(this.reveal.oneMinus()),
    );
  };

  /** How much of the head lamp falls on a place of the ground. */
  lampOn = (xz: N): N => {
    const way: N = xz.sub(this.lampAt);
    const ahead: N = dot(way, this.lampTo);
    const aside: N = abs(way.x.mul(this.lampTo.y).sub(way.y.mul(this.lampTo.x)));
    const cone: N = smoothstep(1, 0.35, aside.div(max(ahead.mul(0.42).add(0.35), 0.05)));
    return cone
      .mul(smoothstep(0, 1.6, ahead))
      .mul(exp(ahead.mul(-0.13)))
      .mul(this.lamp);
  };

  /** The flat, inked light on a painted thing: three tones, and the fire of the city along its edges. */
  shaded = (paint: N, normal: N, shadow: N = float(0)): N => {
    const key: N = dot(normal, vec3(0.3, 0.72, 0.62));
    const tone: N = smoothstep(-0.25, -0.12, key)
      .mul(0.28)
      .add(smoothstep(0.22, 0.32, key).mul(0.42))
      .add(0.34);
    const lit: N = paint
      .mul(mix(vec3(0.66, 0.6, 0.95), vec3(1.06, 1, 1.02), tone.sub(0.34).div(0.7)))
      .mul(tone)
      .mul(shadow.mul(0.45).oneMinus());
    const view: N = normalize(cameraPosition.sub(positionWorld));
    const edge: N = float(1).sub(max(dot(normal, view), 0));
    const fire: N = smoothstep(0.1, 0.45, dot(normal, vec3(GLOW.x, GLOW.y * 0.2, GLOW.z)));
    const rim: N = smoothstep(0.42, 0.6, edge.mul(fire.mul(0.75).add(0.25)));
    return lit.add(color('#ff5f6c').mul(rim).mul(fire).mul(0.95)).add(
      color('#0f4a58')
        .mul(smoothstep(0.72, 0.85, edge))
        .mul(fire.oneMinus())
        .mul(0.5),
    );
  };
}
