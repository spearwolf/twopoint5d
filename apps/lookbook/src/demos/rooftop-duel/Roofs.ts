import {
  Anchor,
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  ReflectionPass,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {color, float, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, texture, uv, vec2, vec3} from 'three/tsl';
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  type Texture,
} from 'three/webgpu';
import type {Atlas} from './assets';
import type {Light} from './Light';
import {ORDER} from './order';
import {FAR_PROPS, NEIGHBOURS, type Prop, PROPS, type Roof, ROOFS} from './plan';
import {dots, INK, type N, upright} from './print';
import type {Storm} from './Storm';

/** What stands: it keeps still in every storm. */
const PropKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AtlasFrame, TextureColor, Tint],
});

/** the walls go down this far into the street */
const DEEP = 26;
const SLAB = 3.6;

interface RoofPictures {
  floor: Texture;
  facade: Texture;
  parapet: Texture;
  props: Atlas;
}

/** The houses: the two roofs of the fight, those around them, and what stands on them. */
export class Roofs extends Group {
  readonly #release: {dispose(): void}[] = [];
  readonly #props: FeatureSprites<any>[];

  constructor(pictures: RoofPictures, storm: Storm, light: Light) {
    super();
    const floor = this.#keep(floorMaterial(pictures.floor, storm, light));
    const slab = this.#keep(slabMaterial(pictures.parapet, light));
    const house = this.#keep(houseMaterial(pictures, storm, light));
    const mirror = this.#keep(mirrorMaterial(light));

    for (const roof of ROOFS) {
      const width = roof.right - roof.left;
      const depth = roof.front - roof.back;
      const middle = (roof.left + roof.right) / 2;
      const wet = this.#put(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), floor);
      wet.position.set(middle, roof.top, (roof.front + roof.back) / 2);
      wet.renderOrder = ORDER.floor;
      // the wall below the floor, its front and the two sides of the street
      const wall = this.#put(new BoxGeometry(width, SLAB, depth), [slab, slab, mirror, mirror, slab, slab]);
      wall.position.set(middle, roof.top - SLAB / 2 - 0.001, (roof.front + roof.back) / 2);
      // a low wall along the back
      const ledge = this.#put(new BoxGeometry(width, 0.24, 0.3), slab);
      ledge.position.set(middle, roof.top + 0.12, roof.back - 0.15);
      const below = this.#put(new BoxGeometry(width - 0.3, DEEP, depth - 0.3), house);
      below.position.set(middle, roof.top - SLAB - DEEP / 2, (roof.front + roof.back) / 2);
    }
    for (const roof of NEIGHBOURS) this.#build(roof, house);

    this.#props = [this.#stand(PROPS, pictures.props, true), this.#stand(FAR_PROPS, pictures.props, false)];
    this.add(...this.#props);
  }

  override dispose(): void {
    for (const sprites of this.#props) sprites.dispose();
    for (const part of this.#release) part.dispose();
    this.removeFromParent();
  }

  #build({left, right, back, front, top}: Roof, material: Material): void {
    const mesh = this.#put(new BoxGeometry(right - left, DEEP, front - back), material);
    mesh.position.set((left + right) / 2, top - DEEP / 2, (front + back) / 2);
  }

  #stand(props: readonly Prop[], {frames, texture: colorMap}: Atlas, isMirrored: boolean) {
    const sprites = new FeatureSprites(PropKind, {
      capacity: props.length,
      textures: {colorMap},
      alphaTest: 0.5,
      passes: isMirrored ? [ReflectionPass] : [],
    });
    for (const {what, x, z, height} of props) {
      const sprite = sprites.createSprite();
      const frame = frames.frame(what);
      if (sprite == null || frame == null) throw new Error(`Roofs: there is no room or no picture for "${what}"`);
      sprite.setFrame(frame);
      sprite.setAnchor(0.5, 1);
      sprite.setSize((height * frame.coords.width) / frame.coords.height, height);
      const roof = [...ROOFS, ...NEIGHBOURS].find((r) => x >= r.left && x <= r.right && z <= r.front && z >= r.back);
      sprite.setPosition(x, roof?.top ?? 0, z);
      // the farther away the more of the night lies before it
      const shade = isMirrored ? 0.8 : 0.6;
      sprite.setColor(new Color(shade, shade, shade * 1.08), 1);
    }
    sprites.update();
    return sprites;
  }

  #put(geometry: BufferGeometry, material: Material | Material[]): Mesh {
    const mesh = new Mesh(this.#keep(geometry), material);
    this.add(mesh);
    return mesh;
  }

  #keep<T extends {dispose(): void}>(part: T): T {
    this.#release.push(part);
    return part;
  }
}

