import {on} from '@spearwolf/eventize';
import {
  AABB2, CameraProjection, createEmissiveBloom, Display, GrassField, GroundShadowMap, GroundTracks, Map2DSpatialHashGrid,
  ObjectSquares, OnStageUpdateFrame, PlantingBudget, SquareWindow, Stage2D, StageRenderer, Terrain, TerrainMesh, Water, Wind,
} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld, smoothstep, uniform, vec2, vec3} from 'three/tsl';
import {
  ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, MeshBasicNodeMaterial, PerspectiveCamera, Scene, Vector3,
} from 'three/webgpu';
import {input} from './input.js';
import {heightAt, LEVEL} from './land.js';
import {crate, houses, trees, walker} from './props.js';
import {cloudDrift, hazeFog, skyNode, towardsSun} from './sky.js';

const coarse = matchMedia('(pointer: coarse)').matches;
const scene = new Scene();
scene.backgroundNode = skyNode();
scene.fogNode = hazeFog();

const source = new PerspectiveCamera(52, 1, 0.2, 2500);
const display = new Display(document.getElementById('canvas'), {antialias: true, maxPixelRatio: 1.5});
// aspect 1 and 'contain': the field of view holds on the narrower side, upright phones included
const projection = new CameraProjection(source, {fit: 'contain', aspect: 1});
const stage = new Stage2D(projection, scene);
new StageRenderer(display).setClearColor(new Color('#140f1c')).add(stage);
await display.start();
const renderer = display.renderer;
renderer.toneMapping = ACESFilmicToneMapping;
stage.postProcess = createEmissiveBloom({strength: 0.9, radius: 0.55});

// ── one land, one sun, one wind, one budget ──
const wind = new Wind({direction: [0.85, 0.5], strength: 0.5, size: 40});
const budget = new PlantingBudget(3);
const sun = new DirectionalLight('#ffa45c', 3.6);
sun.position.copy(towardsSun);
scene.add(sun, new HemisphereLight('#8f8ad0', '#4a3020', 1.5));

// ── what stands on it: the same numbers on every start ──
const SQUARE = 80;
const colliders = new Map2DSpatialHashGrid(16, 16);
const around = new AABB2();
const found = [];

/** Whether the place lies within a wall or a trunk, `radius` added; pushes `who` out if handed in. */
function blocked(x, z, radius, who) {
  let hit = false;
  for (const c of colliders.findWithin(around.set(x - radius, z - radius, 2 * radius, 2 * radius), found)) {
    const [cos, sin] = [Math.cos(c.yaw), Math.sin(c.yaw)];
    const [dx, dz] = [x - c.x, z - c.z];
    let [u, v] = [dx * cos - dz * sin, dx * sin + dz * cos];
    const [ex, ez] = [c.halfX + radius - Math.abs(u), c.halfZ + radius - Math.abs(v)];
    if (ex <= 0 || ez <= 0) continue;
    hit = true;
    if (!who) continue;
    if (ex < ez) u += Math.sign(u || 1) * ex;
    else v += Math.sign(v || 1) * ez;
    x = who.x = c.x + u * cos + v * sin;
    z = who.z = c.z - u * sin + v * cos;
  }
  return hit;
}

function collider(x, z, halfX, halfZ, yaw) {
  const reach = Math.hypot(halfX, halfZ);
  const c = {x, z, halfX, halfZ, yaw, aabb: new AABB2(x - reach, z - reach, 2 * reach, 2 * reach)};
  colliders.add(c);
  return () => colliders.remove(c);
}

/** The house of a square out of the first numbers the square draws; the two around the start are set by hand. */
function houseOf(col, row, random) {
  const [a, b, c, d, e] = [random(), random(), random(), random(), random()];
  if (col === -1 && row === -1) return {x: -17, z: -20, yaw: 0.55, kind: 0};
  if (col === 0 && row === -1) return {x: 25, z: -44, yaw: -0.4, kind: 2};
  const house = {x: (col + 0.15 + 0.7 * a) * SQUARE, z: (row + 0.15 + 0.7 * b) * SQUARE, yaw: Math.PI * c, kind: Math.floor(e * houses.length)};
  return d < 0.6 && heightAt(house.x, house.z) > LEVEL + 2.5 && Math.hypot(house.x, house.z) > 30 ? house : undefined;
}

