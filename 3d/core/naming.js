// 三關共用的取名開場介面。只畫浮在 3D 上面的字和按鈕，不畫背景、不依賴 three.js、不連外部字型。
//   import { runNaming } from '../core/naming.js';
//   const p = await runNaming({ mount, onBeat, speaker });   // p = { en,name,heard,retort,why,flag,cry,src,… }，已經存檔
//
// mount      放介面的元素（預設 document.body）
// onBeat     (beat, info) => {}　beat 依序：'ask' 擋路問名字、'mishear' 聽錯（每聽錯一次叫一次，info.who/han/i/last）、
//            'retort' 張飛第一次開口、'name' 名字定了（info = 完整結果，旗子上的字是 info.flag）、'done' 介面收掉
//            另有 info 可用的小拍子：'think' 摸鬍子（1.4 秒）、'pick' 三個名字出現
// speaker    (who, { zh, en, ms }) => {}　每說一句叫一次，who 是 'guan'｜'zhang'｜'hero'｜''，給嘴巴、手勢、鏡頭用
// skippable  有沒有「跳過 Skip」。還沒說名字就跳過＝秦默；說過了再跳過＝用第一個（或已選的）名字
// again      改名：不管取過沒有都問一次，跳過就保留原來的名字
// banner     要不要畫介面自己的軍旗（關卡有 3D 旗子就給 false）　voice 要不要念出中文（手機有中文語音才會響）
// 點畫面任何地方＝這一句快轉。取過名字的人直接回傳，不會再問。
// 位置約定：橫式的大字在右半邊、直式在上半部，人物請放另一邊；台詞在最下面。
import * as N from './name.js';
import * as ZH from './zh.js';

const WHO = [null, ['guan', '關羽', 'Guan Yu'], ['zhang', '張飛', 'Zhang Fei'], ['hero', '你', 'You']], CUT = Symbol('cut');
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null && k !== '')); return e; };
const han = c => /\p{Script=Han}/u.test(c);
let live = null;
const oops = e => setTimeout(() => { throw e; });                                   // 關卡的回呼出錯：照樣報錯，但不能卡住取名（這裡不寫 console，名字不留紀錄）

/** 一句話 → 每個字上面有拼音（或注音）。標點黏在前一個字後面，上引號黏在下一個字前面。big：拼音和注音都標 */
function spell(text, big = false) {
  const S = ZH.settings(), box = el('span', 'bznm-z'), none = S.nozh || S.reading === 'none', py = !none && (big || S.reading !== 'zhuyin'), zy = !none && (big || S.reading !== 'pinyin'); let last = null, pre = '';
  for (const x of N.read(text)) {
    if ('「『（《'.includes(x.c)) { pre += x.c; continue; }
    if (x.c === '▒') { last = el('span', 'bznm-c', el('i', 'bznm-ink')); box.append(last); continue; }
    if (!han(x.c)) { if (last) last.append(el('span', 'bznm-p', x.c)); else box.append(el('span', 'bznm-p', x.c)); continue; }
    last = el('span', 'bznm-c', pre ? el('span', 'bznm-p', pre) : null, el('span', 'bznm-u', py ? el('small', 'bznm-py', x.py) : null, el('b', '', ZH.show(x.c))), zy ? zhu(x.zy) : null); pre = ''; box.append(last);
  }
  return box;
}
function zhu(z) {                                                                   // 注音直排，聲調在右邊，輕聲的點在上面
  const t = z.match(/[ˊˇˋ]/)?.[0] || '', dot = z[0] === '˙', s = z.replace(/[ˊˇˋ˙]/g, ''); return el('small', 'bznm-zy', el('span', '', ...(dot ? [el('i', '', '˙')] : []), ...[...s].map(c => el('i', '', c === 'ㄧ' ? '一' : c))), t ? el('em', '', t) : null);
}

