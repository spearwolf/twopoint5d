// Animation as the comic draws it: a walk is a handful of drawings, each held until the next. Every pose becomes a plain
// geometry, worked out once from the bones, so that a figure is a plain Mesh — which a GroundShadowMap takes, where it
// refuses a SkinnedMesh — or the species of an ImpostorField.
import {
  type AnimationClip,
  AnimationMixer,
  type BufferAttribute,
  type BufferGeometry,
  Float32BufferAttribute,
  type Object3D,
  type SkinnedMesh,
  Vector3,
} from 'three/webgpu';

/** The pose a gait shows after `metres` of way, when `count` poses carry the figure `stride` metres. */
export const poseAfter = (metres: number, stride: number, count: number): number =>
  ((Math.floor((metres / stride) * count) % count) + count) % count;

const point = new Vector3();

/** `count` geometries that hold `figure` at even steps through `clip`. They share its uv and its index. */
export function bakePoses(figure: Object3D, clip: AnimationClip, count: number): BufferGeometry[] {
  let skin: SkinnedMesh | undefined;
  figure.traverse((object) => {
    if ((object as SkinnedMesh).isSkinnedMesh) skin ??= object as SkinnedMesh;
  });
  if (skin === undefined) throw new Error('bakePoses(): the figure has no SkinnedMesh');
  const {geometry} = skin;
  const mixer = new AnimationMixer(figure);
  mixer.clipAction(clip).play();
  const vertices = (geometry.getAttribute('position') as BufferAttribute).count;
  const poses = Array.from({length: count}, (_, i) => {
    mixer.setTime((i / count) * clip.duration);
    figure.updateMatrixWorld(true);
    const pose = geometry.clone();
    pose.deleteAttribute('skinIndex');
    pose.deleteAttribute('skinWeight');
    for (const name of ['position', 'normal'] as const) {
      const values = new Float32Array(vertices * 3);
      for (let v = 0; v < vertices; v++) {
        skin!.getVertexAttribute(name, v, point);
        if (name === 'position') point.applyMatrix4(skin!.matrixWorld);
        else point.transformDirection(skin!.matrixWorld);
        point.toArray(values, v * 3);
      }
      pose.setAttribute(name, new Float32BufferAttribute(values, 3));
    }
    pose.computeBoundingSphere();
    pose.computeBoundingBox();
    return pose;
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(figure);
  return poses;
}
