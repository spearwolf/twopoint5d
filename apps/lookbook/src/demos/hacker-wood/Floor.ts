import type {GroundShadowMap} from '@spearwolf/twopoint5d';
import {
  abs,
  add,
  div,
  dot,
  Fn,
  float,
  fract,
  fwidth,
  length,
  Loop,
  max,
  min,
  mix,
  mul,
  mx_noise_float,
  normalize,
  oneMinus,
  positionWorld,
  pow,
  reflect,
  cameraPosition,
  sin,
  smoothstep,
  sub,
  texture,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Vector4,
} from 'three/webgpu';
import {LAMP, MOON, type NightLight, skyAt} from './nightLight';

type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;
type Float = Node<'float'>;

/** the floor reaches 200 m from the middle every way, beyond the mist */
const SIZE = 400;
/** metres of floor a tile of leaves and a tile of mud cover */
const LITTER_TILE = 2.1;
const MUD_TILE = 3.4;
/** how steep the painted relief stands */
const RELIEF = {litter: 1.5, mud: 1.9} as const;
/** how much of the moonlight a shadow takes */
const DARKNESS = 0.96;
/** the trunks whose shadows the light of the screens throws along the ground */
export const TRUNKS = 24;
/** a trunk's shadow is soft over this share of its distance from the trunk */
const PENUMBRA = 0.1;
/** the neon grid under the mud: a line every so many metres, its width, and how far from the screens it glows */
const GRID = {spacing: 2, width: 0.05, reach: 15} as const;

/** The pictures of the floor, `litter.webp`, `mud.webp` and their normal maps; they stay the caller's. */
export interface FloorTextures {
  readonly litter: Texture;
  readonly litterNormal: Texture;
  readonly mud: Texture;
  readonly mudNormal: Texture;
}

/** How much of a line of the grid covers the fragment at `p`, anti-aliased, faint where a line is thinner than a pixel. */
function gridLine(p: Vec2): Float {
  const perPixel = fwidth(p);
  const off = mul(abs(sub(fract(add(div(p, GRID.spacing), 0.5)), 0.5)), GRID.spacing);
  const drawn = max(perPixel, vec2(GRID.width));
  const cover = mul(
    oneMinus(smoothstep(mul(sub(drawn, perPixel), 0.5), mul(add(drawn, perPixel), 0.5), off)),
    div(GRID.width, drawn),
  );
  return max(cover.x, cover.y) as unknown as Float;
}

/**
 * The floor of the wood: painted leaves over painted, cracked mud, mixed by a noise so that no two places look alike,
 * their relief lit by the low moon through the shadows of the trees; pools that mirror the sky; the light of the
 * screens, cut into rays by the trunks nearest to it; and a neon grid that shows where the mud lies bare.
 */
export class Floor {
  readonly #mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  readonly #time = uniform(0);
  readonly #trunks = Array.from({length: TRUNKS}, () => new Vector4(0, 0, 0, 0));

