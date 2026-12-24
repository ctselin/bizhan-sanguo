// 介面按鈕的點擊。兩根拇指還按著搖桿時，瀏覽器不會送 click（多指不算點一下），所以手指放開就算；滑鼠、鍵盤照樣走 click。
let last = -1e9, round = 0;
/** 暫停時呼叫：按到一半的都不算，之後放開也不會選到 */
export const cancelTaps = () => { round++; };
export function onTap(el, fn) {
  let id = null, r0 = 0; el.addEventListener('pointerdown', e => { if (id === null) { r0 = round; if (e.pointerType !== 'mouse') id = e.pointerId; } }); el.addEventListener('pointercancel', e => { if (e.pointerId === id) id = null; });
  el.addEventListener('pointerup', e => { if (e.pointerId !== id) return; id = null; if (r0 !== round) { last = performance.now(); return; } const r = el.getBoundingClientRect(); if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return; last = performance.now(); fn(e); });
  el.addEventListener('click', e => { if (e.isTrusted && (performance.now() - last < 600 || e.detail && r0 !== round)) return; fn(e); });          // 同一下的 click 晚一點才到，不要算兩次（畫面可能已經換成別的按鈕）
}
/** 選單收掉以後，手指底下會露出搖桿：剛才點的那一小塊先擋一下，連點的第二下才不會變成射箭 */
export function shield(e, root, ms = 400) {
  if (!e?.clientX && !e?.clientY) return; const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${e.clientX - 44}px;top:${e.clientY - 44}px;width:88px;height:88px;z-index:60;touch-action:none`; root.append(d); setTimeout(() => d.remove(), ms);
}
