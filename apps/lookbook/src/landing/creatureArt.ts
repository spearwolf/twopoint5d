// A creature of the site, put together from flat and round: its body of ink and its face are sprites, its limbs
// a skinned model. The skeleton of the model leads both — the bone `body` bends the ink, the bone `face` carries
// the face. Where a limb leaves the body it is ink itself, of the colour of the sprite and without an outline of
// its own, so that no edge tells where the one ends and the other begins.
//
// What lies in front is drawn later, in the order of `Layer`; only the flesh needs the depth buffer. A unit is
// 100 pixels of the painting (assets-src/beast, assets-src/gulper), and the ground under the creature is the
// origin.
import {
  AnimatedFrames,
  AxisBillboardPlacement,
  BillboardPlacement,
  defineFeature,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  FrameBasedAnimations,
  gridBase,
  InstancePosition,
  LocalOrder,
  QuadBase,
  QuadSize,
  Rotation,
  type SpriteOf,
  TextureColor,
  TextureStore,
} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {
  abs,
  attribute,
  color,
  cos,
  dot,
  fwidth,
  length,
  mix,
  mx_noise_float,
  normalLocal,
  normalView,
  positionGeometry,
  positionLocal,
  screenCoordinate,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {
  type AnimationClip,
  BackSide,
  Color,
  DoubleSide,
  Group,
  type Material,
  Matrix4,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  type Node,
  type Object3D,
  SkinnedMesh,
  Vector3,
} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import type {DemoParts} from '~demos/utils/demoParts';
import type {Beat} from './creatureMood.js';

// the colours of skin.css the ink and its paper edge have in the pictures
const INK = new Color('#0a0a12');
const PAPER = new Color('#f4f1e8');

const Layer = {paper: 0, ink: 1, face: 2, outline: 6, flesh: 7} as const;

/** From the camera to the plane of the painting, for which the models are made (assets-src/beast/flesh.py). */
export const DISTANCE = 36;

/** A picture of the face, over the ones before it: a still one, the one that looks about, or beats. */
export type FaceLayer = {
  /** how far in front of the bone `face` it is: a camera that moves aside sees the layers slide */
  z: number;
} & ({shows: string; isEye?: boolean} | {idle: readonly Beat[]; boo: readonly Beat[]});

/** What a creature is made of, in the units of its model. */
export interface CreatureSpec {
  /** its name, and that of its scene, its directory of assets and its model */
  name: string;
  /** the still: its size, and how high its middle is above the ground */
  still: {width: number; height: number; middle: number};
  /** the picture of the body, `ink.webp`: its size and its middle */
  ink: {width: number; height: number; x: number; y: number};
  /** from here up the body moves as one with the bone `body`, on the ground nothing does */
  hips: number;
  /** the strands around the head writhe by `sway` units, `to` units away from its middle at the height `y`; from `from` on inwards nothing does */
  strands: {y: number; from: number; to: number; sway: number};
  /**
   * How the body stands: a body that is nothing but ink turns after the camera; a painted one stays where it is
   * and bulges by `height` units, flat for `flat` units around a middle and down to the plane at `end`.
   */
  relief?: {x: number; y: number; height: number; flat: number; end: number};
  /** the side of a cell of the face, where the eye is from its middle, and how far it looks aside */
  face: {cell: number; eye: {x: number; y: number}; look: {x: number; y: number}; layers: readonly FaceLayer[]};
  /** the size of the pupil as it jumps, 1 as it is painted */
  booPupil: number;
  /** what the flesh is multiplied by in the shade, linear */
  shade: readonly [number, number, number];
}

// the outline of the flesh, and the paper edge around that
const OUTLINE = 0.055;
const EDGE = 0.16;

/**
 * Bends the body: above the hips it goes with the bone `body`, on the ground it stays, and its strands, what
 * stands behind it and the curls of its puddle writhe, the more the farther they are from what they hang on.
 */
const writheOf = ({hips, strands, relief, still}: CreatureSpec) =>
  defineFeature({
    name: 'writhe',
    uniforms: {time: {value: 0, shared: true}, writhe: 1, bodyX: [1, 0, 0], bodyY: [0, 1, 0]},
    local: {
      order: LocalOrder.Rotate + 50,
      transform: (position, {uniform: read}) => {
        const x = position.x;
        const y = position.y;
        const t = read<'float'>('time');
        const at = vec3(x, y, 1);
        const held = smoothstep(0, hips, y);
        const body = mix(vec2(x, y), vec2(dot(at, read<'vec3'>('bodyX')), dot(at, read<'vec3'>('bodyY'))), held);

        const free = smoothstep(strands.from, strands.to, length(vec2(x, y.sub(strands.y)))).mul(smoothstep(hips, hips + 2.5, y));
        const strand = vec2(sin(t.mul(1.9).add(y.mul(0.8)).add(x.mul(0.5))), cos(t.mul(1.5).add(x.mul(0.9)).sub(y.mul(0.3))));
        const behind = smoothstep(0.5, 4, y)
          .mul(smoothstep(9, 5.5, y))
          .mul(smoothstep(4.6, 3.6, abs(x)));
        const curls = smoothstep(0.6, 4, y)
          .mul(smoothstep(8, 5, y))
          .mul(smoothstep(4.4, 5.4, abs(x)));
        const curl = vec2(sin(t.mul(1.6).add(x)), cos(t.mul(1.1).add(x)).mul(0.5));
        const off = strand
          .mul(free.mul(strands.sway))
          .add(vec2(sin(t.mul(1.05).sub(y.mul(0.5))), 0).mul(behind.mul(0.35)))
          .add(curl.mul(curls.mul(0.3)));
        const bent = body.add(off.mul(read<'float'>('writhe')));
        if (!relief) return vec3(bent, position.z) as unknown as Node<'vec3'>;

        const z = smoothstep(relief.end, relief.flat, length(vec2(x.sub(relief.x), y.sub(relief.y)))).mul(relief.height);
        // what is nearer looks larger: drawn in by as much, the camera at rest sees the painting
        const axis = vec2(0, still.middle);
        return vec3(axis.add(bent.sub(axis).mul(z.div(-DISTANCE).add(1))), z) as unknown as Node<'vec3'>;
      },
    },
  });

// a grid fine enough for the strands to bend; a billboard stays upright
const inkKindOf = (spec: CreatureSpec) =>
  defineSprite({
    base: gridBase({columns: 36, rows: 48}),
    features: [InstancePosition, spec.relief ? FlatPlacement : AxisBillboardPlacement, QuadSize, TextureColor, writheOf(spec)],
  });

const FaceKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, Rotation, AnimatedFrames, TextureColor],
});