  constructor(
    scene: Object3D,
    {textures, night, shadows}: {textures: FloorTextures; night: NightLight; shadows: GroundShadowMap},
  ) {
    for (const [name, map] of Object.entries(textures) as [keyof FloorTextures, Texture][]) {
      map.wrapS = map.wrapT = RepeatWrapping;
      map.anisotropy = 8;
      if (name === 'litter' || name === 'mud') map.colorSpace = SRGBColorSpace;
    }
    const point = positionWorld as unknown as Vec3;
    const at = point.xz as unknown as Vec2;
    const noise = (scale: number, seed: number) =>
      mx_noise_float(vec3(mul(at.x, scale), seed, mul(at.y, scale))) as unknown as Float;

    // the same tile twice, the second turned by 37° and wider: the noise between them breaks the repeat
    const turnedAt = vec2(sub(mul(at.x, 0.8), mul(at.y, 0.6)), add(mul(at.x, 0.6), mul(at.y, 0.8)));
    const either = smoothstep(-0.12, 0.12, noise(0.31, 3.7));
    const ground = (map: Texture, normal: Texture, metres: number, steep: number) => {
      const [p, q] = [div(at, metres), div(turnedAt, metres * 1.37)];
      const slope = (uv: typeof p) => mul(sub(texture(normal, uv).xy, 0.5), 2 * steep);
      const second = slope(q);
      // the slope of the turned tile, turned back
      const back = vec2(add(mul(second.x, 0.8), mul(second.y, 0.6)), sub(mul(second.y, 0.8), mul(second.x, 0.6)));
      return {
        paint: mix(texture(map, p).rgb, texture(map, q).rgb, either),
        slope: mix(slope(p), back, either),
      };
    };
    const litter = ground(textures.litter, textures.litterNormal, LITTER_TILE, RELIEF.litter);
    const mud = ground(textures.mud, textures.mudNormal, MUD_TILE, RELIEF.mud);

    // bare mud in the clearing and along paths of noise, leaves drifted over the rest, their edge following the paint
    const broad = add(noise(0.085, 9.1), mul(noise(0.4, 1.3), 0.45));
    const open = oneMinus(smoothstep(4, 9.5, length(at)));
    const bare = smoothstep(-0.16, 0.16, add(sub(broad, mul(dot(litter.paint, vec3(1, 1, 1)), 0.5)), mul(open, 0.55)));
    const wet = mul(smoothstep(0.2, 0.42, add(noise(0.21, 5.5), mul(noise(0.9, 2.2), 0.16))), bare);

    const slope = mul(mix(litter.slope, mud.slope, bare), oneMinus(wet));
    const normal = normalize(vec3(slope.x, 1, slope.y)) as unknown as Vec3;
    // large stains of violet and of teal, and darker where it is wet
    const stain = mix(vec3(1.3, 0.8, 0.95), vec3(0.75, 1.05, 0.85), smoothstep(-0.35, 0.35, noise(0.13, 7.7)));
    const paint = mul(mul(mix(litter.paint, mud.paint, bare), stain), mix(0.95, 0.4, wet)) as unknown as Vec3;

    const moonShade = mul(shadows.shadeAt(at), DARKNESS).oneMinus() as unknown as Float;
    const lit = night.shade(paint, normal, point, {moon: moonShade, lamp: this.#rays(at), wrap: 0.55});

    // a pool mirrors the sky, the moon's glitter in it broken by ripples
    const away = normalize(sub(point, cameraPosition));
    const ripple = mul(vec2(noise(3.1, 1.1), noise(3.7, 8.4)), 0.035);
    const mirrored = reflect(away, normalize(vec3(ripple.x, 1, ripple.y)));
    const glitter = mul(pow(max(dot(mirrored, vec3(MOON.x, MOON.y, MOON.z)), 0), 90), mul(moonShade, 5));
    const fresnel = add(0.12, mul(pow(oneMinus(abs(away.y)), 3), 0.75));
    const pool = add(mul(skyAt(normalize(mirrored) as unknown as Vec3), 1.6), mul(vec3(0.55, 0.75, 1), glitter));
    const surface = add(lit, mul(pool, mul(wet, fresnel)));

    // the grid runs under everything and shows in the bare mud, brightest beside the screens, a pulse running outwards
    const d = length(at);
    const pulse = add(0.55, mul(0.45, sin(sub(mul(d, 0.9), mul(this.#time, 1.6)))));
    const shown = mul(mul(gridLine(at), smoothstep(0.35, 0.8, bare)), smoothstep(-0.05, 0.3, noise(0.55, 4.4)));
    const strength = mul(mul(shown, oneMinus(smoothstep(GRID.reach * 0.35, GRID.reach, d))), pulse);
    const grid = mul(mix(vec3(1, 0.06, 0.6), vec3(0.05, 0.8, 1), smoothstep(3, 9, d)), strength);

    // three reads the emissiveNode of every node material; @types/three declares it on the lit ones only
    const material = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};
    material.colorNode = vec4(add(surface, mul(grid, 0.9)), 1);
    material.emissiveNode = mul(grid, 0.45);

    this.#mesh = new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), material);
    this.#mesh.name = 'hacker-wood floor';
    scene.add(this.#mesh);
  }

  /** Puts the trunks that stand in the light of the screens; those over {@link TRUNKS} are left out. */
  setTrunks(trunks: readonly {readonly x: number; readonly z: number; readonly radius: number}[]): void {
    this.#trunks.forEach((slot, i) => {
      const trunk = trunks[i];
      slot.set(trunk?.x ?? 0, trunk?.z ?? 0, trunk?.radius ?? 0, 0);
    });
  }

  /** Runs the pulse of the grid; `now` in seconds. */
  update(now: number): void {
    this.#time.value = now;
  }

  /** How much of the light of the screens reaches the ground at `at`: 0 behind a trunk, the edge softer farther off. */
  #rays(at: Vec2): Float {
    const trunks = uniformArray<'vec4'>(this.#trunks, 'vec4');
    const lamp = vec2(LAMP.at[0], LAMP.at[2]);
    return Fn(() => {
      const light = float(1).toVar();
      const to = sub(at, lamp).toVar();
      const reach = max(length(to), 0.001).toVar();
      const along = div(to, reach).toVar();
      Loop(TRUNKS, ({i}) => {
        const trunk = trunks.element(i);
        const off = sub(trunk.xy, lamp).toVar();
        const before = dot(off, along).toVar();
        const beside = abs(sub(mul(off.x, along.y), mul(off.y, along.x)));
        const behind = max(sub(reach, before), 0);
        const soft = add(0.03, mul(behind, PENUMBRA));
        // in the shadow: past the trunk on this ray and nearer to its axis than its radius
        const dark = mul(smoothstep(0, 0.1, behind), oneMinus(smoothstep(sub(trunk.z, soft), add(trunk.z, soft), beside)));
        light.assign(min(light, oneMinus(mul(dark, mul(smoothstep(0, 0.05, trunk.z), smoothstep(0, 0.5, before))))));
      });
      return light;
    })() as unknown as Float;
  }

  /** Releases the plane and its material; the textures stay the caller's. */
  dispose(): void {
    this.#mesh.removeFromParent();
    this.#mesh.geometry.dispose();
    this.#mesh.material.dispose();
  }
}
