// the one height function of the world; fixed numbers only, so every start leads into the same land
export const LEVEL = -5;

const hash = (x, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const fade = (t) => t * t * (3 - 2 * t);
const noise = (x, z) => {
  const [ix, iz] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [fade(x - ix), fade(z - iz)];
  const a = hash(ix, iz) + (hash(ix + 1, iz) - hash(ix, iz)) * fx;
  const b = hash(ix, iz + 1) + (hash(ix + 1, iz + 1) - hash(ix, iz + 1)) * fx;
  return (a + (b - a) * fz) * 2 - 1;
};
const bump = (x, z, cx, cz, r) => fade(Math.max(0, 1 - Math.hypot(x - cx, z - cz) / r));

export function heightAt(x, z) {
  let h = 11 * noise(x / 130, z / 130) + 4.5 * noise(x / 47 + 9, z / 47) + 0.9 * noise(x / 15, z / 15 + 4);
  // a rise to start on, and the home lake ahead of it, towards the sun
  h += (2 - h) * bump(x, z, 0, 10, 90);
  h += (-11 - h) * Math.min(1, 1.7 * bump(x, z, -30, -115, 120));
  return h;
}
