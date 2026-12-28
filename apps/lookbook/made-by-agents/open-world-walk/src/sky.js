// the sky and the haze: the library ships neither
import {cameraPosition, color, float, mix, mx_fractal_noise_float, positionWorld, positionWorldDirection, rangeFogFactor, fog, smoothstep, uniform, vec2, vec3} from 'three/tsl';
import {Vector3} from 'three/webgpu';

export const towardsSun = new Vector3(-0.5, 0.17, -0.85).normalize(); // about ten degrees: long shadows
export const cloudDrift = uniform(0);

const sun = vec3(towardsSun.x, towardsSun.y, towardsSun.z);
const warmth = (dir) => dir.xz.normalize().dot(sun.xz.normalize()).max(0).pow(3);
const haze = (dir) => mix(color('#6d5a86'), color('#e58a5c'), warmth(dir));

export function skyNode() {
  const dir = positionWorldDirection.normalize();
  const up = dir.y.max(0);
  const facing = dir.dot(sun).max(0);
  let sky = mix(haze(dir), mix(color('#8a6390'), color('#e8a070'), warmth(dir)), smoothstep(0, 0.09, up));
  sky = mix(sky, color('#4d4f8e'), smoothstep(0.07, 0.32, up));
  sky = mix(sky, color('#161c45'), smoothstep(0.28, 0.85, up));
  sky = sky.add(color('#ff8a3a').mul(facing.pow(24).mul(0.55))).add(color('#ffd090').mul(facing.pow(350).mul(0.8)));

  const flat = dir.xz.div(up.add(0.09));
  const cloud = mx_fractal_noise_float(vec3(flat.mul(vec2(0.55, 1.5)).add(vec2(cloudDrift, 0)), float(0.3)), 5).add(0.1);
  const cover = smoothstep(0.08, 0.6, cloud).mul(smoothstep(0.015, 0.09, up)).mul(smoothstep(0.75, 0.3, up));
  const lit = mix(color('#3d2c55'), color('#ff9a62'), warmth(dir).mul(smoothstep(0.55, 0.05, up)).add(facing.pow(12)).min(1));
  sky = mix(sky, lit, cover.mul(0.85));

  return mix(sky, color('#fff0c8').mul(3.2), smoothstep(0.99955, 0.9998, facing));
}

export const hazeFog = () => fog(haze(positionWorld.sub(cameraPosition).normalize()), rangeFogFactor(50, 650).mul(0.96));