type FaceSprite = SpriteOf<typeof FaceKind>;

const FLAT = {transparent: true, depthTest: false, depthWrite: false} as const;

const timing = (beats: readonly Beat[]) => ({durations: beats.map(([, seconds]) => seconds)});
const cells = (beats: readonly Beat[]) => beats.map(([cell]) => cell);

/** What the flesh is painted with: the picture of the model, ink that creeps over it, and shade in dots. */
function fleshMaterial(source: MeshStandardMaterial, tone: CreatureSpec['shade'], time: Node<'float'>, dots: Node<'float'>) {
  const material = new MeshBasicNodeMaterial({transparent: true});
  const painted = texture(source.map!).rgb;

  // white is flesh, black is ink; noise frays the seam between them and runs down it
  const flesh = attribute<'vec4'>('color', 'vec4').x;
  const drip = mx_noise_float(positionGeometry.mul(vec3(2.6, 0.7, 2.6)).add(vec3(0, time.mul(0.22), 0)));
  const seam = flesh.add(drip.mul(0.6)).sub(0.5);
  const isFlesh = smoothstep(0, fwidth(seam).max(0.001), seam);

  // light from the upper left; what turns away from it is a tone darker, in dots along the border
  const light = dot(normalView, vec3(-0.42, 0.68, 0.6));
  const turned = screenCoordinate.xy.div(dots);
  const grid = sin(turned.x.add(turned.y)).mul(sin(turned.x.sub(turned.y)));
  const shade = smoothstep(-0.12, 0.12, light.add(0.12).add(grid.mul(0.16)));
  const lit = mix(painted.mul(vec3(...tone)), painted, shade);

  material.colorNode = mix(color(INK), lit, isFlesh);
  return material;
}