const ruins = new ObjectSquares(
  ({col, row, x, z, width, depth, group, random, onFree}) => {
    const stand = (model, atX, atZ, yaw, y) => {
      const mesh = model.clone();
      mesh.position.set(atX, y, atZ);
      mesh.rotation.y = yaw;
      group.add(mesh);
      shadows.addMesh(mesh);
      onFree(() => shadows.removeMesh(mesh));
    };
    const house = houseOf(col, row, random);
    if (house) {
      stand(houses[house.kind], house.x, house.z, house.yaw, terrain.height(house.x, house.z) - 0.2);
      onFree(collider(house.x, house.z, 4.8, 3.8, house.yaw));
    }
    for (let i = 0; i < 5; i++) {
      const [tx, tz, yaw, kind] = [x + width * random(), z + depth * random(), 7 * random(), Math.floor(random() * trees.length)];
      if (heightAt(tx, tz) < LEVEL + 1 || Math.hypot(tx, tz) < 14 || (house && Math.hypot(tx - house.x, tz - house.z) < 10)) continue;
      stand(trees[kind], tx, tz, yaw, heightAt(tx, tz) - 0.15);
      onFree(collider(tx, tz, 0.3, 0.3, 0));
    }
  },
  {budget, seed: 4},
);

const STORE = 'last-light:gathered';
const gathered = new Set(JSON.parse(localStorage.getItem(STORE) ?? '[]'));
const lights = new Map(); // the crates that stand, by name
const count = document.getElementById('count');
count.textContent = gathered.size;

const crates = new ObjectSquares(
  ({col, row, x, z, width, depth, group, random, onFree}) => {
    const places = [];
    for (let i = 0; i < 3; i++) places.push([x + width * random(), z + depth * random()]);
    if (col === 0 && row === -1) places.push([3, -13], [-9, -9]); // two in sight of the start
    places.forEach(([cx, cz], i) => {
      const id = `${col},${row},${i}`;
      const house = houseOf(col, row, ruins.randomOf(col, row));
      if (gathered.has(id) || heightAt(cx, cz) < LEVEL + 0.5 || (house && Math.hypot(cx - house.x, cz - house.z) < 8)) return;
      const model = crate();
      model.position.set(cx, heightAt(cx, cz), cz);
      group.add(model);
      lights.set(id, model);
      onFree(() => lights.delete(id));
    });
  },
  {budget, seed: 9},
);

// ── the land; its layer says where a house stands, so that no grass grows through a floor ──
let last = {};
const terrain = new Terrain({
  heightAt,
  budget,
  levels: [
    {tileSize: 80, view: 960, texels: 64},
    {tileSize: 320, view: 2560, texels: 20},
  ],
  layers: {
    built: {
      texels: 128,
      fill(x, z, _height, out) {
        const [col, row] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
        if (col !== last.col || row !== last.row) last = {col, row, house: houseOf(col, row, ruins.randomOf(col, row))};
        const h = last.house;
        out[0] = 0;
        if (!h) return;
        const [dx, dz, cos, sin] = [x - h.x, z - h.z, Math.cos(h.yaw), Math.sin(h.yaw)];
        if (Math.abs(dx * cos - dz * sin) < 5 && Math.abs(dx * sin + dz * cos) < 4) out[0] = 1;
      },
    },
  },
});

const shadows = new GroundShadowMap({nearHalf: 28, middleHalf: 160, farHalf: 720, endless: true, heightAt});
shadows.setSun(towardsSun);
const sunlit = (at) => shadows.shadeAtPoint(at).oneMinus();

const tracks = new GroundTracks({
  size: 90,
  prints: {
    lane: {life: 600, capacity: 4000, radius: 0.42, push: 0.55, crush: 0.92},
    boot: {life: 600, capacity: 4000, radius: 0.17, depth: 1, crush: 1},
  },
});

// the light of the two nearest crates on grass and ground
const lamps = [uniform(new Vector3(0, -999, 0)), uniform(new Vector3(0, -999, 0))];
const lampLight = (at) => lamps.reduce((sum, lamp) => sum.add(color('#ff8a20').mul(at.sub(lamp).length().div(6).oneMinus().max(0).pow(2))), vec3(0));

const DRY = {sunColor: new Color(1.18, 0.7, 0.42), shade: new Color(0.27, 0.25, 0.47)};
const lit = (colour, sun_, at) => colour.mul(mix(color(DRY.shade), color(DRY.sunColor), sun_)).add(lampLight(at).mul(0.45));

