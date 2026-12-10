// 手機觸控操作：左手搖桿（畫面左半邊任意處按下），右手四顆按鍵
import { setTouchMove, touchPress } from './input.js';

export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function setupTouch(isPlaying) {
  if (!isTouch) return;
  document.body.classList.add('touch');
  const ui = document.createElement('div');
  ui.id = 'touch';
  ui.innerHTML = `
    <div id="stick-zone"><div id="stick"><div id="knob"></div></div></div>
    <div id="btns">
      <button data-a="light" class="b-light">攻</button>
      <button data-a="heavy" class="b-heavy">重</button>
      <button data-a="jump" class="b-jump">跳</button>
      <button data-a="dash" class="b-dash">衝</button>
    </div>`;
  document.body.appendChild(ui);
  const zone = ui.querySelector('#stick-zone'), stick = ui.querySelector('#stick'), knob = ui.querySelector('#knob');
  const R = 55;
  let sid = null, cx = 0, cy = 0;
  const home = () => { stick.style.left = ''; stick.style.top = ''; stick.classList.remove('on'); };
  zone.addEventListener('touchstart', e => {
    if (sid !== null) return;
    const t = e.changedTouches[0]; sid = t.identifier;
    const r = zone.getBoundingClientRect();
    cx = t.clientX; cy = t.clientY;
    stick.style.left = (cx - r.left) + 'px'; stick.style.top = (cy - r.top) + 'px'; stick.classList.add('on');
    e.preventDefault();
  }, { passive: false });
  zone.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) if (t.identifier === sid) {
      let dx = t.clientX - cx, dy = t.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = d < 10 ? 0 : 1;
      setTouchMove(dx / R * dead, dy / R * dead);
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) if (t.identifier === sid) {
      sid = null; knob.style.transform = ''; setTouchMove(0, 0); home();
    }
  };
  zone.addEventListener('touchend', end); zone.addEventListener('touchcancel', end);
  for (const b of ui.querySelectorAll('button')) {
    b.addEventListener('touchstart', e => { e.preventDefault(); b.classList.add('down'); touchPress(b.dataset.a); }, { passive: false });
    b.addEventListener('touchend', () => b.classList.remove('down'));
    b.addEventListener('touchcancel', () => b.classList.remove('down'));
  }
  // 只在遊戲進行中顯示
  const tick = () => { ui.hidden = !isPlaying(); requestAnimationFrame(tick); };
  tick();
  // 防止 iOS 雙擊縮放與拖動頁面
  document.addEventListener('touchmove', e => { if (e.target.closest?.('#touch')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  let lastTap = 0;
  document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTap < 300 && e.target.closest?.('#game, #touch')) e.preventDefault(); lastTap = n; }, { passive: false });
}
