import {type TextureAtlas, TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import {type GLTF, GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  RepeatWrapping,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {type Cast, POSES} from './Dead';
import {bakePoses} from './poses';
import type {Gait, Gaits} from './Survivor';

const file = (name: string): string => assetsUrl(`long-shadows/${name}`);

/** The surfaces are drawings in grey, read as they are; the three classes leave three's trilinear filter. */
const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['mipmaps', 'anisotropy', 'srgb'],
  items: {
    grass: {imageUrl: file('ground.webp')},
    asphalt: {imageUrl: file('road.webp')},
    brush: {imageUrl: file('brush.webp')},
    clouds: {imageUrl: file('clouds.webp'), texture: ['linear', 'srgb']},
    plants: {atlasUrl: file('plants.json')},
  },
};

/** the shares of a second a runner is in the air stretch the way of a stride beyond that of the soles */
const FLIGHT = 1.5;

export interface PlainAssets {
  readonly store: TextureStore;
  readonly grass: Texture;
  readonly asphalt: Texture;
  readonly brush: Texture;
  readonly clouds: Texture;
  readonly plants: {readonly atlas: TextureAtlas; readonly texture: Texture};
  readonly structures: Object3D;
  readonly gaits: Gaits;
  readonly coat: Texture;
  readonly cast: readonly Cast[];
  dispose(): void;
}

const pictureOf = (figure: Object3D): Texture => {
  let map: Texture | null = null;
  figure.traverse((object) => {
    if ((object as Mesh).isMesh) map ??= ((object as Mesh).material as MeshStandardMaterial).map;
  });
  if (map === null) throw new Error('long-shadows: a figure has no picture');
  return map;
};

/** The poses of a clip, and how far they carry the figure: Blender measured the way of its soles. */
const gaitOf = ({scene, animations}: GLTF, name: string, count: number): Gait => {
  const clip = animations.find((known) => known.name === name);
  if (clip === undefined) throw new Error(`long-shadows: a figure has no clip ${JSON.stringify(name)}`);
  let stride = 0;
  scene.traverse(({userData}) => {
    stride ||= Number(userData[`${name}_stride`] ?? 0);
  });
  return {poses: bakePoses(scene, clip, count), stride: stride || 1};
};

/** Loads the drawings and the figures, and draws the poses of everybody who walks. */
export async function loadPlain(renderer: WebGPURenderer): Promise<PlainAssets> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const gltf = new GLTFLoader();
    const [survivor, suit, dress, hood, structures, grass, asphalt, brush, clouds, plants] = await Promise.all([
      ...['survivor', 'suit', 'dress', 'hood', 'structures'].map((name) => gltf.loadAsync(file(`${name}.glb`))),
      ...['grass', 'asphalt', 'brush', 'clouds'].map((name) => store.getAsync(name, 'texture')),
      store.getAsync('plants', ['atlas', 'texture']),
    ] as unknown as [
      Promise<GLTF>,
      Promise<GLTF>,
      Promise<GLTF>,
      Promise<GLTF>,
      Promise<GLTF>,
      Promise<Texture>,
      Promise<Texture>,
      Promise<Texture>,
      Promise<Texture>,
      Promise<[TextureAtlas, Texture]>,
    ]);
    for (const tile of [grass, asphalt, brush, clouds]) tile.wrapS = tile.wrapT = RepeatWrapping;
    const run = gaitOf(survivor, 'run', 12);
    const gaits: Gaits = {
      stand: gaitOf(survivor, 'stand', 16),
      walk: gaitOf(survivor, 'walk', 16),
      run: {poses: run.poses, stride: run.stride * FLIGHT},
    };
    const cast = Object.entries({suit, dress, hood}).map(([name, figure]) => ({
      name,
      map: pictureOf(figure.scene),
      ...gaitOf(figure, 'shamble', POSES),
    }));
    const coat = pictureOf(survivor.scene);
    return {
      store,
      grass,
      asphalt,
      brush,
      clouds,
      plants: {atlas: plants[0], texture: plants[1]},
      structures: structures.scene,
      gaits,
      coat,
      cast,
      dispose() {
        const poses = [...Object.values(gaits), ...cast].flatMap((gait) => [...gait.poses]);
        for (const pose of poses) pose.dispose();
        for (const {scene} of [survivor, suit, dress, hood, structures]) {
          scene.traverse((object) => {
            const mesh = object as Mesh<Mesh['geometry'], MeshStandardMaterial>;
            if (!mesh.isMesh) return;
            mesh.geometry.dispose();
            mesh.material.map?.dispose();
            mesh.material.dispose();
          });
        }
        store.dispose();
      },
    };
  } catch (error) {
    store.dispose();
    throw error;
  }
}
