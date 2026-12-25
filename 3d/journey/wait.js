// 從旅程頁進關（網址有 from=journey）時的等待畫面：關卡照常在後面載入，前面讓他猜「真的假的？」。載入好了不打斷他，按「好了！ Ready」才開打；沒猜也能直接進。
// 由 core/boot.js 用一行 import() 載進來。只多抓 facts.js、facts.json、facts.css（約 20 KB），不碰關卡的程式；沒有題目可以猜（全猜對了）、或讀不到，就什麼都不做，照原本的載入畫面。
// 先停住用 boot.js 的 B.hold()：h.loaded＝只差開打；h.go()＝他按了，引擎自己收載入畫面、開打。叫了 hold 以後不管出什麼錯都要 h.go()，不然會卡在載入畫面。
const B = globalThis.__bzBoot, n = { 'a-slash': 1, 'b-survive': 2, 'c-build': 3 }[B?.lv], W = globalThis.__bzWaitCard = { state: 'load' };
if (n) {
  let el = null, h = null, zh = null, k = 0, off = null; const $ = q => el.querySelector(q), show0 = B.show;
  const draw = () => { if (el) { $('s').style.transform = `scaleX(${Math.max(.02, k)})`; $('em').textContent = Math.round(k * 100) + '%'; } };
  const keys = e => { e.stopImmediatePropagation(); if (W.state === 'ready' && (e.code === 'Enter' || e.code === 'Space') && !e.target.closest?.('button')) { e.preventDefault(); end('go'); } };      // 鍵盤先擋住，不然會傳到關卡
  const end = s => { W.state = s; W.card = null; B.show = show0; off?.(); removeEventListener('keydown', keys, true); if (el) zh?.closeGloss(); const e = el; el = null; if (e) { e.classList.add('off'); setTimeout(() => e.remove(), 260); } h?.go(); };
  B.show = x => { show0(x); k = Math.min(1, Math.max(k, x || 0)); draw(); };
  (async () => {
    const [F, z] = await Promise.all([import('./facts.js'), import('../core/zh.js')]); zh = z; const [list] = await Promise.all([F.load(), zh.load()]); let q = F.queue(list, n); if (!q.length) return end('none');
    const nz = zh.nozh() || new URLSearchParams(location.search).get('nozh') === '1', two = (c, e) => (nz ? '' : `<b lang="zh-Hant">${zh.show(c)}</b>`) + `<small>${e}</small>`, d = document.createElement('div'); d.className = 'fw';
    d.innerHTML = `<div class="fw-card"></div><button class="fw-go" disabled><i><s></s></i><span class="a">${two('載入中', 'Loading')}<em></em></span><span class="b">${two('好了！', 'READY')}</span></button>`; d.style.setProperty('--pic', `url("${new URL(`../home/${'abc'[n - 1]}.jpg`, import.meta.url)}")`);
    const card = W.card = new F.FactCard(d.firstChild, { more: f => q.some(x => x.id !== f.id && F.mark(x.id) !== 1), next: f => { q = [...q.filter(x => x.id !== f.id && F.mark(x.id) !== 1), f]; card.show(q[0]); } }); card.show(q[0]);
    h = B.hold?.(); if (!h) return end('late');          // 太晚了：關卡已經進場、或已經說載不動了，不要蓋住它
    el = d; for (const t of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'wheel', 'contextmenu']) d.addEventListener(t, e => e.stopPropagation(), { passive: true });
    document.body.append(d); $('.fw-go').addEventListener('click', () => { if (W.state === 'ready') end('go'); }); addEventListener('keydown', keys, true); draw(); W.state = 'show'; off = B.onStop(() => end('stop'));          // 載不動、裝置太舊、關卡開不起來：收掉卡片，讓他看得到說明
    await h.loaded; if (!el) return; W.state = 'ready'; k = 1; draw(); el.classList.add('ready'); $('.fw-go').disabled = false;
  })().catch(e => { console.warn('[wait]', e?.message); end('error'); });
}