export async function runNaming({ mount = document.body, speaker, onBeat, skippable = true, again = false, banner = true, voice = true } = {}) {
  const beat = (b, info = {}) => { try { onBeat?.(b, info); } catch (e) { oops(e); } };
  if (live) return live;                                                            // 不小心叫了兩次：給同一個
  try { await N.load(); } catch { }                                                 // 資料載不到也不能卡住遊戲
  if (!ZH.data()) await ZH.load().catch(() => { });
  const old = N.named() ? (N.data() ? N.loadPlayer() : N.saved()) || N.fallback() : null; if (old && !again) { N.tell(old); return old; }
  await globalThis.__bzBoot?.gate?.open;                                             // 載入畫面上還有「真的假的？」：等他按「好了」，關羽才開口
  if (!N.data()) { const f = old || N.fallback(); beat('name', f); beat('done', f); return f; }      // 字庫讀不到：取過的名字照用；沒取過的這次先叫秦默。都不存檔，下次再問
  return live = play().finally(() => { live = null; });

  async function play() {
    css(); const F = N.data().sp.flow, K = N.data().sp.kinds;
    const big = el('div', 'bznm-big'), say = el('div', 'bznm-say'), skip = el('button', 'bznm-b bznm-skip', el('b', '', ZH.show('跳過')), ' Skip'), root = el('div', 'bznm', big, say); say.setAttribute('aria-live', 'polite'); skip.type = 'button';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Your name'); if (skippable) root.append(skip); mount.append(root);
    let dead = false, poke = false, busy = false, wake = null, res = null, spoke = false, tries = 0, rude = 0;
    const cut = () => { if (!skippable) return; dead = true; wake?.(); };
    // 時間：用畫面的格數算，切到別的分頁會停住
    const wait = (ms, tap = true) => new Promise((ok, no) => { let left = ms, t0 = performance.now(); poke = false; const f = t => { if (dead) return no(CUT); left -= Math.min(100, Math.max(0, t - t0)); t0 = t; if (left <= 0 || (tap && poke)) return ok(); requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const ask = make => new Promise((ok, no) => { busy = true; wake = () => no(CUT); make(ok); }).finally(() => { busy = false; wake = null; });
    const line = (who, zh, en, min = 1300) => {
      const ms = Math.max(min, Math.min(2500, 750 + en.length * 27)), w = WHO[who]; if (who === 2 && !spoke) { spoke = true; beat('retort', { who: 'zhang', zh, en }); }
      try { speaker?.call?.(null, w?.[0] || '', { zh, en, ms }); } catch (e) { oops(e); }
      say.className = 'bznm-say on w' + who; say.replaceChildren(...[w && who < 3 ? el('div', 'bznm-who', el('b', '', ZH.show(w[1])), el('span', '', w[2])) : null, el('div', 'bznm-l', zh ? spell(zh) : null, en ? el('p', '', en) : null)].filter(Boolean)); return wait(ms);
    };
    const f = (s, r) => s.replaceAll('{name}', r.name), fe = (s, r) => s.replaceAll('{name}', N.nameCard([...r.name].slice(1).join('')).roman), word = s => voice && ZH.speak?.(s);

    // 大小：鍵盤彈出來時只用看得到的那一塊，輸入框才不會被蓋住；平板整個放大 1.4 倍
    const fit = () => { const v = root.contains(document.activeElement) && document.activeElement.matches('input') ? window.visualViewport : null /* 正在打字才看鍵盤：iOS 26 收了鍵盤，offsetTop 有時不歸零 */, b = mount === document.body ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : mount.getBoundingClientRect(), t = Math.max(b.top, v?.offsetTop || 0), d = Math.min(b.bottom, v ? v.offsetTop + v.height : innerHeight), k = Math.min(b.right - b.left, b.bottom - b.top) >= 600 ? 1.4 : 1, h = Math.max(96, d - t) / k, w = (b.right - b.left) / k; Object.assign(root.style, { zoom: k, left: b.left / k + 'px', top: t / k + 'px', width: w + 'px', height: h + 'px' }); root.classList.toggle('tall', h > w); root.classList.toggle('small', h <= 360 && w >= h); root.classList.toggle('low', h < 270); root.classList.toggle('thin', w < 480); };
    const keys = e => { if (e.target?.matches?.('.bznm input')) { if (e.key === 'Escape') { e.stopPropagation(); cut(); } return; } e.stopPropagation(); if (e.type !== 'keydown' || e.repeat) return; if (e.key === 'Escape') cut(); else if ((e.key === ' ' || e.key === 'Enter') && !e.target?.matches?.('.bznm button')) { e.preventDefault(); poke = true; } };
    const up = () => setTimeout(() => { if (scrollX || scrollY) scrollTo(0, 0); if (!dead) fit(); }, 300);      // iPhone 收鍵盤後，頁面有時停在被推上去的位置
    const V = window.visualViewport, stop = e => e.stopPropagation(); addEventListener('resize', fit); V?.addEventListener('resize', fit); V?.addEventListener('scroll', fit); addEventListener('keydown', keys, true); addEventListener('keyup', keys, true);
    for (const t of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointermove', 'touchstart', 'touchmove']) root.addEventListener(t, stop, { passive: true });
    root.addEventListener('click', e => { if (!busy && !e.target.closest('button,input')) poke = true; }); skip.onclick = cut; fit();

    const form = () => ask(ok => {
      const i = el('input'), go = el('button', 'bznm-b bznm-go', el('b', '', ZH.show('說')), ' Say it'), no = el('button', 'bznm-b', el('b', '', ZH.show('跳過')), ' Skip'), fm = el('form', 'bznm-form', el('label', '', 'Your name?'), el('small', '', 'First name or nickname'), i, go); if (skippable) fm.append(no);
      Object.assign(i, { type: 'text', maxLength: 40, id: 'bznm-in', enterKeyHint: 'go', autocomplete: 'off', spellcheck: false }); i.setAttribute('autocapitalize', 'words'); i.setAttribute('autocorrect', 'off'); i.setAttribute('data-1p-ignore', ''); fm.firstChild.htmlFor = 'bznm-in'; go.type = 'submit'; no.type = 'button'; no.onclick = cut;
      i.onfocus = fit; i.onblur = up; fm.onsubmit = e => { e.preventDefault(); const v = i.value; i.blur(); root.classList.remove('asking'); fm.remove(); ok(v); }; root.append(fm); root.classList.add('asking'); if (matchMedia('(pointer:fine)').matches) i.focus();
    });
    const showWord = (h, i) => { const n = [...h.han].length, w = el('div', 'bznm-w' + (h.last ? ' last' : ''), spell(h.han, true), h.en ? el('p', '', /^["']/.test(h.en) || h.last ? h.en : `"${h.en}"`) : null); w.style.setProperty('--n', n); w.querySelectorAll('.bznm-c').forEach((c, k) => { c.style.animationDelay = k * 110 + 'ms'; c.style.setProperty('--tilt', (k * 37 + i * 53) % 11 - 5 + 'deg'); }); big.replaceChildren(w); };
    const cards = r => ask(ok => {
      const box = el('div', 'bznm-cards'); let left = 8000, t0 = performance.now(), done = false; const take = i => { if (done) return; done = true; [...box.children].forEach((c, k) => c.classList.add(k === i ? 'yes' : 'no')); ok(i); };
      r.names.forEach((n, i) => { const like = n.like.filter(x => x.part && !N.rudeEn(x.part)).slice(0, 2), b = el('button', 'bznm-card', el('div', 'bznm-v', spell(n.name, true)), el('div', 'bznm-t', el('strong', '', N.tidy(n.pinyin)), el('span', '', n.whyEn), like.length ? el('em', '', ...like.map(x => el('span', '', x.part + ' → ' + ZH.show(x.han)))) : null)); b.type = 'button'; b.style.animationDelay = i * 130 + 'ms'; b.onclick = () => take(i); box.append(b); });
      box.firstChild.classList.add('first'); big.replaceChildren(box); root.classList.add('pick');
      const tick = t => { if (done || dead) return; left -= Math.min(100, Math.max(0, t - t0)); t0 = t; box.style.setProperty('--k', Math.max(0, left / 8000)); if (left <= 0) take(0); else requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    const crown = async r => {                                                      // 毛筆寫出名字、甩旗
      const w = el('div', 'bznm-name', spell(r.name, true)); w.querySelectorAll('.bznm-c').forEach((c, k) => { c.style.animationDelay = k * 300 + 'ms'; });
      const fl = banner ? el('div', 'bznm-flag', el('div', '', el('b', '', ZH.show(r.flag)), el('span', '', ZH.show(r.name)))) : null;
      big.replaceChildren(...[el('div', 'bznm-crown', w, el('p', '', spell(r.why)), el('p', 'e', r.whyEn)), fl].filter(Boolean)); res = r; N.savePlayer(r); beat('name', r); word(r.name); root.classList.add('named');
    };

    try {
      beat('ask', { again }); if (again && old) await line(1, ...F.again); else { await line(1, ...F.hush, 1500); await line(1, ...F.who, 900); }
      let r;
      for (; ;) {
        const v = await form(); r = N.resolve(v);
        if (r.kind === 'rude') rude++; if (r.retry && (++tries >= 6 || rude >= 3)) { await line(1, ...K.rude3.line); break; }
        if (!r.retry) break; big.replaceChildren(); await line(r.line.who, r.line.zh, r.line.en);
      }
      if (r.kind === 'danger') {                                                    // 真的有事：不開玩笑，等他自己按
        say.className = 'bznm-say'; await ask(ok => { const b = el('button', 'bznm-b bznm-go', 'OK'), c = el('div', 'bznm-calm', el('p', '', r.line.en), el('p', 'z', spell(r.line.zh)), b); b.type = 'button'; b.onclick = ok; big.replaceChildren(c); }); big.replaceChildren();
      } else if (r.src === 'default') {
        if (r.kind !== 'rude' && r.line) await line(r.line.who, r.line.zh, r.line.en, r.calm ? 3600 : 1800);
        if (r.kind === 'self') { await line(3, '', r.en + '.', 800); beat('mishear', { who: 'guan', han: r.heard, i: 0, last: true }); showWord({ han: r.heard, en: r.heardEn }, 0); await line(1, `……${r.heard}？`, `...${r.heardEn}?`); await line(2, r.retort, r.retortEn); }
      } else {
        res = r; if (r.en !== N.fallback().en) await line(3, '', r.en + '.', 700); beat('think', {}); say.className = 'bznm-say on w1'; say.replaceChildren(el('div', 'bznm-who', el('b', '', ZH.show('關羽')), el('span', '', 'Guan Yu')), el('div', 'bznm-dots', el('i'), el('i'), el('i'))); await wait(1400);
        if (r.line) await line(r.line.who, r.line.zh, r.line.en); if (r.notes[0]) await line(r.notes[0].who, r.notes[0].zh, r.notes[0].en);
        for (const [i, h] of r.hears.entries()) {
          beat('mishear', { who: WHO[h.who][0], han: h.han, i, last: h.last }); showWord(h, i); word(h.han); await line(h.who, h.line, h.lineEn, 1700); if (h.zhang) await line(2, h.zhang, h.zhangEn);
        }
        big.replaceChildren(); await line(1, ...F.surname, 1500); beat('pick', { names: r.names.map(n => n.name) }); line(1, ...F.pick).catch(() => { }); r = res = N.choose(r, await cards(r)); await wait(450, false); root.classList.remove('pick');
      }
      await crown(r); if (r.calm || r.kind === 'danger') { await line(1, f(F.today[0], r), fe(F.today[1], r), 2600); } else { await line(1, f(F.today[0], r), fe(F.today[1], r), 2700); await line(1, f(F.follow[0], r), fe(F.follow[1], r), 1200); }
    } catch (e) {
      if (e !== CUT) oops(e);                                              // 出錯也要讓遊戲繼續
      if (!root.classList.contains('named')) { res = res || (again && old) || N.fallback(); N.savePlayer(res); beat('name', res); }
    } finally {
      dead = true; if (scrollX || scrollY) scrollTo(0, 0); removeEventListener('resize', fit); V?.removeEventListener('resize', fit); V?.removeEventListener('scroll', fit); removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true);
      root.classList.add('bye'); setTimeout(() => root.remove(), 320); beat('done', res);
    }
    return res;
  }
}

function css() {
  if (document.getElementById('bznm-css')) return; const s = document.createElement('style'); s.id = 'bznm-css';
  s.textContent = `
.bznm{position:fixed;z-index:60;box-sizing:border-box;overflow:hidden;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;color:#fbf4e2;transition:opacity .3s;
 --l:max(16px,env(safe-area-inset-left));--r:max(16px,env(safe-area-inset-right));--t:max(12px,env(safe-area-inset-top));--b:max(12px,env(safe-area-inset-bottom));
 --han:"Noto Serif TC","Source Han Serif TC","Songti TC","PMingLiU","MingLiU","Songti SC","SimSun",serif;--ui:system-ui,-apple-system,"Segoe UI",Roboto,"PingFang TC","Microsoft JhengHei",sans-serif;font:500 16px/1.35 var(--ui)}
.bznm *{box-sizing:border-box}.bznm.bye{opacity:0;pointer-events:none}.bznm p{margin:0}.bznm b{font-family:var(--han);font-weight:900}.bznm i,.bznm em{font-style:normal}
.bznm-z{white-space:normal}.bznm-c{display:inline-flex;align-items:flex-end;white-space:nowrap;vertical-align:bottom}.bznm-u{display:inline-flex;flex-direction:column;align-items:center}.bznm-py{font:500 11px/1.1 var(--ui);padding:0 2px;opacity:.88}.bznm-p{font-family:var(--han);font-weight:900}
.bznm-zy{display:inline-flex;align-items:center;font:500 .34em/1 var(--ui);margin-left:.15em;align-self:center;opacity:.9}.bznm-zy span{display:flex;flex-direction:column;align-items:center}.bznm-zy i{display:block;height:1.02em}.bznm-zy em{width:.6em;margin-left:.05em}
.bznm-ink{display:inline-block;width:.86em;height:.8em;margin:0 .06em .1em;background:#15110e;border-radius:47% 53% 60% 40%/55% 42% 58% 45%;box-shadow:0 0 .1em .05em #f7efd955}.bznm-c:nth-child(2n) .bznm-ink{border-radius:58% 42% 45% 55%/44% 60% 40% 56%;transform:rotate(17deg)}
.bznm-b{min-width:56px;min-height:56px;padding:0 18px;font:700 17px/1 var(--ui);color:#fbf4e2;background:#17100cd9;border:2px solid #e9c98a90;border-radius:6px 16px 7px 14px;cursor:pointer}.bznm-b b{font-size:20px;margin-right:2px}.bznm-b:active{transform:scale(.96)}.bznm-go{background:#b8402e;border-color:#ffd9a0}
.bznm :focus-visible{outline:3px solid #ffc83a;outline-offset:2px}
.bznm-skip{position:absolute;right:var(--r);top:var(--t);opacity:.82;z-index:3}.bznm.asking .bznm-skip{display:none}
.bznm-say{position:absolute;left:0;right:0;bottom:0;padding:34px var(--r) var(--b) var(--l);display:none;align-items:flex-end;justify-content:center;gap:14px;background:linear-gradient(#0000,#120c09c4 34%,#120c09e6)}.bznm-say.on{display:flex}
.bznm-l{flex:0 1 640px;min-width:0;font-size:24px;line-height:1.28;text-shadow:0 2px 4px #000}.bznm-l b,.bznm-l .bznm-p{font-size:24px}.bznm-l p{font-size:16px;margin-top:3px;color:#ffe9b8}.bznm-say.w3 .bznm-l{text-align:center}.bznm-say.w3 .bznm-l p{font-size:26px;font-weight:700;color:#fff}.bznm-l .bznm-zy{font-size:9px}
.bznm-who{flex:none;display:flex;flex-direction:column;align-items:center;min-width:64px;padding:6px 8px 5px;border-radius:4px 10px 5px 9px;background:#22613d;font-size:12px;line-height:1.2;white-space:nowrap}.bznm-who b{font-size:21px;letter-spacing:.05em}.w2 .bznm-who{background:#8d2a1e}
.bznm-dots{display:flex;gap:9px;padding:22px 0;flex:0 1 640px}.bznm-dots i{width:11px;height:11px;border-radius:50%;background:#ffe9b8;animation:bznm-dot .9s infinite}.bznm-dots i:nth-child(2){animation-delay:.18s}.bznm-dots i:nth-child(3){animation-delay:.36s}@keyframes bznm-dot{0%,60%,100%{opacity:.25;transform:none}30%{opacity:1;transform:translateY(-8px)}}
.bznm-big{position:absolute;inset:0;pointer-events:none}
.bznm-w{position:absolute;left:44%;right:var(--r);top:calc(var(--t) + 58px);text-align:center}.bznm-w .bznm-z,.bznm-name .bznm-z{display:inline-flex}.bznm-w b{font-size:min(84px,calc(44vw/(var(--n)*1.5)));line-height:1.06;-webkit-text-stroke:7px #17100c;paint-order:stroke fill;color:#fff6dc}.bznm-w .bznm-c{font-size:min(84px,calc(44vw/(var(--n)*1.5)));animation:bznm-pop .42s cubic-bezier(.2,1.6,.4,1) both}.bznm-w .bznm-py{font-size:20px;font-weight:700}.bznm-w .bznm-py,.bznm-w .bznm-zy,.bznm-w p,.bznm-crown p,.bznm-name .bznm-py,.bznm-name .bznm-zy{text-shadow:0 0 3px #17100c,0 0 3px #17100c,0 1px 5px #17100c,0 0 9px #17100c}.bznm-w .bznm-zy{font-size:.23em;font-weight:700}
.bznm-w p{margin-top:8px;font-size:22px;font-weight:700;color:#ffd35a}.bznm-w.last b{color:#ffd35a}.bznm-w.last p{font-size:18px;color:#fbf4e2}@keyframes bznm-pop{0%{opacity:0;transform:translateY(34px) scale(1.9) rotate(calc(var(--tilt)*3))}70%{opacity:1}100%{opacity:1;transform:rotate(var(--tilt))}}
.bznm-form{position:absolute;right:var(--r);top:calc(var(--t) + 26px);width:min(440px,54%);display:grid;grid-template-columns:1fr 1fr;gap:8px 10px;align-items:center;padding:12px 14px 14px;background:#17100ce6;border:2px solid #e9c98a90;border-radius:8px 20px 9px 18px;z-index:4}
.bznm-form label{font-size:20px;font-weight:700}.bznm-form small{text-align:right;font-size:14px;color:#ffe9b8}.bznm-form input{grid-column:1/-1;min-width:0;width:100%;height:56px;padding:0 14px;font:700 22px var(--ui);color:#1b120d;background:#fbf4e2;border:0;border-radius:5px 12px 6px 10px;user-select:text;-webkit-user-select:text}
.bznm.low .bznm-form{right:auto;left:50%;top:50%;transform:translate(-50%,-50%);width:min(660px,calc(100% - var(--l) - var(--r)));grid-template-columns:1fr auto auto}.bznm.low .bznm-form small{grid-column:2/-1}.bznm.low .bznm-form input{grid-column:1}.bznm.low.asking .bznm-say{display:none}
.bznm-cards{position:absolute;left:var(--l);right:var(--r);bottom:calc(var(--b) + 92px);height:min(240px,calc(100% - var(--t) - var(--b) - 154px));display:flex;justify-content:center;gap:12px;pointer-events:auto}
.bznm-card{position:relative;flex:1 1 0;max-width:262px;display:flex;align-items:center;gap:12px;padding:10px 12px;text-align:left;font:500 15px/1.28 var(--ui);color:#2a1408;background:linear-gradient(90deg,#d9bd80,#f0dcaa 9%,#ecd59c 60%,#dcc084);border:0;border-radius:3px;box-shadow:0 5px 16px #000a,inset 0 9px 0 -7px #8d2a1e,inset 0 -9px 0 -7px #8d2a1e;cursor:pointer;animation:bznm-up .38s cubic-bezier(.2,1.3,.4,1) both;overflow:hidden;transition:opacity .25s,transform .25s}@keyframes bznm-up{0%{opacity:0;transform:translateY(60px)}}
.bznm-card .bznm-z{display:flex;flex-direction:column;gap:1px}.bznm-card .bznm-c{font-size:38px;justify-content:flex-start}.bznm-card .bznm-u{align-items:center;min-width:46px}.bznm-card b{font-size:38px;line-height:1.02}.bznm-card .bznm-py{display:none}.bznm-card .bznm-zy{font-size:12px;font-weight:700;width:22px}
.bznm-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}.bznm-t strong{font-size:19px;line-height:1.1}.bznm-t em{font-size:14px;font-weight:700;color:#8d2a1e;display:flex;flex-wrap:wrap;gap:0 12px}.bznm-t em span{white-space:nowrap}.bznm-card.first:after{content:"";position:absolute;left:0;bottom:0;height:5px;width:100%;background:#b8402e;transform-origin:0 50%;transform:scaleX(var(--k,1))}.bznm-card.yes{transform:scale(1.06)}.bznm-card.no{opacity:0;transform:translateY(20px)}.bznm-card.yes:after{display:none}.bznm-card:active{filter:brightness(1.08)}
.bznm-crown{position:absolute;left:44%;right:calc(var(--r) + 134px);top:calc(var(--t) + 34px);text-align:center}.bznm-name b{font-size:min(84px,8.6vw);line-height:1.04;-webkit-text-stroke:8px #17100c;paint-order:stroke fill;color:#fff6dc}.bznm-name .bznm-c{font-size:min(84px,8.6vw);animation:bznm-ink .5s ease-out both}.bznm-name .bznm-py{font-size:20px;font-weight:700}.bznm-name .bznm-zy{font-size:.21em;font-weight:700}@keyframes bznm-ink{0%{clip-path:inset(-10% 100% -10% -20%);filter:blur(3px)}100%{clip-path:inset(-10% -20% -10% -20%);filter:none}}
.bznm-crown p{margin-top:8px;font-size:20px}.bznm-crown p b,.bznm-crown p .bznm-p{font-size:20px}.bznm-crown p.e{margin-top:3px;font-size:17px;color:#ffd35a;font-weight:700}
.bznm-flag{position:absolute;right:calc(var(--r) + 14px);top:calc(var(--t) + 6px);width:118px;height:216px;border-left:7px solid #5a3a22;filter:drop-shadow(0 6px 12px #000a);transform-origin:0 0;animation:bznm-fl .7s .55s cubic-bezier(.3,1.5,.5,1) both}.bznm-flag>div{height:176px;padding:12px 6px 20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;color:#fff1cf;background:linear-gradient(95deg,#7d1f16,#b8402e 30%,#a23324 62%,#c04a36);clip-path:polygon(0 0,100% 3%,97% 50%,100% 90%,66% 94%,50% 100%,34% 95%,0 97%);animation:bznm-sw 1.6s infinite alternate ease-in-out}.bznm-flag b{font-size:78px;line-height:1}.bznm-flag span{font:900 20px var(--han);letter-spacing:.12em}@keyframes bznm-fl{0%{opacity:0;transform:scaleX(0) skewY(-24deg)}}@keyframes bznm-sw{0%{transform:skewY(-2deg)}100%{transform:skewY(3deg)}}
.bznm.named .bznm-skip{display:none}
.bznm-calm{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,calc(100% - 32px));padding:20px 22px;text-align:center;background:#17100cf0;border-radius:12px;pointer-events:auto;font-size:18px}.bznm-calm p.z{margin:10px 0 16px;font-size:17px}.bznm-calm p.z b,.bznm-calm p.z .bznm-p{font-size:18px;font-weight:500}.bznm-calm .bznm-b{min-width:140px}
.bznm.tall .bznm-w{left:12px;right:12px;top:calc(var(--t) + 78px)}.bznm.tall .bznm-w b,.bznm.tall .bznm-w .bznm-c{font-size:min(92px,calc(94vw/(var(--n)*1.42)))}.bznm.tall .bznm-l{flex:1;font-size:23px}.bznm.tall .bznm-say{gap:10px;align-items:flex-start;padding-top:46px;min-height:176px}
.bznm.tall .bznm-form{left:12px;right:12px;width:auto}.bznm.tall .bznm-cards{height:auto;bottom:calc(var(--b) + 172px);gap:8px;left:10px;right:10px}
.bznm.tall .bznm-card{flex-direction:column;justify-content:flex-start;padding:14px 8px;gap:10px;font-size:14px}.bznm.tall .bznm-card .bznm-c,.bznm.tall .bznm-card b{font-size:44px}.bznm.tall .bznm-t{width:100%;text-align:center;align-items:center}.bznm.tall .bznm-t strong{font-size:17px}.bznm.tall .bznm-t em{font-size:14px;flex-direction:column;align-items:center}
.bznm.tall .bznm-crown{left:12px;right:12px;top:calc(var(--t) + 34px)}.bznm.tall .bznm-name b,.bznm.tall .bznm-name .bznm-c{font-size:min(92px,21vw)}.bznm.tall .bznm-flag{top:calc(var(--t) + 250px);right:24px;transform:scale(1.1)}
.bznm.low.thin .bznm-form{grid-template-columns:1fr 1fr}.bznm.low.thin .bznm-form input{grid-column:1/-1}.bznm.low.thin .bznm-form small{grid-column:2}
.bznm.small .bznm-skip{right:auto;left:var(--l)}.bznm.small.pick .bznm-skip{display:none}.bznm.small .bznm-w{top:calc(var(--t) + 6px)}.bznm.small .bznm-cards{height:calc(100% - var(--t) - var(--b) - 92px);bottom:calc(var(--b) + 86px);gap:8px}.bznm.small .bznm-card{padding:8px;gap:8px;font-size:14px}.bznm.small .bznm-card .bznm-c,.bznm.small .bznm-card b{font-size:32px}.bznm.small .bznm-card .bznm-u{min-width:34px}.bznm.small .bznm-t{gap:3px}.bznm.small .bznm-t strong{font-size:16px}
.bznm.small .bznm-crown{left:42%;right:calc(var(--r) + 96px);top:calc(var(--t) + 4px)}.bznm.small .bznm-name b,.bznm.small .bznm-name .bznm-c{font-size:min(56px,8.2vw)}.bznm.small .bznm-name .bznm-py{font-size:17px}.bznm.small .bznm-crown p b,.bznm.small .bznm-crown p .bznm-p{font-size:17px}.bznm.small .bznm-crown p.e{font-size:15px}.bznm.small .bznm-flag{transform-origin:100% 0;right:calc(var(--r) + 4px);width:84px;height:170px}.bznm.small .bznm-flag>div{height:140px}.bznm.small .bznm-flag b{font-size:54px}.bznm.small .bznm-flag span{font-size:16px;letter-spacing:.04em}
@media (prefers-reduced-motion:reduce){.bznm *{animation-duration:.01s!important;animation-delay:0s!important}}`;
  document.head.append(s);
}
