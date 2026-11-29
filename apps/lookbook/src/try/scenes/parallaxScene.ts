// The parallax view of the Probierstube: layered art — an Aseprite sheet split by layers, or a set of
// full-canvas layer PNGs — as the layers of a StageArt under a ParallaxProjection, its canvas fitted
// into the stage whole, and a camera that sways so that the planes part by their depth. It runs the
// sequence the code panel writes for the same settings — ../code-samples/aseprite-layers-parallax.ts
// and layer-files-parallax.ts show it written out —, with the dropped files where the code fetches.
import {on} from '@spearwolf/eventize';
import {
  type ArtLayer,
  AsepriteJson,
  type AsepriteJsonData,
  OnStageUpdateFrame,
  ParallaxProjection,
  Stage2D,
  StageArt,
  StageRenderer,
  TextureFactory,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';
import {CLEAR_COLOR, LAYERED_TEXTURE, parallaxView, stripFrameAt, swayAt} from '../tryCode.js';
import {artNotice} from './notice.js';
import type {TryScene, TrySceneBuilder} from './types.js';

export const parallaxScene: TrySceneBuilder = async ({renderer, input, assets, settings, width, height}) => {
  if (input.kind !== 'aseprite-layers' && input.kind !== 'layer-files') {
    throw new Error('The parallax view shows layered art: an Aseprite file split by layers, or several layer PNGs.');
  }
  const owned: {dispose(): void}[] = [];
  try {
    // the canvas of the art in view, less the sway at either side: its edges stay out of view
    const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', ...parallaxView(input, settings.sway)}));
    owned.push(stage);
    // the stage clears the canvas every frame, or the frames would pile up
    const stageRenderer = new StageRenderer().setClearColor(new Color(CLEAR_COLOR), 1).add(stage);
    owned.push(stageRenderer);

    let art: StageArt;
    if (input.kind === 'aseprite-layers') {
      // painted art, drawn at whatever scale the stage takes: filtered linearly
      const textures = new TextureFactory(renderer, [...LAYERED_TEXTURE]);
      const texture = await textures.loadAsync(assets.urlOf(input.image.name));
      owned.push(texture);
      const [atlas] = AsepriteJson.parse(input.json as AsepriteJsonData);
      // a layer per layer of the file, at the depth its user data names, drawn as painted while the camera rests
      art = new StageArt({atlas, texture}, {projection: stage.projection, renderer});
    } else {
      // a layer per file, bottom first in the order classifyDrop() gives — the drop's, each layer
      // before its frames, as the code panel lists it —, named and placed in depth by its file name;
      // each File decoded in the browser, never fetched
      const files = input.images.flatMap(({name}) => {
        const file = assets.files.get(name);
        return file ? [file] : [];
      });
      art = new StageArt({files}, {projection: stage.projection, renderer});
    }
    // disposed before the texture it draws, which it does not own
    owned.push(art);
    stage.scene.add(art);

    // every picture in: the scene is swapped in whole, and the problems of the art are known
    await art.loaded;
    // a layer of several files plays them; the layers of an Aseprite sheet stay on their first frame
    const strips: ArtLayer[] =
      input.kind === 'layer-files' ? art.names.map((name) => art.layer(name)).filter((layer) => layer.frameCount > 1) : [];
    const pose = {frame: 0};

    const {sway} = settings;
    const unsubscribe = on(stage, OnStageUpdateFrame, ({now}: {now: number}) => {
      // the camera sways to either side, and the layers part by their depth
      const camera = stage.camera;
      if (camera) camera.position.x = swayAt(now, sway);
      for (const layer of strips) {
        pose.frame = stripFrameAt(now, layer.frameCount);
        layer.set(pose);
      }
      art.update();
    });

    let size = {width, height};
    let frameNo = 0;
    const scene: TryScene = {
      notice: artNotice(art.problems),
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
