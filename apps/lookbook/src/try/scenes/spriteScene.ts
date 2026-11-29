// The sprite view of the Probierstube: the art of a drop as flat sprites on a Stage2D, one unit one
// pixel of the art. It runs the sequence the code panel writes for the same settings — the samples
// under ../code-samples/ show it written out —, with the dropped files where the code fetches.
import {on} from '@spearwolf/eventize';
import {FeatureSprites, OnStageUpdateFrame, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';
import {CLEAR_COLOR, PLACEMENTS, spriteReach} from '../tryCode.js';
import {createSprites, loadSpriteSetup} from './spriteSetup.js';
import type {TryScene, TrySceneBuilder} from './types.js';

export const spriteScene: TrySceneBuilder = async ({renderer, input, assets, settings, palette, width, height}) => {
  const owned: {dispose(): void}[] = [];
  try {
    const setup = await loadSpriteSetup({renderer, input, assets, settings, palette}, owned);
    const {source, animated} = setup;

    const reach = spriteReach(source, settings.placement);
    const stage = new Stage2D(
      settings.fit
        ? // every sprite in view: the canvas holds all of them, scaled down where it is smaller
          new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: reach.width, height: reach.height})
        : // one unit of the stage is one pixel of the art
          new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}),
    );
    owned.push(stage);
    // the stage clears the canvas every frame, or the frames would pile up
    const stageRenderer = new StageRenderer().setClearColor(new Color(CLEAR_COLOR), 1).add(stage);
    owned.push(stageRenderer);

    const count = PLACEMENTS[settings.placement];
    const sprites = new FeatureSprites(setup.kind, {capacity: count, textures: setup.textures, transparent: true});
    owned.push(sprites);
    stage.scene.add(sprites);

    createSprites(sprites, setup, settings, (i, count, step, rise) =>
      count === 5 ? [(i - 2) * step, 0, 0] : [((i % 6) - 2.5) * step, (1.5 - Math.floor(i / 6)) * rise, 0],
    );

    const {speed} = settings;
    const unsubscribe = on(stage, OnStageUpdateFrame, ({now}: {now: number}) => {
      if (animated) sprites.setUniform('time', now * speed);
      sprites.update();
    });

    let size = {width, height};
    let frameNo = 0;
    const scene: TryScene = {
      resize(w, h) {
        size = {width: w, height: h};
      },
      renderFrame(r, seconds, deltaTime) {
        stageRenderer.resize(size.width, size.height, r.getPixelRatio());
        stageRenderer.updateFrame(seconds, deltaTime, ++frameNo);
        stageRenderer.renderTo(r);
      },
      dispose() {
        unsubscribe();
        stage.scene.remove(sprites);
        for (const resource of owned.reverse()) resource.dispose();
        owned.length = 0;
      },
    };
    return scene;
  } catch (error) {
    for (const resource of owned.reverse()) resource.dispose();
    throw error;
  }
};
