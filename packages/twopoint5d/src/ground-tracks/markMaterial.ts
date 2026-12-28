import {
  abs,
  add,
  clamp,
  cos,
  div,
  length as lengthOf,
  max,
  mul,
  negate,
  positionGeometry,
  select,
  sign,
  sin,
  smoothstep,
  step,
  sub,
  varying,
  vec2,
  vec4,
} from 'three/tsl';
import {
  AddEquation,
  CustomBlending,
  DoubleSide,
  MaxEquation,
  type Node,
  NodeMaterial,
  OneFactor,
  type Vector2,
} from 'three/webgpu';

/** How far a push reaches, in radii. */
const PUSH_REACH = 3;
/** Where the crush has faded out, in radii. */
const CRUSH_REACH = 1.35;

/** What a mark on the ground is drawn from; nodes of the vertex stage. @internal */
export interface MarkNodes {
  /** The middle of its front end. */
  readonly place: Node<'vec2'>;
  readonly yaw: Node<'float'>;
  readonly radius: Node<'float'>;
  /** How far it is drawn out behind `place`; 0 for a round one. */
  readonly length: Node<'float'>;
  readonly push: Node<'float'>;
  readonly crush: Node<'float'>;
  readonly depth: Node<'float'>;
  /** The share of its strength left, 1 to 0; at 0 the mark covers no pixel. */
  readonly lasting: Node<'float'>;
  /** The depth across the print, 0 to 1, from −1 … 1 on both axes. */
  readonly shape: (p: Node<'vec2'>) => Node<'float'>;
  /** Whether a push is drawn at all: without one the mark covers a fifth of the ground. */
  readonly pushes: boolean;
}

/**
 * The material that draws marks from straight above into the map: red and green the push along world x and
 * z, blue the crush, alpha the depth. The colours add up, the alpha takes the larger value.
 *
 * @param center the middle of the map, in the world
 * @param half half the side of the map
 * @internal
 */
export function markMaterial(marks: MarkNodes, center: Node<'vec2'> & {value: Vector2}, half: number): NodeMaterial {
  const {place, yaw, radius, push, crush, depth, lasting, shape, pushes} = marks;
  const corner = positionGeometry.xy as unknown as Node<'vec2'>;
  const shown = step(1e-6, lasting);
  const reach = mul(radius, pushes ? PUSH_REACH : CRUSH_REACH, shown);
  const drawnOut = mul(marks.length, shown);

  // across the mark to the left of what left it, and ahead of it, from the middle of its front end
  const across = mul(corner.x, reach);
  const along = sub(mul(corner.y, add(reach, div(drawnOut, 2))), div(drawnOut, 2));
  // the unit vectors of both on the ground, x and z: a figure of this yaw looks along `ahead`
  const left = vec2(cos(yaw), negate(sin(yaw)));
  const ahead = vec2(sin(yaw), cos(yaw));
  const off = sub(add(place, mul(left, across), mul(ahead, along)), center);

  // everything below in radii
  const at = varying(vec2(div(across, radius), div(along, radius)));
  const stretch = varying(div(marks.length, radius));
  const leftward = varying(left);
  const forward = varying(ahead);
  const strength = varying(vec4(push, crush, depth, 1).mul(lasting));

  // from the nearest point of its spine, which runs from the front end back by `stretch`
  const p = vec2(at.x, sub(at.y, clamp(at.y, negate(stretch), 0)));
  const out = lengthOf(p);
  const isDrawnOut = stretch.greaterThan(0);

  // drawn out, a mark fades in at its back as it fades out at its front, and the two halves over a joint
  // add up to one: a chain of them is one even track, however long or short its links are
  const link = (reachOf: number) => {
    const fade = (y: Node<'float'>) => smoothstep(-reachOf, reachOf, y);
    return sub(fade(add(at.y, stretch) as Node<'float'>), fade(at.y as Node<'float'>));
  };
  const aside = abs(at.x);
  const pushOf = (r: Node<'float'>) => sub(1, smoothstep(0.15, 1, div(r, PUSH_REACH)));
  const crushOf = (r: Node<'float'>) => sub(1, smoothstep(0.55, CRUSH_REACH, r));

  const pushed = select(isDrawnOut, mul(pushOf(aside), link(PUSH_REACH)), pushOf(out));
  const away = select(isDrawnOut, vec2(sign(at.x), 0), div(p, max(out, 1e-5)));
  const crushed = select(isDrawnOut, mul(crushOf(aside), link(CRUSH_REACH)), crushOf(out));
  // a shape answers what it likes outside its square
  const inside = step(max(abs(p.x), abs(p.y)), 1);
  const deep = mul(clamp(shape(p as unknown as Node<'vec2'>), 0, 1), inside);

  const direction = add(mul(leftward, away.x), mul(forward, away.y));
  const material = new NodeMaterial();
  // north up: +z of the world runs down the picture, as the v of a texture does
  material.vertexNode = vec4(div(off.x, half), negate(div(off.y, half)), 0.5, 1);
  material.fragmentNode = vec4(mul(direction, pushed, strength.x), mul(crushed, strength.y), mul(deep, strength.z));
  Object.assign(material, {
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    // three draws a transparent double-sided mesh twice otherwise
    forceSinglePass: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendEquationAlpha: MaxEquation,
    // WebGPU takes no other factors with max
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneFactor,
  });
  return material;
}

/** The depth of a print without a shape of its own: a disc with a soft rim. @internal */
export const softDisc = (p: Node<'vec2'>): Node<'float'> => sub(1, smoothstep(0.7, 1, lengthOf(p))) as unknown as Node<'float'>;
