import {type TextureAtlas, TextureStore} from '@spearwolf/twopoint5d';
import {type GLTF, GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RepeatWrapping, type Texture, type WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {freeModel} from '../utils/freeModel';

const file = (name: string): string => assetsUrl(`terrace-glider/${name}`);

const PAINTINGS = ['rock', 'crop', 'wall', 'facade', 'roof', 'sky'] as const;
export type Paintings = Record<(typeof PAINTINGS)[number], Texture>;

export interface GliderAssets {
  paintings: Paintings;
  dust: {atlas: TextureAtlas; texture: Texture};
  glider: GLTF;
  pilot: GLTF;
  /** what stands on the lands: a node each */
  things: GLTF;
  dispose(): void;
}

/** Loads the paintings of the ground and the sky, and the models. */
export async function loadAssets(renderer: WebGPURenderer): Promise<GliderAssets> {
  const store = new TextureStore(renderer);
  try {
    store.parse({
      defaultTextureClasses: ['srgb', 'mipmaps', 'anisotropy'],
      items: {
        ...Object.fromEntries(PAINTINGS.map((name) => [name, {imageUrl: file(`${name}.webp`)}])),
        dust: {atlasUrl: file('dust.json')},
      },
    });
    const gltf = new GLTFLoader();
    const [textures, [atlas, dust], glider, pilot, things] = await Promise.all([
      Promise.all(PAINTINGS.map((name) => store.getAsync(name, 'texture'))),
      store.getAsync('dust', ['atlas', 'texture']),
      gltf.loadAsync(file('glider.glb')),
      gltf.loadAsync(file('pilot.glb')),
      gltf.loadAsync(file('things.glb')),
    ]);
    for (const texture of textures) texture.wrapS = texture.wrapT = RepeatWrapping;
    const paintings = Object.fromEntries(PAINTINGS.map((name, i) => [name, textures[i]!])) as Paintings;
    const dispose = () => {
      store.dispose();
      for (const {scene} of [glider, pilot, things]) freeModel(scene);
    };
    return {paintings, dust: {atlas, texture: dust}, glider, pilot, things, dispose};
  } catch (error) {
    store.dispose();
    throw error;
  }
}
