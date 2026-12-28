# Open worlds

An open world is a ground without an edge and everything that makes it one: hills, wind, water, shadows
that follow the slope, houses and walls that come and go with the squares of a map, tracks, grass. Each
of these is a block of its own. None asks for another, each fits the others through a plain function or
a node, and all of them work on a flat ground as well — for a racer, a brawler on a roof, a strategy
map or a walk through a valley alike.

This guide starts with what you want to do, one block at a time, each with a recipe that runs, goes on
to a cheat sheet of the options, and ends with the reference.

The plants and models that stand in the world have their chapters in the guide of the sprites:
[fields of sprites](sprites.md#fields-standing-sprites-in-chunks-spritefield) and
[of models](sprites.md#fields-of-your-own-models-impostorfield), [natural
scattering](sprites.md#natural-scattering-scatter) and [endless
fields](sprites.md#endless-fields-fieldsquares).

<!-- toc: terrain -->

<!-- toc: wind -->

<!-- toc: water -->

- [Shadows that follow the slope](#shadows-that-follow-the-slope) — trees, pylons and wrecks on hills, under a high or a low sun

<!-- toc: object-squares -->

<!-- toc: ground-tracks -->

<!-- toc: grass-field -->

<!-- section: terrain -->

<!-- section: wind -->

<!-- section: water -->

## Shadows that follow the slope

A `GroundShadowMap` draws the shadows of trees, houses, pylons and wrecks from above into three maps around
the camera, and any material reads them. On hills it takes two things more: the height of the ground,
`heightAt`, and a reader that hands over the whole position, `shadeAtPoint(positionWorld)`. Then every
shadow starts at the foot of what throws it and runs up or down the slope it falls on.

![A pole on a slope under a sun from the right: read by x and z alone, the ground is dark some way beside
the pole; read with its height, from the foot of the pole down the
slope](images/open-world/shadows-on-a-slope.svg)

A wasteland under a low sun: a line of pylons and a few wrecks over rolling ground, their shadows several
times as long as they are high.

```ts check
import {GroundShadowMap} from '@spearwolf/twopoint5d';
import {mix, mul, positionWorld} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#d9b48c');
scene.fog = new Fog('#d9b48c', 100, 600);
const camera = new PerspectiveCamera(55, 16 / 9, 0.3, 900);

// the land: any function of x and z that answers a height
const heightAt = (x: number, z: number) => 9 * Math.sin(x / 60) + 6 * Math.sin(z / 45 + 1);

// towards the sun, 14° above the horizon
const towardsSun = new Vector3(-0.9, 0.25, -0.35);
const sun = new DirectionalLight('#ffd2a0', 3);
sun.position.copy(towardsSun);
scene.add(sun, new HemisphereLight('#c8d4e8', '#5a4632', 1.2));

// 1. the map knows the height of the ground
const shadows = new GroundShadowMap({nearHalf: 24, middleHalf: 160, farHalf: 720, endless: true, heightAt});
shadows.setSun(towardsSun);

// 2. what stands there casts from where it stands: planted fields through add(), single meshes through addMesh()
const steel = new MeshStandardNodeMaterial({color: '#54483f', roughness: 0.8});
const pylon = new BoxGeometry(0.9, 18, 0.9).translate(0, 9, 0); // the foot at the origin
const wreck = new BoxGeometry(1.9, 1.5, 4.4).translate(0, 0.75, 0);
const stand = (geometry: BoxGeometry, x: number, z: number) => {
  const mesh = new Mesh(geometry, steel);
  mesh.position.set(x, heightAt(x, z), z);
  scene.add(mesh);
  shadows.addMesh(mesh);
  return mesh;
};
for (let i = -8; i <= 8; i++) stand(pylon, i * 40, 14 * Math.sin(i));
for (let i = -12; i <= 12; i++) {
  const [x, z] = [i * 23, -8 + 5 * Math.sin(i * 7)];
  const [aheadX, aheadZ] = [x + Math.sin(i), z + Math.cos(i)];
  stand(wreck, x, z).lookAt(aheadX, heightAt(aheadX, aheadZ), aheadZ); // pitched as the slope is
}

// 3. the ground reads the map with its whole position, not with x and z alone
const earth = new MeshStandardNodeMaterial({color: '#a98a62', roughness: 1});
earth.colorNode = mix(earth.color, new Color('#3b3340'), mul(shadows.shadeAtPoint(positionWorld), 0.7));
const land = new PlaneGeometry(1400, 1400, 350, 350).rotateX(-Math.PI / 2);
const points = land.getAttribute('position');
for (let i = 0; i < points.count; i++) points.setY(i, heightAt(points.getX(i), points.getZ(i)));
land.computeVertexNormals();
scene.add(new Mesh(land, earth));

renderer.setAnimationLoop((now) => {
  const x = -200 + ((now / 1000) * 4) % 400;
  camera.position.set(x, heightAt(x, -20) + 3, -20);
  camera.lookAt(x + 30, heightAt(x + 30, 0) + 2, 0);
  shadows.update(camera, renderer); // before the scene is drawn, after the update() of the fields
  renderer.render(scene, camera);
});
```

Trees and houses of an [`ImpostorField`](sprites.md#fields-of-your-own-models-impostorfield) go in through
`shadows.add(field)`, planted at the heights of the ground. Grass, folk and whatever else stands low takes the
feature `groundShade(shadows)`, which reads with the height of its foot by itself. A roof, a deck or any other
level ground above y = 0 works the same way, with a function that answers one height.

How low the sun may stand and how steep the land may be, how to size the maps for it, and every option:
[Shadows on hills and roofs](sprites.md#shadows-on-hills-and-roofs) in the guide of the sprites.

<!-- section: object-squares -->

<!-- section: ground-tracks -->

<!-- section: grass-field -->