const grass = new GrassField({
  ground: terrain,
  wind,
  tracks,
  bladeHeight: 1.0, // the hips of the walker are at 0.95
  bladeWidth: 0.022,
  density: 260,
  lean: 0.45,
  growth: (xz) => smoothstep(LEVEL + 0.3, LEVEL + 1.4, terrain.heightNode(xz)).mul(smoothstep(0.5, 0.1, terrain.layerNode('built', xz).r)),
  color: (_xz, up) => mix(color('#4a3418'), color('#c79a4c'), up),
  ears: () => uniform(0.06),
  earColor: '#f0d290',
  shine: 2.4,
  sunAt: sunlit,
  light: lit,
  ...DRY,
});
// the grass takes a higher sun of the same side, or level ground would lie in the shade all evening
grass.setSun(new Vector3(towardsSun.x, 0.5, towardsSun.z).normalize());
grass.quality = coarse ? 0.3 : 0.8;

const lake = new Water({
  level: LEVEL,
  ground: terrain,
  sunAt: sunlit,
  shallow: '#57566a',
  deep: '#121830',
  absorption: [0.7, 0.5, 0.4],
  reflectivity: 0.35,
  swell: 0.3,
  ripples: 0.3,
  foam: 0.25,
  sunColor: new Color(1.3, 0.75, 0.45),
  shade: new Color(0.35, 0.35, 0.6),
  mirror: {scale: coarse ? 0.3 : 0.5},
});
lake.setSun(towardsSun);
lake.unmirrored(grass);
const wet = (lake.wet = new Set());
terrain.onTile = (box, arrived) => (arrived ? wet.add(box) : wet.delete(box));

const soil = new MeshBasicNodeMaterial();
const bare = lit(mix(vec3(0.17, 0.11, 0.065), vec3(0.06, 0.04, 0.03), tracks.at(positionWorld.xz).w), sunlit(positionWorld), positionWorld);
soil.colorNode = grass.turfNode(positionWorld, bare).add(lampLight(positionWorld).mul(0.08));
const ground = new TerrainMesh(terrain, soil);
scene.add(ground, grass, lake, ruins.root, crates.root);

const squares = new SquareWindow([ruins, crates], {tileSize: SQUARE, view: 800});

// ── the walker ──
const figure = walker();
scene.add(figure.root);
for (const mesh of figure.meshes) shadows.addMesh(mesh);
const at = figure.root.position;
at.set(0, 0, 4);
let heading = Math.PI + 0.35; // faces the lake and the sun
let orbit = 0;
let tilt = 0.14;
let phase = 0;
let stride = 0;
let amount = 0;
let foot = 1;
let time = 0;
const legs = tracks.press({radius: 0.55, push: 1, crush: 0.55});
const read = input(display.renderer.domElement);
const eye = new Vector3();
const goal = new Vector3();

function step(dt) {
  const controls = read();
  heading += controls.turn * 2.1 * dt;
  orbit -= controls.lookX * 0.006;
  tilt = Math.max(-0.05, Math.min(0.7, tilt + controls.lookY * 0.004));
  controls.lookX = controls.lookY = 0;
  const speed = controls.forward * (controls.forward < 0 ? 1.6 : controls.run ? 6 : 2.8);
  if (speed) orbit *= Math.exp(-1.2 * dt); // back behind whoever walks

  const from = {x: at.x, z: at.z};
  const to = {x: at.x + Math.sin(heading) * speed * dt, z: at.z + Math.cos(heading) * speed * dt};
  blocked(to.x, to.z, 0.35, to);
  if (heightAt(to.x, to.z) > LEVEL - 0.7 || heightAt(to.x, to.z) > heightAt(at.x, at.z)) {
    at.x = to.x;
    at.z = to.z;
  }
  const way = Math.hypot(at.x - from.x, at.z - from.z);
  amount += ((way > 0.001 ? Math.min(1.25, 0.55 + Math.abs(speed) / 8) : 0) - amount) * Math.min(1, 8 * dt);
  phase += way * 2.4;
  stride += way;
  if (way > 0 && stride > 0.55) {
    const yaw = Math.atan2(at.x - from.x, at.z - from.z);
    foot = -foot;
    tracks.leave('boot', {x: at.x + Math.cos(yaw) * 0.14 * foot, z: at.z - Math.sin(yaw) * 0.14 * foot, yaw});
    tracks.leave('lane', {x: at.x, z: at.z, yaw, length: stride});
    stride = 0;
  }
  return way;
}

