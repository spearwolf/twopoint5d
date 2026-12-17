import {cameraPositionLocal, cameraUpLocal} from '../cameraNodes.js';
import {defineFeature} from '../SpriteFeature.js';
import {mirroredBillboardVertex} from './facing.js';
import {refuseImpostors} from './refuseImpostors.js';
import {refuseSegments} from './refuseSegments.js';

const DOES = 'places each sprite as a billboard about its instance position';
const refuseSegmentsHere = refuseSegments(DOES, 'ReflectionPass, which mirrors the segment as it lies');
const refuseImpostorsHere = refuseImpostors(
  DOES,
  'lay the middle of the mirror image where the origin of the object is mirrored',
  'ReflectionPass, which mirrors an impostor while the camera stands less than 45° above the mirror, thinner the higher it stands',
);

/**
 * The placement of `BillboardReflectionPass`: places every sprite so that, once `MirrorAtPlane`
 * has mirrored it at `mirrorPlane`, its reflection faces the camera. A mirrored billboard would face
 * the mirror image of the camera, and the camera would see it at twice its height angle above the
 * mirror — edge on at 45°, from behind beyond. This one stands at the mirror image of the instance
 * position, as large as the sprite on screen, flipped across the mirror as the camera sees it: upside
 * down below a mirror on the ground, left for right beside one. A sprite whose anchor sits at its
 * foot on the mirror meets its reflection there.
 *
 * Reads `mirrorPlane` of `MirrorAtPlane` and declares no uniform of its own. Refuses a kind of
 * segment sprites, whose reflection `ReflectionPass` mirrors as the segment lies, and a kind of
 * impostors, which `ReflectionPass` mirrors while the camera stands less than 45° above the mirror.
 */
export const MirroredBillboardPlacement = defineFeature({
  name: 'mirroredBillboardPlacement',
  requires: ['instancePosition', 'mirrorAtPlane'],
  checkKind: (kind) => {
    refuseSegmentsHere(kind);
    refuseImpostorsHere(kind);
  },
  placement: (local, {attribute, uniform}) =>
    mirroredBillboardVertex({
      vertex: local,
      instancePosition: attribute<'vec3'>('instancePosition'),
      plane: uniform<'vec4'>('mirrorPlane'),
      cameraPosition: cameraPositionLocal(),
      cameraUp: cameraUpLocal(),
    }),
});
