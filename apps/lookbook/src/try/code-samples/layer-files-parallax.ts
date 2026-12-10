import {on} from '@spearwolf/eventize';
import {Display, OnStageUpdateFrame, ParallaxProjection, Stage2D, StageArt, StageRenderer} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

// serve your files at these paths, next to the page
const FILES = ['/assets/wall@240.png', '/assets/coral.png', '/assets/coral.pivot.png'];

const display = new Display(document.querySelector('canvas')!);

// the canvas of the art, 1280 × 800, less the sway at either side: its edges stay out of view
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 1184, height: 740}));
// the stage clears the canvas every frame, or the frames would pile up
new StageRenderer(display).setClearColor(new Color('#0a0c11'), 1).add(stage);

// a layer per file, bottom first, named and placed in depth by its file name. FILES keeps the order of the drop —
// a folder dropped by name stacks by name —, each layer before its -1, -2, … frames: reorder it to restack
const art = new StageArt({files: FILES}, {projection: stage.projection, renderer: display.renderer});
stage.scene.add(art);

// a layer of several files — motes.png, motes-1.png, … — plays them, 10 frames a second
await art.loaded;
const strips = art.names.map((name) => art.layer(name)).filter((layer) => layer.frameCount > 1);

// the camera sways 48 artwork pixels to either side, and the layers part by their depth
on(stage, OnStageUpdateFrame, ({now}) => {
  stage.camera!.position.x = Math.sin(now * 0.5) * 48;
  for (const layer of strips) layer.set({frame: Math.floor(now * 10) % layer.frameCount});
  art.update();
});

await display.start();