/**
 * The gust on a wet roof: where it passes, rain and spray are swept over the ground, printed as a screen whose dots
 * grow with `gustNode()`. The same line on every roof is what lets one front be seen running over all of them.
 */
function swept(xz: N, storm: Storm, cell: number): {gust: N; spray: N} {
  const gust: N = storm.gustNode(xz);
  const strength: N = storm.strengthNode;
  // it runs in streaks along the wind, faster than one can follow
  const wind: N = (storm.winds.right.directionNode as N).mul(vec2(storm.signNode, 1));
  const along: N = xz.dot(wind);
  const across: N = xz.y.mul(wind.x).sub(xz.x.mul(wind.y));
  const streak: N = mx_noise_float(vec2(along.mul(0.35).sub(storm.drift.abs().mul(0.5)), across.mul(3.2)))
    .mul(0.9)
    .add(0.42);
  return {gust, spray: dots(xz, cell, gust.mul(strength.mul(0.42).add(0.1)).mul(streak.clamp(0, 1)))};
}

/** The roof of the fight: tar, puddles that mirror what stands on it, red light from the tubes. */
function floorMaterial(map: Texture, storm: Storm, light: Light): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({transparent: true});
  const xz: N = positionWorld.xz;
  const tar: N = texture(map, xz.div(4.6)).rgb;
  // the puddles are painted in one plain petrol: the only place where blue is far above red
  const puddle: N = smoothstep(0.055, 0.09, tar.b.sub(tar.r));
  const {gust, spray} = swept(xz, storm, 0.13);

  // the light of a neon tube on the wet ground, stretched towards the camera
  const pool = (x: number, reach: number): N => xz.sub(vec2(x, -1.4)).div(vec2(reach, 2.4)).length().smoothstep(0, 1).oneMinus();
  const red: N = pool(-8.4, 4.4).add(pool(17.4, 4.4)).add(pool(7.4, 2).mul(0.5)).clamp(0, 1);
  const lit: N = tar
    .mul(1.25)
    .add(
      color(INK.signal)
        .mul(dots(xz, 0.11, red.mul(red).mul(0.8), 1.2))
        .mul(0.75),
    )
    .mul(light.shadeAt(xz).mul(0.85).oneMinus());
  const ink: N = mix(lit, color('#a9c6cf'), spray.mul(0.42));
  material.colorNode = light.charted(light.lit(ink), xz, gust, 0.3);
  // a puddle is a window into the mirrored world below, the rest of the wet roof a dim one
  material.opacityNode = mix(float(0.7), float(0.25), puddle.mul(spray.mul(0.8).oneMinus())).max(light.chart);
  return material;
}

/** What the puddles see where nothing stands: the night sky. */
function mirrorMaterial(light: Light): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.colorNode = light.lit(color('#16323f'));
  return material;
}

/** The edge of the roof: a slab of concrete, water running over it. */
function slabMaterial(map: Texture, light: Light): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const along: N = normalWorld.x.abs().greaterThan(0.5).select(positionWorld.z, positionWorld.x);
  const slab: N = texture(map, upright(along.div(5.6), positionWorld.y.div(2.25).sub(0.012))).rgb;
  // the sides of the street lie in the dark
  const side: N = normalWorld.x.abs().mul(0.55).oneMinus();
  material.colorNode = light.lit(slab.mul(0.62).mul(side));
  return material;
}

/** The houses around: windows and soot on the walls, the same wet ground on top. */
function houseMaterial({floor, facade}: RoofPictures, storm: Storm, light: Light): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const xz: N = positionWorld.xz;
  const isTop: N = normalWorld.y.greaterThan(0.5);
  const along: N = normalWorld.x.abs().greaterThan(0.5).select(positionWorld.z, positionWorld.x);
  const wall: N = texture(facade, upright(along.div(11), positionWorld.y.div(11).sub(0.1))).rgb.mul(0.62);
  const {gust, spray} = swept(xz, storm, 0.26);
  const tar: N = texture(floor, xz.div(6)).rgb.mul(1.5);
  const ground: N = light.charted(mix(tar, color('#a9c6cf'), spray.mul(0.75)), xz, gust, 0.5);
  // a bright lip where the wall meets the roof
  const lip: N = smoothstep(DEEP - 0.12, DEEP - 0.05, uv().y.mul(DEEP)).mul(0.5);
  material.colorNode = light.lit(isTop.select(ground, mix(wall, vec3(0.16, 0.3, 0.38), lip)));
  return material;
}
