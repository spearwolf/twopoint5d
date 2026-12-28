import {attribute, cameraPosition, color, cross, normalize, positionGeometry} from 'three/tsl';
import {BufferAttribute, BufferGeometry, DoubleSide, Euler, MeshBasicNodeMaterial, Vector3} from 'three/webgpu';
import {type Pole, poleAt} from './highways';
import {type N, PALETTE} from './look';

/** where the wires are tied to a pole, measured from its foot */
const TIES = [new Vector3(-1.05, 8.77, 0.14), new Vector3(1.05, 8.77, 0.14), new Vector3(0, 9.49, 0)];
const PIECES = 10;
/** metres a whole wire hangs through in its middle */
const SAG = 1.5;

const [from, to, lean] = [new Vector3(), new Vector3(), new Euler()];

const tieOf = (pole: Pole, tie: Vector3, out: Vector3): Vector3 =>
  out
    .copy(tie)
    .applyEuler(lean.set(pole.leanZ, 0, pole.leanX))
    .add(new Vector3(pole.x, 0, pole.z));

/**
 * The wires from each of the poles `indices` to the one behind it, which stands in the next square where the pole is the
 * last of its own. Some are torn, and hang down from their pole. Built for one square: whoever builds it disposes it.
 */
export function wireGeometry(seed: number, highway: number, indices: readonly number[]): BufferGeometry {
  const [places, ways, sides, corners]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (const index of indices) {
    const [pole, next] = [poleAt(seed, highway, index), poleAt(seed, highway, index + 1)];
    TIES.forEach((tie, k) => {
      tieOf(pole, tie, from);
      tieOf(next, tie, to);
      // the lean of the pole is as good as dice: a pole that leans hard has torn its wires
      const torn = Math.abs(pole.leanX) > 0.19 - k * 0.03;
      const at = (t: number): Vector3 =>
        torn
          ? new Vector3(from.x + 0.7 * t * (k - 1), from.y * (1 - t) ** 1.6 + 0.04, from.z + 5.5 * t ** 1.5)
          : new Vector3().lerpVectors(from, to, t).setY(from.y + (to.y - from.y) * t - SAG * (1 + 0.2 * k) * 4 * t * (1 - t));
      for (let i = 0; i <= PIECES; i++) {
        const place = at(i / PIECES);
        const way = at(Math.min(1, (i + 0.5) / PIECES))
          .sub(at(Math.max(0, (i - 0.5) / PIECES)))
          .normalize();
        const first = places.length / 3;
        for (const side of [-1, 1]) {
          places.push(place.x, place.y, place.z);
          ways.push(way.x, way.y, way.z);
          sides.push(side);
        }
        if (i < PIECES) corners.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('way', new BufferAttribute(new Float32Array(ways), 3));
  geometry.setAttribute('side', new BufferAttribute(new Float32Array(sides), 1));
  geometry.setIndex(corners);
  geometry.computeBoundingSphere();
  return geometry;
}

/** A line of ink: turned to the eye, and never thinner than about a pixel, however far off it hangs. */
export function wireMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({side: DoubleSide});
  const place: N = positionGeometry;
  const eye: N = (cameraPosition as N).sub(place);
  const across = normalize(cross(attribute('way', 'vec3'), eye));
  material.positionNode = place.add(across.mul(attribute('side', 'float')).mul(eye.length().mul(0.00055).max(0.022)));
  material.colorNode = color(PALETTE.ink);
  return material;
}
