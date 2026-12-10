// 鍵盤輸入，輸出給 sim.step 的格式（按鍵為「剛按下」）
const down = new Set();
const pressed = new Set();
const MAP = {
  jump: ['Space', 'T_jump'], light: ['KeyJ', 'T_light'], heavy: ['KeyK', 'T_heavy'], dash: ['KeyL', 'ShiftLeft', 'ShiftRight', 'T_dash'],
};
// 觸控搖桿
const touchMove = { x: 0, z: 0 };
export function setTouchMove(x, z) { touchMove.x = x; touchMove.z = z; hook?.(); }
export function touchPress(action) { pressed.add('T_' + action); hook?.(); }
let hook = null;
export function onInputChange(fn) { hook = fn; }
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (!down.has(e.code)) pressed.add(e.code);
  down.add(e.code);
  hook?.();
});
addEventListener('keyup', e => { down.delete(e.code); hook?.(); });
addEventListener('blur', () => { down.clear(); touchMove.x = touchMove.z = 0; hook?.(); });

export function wasPressed(code) { return pressed.has(code); }

export function readInput() {
  const k = c => down.has(c);
  const out = {
    mx: (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0) + touchMove.x,
    mz: (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0) + touchMove.z,
  };
  out.mx = Math.round(Math.max(-1, Math.min(1, out.mx)) * 100) / 100;
  out.mz = Math.round(Math.max(-1, Math.min(1, out.mz)) * 100) / 100;
  for (const [act, codes] of Object.entries(MAP)) out[act] = codes.some(c => pressed.has(c));
  return out;
}

export function endFrame() { pressed.clear(); }
