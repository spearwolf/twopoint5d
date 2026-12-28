// keys, mouse drag, a touch stick: the library has no control for a third-person walker
export function input(canvas) {
  const keys = new Set();
  const state = {forward: 0, turn: 0, run: false, lookX: 0, lookY: 0};
  const stick = document.getElementById('stick');
  const touch = {move: null, look: null, x: 0, y: 0};

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code.startsWith('Arrow')) e.preventDefault();
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && e.clientX < innerWidth / 2 && !touch.move) {
      touch.move = {id: e.pointerId, x: e.clientX, y: e.clientY};
      Object.assign(stick.style, {display: 'block', left: `${e.clientX}px`, top: `${e.clientY}px`});
    } else if (!touch.look) {
      touch.look = {id: e.pointerId, x: e.clientX, y: e.clientY};
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touch.move?.id === e.pointerId) {
      let [dx, dy] = [(e.clientX - touch.move.x) / 50, (e.clientY - touch.move.y) / 50];
      const length = Math.max(1, Math.hypot(dx, dy));
      [touch.x, touch.y] = [dx / length, dy / length];
      stick.firstElementChild.style.transform = `translate(${touch.x * 40}px, ${touch.y * 40}px)`;
    } else if (touch.look?.id === e.pointerId) {
      state.lookX += e.clientX - touch.look.x;
      state.lookY += e.clientY - touch.look.y;
      [touch.look.x, touch.look.y] = [e.clientX, e.clientY];
    }
  });
  const release = (e) => {
    if (touch.move?.id === e.pointerId) {
      touch.move = null;
      touch.x = touch.y = 0;
      stick.style.display = 'none';
      stick.firstElementChild.style.transform = '';
    }
    if (touch.look?.id === e.pointerId) touch.look = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  if (matchMedia('(pointer: coarse)').matches) document.getElementById('hint').textContent = 'left thumb walks · drag on the right to look';

  const axis = (plus, minus) => Number(plus.some((k) => keys.has(k))) - Number(minus.some((k) => keys.has(k)));
  return () => {
    const push = Math.hypot(touch.x, touch.y);
    state.forward = axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) || (Math.abs(touch.y) > 0.15 ? -touch.y : 0);
    state.turn = axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) || (Math.abs(touch.x) > 0.2 ? -touch.x : 0);
    state.run = keys.has('ShiftLeft') || keys.has('ShiftRight') || push > 0.97;
    return state;
  };
}
