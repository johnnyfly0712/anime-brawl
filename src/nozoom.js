// 防止手機瀏覽器縮放（iOS Safari 會忽略 user-scalable=no，所以要用程式擋）
export function setupNoZoom() {
  const stop = e => e.preventDefault();
  for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, stop, { passive: false });
  // 雙指捏合
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
  // 快速連點兩下：擋掉預設的「點兩下放大」，按鈕的 click 照樣補發
  let last = 0;
  document.addEventListener('touchend', e => {
    const now = e.timeStamp, t = e.target;
    if (now - last < 350 && !t.closest?.('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      t.closest?.('button, a, label, summary, [onclick]')?.click();
    }
    last = now;
  }, { passive: false });
}
