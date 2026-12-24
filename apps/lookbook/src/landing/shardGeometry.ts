// A splinter of the hero (heroShards.ts) as a mesh: a crystal of two points and an uneven waist between
// them, every face a triangle.
import {BufferGeometry, Float32BufferAttribute, Matrix3, Vector3} from 'three/webgpu';

export interface Shard {
  /** half the length, from the middle to either point */
  size: number;
  /** the distance of every corner of the waist from the axis, three or more of them */
  waist: readonly number[];
  /** how far the waist is above the middle */
  lift: number;
}

type Face = readonly [number, number, number];

const normalOf = ([a, b, c]: Face, corners: readonly Vector3[]): Vector3 =>
  corners[b]!.clone().sub(corners[a]!).cross(corners[c]!.clone().sub(corners[a]!)).normalize();

/**
 * Every corner moved so that the planes of its faces lie `by` further out. Three planes meet in one point;
 * where four do, it is the point closest to all of them.
 */
function grow(corners: readonly Vector3[], faces: readonly Face[], by: number): Vector3[] {
  const normals = faces.map((face) => normalOf(face, corners));
  return corners.map((corner, i) => {
    const own = normals.filter((_, f) => faces[f]!.includes(i));
    const sum = (of: (n: Vector3) => number) => own.reduce((total, n) => total + of(n), 0);
    const [xy, xz, yz] = [sum((n) => n.x * n.y), sum((n) => n.x * n.z), sum((n) => n.y * n.z)];
    const squares = new Matrix3().set(
      ...([sum((n) => n.x * n.x), xy, xz] as const),
      ...([xy, sum((n) => n.y * n.y), yz] as const),
      ...([xz, yz, sum((n) => n.z * n.z)] as const),
    );
    const shift = new Vector3(
      sum((n) => n.x),
      sum((n) => n.y),
      sum((n) => n.z),
    ).multiplyScalar(by);
    return shift.applyMatrix3(squares.invert()).add(corner);
  });
}

/**
 * The mesh of a shard, its points along y, its faces flat. The attribute `edge` holds the distance to each
 * edge of the face, for lines along them.
 *
 * @param outline grows it by this much on every side
 */
export function shardGeometry({size, waist, lift}: Shard, outline = 0): BufferGeometry {
  const count = waist.length;
  const ring = waist.map((radius, i) => {
    const angle = (i / count) * 2 * Math.PI;
    return new Vector3(Math.cos(angle) * radius, lift, Math.sin(angle) * radius);
  });
  const shape = [...ring, new Vector3(0, size, 0), new Vector3(0, -size, 0)];
  const faces = ring.flatMap((_, i): Face[] => {
    const next = (i + 1) % count;
    return [
      [count, next, i],
      [count + 1, i, next],
    ];
  });
  const corners = outline > 0 ? grow(shape, faces, outline) : shape;

  const position: number[] = [];
  const edge: number[] = [];
  for (const face of faces) {
    const [a, b, c] = face.map((i) => corners[i]!) as [Vector3, Vector3, Vector3];
    const area = b.clone().sub(a).cross(c.clone().sub(a)).length();
    position.push(...a, ...b, ...c);
    edge.push(area / b.distanceTo(c), 0, 0, 0, area / c.distanceTo(a), 0, 0, 0, area / a.distanceTo(b));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('edge', new Float32BufferAttribute(edge, 3));
  geometry.computeVertexNormals();
  return geometry;
}
