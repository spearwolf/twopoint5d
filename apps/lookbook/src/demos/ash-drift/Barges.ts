import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {Group, Matrix4, Mesh} from 'three/webgpu';
import {type Barge, BARGE_SQUARE, bargesAround, deckAt} from './lakeside';
import type {Paint} from './paint';

/** The stranded barges around the bike. Their decks are the ramps. */
export class Barges {
  readonly figure = new Group();
  readonly #meshes;
  readonly #matrix = new Matrix4();
  #barges: readonly Barge[] = [];
  #square = '';

  constructor(world: GLTF, paint: Paint) {
    const mesh = world.scene.getObjectByName('barge');
    if (!(mesh instanceof Mesh)) throw new Error('ash-drift: world.glb has no mesh named "barge"');
    this.#meshes = paint.dressMany(mesh, 25);
    this.figure.add(this.#meshes.body, this.#meshes.ink);
  }

  /** How high the deck lies under a place; 0 on the lake bed. */
  floorAt = (x: number, z: number): number => deckAt(this.#barges, x, z);

  update(x: number, z: number): void {
    const square = `${Math.floor(x / BARGE_SQUARE)} ${Math.floor(z / BARGE_SQUARE)}`;
    if (square === this.#square) return;
    this.#square = square;
    this.#barges = bargesAround(x, z, 2);
    const {body, ink} = this.#meshes;
    this.#barges.forEach((barge, i) => {
      body.setMatrixAt(i, this.#matrix.makeRotationY(barge.yaw).setPosition(barge.x, 0, barge.z));
    });
    body.count = ink.count = this.#barges.length;
    body.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.#meshes.body.dispose();
    this.#meshes.ink.dispose();
    this.figure.removeFromParent();
  }
}
