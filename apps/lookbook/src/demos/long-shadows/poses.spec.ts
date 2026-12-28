import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  MeshBasicMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  VectorKeyframeTrack,
} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {bakePoses, poseAfter} from './poses';

/** A box on one bone that climbs two metres in a second. */
const lift = () => {
  const geometry = new BoxGeometry(1, 1, 1);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute(
    'skinWeight',
    new Float32BufferAttribute(
      Float32Array.from({length: count * 4}, (_, i) => (i % 4 === 0 ? 1 : 0)),
      4,
    ),
  );
  const bone = new Bone();
  bone.name = 'spine';
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.add(bone);
  mesh.bind(new Skeleton([bone]));
  const figure = new Group().add(mesh) as Group;
  return {figure, clip: new AnimationClip('climb', 1, [new VectorKeyframeTrack('spine.position', [0, 1], [0, 0, 0, 0, 2, 0])])};
};

describe('bakePoses', () => {
  it('answers a plain geometry for each step of the clip', () => {
    const {figure, clip} = lift();
    const poses = bakePoses(figure, clip, 4);
    expect(poses.map((pose) => pose.boundingBox!.min.y)).toEqual([-0.5, 0, 0.5, 1].map((y) => expect.closeTo(y, 5)));
    for (const pose of poses) {
      expect(pose.hasAttribute('skinIndex')).toBe(false);
      expect(pose.getAttribute('normal').count).toBe(pose.getAttribute('position').count);
    }
  });

  it('refuses a figure without bones', () => {
    expect(() => bakePoses(new Group(), new AnimationClip('still', 1, []), 2)).toThrow('the figure has no SkinnedMesh');
  });
});

describe('poseAfter', () => {
  it('goes through the poses of a stride and begins again', () => {
    expect([0, 0.24, 0.26, 0.76, 1, 1.3].map((way) => poseAfter(way, 1, 4))).toEqual([0, 0, 1, 3, 0, 1]);
  });

  it('answers a pose for a way walked backwards', () => {
    expect(poseAfter(-0.1, 1, 4)).toBe(3);
  });
});
