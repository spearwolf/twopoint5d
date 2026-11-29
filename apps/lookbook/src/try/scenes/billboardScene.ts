// The billboard view of the Probierstube: the art of a drop as sprites that stand upright on a ground
// grid, turned about +Y towards a camera that orbits by drag. It runs the sequence the code panel writes
// for the same settings — ../code-samples/aseprite-billboard.ts shows it written out —, with the
// dropped files where the code fetches.
import {AxisBillboardPlacement, FeatureSprites} from '@spearwolf/twopoint5d';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {GridHelper, PerspectiveCamera, Scene} from 'three/webgpu';
import {billboardCamera, billboardReach, GROUND_COLORS, PLACEMENTS} from '../tryCode.js';
import {createSprites, loadSpriteSetup} from './spriteSetup.js';
import type {TryScene, TrySceneBuilder} from './types.js';

export const billboardScene: TrySceneBuilder = async ({renderer, input, assets, settings, palette, width, height}) => {
  const owned: {dispose(): void}[] = [];
  try {
    const setup = await loadSpriteSetup({renderer, input, assets, settings, palette}, owned);
    const {source, animated} = setup;

    // upright on the ground, the pivot at the bottom edge
    const sprites = new FeatureSprites(setup.kind, {
      capacity: PLACEMENTS[settings.placement],
      textures: setup.textures,
      placement: AxisBillboardPlacement,
      baseArgs: [0.5, 0.5, 0, 0.5],
      transparent: true,
    });
    owned.push(sprites);

    const reach = billboardReach(source, settings);
    const grid = new GridHelper(2 * reach, 8, Number(GROUND_COLORS[0]), Number(GROUND_COLORS[1]));
    owned.push({
      dispose() {
        grid.geometry.dispose();
        for (const material of Array.isArray(grid.material) ? grid.material : [grid.material]) material.dispose();
      },
    });
    const scene = new Scene();
    scene.add(grid, sprites);

    // a row along x, a crowd in 4 rows of 6 on the ground
    createSprites(sprites, setup, settings, (i, count, step) =>
      count === 5 ? [(i - 2) * step, 0, 0] : [((i % 6) - 2.5) * step, 0, (Math.floor(i / 6) - 1.5) * step],
    );

    const camera = new PerspectiveCamera(50, width / height || 1, 1, 40 * reach);
    const {position, target} = billboardCamera(source, settings);
    camera.position.set(...position);
    const controls = new OrbitControls(camera, renderer.domElement);
    // the controls hold DOM listeners on the canvas: released with everything else
    owned.push(controls);
    controls.target.set(...target);

    const {speed} = settings;
    const tryScene: TryScene = {
      resize(w, h) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      },
      renderFrame(r, seconds) {
        controls.update();
        if (animated) sprites.setUniform('time', seconds * speed);
        sprites.update();
        r.render(scene, camera);
      },
      dispose() {
        scene.remove(grid, sprites);
        for (const resource of owned.reverse()) resource.dispose();
        owned.length = 0;
      },
    };
    return tryScene;
  } catch (error) {
    for (const resource of owned.reverse()) resource.dispose();
    throw error;
  }
};
