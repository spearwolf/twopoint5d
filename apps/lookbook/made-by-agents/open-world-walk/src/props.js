// ruins, dead trees, crates and the walker: simple geometry, made once
import {BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry} from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const dice = (seed) => () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 2147483647;

const stone = new MeshStandardMaterial({vertexColors: true, roughness: 1});

function painted(geometry, hex, shade = 1) {
  const c = new Color(hex).multiplyScalar(shade);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  geometry.setAttribute('color', new geometry.attributes.position.constructor(colors, 3));
  return geometry;
}

const box = (w, h, d, x, y, z, hex, shade, tilt = 0) => painted(new BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z), hex, shade);

// a house of 9 × 7: walls in columns with broken tops and empty windows, a few rafters, a chimney
function house(seed) {
  const random = dice(seed);
  const parts = [];
  const plaster = ['#b09a86', '#9c7f6e', '#a8a193', '#8e6d5c'][seed % 4];
  const [W, D] = [9, 7];
  const wall = (length, at) => {
    const columns = Math.round(length / 0.9);
    const step = length / columns;
    let top = 2.4 + random() * 2.4;
    for (let i = 0; i < columns; i++) {
      top = Math.max(0.8, Math.min(5.2, top + (random() - 0.5) * 1.5));
      const u = -length / 2 + step * (i + 0.5);
      const shade = 0.82 + random() * 0.3;
      const window = i % 3 === 1 && i < columns - 1;
      const pieces = window ? [[-1.5, 1.1], [2.3, top]] : [[-1.5, top]];
      for (const [from, to] of pieces) if (to > from) parts.push(at(step + 0.01, to - from, u, (from + to) / 2, plaster, shade));
    }
  };
  for (const side of [-1, 1]) {
    wall(W, (w, h, u, y, hex, shade) => box(w, h, 0.4, u, y, (side * D) / 2, hex, shade));
    wall(D, (w, h, u, y, hex, shade) => box(0.4, h, w, (side * W) / 2, y, u, hex, shade));
  }
  for (let i = 0; i < 4; i++) parts.push(box(W * (0.45 + random() * 0.55), 0.18, 0.22, (random() - 0.5) * 2, 2.6 + random() * 1.6, -2.6 + i * 1.7, '#3b2b22', 1, (random() - 0.5) * 0.5));
  parts.push(box(1, 7, 1, W / 2 - 1.2, 2.5, -D / 2 + 0.7, '#7d4a38', 1));
  for (let i = 0; i < 14; i++) {
    const s = 0.4 + random() * 0.8;
    const along = (random() - 0.5) * (W + 1);
    parts.push(box(s, s * 0.6, s * 0.8, along, 0.2, (random() < 0.5 ? -1 : 1) * (D / 2 + random() * 0.7), plaster, 0.7, random() - 0.5));
  }
  return mergeGeometries(parts);
}

function deadTree(seed) {
  const random = dice(seed);
  const parts = [];
  const limb = (geometry, depth, length, radius) => {
    const trunk = new CylinderGeometry(radius * 0.6, radius, length, 6).translate(0, length / 2, 0);
    geometry.push(trunk);
    if (depth === 0) return;
    for (let i = 0; i < 3; i++) {
      const child = [];
      limb(child, depth - 1, length * (0.6 + random() * 0.2), radius * 0.55);
      const [lean, turn, at] = [0.5 + random() * 0.7, i * 2.1 + random(), length * (0.6 + 0.4 * (i / 2))];
      for (const g of child) geometry.push(g.rotateZ(lean).rotateY(turn).translate(0, at, 0));
    }
  };
  limb(parts, 3, 3.6, 0.34);
  return mergeGeometries(parts.map((g) => painted(g, '#4a3a32')));
}

export const houses = [11, 23, 37, 58].map((seed) => new Mesh(house(seed), stone));
export const trees = [5, 19, 41].map((seed) => new Mesh(deadTree(seed), stone));

const wood = new MeshStandardMaterial({color: '#5a3a22', roughness: 0.8, emissive: '#3a1602'});
const glow = new MeshStandardMaterial({color: '#000000', emissive: '#ffb340', emissiveIntensity: 3});
const beam = new MeshStandardMaterial({color: '#000000', emissive: '#ff9a20', emissiveIntensity: 1.1, transparent: true, opacity: 0.28, depthWrite: false});
const crateBox = new BoxGeometry(0.7, 0.7, 0.7);
const band = mergeGeometries([new BoxGeometry(0.74, 0.1, 0.74), new BoxGeometry(0.1, 0.74, 0.74), new BoxGeometry(0.74, 0.74, 0.1)]);
const pillar = new CylinderGeometry(0.06, 0.16, 7, 8, 1, true).translate(0, 3.8, 0);

export function crate() {
  const group = new Group();
  const body = new Group();
  body.add(new Mesh(crateBox, wood), new Mesh(band, glow));
  group.add(body, new Mesh(pillar, beam));
  group.userData.body = body;
  return group;
}

// the walker: 1.85 units tall, hips at 0.95; faces +z
export function walker() {
  const coat = new MeshStandardMaterial({color: '#a8321f', roughness: 0.8});
  const dark = new MeshStandardMaterial({color: '#241c22', roughness: 0.9});
  const skin = new MeshStandardMaterial({color: '#c99372', roughness: 0.8});
  const root = new Group();
  const meshes = [];
  const add = (parent, geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const hips = new Group();
  hips.position.y = 0.95;
  root.add(hips);
  add(hips, new CylinderGeometry(0.2, 0.34, 0.6, 10), coat, 0, 0.02, 0);
  add(hips, new CapsuleGeometry(0.22, 0.34, 4, 10), coat, 0, 0.45, 0);
  add(hips, new SphereGeometry(0.15, 14, 10), skin, 0, 0.86, 0);
  add(hips, new SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 0.9, -0.01);
  add(hips, new BoxGeometry(0.34, 0.42, 0.18), dark, 0, 0.42, -0.27); // pack
  const limb = (x, y, length, radius, material) => {
    const pivot = new Group();
    pivot.position.set(x, y, 0);
    add(pivot, new CapsuleGeometry(radius, length, 3, 8), material, 0, -length / 2, 0);
    hips.add(pivot);
    return pivot;
  };
  const legs = [limb(-0.13, -0.05, 0.82, 0.095, dark), limb(0.13, -0.05, 0.82, 0.095, dark)];
  const arms = [limb(-0.265, 0.62, 0.56, 0.07, coat), limb(0.265, 0.62, 0.56, 0.07, coat)];

  return {
    root,
    meshes,
    pose(phase, amount) {
      const swing = Math.sin(phase) * 0.65 * amount;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      arms[0].rotation.x = -swing * 0.8;
      arms[1].rotation.x = swing * 0.8;
      hips.position.y = 0.95 + Math.abs(Math.cos(phase)) * 0.06 * amount;
    },
  };
}
