<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/lookbook/src/images/twopoint5d-logo-next.svg">
    <img width="350" src="./twopoint5d-dark.png">
  </picture>
  <br>
  <em>A javascript side project about rendering 2.5D realtime graphics on the web.</em>
</p>

<p align="center">
  <b>
    ultra fast rendering of 2D sprites in 3D space &bull; billboards &bull; texture atlas &bull; frame-based animations &bull; parallax &bull; tiled 2D maps &bull; open worlds without an edge &bull; pixelart
  </b>
</p>

<div align="center">

![npm (scoped)](https://img.shields.io/npm/v/%40spearwolf/twopoint5d)
[![continuous integration status](https://github.com/spearwolf/twopoint5d/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/spearwolf/twopoint5d/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-yellowgreen.svg)](https://opensource.org/licenses/Apache-2.0)

</div>

<p align="center">
  <b><a href="https://twopoint5d.dev/">twopoint5d.dev</a></b><br>
  <a href="https://twopoint5d.dev/lookbook/">Lookbook</a> &bull;
  <a href="https://twopoint5d.dev/docs/">Guides</a> &bull;
  <a href="https://twopoint5d.dev/atlas/">Atlas</a> &bull;
  <a href="https://twopoint5d.dev/agents/">For coding agents</a> &bull;
  <a href="https://twopoint5d.dev/changelog/">Changelog</a>
</p>

[![twopoint5d cover](cover.png)](https://twopoint5d.dev/)

## Introduction

It all started with the desire to render 2d sprites (lots of them!) in the browser. it
has been a long way, starting with a naive html-canvas-based solution. the second
iteration used a custom webgl renderer, which turned out to be quite complex in the long
run. today, in its current form, the library uses three.js as the rendering layer.

A declarative description (called a "vertex object description") is used to describe the
sprite properties (how many vertices, indices, texture coords, etc.).

Using the _vertex object description_, the library can create javascript objects that
provide getters and setters for the respective sprite properties. the actual data ends
up in internal buffers that three.js renders efficiently in batches, usually via
instanced rendering — through its `WebGPURenderer`, which falls back to WebGL 2 where
WebGPU is missing.

While the developer can use the "sprites" / _vertex objects_ comfortably and
conveniently via javascript objects, the "backend" of the library ensures that the GPU
can render the current sprite pool with high performance with a single draw call. the
cumbersome handling of GPU buffers and state setup becomes transparent for the
developer.

Whether a "sprite" is a classic quad with a texture or a freeform polygon with special
properties read by a custom material is completely up to the creator of the vertex
object description and of the material that uses those properties — a three.js
`NodeMaterial` whose shader is written in TSL (`three/tsl`).

> :rocket: In other words, this library wants to empower the developer's creativity by
> allowing him to quickly and easily create his own sprites, particles or whatever using
> instanced rendering and his own custom shaders, without having to study the
> documentation every time to understand the boring details of WebGPU and WebGL.

Of course, this library offers several ready-to-use sprite shaders (better known as
`Mesh` in three.js) based on this. the developer can just use them and doesn't have to
worry about how.

There are sprite shaders that render textured quads as billboards or on a plane in the
3d space. there is also a sprite shader that uses animated textures (using frame-based
animations). and there are other highly specialized sprite shaders that are used for
rendering tiled 2d maps, among other things.

Obviously, textures can be loaded from _texture atlases_ or _tilesets_.

> ‼️ However, the developer should not expect an all-encompassing sprite engine, that is
> not the intention of this library, it rather wants to reduce and speed up the
> developer's workload to do what he wants to do (but without hiding the rendering API
> three.js).

### Worlds without an edge

The sprites have a land to stand in. You write a function that says how high a place lies, and the
library makes an endless ground of it around whoever walks, drives or flies: `Terrain` for the
hills, `Wind` for the gusts, `Water` for lakes and flooded streets, `GroundShadowMap` for shadows
that follow the slope, `ObjectSquares` for houses and wrecks that come and go, `GroundTracks` for
footprints and tyre marks, and `GrassField` for a meadow of single blades. Each is a block of its
own and works alone, on level ground too. [Open worlds](https://twopoint5d.dev/docs/open-world/) is
the guide, and every block has a demo to play with:

<table>
  <tr>
    <td><a href="https://twopoint5d.dev/lookbook/demos/terrace-glider/"><img src="apps/lookbook/public/images/demo-preview/terrace-glider.webp" alt="a glider over terraced fields" width="100%"></a></td>
    <td><a href="https://twopoint5d.dev/lookbook/demos/drowned-district/"><img src="apps/lookbook/public/images/demo-preview/drowned-district.webp" alt="a skiff in a flooded neon street" width="100%"></a></td>
    <td><a href="https://twopoint5d.dev/lookbook/demos/dead-mile/"><img src="apps/lookbook/public/images/demo-preview/dead-mile.webp" alt="a muscle car on an endless desert highway" width="100%"></a></td>
    <td><a href="https://twopoint5d.dev/lookbook/demos/tall-grass/"><img src="apps/lookbook/public/images/demo-preview/tall-grass.webp" alt="a scavenger in a lawn grown to the shoulders" width="100%"></a></td>
  </tr>
  <tr>
    <td><a href="https://twopoint5d.dev/lookbook/demos/ash-drift/"><img src="apps/lookbook/public/images/demo-preview/ash-drift.webp" alt="a motorcycle draws its tracks into ash" width="100%"></a></td>
    <td><a href="https://twopoint5d.dev/lookbook/demos/rooftop-duel/"><img src="apps/lookbook/public/images/demo-preview/rooftop-duel.webp" alt="two fighters on a roof in the storm" width="100%"></a></td>
    <td><a href="https://twopoint5d.dev/lookbook/demos/long-shadows/"><img src="apps/lookbook/public/images/demo-preview/long-shadows.webp" alt="a survivor among long shadows on hills" width="100%"></a></td>
    <td><a href="https://twopoint5d.dev/lookbook/demos/shieldmaiden-ride/"><img src="apps/lookbook/public/images/demo-preview/shieldmaiden-ride.webp" alt="a rider on an endless prairie" width="100%"></a></td>
  </tr>
</table>

_There are a few more features that this library offers to make the life of a creative
web developer easier, but not to take all the fun out of discovering them, let's just
mention them here_ :wink:

## What's in this repository 👀

_twopoint5d_ is a pnpm + Nx monorepo:

- [@spearwolf/twopoint5d](packages/twopoint5d) — the library, the one package that is
  published; it relies on [three.js](https://threejs.org/) as its rendering framework
- [packages/twopoint5d-testing](packages/twopoint5d-testing) — the browser integration
  tests, which render under WebGPU and under WebGL 2 in real browsers (`pnpm test:browser`)
- [apps/lookbook](apps/lookbook) — the Astro site [twopoint5d.dev](https://twopoint5d.dev/): the
  showcase of the library and its live documentation (`pnpm lookbook`)
- [scripts](scripts) — the Node scripts of the publish pipeline, of CI and of the checks of
  the repo (`pnpm test:scripts`)

[AGENTS.md](AGENTS.md) lists the commands and the rules of the repo; `pnpm run ci` runs the
whole gate.

## Usage

```sh
npm install @spearwolf/twopoint5d three@0.188 @spearwolf/eventize @spearwolf/signalize
```

`three`, `@spearwolf/eventize` and `@spearwolf/signalize` are peer dependencies: the
application installs them next to the library. `three` has to lie in the peer range of
the installed release, which `npm view @spearwolf/twopoint5d peerDependencies` prints —
the library follows the 0.x minors of three.js one at a time, and a `three` outside that
range is a peer conflict. A TypeScript project adds `@types/three` from the same range
as a development dependency; it is the one optional peer. The `lib` of that project has to know
`Float16Array` — `ES2025` or later, or `ESNext.Float16` beside an older one —, or the
declarations of the package fail the type check with `Cannot find name 'Float16Array'`,
unless `skipLibCheck` is set.

The library renders through the `WebGPURenderer` of three.js, which falls back to WebGL
2 where the browser has no WebGPU; a `WebGLRenderer` is not supported. Import three.js
from `three/webgpu` and its shader nodes (TSL) from `three/tsl`, as the library itself
does.

One textured sprite, drawn by a `Display` with a scene and a camera of its own:

```ts check
import {Display, FeatureSprites, TextureFactory, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Scene} from 'three/webgpu';

// the display owns the renderer and drives the frame loop
const display = new Display(document.getElementById('canvas')!);

const scene = new Scene();
const camera = new PerspectiveCamera(60);

display.onResize(({width, height}) => {
  camera.aspect = width / height;
  // the field of view is vertical: a window taller than wide moves the camera back, so
  // the sprite fits across as well
  camera.position.z = 400 / Math.min(1, camera.aspect);
  camera.updateProjectionMatrix();
});

display.onInit(async ({renderer}) => {
  const texture = await new TextureFactory(renderer).loadAsync('sprite.png');

  // a mesh with room for one sprite, drawn with the texture
  const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: texture}});

  const sprite = sprites.createSprite()!;
  sprite.setSize(256, 256);
  // s, t, u, v: the whole image
  sprite.setTexCoords(0, 0, 1, 1);

  // upload what the sprite wrote into the buffers of the mesh
  sprites.update();
  scene.add(sprites);
});

display.onRenderFrame(({renderer}) => renderer.render(scene, camera));

await display.start();
```

`#canvas` is a `<canvas>` on the page, or an element the display puts a canvas into. The
same sprite, its image loaded through the catalog of a `TextureStore`, is the [first
demo](https://twopoint5d.dev/lookbook/demos/first-sprite/) of the
[lookbook](https://twopoint5d.dev/lookbook/) — [its
source](apps/lookbook/src/pages/lookbook/demos/first-sprite.astro). `TexturedSpriteKind` is
one of the sprite presets; [Sprites](https://twopoint5d.dev/docs/sprites/) shows how to
compose a kind of your own from features. From there:

- [Stages](https://twopoint5d.dev/docs/stages/) — projections, several stages in one
  frame, post-processing, transitions between stages and stage masks
- [Vertex objects](packages/twopoint5d/src/vertex-objects/README.md) — what a vertex
  object description declares, for sprites of your own
- [Resource lifecycle](https://twopoint5d.dev/docs/resource-lifecycle/) — what
  `dispose()` releases and what stays yours

## 📖 Documentation

Some features have been around for a long time and are stable, others are in flux and
highly experimental. The written documentation:

- [the guides](https://twopoint5d.dev/docs/) for users of the library —
  [sprites](https://twopoint5d.dev/docs/sprites/), [text](https://twopoint5d.dev/docs/text/),
  [tile maps](https://twopoint5d.dev/docs/map2d/), [display: resolution and frame
  rate](https://twopoint5d.dev/docs/display/), [textures: texture
  classes](https://twopoint5d.dev/docs/textures/), [stages: projections, layers and
  post-processing](https://twopoint5d.dev/docs/stages/), [stage
  art](https://twopoint5d.dev/docs/stage-art/), [open
  worlds](https://twopoint5d.dev/docs/open-world/), [resource
  lifecycle](https://twopoint5d.dev/docs/resource-lifecycle/); their sources are in
  [packages/twopoint5d/docs](packages/twopoint5d/docs)
- [the atlas](https://twopoint5d.dev/atlas/) — every feature of the library, by topic
- [Vertex objects](packages/twopoint5d/src/vertex-objects/README.md)
- [Library architecture](packages/twopoint5d/docs/architecture.md) and
  [Monorepo architecture](docs/architecture.md) — Nx, the build, the publish pipeline and
  the CI gate
- [Proposals](packages/twopoint5d/docs/proposals/README.md) — for the developers of the
  library
- [Changelog](https://twopoint5d.dev/changelog/) — with a migration guide for every
  breaking change

Beside them there is the [LOOKBOOK](https://twopoint5d.dev/lookbook/) with lots of code examples, all of which can be used
as a starting point for new projects or as documentation for one or the other feature.

> :rocket: The LOOKBOOK can easily be started locally using `pnpm lookbook`. See the
> next section [Development Setup](#development-setup) for details.


## Development Setup

This repository is structured as a monorepo; based on [nx](https://nx.dev/) !

### 1. Install dependencies

First, you need [node](https://nodejs.org/) `^24.16.0 || >=26.3.0` — a 24.16 or newer,
or a 26.3 or newer; the 25.x line is out — and [pnpm](https://pnpm.io/) `>=10.22.0`,
both ranges as `engines` in the root `package.json` states them. An `.nvmrc` and a
`mise.toml` are checked in, both naming `24`, so `nvm install`,
`fnm use --install-if-missing` or `mise install` fetches the newest 24.x for you.
Install the dependencies with:

```sh
$ pnpm install
```

The browser tests in `pnpm cbt` need Chromium, Firefox and WebKit from Playwright.
`pnpm install` does not download them, so fetch them once, and again after every
Playwright bump (on Linux, add `--with-deps` if system libraries are missing):

```sh
$ pnpm exec playwright install chromium firefox webkit
```

### 2. Build and test everything

`pnpm run ci` is the gate a finished piece of work has to pass before it goes onto `main`, the
same one CI runs on every push; `pnpm cbt` — clean, build, test — is its short name.

```sh
# clean, lint, build, type-check, check the package types and that every published
# type can be named, lint the manifest, then the script tests, the Vitest suite with
# coverage, the allocation specs and the browser tests
$ pnpm cbt
```

It takes several minutes and starts Chromium, Firefox and WebKit, so no Git hook runs it:
run it yourself once your work is done. Until then the tests of what you change will do
("Which tests, and when" in [AGENTS.md](AGENTS.md)). The pre-commit hook checks only the lint and format of
the staged files; `pnpm install` sets it up through the `prepare` script, unless the
checkout sets another local hooks path. One gate runs at a time in a checkout — a second
one refuses while the first holds `.nx/ci-gate.lock` —, and a `git worktree` has a lock of
its own.
[Monorepo architecture §3](docs/architecture.md#3-the-ci-gate) lists every step.

### 3. Run the local LOOKBOOK app

```sh
$ pnpm lookbook
```

It serves the whole site at <http://localhost:4321/>, the first demo at
<http://localhost:4321/lookbook/demos/first-sprite>.

## Getting involved

Everyone is welcome to contribute to this project, no matter if it's just bug-fixes, new
features, ideas or documentation or graphics!

[AGENTS.md](AGENTS.md) holds the commands, the layout of the repository and the rules you
cannot read off the code — written for coding agents, and just as useful to a human
contributor.


## Copyright and License

Copyright &copy; 2021-2026 by [Wolfger
Schramm](mailto:wolfger@spearwolf.de?subject=[GitHub]%20twopoint5d).

The source code is licensed under the [Apache-2.0 License](./LICENSE).

The art of the lookbook and the site is not covered by it: each file has its maker and its license in
[`apps/lookbook/src/data/credits.json`](apps/lookbook/src/data/credits.json), which the site shows at
[twopoint5d.dev/credits](https://twopoint5d.dev/credits/) and in the dialog of each demo.
