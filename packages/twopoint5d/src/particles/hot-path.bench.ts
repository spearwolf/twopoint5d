import {PerspectiveCamera, Texture} from 'three/webgpu';
import {test} from 'vitest';

import {ParticleEmitter} from './ParticleEmitter.js';

const options = {time: 500, warmupTime: 200};

// a constant step, exact in binary
const DT = 1 / 64;

const front = new PerspectiveCamera();
front.position.set(0, 0, 100);
front.updateMatrixWorld();

// on the other side of the particles, looking back at them: their order turns around
const back = new PerspectiveCamera();
back.position.set(0, 0, -100);
back.lookAt(0, 0, 0);
back.updateMatrixWorld();

const emitter = (): ParticleEmitter => {
  const e = new ParticleEmitter(
    {burst: {count: 5000, seconds: 1}, life: 100, size: 1, velocity: [0, 0, 1], spread: [1, 1, 1]},
    {texture: new Texture(), capacity: 5000, seed: 1},
  );
  e.fire();
  // the whole burst is born and alive
  e.step(1, front);
  return e;
};

test('a step of 5000 particles with a camera', async ({bench}) => {
  const kept = emitter();
  await bench('the camera keeps its side', () => {
    kept.step(DT, front);
  }).run(options);

  const turned = emitter();
  let side = 0;
  await bench('the camera turns around every step', () => {
    side ^= 1;
    turned.step(DT, side === 1 ? back : front);
  }).run(options);
});
