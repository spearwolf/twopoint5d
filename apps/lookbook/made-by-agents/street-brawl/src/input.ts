// Keyboard and touch. The library has no game input (its PanControl2D pans a view), so this is our own.

export type Key = 'left' | 'right' | 'jump' | 'punch' | 'kick';

const CODES: Record<string, Key> = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
  KeyJ: 'punch', KeyX: 'punch',
  KeyK: 'kick', KeyC: 'kick',
};

const keyboard = new Set<string>();
const pointers = new Map<number, Key | undefined>();
const pressed = new Set<Key>(); // pressed since the last tick, so a short tap is not lost

export const held = (key: Key) =>
  [...keyboard].some((code) => CODES[code] === key) || [...pointers.values()].includes(key);

export const wasPressed = (key: Key) => pressed.has(key);
export const clearPressed = () => pressed.clear();

addEventListener('keydown', (e) => {
  const key = CODES[e.code];
  if (!key || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  if (!e.repeat) pressed.add(key);
  keyboard.add(e.code);
});
addEventListener('keyup', (e) => keyboard.delete(e.code));

const touch = document.getElementById('touch')!;
const buttons = [...touch.querySelectorAll<HTMLButtonElement>('button')];
const paint = () => buttons.forEach((b) => b.classList.toggle('down', held(b.dataset.key as Key)));

// the button under the finger, so a thumb can slide from ◀ to ▶
function track(e: PointerEvent) {
  const key = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset.key as Key | undefined;
  if (key && pointers.get(e.pointerId) !== key) pressed.add(key);
  pointers.set(e.pointerId, key);
  paint();
}
function release(e: PointerEvent) {
  pointers.delete(e.pointerId);
  paint();
}
touch.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  (e.target as Element).releasePointerCapture(e.pointerId);
  track(e);
});
addEventListener('pointermove', (e) => pointers.has(e.pointerId) && track(e));
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
addEventListener('blur', () => {
  keyboard.clear();
  pointers.clear();
  paint();
});
addEventListener('contextmenu', (e) => e.preventDefault());

// inside an iframe the keys only arrive once the frame has the focus
addEventListener('pointerdown', () => window.focus());

if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('pointerdown', (e) => e.pointerType === 'touch' && document.body.classList.add('touch'));
