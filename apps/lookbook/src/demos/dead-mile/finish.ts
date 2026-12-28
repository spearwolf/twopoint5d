import type {StagePostProcess} from '@spearwolf/twopoint5d';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {
  abs,
  dot,
  float,
  luminance,
  mix,
  perspectiveDepthToViewZ,
  screenSize,
  screenUV,
  sin,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {Look, N} from './look';

/** what the camera sees, in metres */
export const [NEAR, FAR] = [0.3, 2400];

/**
 * The pen that goes over the picture. Where the depth breaks — one thing in front of another, or in front of the sky — it
 * draws a line; far off the air trembles over the road; the neon glows; and the corners fall back.
 */
export function inked(look: Look): StagePostProcess {
  return {
    build({pass, onDispose}) {
      const picture: N = pass.getTextureNode();
      const depth: N = pass.getTextureNode('depth');
      const texel: N = vec2(1).div(screenSize);
      const size = (screenSize as N).y.div(1080).max(1); // a pen of the same width in every size of window

      const depthAt = (at: N): N => depth.sample(at).r;
      const metres = (d: N): N => perspectiveDepthToViewZ(d, float(NEAR), float(FAR)).negate();

      // the air over the hot road: only what lies far off and near the horizon is moved
      const own = metres(depthAt(screenUV));
      const hot = smoothstep(90, 300, own).mul(smoothstep(1400, 900, own));
      const tremble = sin((screenUV as N).y.mul(410).add(look.time.mul(9))).add(
        sin((screenUV as N).y.mul(233).sub(look.time.mul(6.3))),
      );
      const at: N = (screenUV as N).add(vec2(tremble.mul(hot).mul(0.0007), 0)).toVar();

      // the depth buffer is flat over every flat surface, so that its second difference is nothing but edges
      const here = depthAt(at);
      const [right, up] = [vec2(texel.x.mul(size), 0), vec2(0, texel.y.mul(size))];
      const [l, r, u, d] = [depthAt(at.sub(right)), depthAt(at.add(right)), depthAt(at.add(up)), depthAt(at.sub(up))];
      const nearest = here.min(l).min(r).min(u).min(d);
      const reach = metres(nearest);
      const bend = abs(l.add(r).sub(here.mul(2))).add(abs(u.add(d).sub(here.mul(2))));
      const line = smoothstep(0.05, 0.16, bend.mul(reach).div(NEAR)).mul(smoothstep(210, 40, reach));

      const color: N = picture.sample(at).rgb;
      const glow = bloom(picture, 0.42, 0.55, 1.0);
      onDispose(() => glow.dispose());
      const drawn = mix(color, vec3(0.016, 0.008, 0.006), line.mul(0.9)).add((glow as N).rgb);
      const grey = luminance(drawn);
      const rich: N = mix(vec3(grey), drawn, 1.12);
      const corner: N = (screenUV as N).sub(0.5);
      const fall = smoothstep(0.3, 0.95, dot(corner, corner).mul(2));
      return vec4(rich.max(0).mul(float(1).sub(fall.mul(0.42))), 1) as never;
    },
  };
}
