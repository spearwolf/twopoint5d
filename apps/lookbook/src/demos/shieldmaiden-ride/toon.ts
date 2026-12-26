import {
  attribute,
  cameraPosition,
  cross,
  distance,
  dot,
  float,
  Fn,
  max,
  mix,
  mul,
  normalize,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl';
import {BackSide, type Side, FrontSide, MeshBasicNodeMaterial, type Texture} from 'three/webgpu';
import type {Atmosphere, N} from './atmosphere';

/** What the vertex colours of the figures say: how much metal (half of it is a gem), hair (half of it is fur) and skin a vertex is. */
export interface Regions {
  metal: N;
  hair: N;
  skin: N;
}

/** The regions as the glTF of a figure paints them into its vertex colours. */
export const paintedRegions = (): Regions => {
  const paint: N = attribute('color', 'vec4');
  return {metal: paint.r, hair: paint.g, skin: paint.b};
};

/** No metal, no hair, no skin: cloth, wood, stone. */
export const plainRegions = (): Regions => ({metal: float(0), hair: float(0), skin: float(0)});

export interface ToonOptions {
  map?: Texture | null;
  /** multiplies the map, or is the colour where there is none */
  tint?: N;
  regions?: Regions;
  side?: Side;
  /** eyes: their painted highlights stay as they are, whatever the light */
  unlit?: boolean;
  /** the pixels below this alpha are left out */
  alphaTest?: number;
}

/**
 * The cel shading of the figures: a hard edge between light and shade with the shade kept colourful — violet on
 * cloth, rosy on skin —, bands of sky on metal, the ring of light on hair, a rim against the sky and the shadows the
 * figure throws on itself.
 */
export function toonMaterial(
  air: Atmosphere,
  {map, tint, regions, side = FrontSide, alphaTest = 0, unlit = false}: ToonOptions,
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({side, fog: false, alphaTest});
  const texel: N = map ? texture(map, uv()) : null;
  const {metal, hair, skin} = regions ?? plainRegions();
  if (alphaTest > 0 && texel) material.opacityNode = texel.a;
  material.colorNode = Fn(() => {
    const paint: N = (texel ? texel.rgb : vec3(1)).toVar();
    if (tint) paint.mulAssign(tint);
    if (unlit) return air.haze(paint.mul(air.sunAt(positionWorld.xz).mul(0.22).add(0.78)), positionWorld);
    const n: N = normalize(normalWorld).toVar();
    const view: N = normalize(cameraPosition.sub(positionWorld)).toVar();
    const facing: N = dot(n, air.sun).toVar();
    const open: N = air
      .sunAt(positionWorld.xz)
      .mul(float(1).sub(air.riderShadeAt(positionWorld.add(n.mul(0.02)))))
      .toVar();
    const lit: N = smoothstep(0.03, 0.09, facing).mul(open).toVar();
    // a second, softer step deep in the shade models the far side of a limb
    const deep = smoothstep(-0.75, -0.25, facing);

    const cool = mul(paint, mix(vec3(0.38, 0.4, 0.64), vec3(0.54, 0.57, 0.8), deep));
    const rosy = mul(paint, mix(vec3(0.74, 0.46, 0.48), vec3(0.88, 0.63, 0.62), deep));
    const shade = mix(cool, rosy, skin);
    // a white coat stays below the white of the screen, so that its folds do not burn out
    const sunny = mul(paint, vec3(1, 0.965, 0.885));
    const tone: N = mix(shade, sunny, lit).toVar();

    // the meadow throws its green back from below
    tone.addAssign(
      paint
        .mul(vec3(0.16, 0.26, 0.08))
        .mul(max(n.y.negate(), 0))
        .mul(air.sunAt(positionWorld.xz).mul(0.7).add(0.3)),
    );

    // metal: sky above, a dark band at the horizon, the meadow below, each with a hard edge
    const mirrored: N = reflect(view.negate(), n).toVar();
    const sky = smoothstep(0.12, 0.2, mirrored.y);
    const horizon = smoothstep(-0.34, -0.26, mirrored.y).mul(float(1).sub(sky));
    const banded = paint.mul(mix(mix(vec3(0.72, 0.74, 0.5), vec3(0.4, 0.34, 0.42), horizon), vec3(1.14, 1.12, 1.12), sky));
    const glare = smoothstep(0.9, 0.93, dot(mirrored, air.sun)).mul(open);
    const polished = banded.mul(mix(vec3(0.62, 0.64, 0.82), vec3(1.08, 1.04, 0.96), lit)).add(vec3(0.85, 0.8, 0.62).mul(glare));
    tone.assign(mix(tone, polished, metal));

    // hair: a ring of light where the strands turn from the eye to the sun
    const across = normalize(cross(vec3(0, 1, 0), n).add(vec3(1e-4, 0, 0)));
    const strand = normalize(cross(n, across));
    const half = normalize(view.add(air.sun));
    const along = dot(strand, half).toVar();
    const jag = air.noiseAt(uv().mul(6)).b.sub(0.5).mul(0.16);
    const ring = smoothstep(0.17, 0.09, along.add(jag).sub(0.05).abs());
    tone.addAssign(
      mul(paint, vec3(0.62, 0.58, 0.5))
        .mul(ring)
        .mul(smoothstep(0.6, 0.9, hair))
        .mul(lit.mul(0.75).add(0.14)),
    );

    // the rim: sky on the shaded flank, sun on the lit one
    const grazing = float(1).sub(max(dot(n, view), 0));
    const rim = smoothstep(0.62, 0.72, grazing.mul(mix(0.92, 1.05, lit)));
    tone.addAssign(mix(vec3(0.08, 0.13, 0.22), vec3(0.22, 0.2, 0.13), smoothstep(-0.2, 0.4, facing).mul(open)).mul(rim));
    return air.haze(tone, positionWorld);
  })() as never;
  return material;
}

/**
 * The ink around a figure: its hull turned inside out, a little larger, in a dark tone of its own colour. The line
 * keeps its width on the screen between near and far. `weight` scales it, per vertex where the paint says so.
 */
export function inkMaterial(
  air: Atmosphere,
  {map, tint, weight}: {map?: Texture | null; tint?: N; weight?: N},
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({side: BackSide, fog: false});
  material.positionNode = Fn(() => {
    const at: N = positionLocal;
    const width = distance(cameraPosition, positionWorld)
      .mul(0.00115)
      .clamp(0.0022, 0.02)
      .mul(weight ?? 1);
    return at.add(normalize(normalLocal).mul(width));
  })();
  const paint: N = map ? texture(map, uv()).rgb : vec3(1);
  const ink = pow((tint ? paint.mul(tint) : paint).max(0.001), vec3(1.35)).mul(vec3(0.24, 0.18, 0.24));
  material.colorNode = air.haze(ink, positionWorld) as never;
  return material;
}