function gather() {
  for (const [id, model] of lights) {
    if (Math.hypot(model.position.x - at.x, model.position.z - at.z) > 1.1) continue;
    lights.delete(id);
    gathered.add(id);
    localStorage.setItem(STORE, JSON.stringify([...gathered]));
    count.textContent = gathered.size;
    model.removeFromParent();
    model.traverse((part) => part.dispose()); // the renderer lets go of it
  }
}

function placeCamera(dt, snap) {
  const yaw = heading + orbit;
  const back = 6 * Math.cos(tilt);
  // not through a wall: walk out from the walker and stop before one
  let reach = 0.4;
  while (reach < 1 && !blocked(at.x - Math.sin(yaw) * back * (reach + 0.05), at.z - Math.cos(yaw) * back * (reach + 0.05), 0.3)) reach += 0.05;
  goal.set(at.x - Math.sin(yaw) * back * reach, at.y + 2.3 + 6 * Math.sin(tilt), at.z - Math.cos(yaw) * back * reach);
  goal.y = Math.max(goal.y, terrain.height(goal.x, goal.z) + 1.7, LEVEL + 1.2);
  if (snap) eye.copy(goal);
  else eye.lerp(goal, 1 - Math.exp(-9 * dt));
  source.position.copy(eye);
  source.lookAt(at.x + Math.sin(yaw) * 5, at.y + 1.5 - 4 * Math.sin(tilt - 0.14), at.z + Math.cos(yaw) * 5);
  source.updateMatrixWorld();
  projection.updateCamera(stage.camera); // the camera that draws, fitted to this window
}

function frame(dt, snap = false) {
  time += dt;
  // 1. who moves, and the wind
  const way = step(dt);
  wind.strength = 0.5 + 0.2 * Math.sin(time / 7) + 0.1 * Math.sin(time / 2.9);
  wind.update(dt);
  cloudDrift.value = wind.drift * 0.0016;
  // 2.–4. land and things around the walker
  terrain.follow(at.x, at.z);
  squares.follow(at.x, at.z);
  budget.update(dt);
  terrain.update(renderer);
  // 5. heights, then the camera
  at.y = terrain.height(at.x, at.z);
  figure.root.rotation.y = heading;
  figure.pose(phase, amount);
  gather();
  let i = 0;
  const near = [...lights.values()].sort((a, b) => a.position.distanceToSquared(at) - b.position.distanceToSquared(at));
  for (const lamp of lamps) {
    const p = near[i++]?.position;
    if (p) lamp.value.set(p.x, p.y + 1.3, p.z);
    else lamp.value.y = -999;
  }
  for (const model of near) {
    const body = model.userData.body;
    body.position.y = 1.35 + 0.12 * Math.sin(time * 2 + model.position.x);
    body.rotation.y = time * 0.7;
  }
  placeCamera(dt, snap);
  // 6. the water
  lake.setWind(wind.x, wind.z, wind.strength);
  if (way > 0 && at.y < LEVEL) lake.stir(at.x, at.z, 0.6);
  lake.update(stage.camera, dt);
  // 7. the tracks
  legs.x = at.x;
  legs.z = at.z;
  tracks.follow(at.x, at.z);
  tracks.update(dt, renderer);
  // 9.–10. shadows, then what is laid out for this camera
  shadows.update(stage.camera, renderer);
  ground.update(stage.camera);
  grass.update(stage.camera);
}

// behind the loading screen: the land and all that stands on it
while (!stage.camera) await new Promise(requestAnimationFrame); // built by the first resize
budget.ms = 12;
do {
  frame(0, true);
  await new Promise(requestAnimationFrame);
} while (!terrain.settled || !budget.settled);
budget.ms = 3;
document.getElementById('loading').remove();

let average = 16;
on(stage, OnStageUpdateFrame, ({deltaTime}) => {
  frame(Math.min(deltaTime, 0.1));
  // fewer blades on a slower machine
  average += (deltaTime * 1000 - average) * 0.05;
  if (average > 20) grass.quality = Math.max(0.15, grass.quality * 0.99);
  else if (average < 17 && grass.quality < 0.8) grass.quality = Math.min(0.8, grass.quality * 1.002);
});

// for looking at it from a script
window.__walk = {
  at, lights, renderer, budget, grass,
  state: () => ({x: at.x, y: at.y, z: at.z, heading, average, quality: grass.quality, gathered: [...gathered], backend: renderer.backend.constructor.name}),
  put: (x, z, h = heading) => {
    at.x = x;
    at.z = z;
    heading = h;
  },
};