/** The skin of the model blown up by `by` units and seen from inside: a line around it. */
function hullMaterial(ink: Color, by: number, options: object) {
  const material = new MeshBasicNodeMaterial({transparent: true, side: BackSide, ...options});
  material.colorNode = color(ink);
  material.positionNode = positionLocal.add(normalLocal.normalize().mul(by));
  return material;
}

/** How the face stands: turned and scaled by its bone, and where the eye looks. */
export type FacePose = {gazeX: number; gazeY: number; pupil: number};

export interface Creature {
  readonly group: Group;
  /** What the clips are played on. */
  readonly model: Object3D;
  readonly clips: readonly AnimationClip[];
  /** Plays the beats of the idling face from `now`, or those of a boo. */
  setMood(mood: 'idle' | 'boo', now: number): void;
  /** Poses the sprites by the skeleton, after the mixer has moved it, and uploads them. */
  update(now: number, motion: boolean, pixelRatio: number, pose: FacePose): void;
  /** Where the eye is, in the space of the world. */
  eye(target: Vector3): Vector3;
}

/** Loads a creature; `parts` keeps what is built, also when the display goes while it loads. */
export async function loadCreature(
  spec: CreatureSpec,
  parts: DemoParts,
  renderer: ConstructorParameters<typeof TextureStore>[0],
): Promise<Creature> {
  const {name, ink, face: looks} = spec;
  const store = parts.keep(new TextureStore(renderer));
  store.parse(
    {
      defaultTextureClasses: ['linear', 'srgb', 'anisotropy-4'],
      items: {ink: {imageUrl: 'ink.webp'}, face: {atlasUrl: 'face.json'}},
    },
    {baseUrl: assetsUrl(`${name}/`)},
  );
  const [inkMap, [faceMap, atlas], gltf] = await Promise.all([
    store.getAsync('ink', 'texture'),
    store.getAsync('face', ['texture', 'atlas']),
    new GLTFLoader().loadAsync(assetsUrl(`${name}/${name}.glb`)),
  ]);

  let found: SkinnedMesh | undefined;
  gltf.scene.traverse((object) => {
    if (object instanceof SkinnedMesh) found = object;
  });
  const body = gltf.scene.getObjectByName('body');
  const face = gltf.scene.getObjectByName('face');
  if (!found || !body || !face) throw new Error(`${name}.glb has no skinned mesh, or no bone "body" or "face"`);
  const flesh = found;
  const source = flesh.material as MeshStandardMaterial;
  source.map!.anisotropy = 4;

  const group = new Group();
  group.add(gltf.scene);

  // --- the flesh --------------------------------------------------------------------------------------

  const time = uniform(0);
  const dots = uniform(2.2);
  const keep = <M extends Material>(material: M): M => {
    parts.onDispose(() => material.dispose());
    return material;
  };
  parts.onDispose(() => {
    flesh.geometry.dispose();
    flesh.skeleton.dispose();
    source.map?.dispose();
    source.dispose();
  });
  flesh.material = keep(fleshMaterial(source, spec.shade, time as unknown as Node<'float'>, dots as unknown as Node<'float'>));
  flesh.renderOrder = Layer.flesh;
  flesh.frustumCulled = false;
  const hull = (material: MeshBasicNodeMaterial, renderOrder: number) => {
    const mesh = new SkinnedMesh(flesh.geometry, keep(material));
    mesh.bind(flesh.skeleton, flesh.bindMatrix);
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = false;
    flesh.parent!.add(mesh);
  };
  hull(hullMaterial(PAPER, OUTLINE + EDGE, {side: DoubleSide, depthTest: false, depthWrite: false}), Layer.paper);
  hull(hullMaterial(INK, OUTLINE, {}), Layer.outline);

  // --- the ink ----------------------------------------------------------------------------------------

  const inks = parts.keep(
    new FeatureSprites(inkKindOf(spec), {
      capacity: 1,
      baseArgs: [0.5, 0.5, ink.x / ink.width, ink.y / ink.height],
      textures: {colorMap: inkMap},
      ...FLAT,
    }),
  );
  inks.renderOrder = Layer.ink;
  inks.frustumCulled = false;
  inks.createSprite()!.setSize(ink.width, ink.height);
  group.add(inks);

  // --- the face ---------------------------------------------------------------------------------------

  const anims = new FrameBasedAnimations();
  // the animations of every layer: one for both moods, or one for each
  const played = looks.layers.map((layer, i) => {
    if ('shows' in layer) {
      const id = anims.add(`${i}`, {duration: 0}, atlas, [layer.shows]);
      return {idle: id, boo: id};
    }
    return {
      idle: anims.add(`${i} idle`, timing(layer.idle), atlas, cells(layer.idle)),
      boo: anims.add(`${i} boo`, {...timing(layer.boo), playback: 'once'}, atlas, cells(layer.boo)),
    };
  });
  const animsMap = anims.bakeDataTexture({renderer});
  parts.onDispose(() => animsMap.dispose());

  const faces = parts.keep(
    new FeatureSprites(FaceKind, {
      capacity: looks.layers.length,
      attributeUsage: {dynamic: ['size']},
      textures: {colorMap: faceMap, animsMap},
      placement: spec.relief ? FlatPlacement : BillboardPlacement,
      ...FLAT,
    }),
  );
  faces.renderOrder = Layer.face;
  faces.frustumCulled = false;
  group.add(faces);
  // in the order they are drawn in, from back to front
  const sprites: FaceSprite[] = looks.layers.map(() => faces.createSprite()!);

  gltf.scene.updateMatrixWorld(true);
  const bodyAtRest = body.matrixWorld.clone().invert();
  const bent = new Matrix4();
  const at = new Vector3();
  const beside = new Vector3();

  const setMood = (mood: 'idle' | 'boo', now: number) => {
    sprites.forEach((sprite, i) => {
      sprite.animId = played[i]![mood];
      sprite.animOffset = -now;
    });
    faces.geometry!.touch('anim');
  };
  setMood('idle', 0);

  return {
    group,
    model: gltf.scene,
    clips: gltf.animations,
    setMood,
    update(now, motion, pixelRatio, {gazeX, gazeY, pupil: wide}) {
      time.value = now;
      dots.value = 2.2 * pixelRatio;
      // the skeleton in the space of the group, whatever the group does
      gltf.scene.updateWorldMatrix(true, true);
      bent.copy(group.matrixWorld).invert().multiply(body.matrixWorld).multiply(bodyAtRest);
      const e = bent.elements;
      inks.setUniform('time', now);
      inks.setUniform('writhe', motion ? 1 : 0);
      inks.setUniform('bodyX', e[0]!, e[4]!, e[12]!);
      inks.setUniform('bodyY', e[1]!, e[5]!, e[13]!);
      inks.update();

      group.worldToLocal(face.getWorldPosition(at));
      bent.copy(group.matrixWorld).invert().multiply(face.matrixWorld);
      const m = bent.elements;
      const scale = Math.hypot(m[0]!, m[1]!, m[2]!);
      const roll = Math.atan2(m[1]!, m[0]!);
      const size = looks.cell * scale;
      const [c, s] = [Math.cos(roll), Math.sin(roll)];
      const put = (sprite: FaceSprite, x: number, y: number, z: number, side: number) => {
        sprite.setPosition(at.x + (x * c - y * s) * scale, at.y + (x * s + y * c) * scale, at.z + z);
        sprite.setSize(side, side);
        sprite.rotation = roll;
      };
      looks.layers.forEach((layer, i) => {
        const isEye = 'shows' in layer && layer.isEye;
        const x = isEye ? looks.eye.x + gazeX * looks.look.x : 0;
        const y = isEye ? looks.eye.y + gazeY * looks.look.y : 0;
        put(sprites[i]!, x, y, layer.z, isEye ? size * wide : size);
      });
      faces.setUniform('time', now);
      faces.update();
    },
    eye(target) {
      return face.getWorldPosition(target).add(beside.set(looks.eye.x, looks.eye.y, 0));
    },
  };
}
