import {Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {shardGeometry} from './shardGeometry.js';

const SHAPES = [
  {size: 50, waist: [14, 20, 17], lift: 6},
  {size: 50, waist: [14, 22, 13, 20], lift: -9},
];

/** The corners of every face, and the distance of its plane from the middle of the shard. */
function facesOf(geometry: ReturnType<typeof shardGeometry>) {
  const position = geometry.getAttribute('position');
  return Array.from({length: position.count / 3}, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, i * 3 + k)) as [Vector3, Vector3, Vector3];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    return {corners: [a, b, c] as const, normal, distance: normal.dot(a)};
  });
}

describe('shardGeometry()', () => {
  it.each(SHAPES)('is closed by two faces for every corner of the waist, all of them facing outward', (shape) => {
    const faces = facesOf(shardGeometry(shape));
    expect(faces).toHaveLength(2 * shape.waist.length);
    for (const {distance} of faces) expect(distance).toBeGreaterThan(0);
  });

  it.each(SHAPES)('grown, it stands off the shard on every side by about the outline', (shape) => {
    const outline = 5;
    const faces = facesOf(shardGeometry(shape));
    const grown = facesOf(shardGeometry(shape, outline));
    for (const [i, {normal, distance}] of faces.entries()) {
      for (const corner of grown[i]!.corners) {
        const gap = normal.dot(corner) - distance;
        expect(gap).toBeGreaterThan(outline * 0.6);
        expect(gap).toBeLessThan(outline * 1.4);
      }
    }
  });

  it('gives a corner its distance to the edge opposite, and 0 to the two it is on', () => {
    const geometry = shardGeometry(SHAPES[0]!);
    const edge = geometry.getAttribute('edge');
    const [{corners}] = facesOf(geometry) as [ReturnType<typeof facesOf>[number]];
    const [a, b, c] = corners;
    const area = b.clone().sub(a).cross(c.clone().sub(a)).length();
    expect(edge.getX(0)).toBeCloseTo(area / b.distanceTo(c), 3);
    expect([edge.getY(0), edge.getZ(0)]).toEqual([0, 0]);
    expect(edge.getY(1)).toBeCloseTo(area / c.distanceTo(a), 3);
  });
});
