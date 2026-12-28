import type {GroundShadowMap} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type BufferAttribute,
  type BufferGeometry,
  CatmullRomCurve3,
  Euler,
  Float32BufferAttribute,
  Group,
  LOD,
  Matrix4,
  Mesh,
  Quaternion,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import type {Paint} from './paint';
import {FENCES, HOOPS, HOUSES, heightAt, LETTERBOXES, POLES, SWINGS, type Thing, TREES, WAGONS} from './plan';

/** from how far a model is drawn in its far form, and from how far without its line of ink */
const [FAR, NO_INK] = [75, 170];
/** the insulators of a pole that carry a wire, by its model: across the arm, up, ahead */
const WIRES: readonly (readonly [number, number, number])[] = [
  [-1.2, 8.86, 0.17],
  [-0.55, 8.86, 0.17],
  [0.55, 8.86, 0.17],
  [1.2, 8.86, 0.17],
];
const UP = new Vector3(0, 1, 0);

/** Houses, wagons and trees, each a mesh of its own, and everything of boards, tubes and wire as one mesh. */
export class Suburb {
  readonly figure = new Group();
  readonly #built: BufferGeometry;

  constructor(gltf: GLTF, paint: Paint, shadows: GroundShadowMap) {
    const model = (name: string): Mesh => {
      const mesh = gltf.scene.getObjectByName(name);
      if (!(mesh instanceof Mesh)) throw new Error(`tall-grass: suburb.glb has no mesh named "${name}"`);
      return mesh;
    };
    const form = (name: string): Mesh => {
      const mesh = paint.dress(model(name).clone());
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      return mesh;
    };

    const stand = (name: string, {x, z, yaw}: Thing, y: number, far: boolean): void => {
      const lod = new LOD();
      const near = new Group();
      const mesh = form(name);
      near.add(mesh, paint.inked(mesh));
      lod.addLevel(near, 0);
      if (far) {
        const away = new Group();
        const flat = form(`${name}-far`);
        away.add(flat, paint.inked(flat));
        lod.addLevel(away, FAR);
        lod.addLevel(form(`${name}-far`), NO_INK);
      }
      lod.position.set(x, y, z);
      lod.rotation.y = yaw;
      this.figure.add(lod);
      lod.updateMatrixWorld(true);
      // the shadow map flattens a mesh from where it stands; the far form throws the same shadow for a sixth of the work
      const caster = new Mesh(far ? model(`${name}-far`).geometry : mesh.geometry);
      caster.matrixAutoUpdate = false;
      caster.matrix.copy(lod.matrixWorld);
      caster.matrixWorld.copy(lod.matrixWorld);
      shadows.addMesh(caster);
    };
    for (const house of HOUSES) stand(house.name, house, house.floor - 0.12, true);
    for (const wagon of WAGONS) stand('wagon', wagon, heightAt(wagon.x, wagon.z) - 0.05, true);
    for (const tree of TREES) stand('tree', tree, heightAt(tree.x, tree.z) - 0.2, false);

    // --- boards, tubes and wire ------------------------------------------------------------------------
    const parts: BufferGeometry[] = [];
    const plain = paint.dress(model('pole'));
    const place = (name: string, at: Matrix4): void => {
      parts.push(bare(model(name).geometry).applyMatrix4(at));
    };
    const on = ({x, z, yaw}: Thing): Matrix4 => new Matrix4().makeRotationY(yaw).setPosition(x, heightAt(x, z), z);
    for (const swing of SWINGS) place('swing', on(swing));
    for (const hoop of HOOPS) place('hoop', on(hoop));
    for (const box of LETTERBOXES) place('letterbox', on(box));
    for (const fence of FENCES) {
      for (let i = 0; i < fence.panels; i++) {
        const x = fence.x + Math.cos(fence.yaw) * (i + 0.5) * 2.5;
        place('fence', on({x, z: fence.z + 0.12 * Math.sin(i * 2.3), yaw: fence.yaw}));
      }
    }
    const poles = POLES.map((pole) => {
      const at = new Matrix4().compose(
        new Vector3(pole.x, heightAt(pole.x, pole.z), pole.z),
        new Quaternion()
          .setFromEuler(new Euler(pole.tilt, 0, pole.lean))
          .multiply(new Quaternion().setFromAxisAngle(UP, pole.yaw)),
        new Vector3(1, 1, 1),
      );
      place('pole', at);
      return at;
    });
    for (let i = 1; i < poles.length; i++) {
      for (const [k, wire] of WIRES.entries()) {
        const [from, to] = [new Vector3(...wire).applyMatrix4(poles[i - 1]!), new Vector3(...wire).applyMatrix4(poles[i]!)];
        // some have snapped and hang down from one pole
        const snapped = (i * 5 + k * 3) % 7 === 2;
        const points = Array.from({length: 9}, (_, n) => {
          const t = n / 8;
          if (snapped) return new Vector3(from.x + 0.5 * Math.sin(t * 5), from.y - 7.6 * t, from.z - 2.6 * Math.sqrt(t));
          return from
            .clone()
            .lerp(to, t)
            .addScaledVector(UP, -(1.3 + 0.5 * ((i + k) % 3)) * 4 * t * (1 - t));
        });
        parts.push(bare(new TubeGeometry(new CatmullRomCurve3(points), 16, 0.028, 4), [0.012, 0.012, 0.016]));
      }
    }
    this.#built = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const built = new Mesh(this.#built, plain.material);
    this.figure.add(built, paint.inked(built));
    shadows.addMesh(built);
  }

  dispose(): void {
    this.#built.dispose();
  }
}

/** A copy with places, normals and colours alone, all of one kind of number, so that it joins the others. */
function bare(from: BufferGeometry, tone?: readonly [number, number, number]): BufferGeometry {
  const geometry = from.index ? from.toNonIndexed() : from.clone();
  const {count} = geometry.getAttribute('position');
  const source = geometry.getAttribute('color') as BufferAttribute | undefined;
  const colours = new Float32Array(count * 4).fill(1);
  for (let i = 0; i < count; i++) {
    colours[i * 4] = tone?.[0] ?? source?.getX(i) ?? 1;
    colours[i * 4 + 1] = tone?.[1] ?? source?.getY(i) ?? 1;
    colours[i * 4 + 2] = tone?.[2] ?? source?.getZ(i) ?? 1;
  }
  for (const name of Object.keys(geometry.attributes))
    if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 4));
  return geometry;
}
