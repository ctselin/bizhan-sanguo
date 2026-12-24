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
  const S = ZH.settings(), box = el('span', 'nm-z'), none = S.nozh || S.reading === 'none', py = !none && (big || S.reading !== 'zhuyin'), zy = !none && (big || S.reading !== 'pinyin'); let last = null, pre = '';
  for (const x of N.read(text)) {
    if ('「『（《'.includes(x.c)) { pre += x.c; continue; }
    if (x.c === '▒') { last = el('span', 'nm-c', el('i', 'nm-ink')); box.append(last); continue; }
    if (!han(x.c)) { if (last) last.append(el('span', 'nm-p', x.c)); else box.append(el('span', 'nm-p', x.c)); continue; }
    last = el('span', 'nm-c', pre ? el('span', 'nm-p', pre) : null, el('span', 'nm-u', py ? el('small', 'nm-py', x.py) : null, el('b', '', ZH.show(x.c))), zy ? zhu(x.zy) : null); pre = ''; box.append(last);
  }
  return box;
}
function zhu(z) {                                                                   // 注音直排，聲調在右邊，輕聲的點在上面
  const t = z.match(/[ˊˇˋ]/)?.[0] || '', dot = z[0] === '˙', s = z.replace(/[ˊˇˋ˙]/g, ''); return el('small', 'nm-zy', el('span', '', ...(dot ? [el('i', '', '˙')] : []), ...[...s].map(c => el('i', '', c === 'ㄧ' ? '一' : c))), t ? el('em', '', t) : null);
}

export async function runNaming({ mount = document.body, speaker, onBeat, skippable = true, again = false, banner = true, voice = true } = {}) {
  const beat = (b, info = {}) => { try { onBeat?.(b, info); } catch (e) { oops(e); } };
  if (live) return live;                                                            // 不小心叫了兩次：給同一個
  try { await N.load(); } catch { }                                                 // 資料載不到也不能卡住遊戲
  if (!ZH.data()) await ZH.load().catch(() => { });
  if (!N.data()) { const f = N.savePlayer(N.fallback()); beat('name', f); beat('done', f); return f; }
  const old = N.named() ? N.loadPlayer() || N.fallback() : null; if (old && !again) { N.tell(old); return old; }
  return live = play().finally(() => { live = null; });

  async function play() {
    css(); const F = N.data().sp.flow, K = N.data().sp.kinds;
    const big = el('div', 'nm-big'), say = el('div', 'nm-say'), skip = el('button', 'nm-b nm-skip', el('b', '', ZH.show('跳過')), ' Skip'), root = el('div', 'nm', big, say); say.setAttribute('aria-live', 'polite'); skip.type = 'button';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Your name'); if (skippable) root.append(skip); mount.append(root);
    let dead = false, poke = false, busy = false, wake = null, res = null, spoke = false, tries = 0, rude = 0;
    const cut = () => { if (!skippable) return; dead = true; wake?.(); };
    // 時間：用畫面的格數算，切到別的分頁會停住
    const wait = (ms, tap = true) => new Promise((ok, no) => { let left = ms, t0 = performance.now(); poke = false; const f = t => { if (dead) return no(CUT); left -= Math.min(100, Math.max(0, t - t0)); t0 = t; if (left <= 0 || (tap && poke)) return ok(); requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const ask = make => new Promise((ok, no) => { busy = true; wake = () => no(CUT); make(ok); }).finally(() => { busy = false; wake = null; });
    const line = (who, zh, en, min = 1300) => {
      const ms = Math.max(min, Math.min(2500, 750 + en.length * 27)), w = WHO[who]; if (who === 2 && !spoke) { spoke = true; beat('retort', { who: 'zhang', zh, en }); }
      try { speaker?.call?.(null, w?.[0] || '', { zh, en, ms }); } catch (e) { oops(e); }
      say.className = 'nm-say on w' + who; say.replaceChildren(...[w && who < 3 ? el('div', 'nm-who', el('b', '', ZH.show(w[1])), el('span', '', w[2])) : null, el('div', 'nm-l', zh ? spell(zh) : null, en ? el('p', '', en) : null)].filter(Boolean)); return wait(ms);
    };
    const f = (s, r) => s.replaceAll('{name}', r.name), fe = (s, r) => s.replaceAll('{name}', N.nameCard([...r.name].slice(1).join('')).roman), word = s => voice && ZH.speak?.(s);

    // 大小：鍵盤彈出來時只用看得到的那一塊，輸入框才不會被蓋住；平板整個放大 1.4 倍
    const fit = () => { const v = window.visualViewport, b = mount === document.body ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : mount.getBoundingClientRect(), t = Math.max(b.top, v?.offsetTop || 0), d = Math.min(b.bottom, v ? v.offsetTop + v.height : innerHeight), k = Math.min(b.right - b.left, b.bottom - b.top) >= 600 ? 1.4 : 1, h = Math.max(96, d - t) / k, w = (b.right - b.left) / k; Object.assign(root.style, { zoom: k, left: b.left / k + 'px', top: t / k + 'px', width: w + 'px', height: h + 'px' }); root.classList.toggle('tall', h > w); root.classList.toggle('small', h <= 360 && w >= h); root.classList.toggle('low', h < 270); root.classList.toggle('thin', w < 480); };
    const keys = e => { if (e.target?.matches?.('.nm input')) { if (e.key === 'Escape') { e.stopPropagation(); cut(); } return; } e.stopPropagation(); if (e.type !== 'keydown' || e.repeat) return; if (e.key === 'Escape') cut(); else if ((e.key === ' ' || e.key === 'Enter') && !e.target?.matches?.('.nm button')) { e.preventDefault(); poke = true; } };
    const V = window.visualViewport, stop = e => e.stopPropagation(); addEventListener('resize', fit); V?.addEventListener('resize', fit); V?.addEventListener('scroll', fit); addEventListener('keydown', keys, true); addEventListener('keyup', keys, true);
    for (const t of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointermove', 'touchstart', 'touchmove']) root.addEventListener(t, stop, { passive: true });
    root.addEventListener('click', e => { if (!busy && !e.target.closest('button,input')) poke = true; }); skip.onclick = cut; fit();

    const form = () => ask(ok => {
      const i = el('input'), go = el('button', 'nm-b nm-go', el('b', '', ZH.show('說')), ' Say it'), no = el('button', 'nm-b', el('b', '', ZH.show('跳過')), ' Skip'), fm = el('form', 'nm-form', el('label', '', 'Your name?'), el('small', '', 'First name or nickname'), i, go); if (skippable) fm.append(no);
      Object.assign(i, { type: 'text', maxLength: 40, id: 'nm-in', enterKeyHint: 'go', autocomplete: 'off', spellcheck: false }); i.setAttribute('autocapitalize', 'words'); i.setAttribute('autocorrect', 'off'); i.setAttribute('data-1p-ignore', ''); fm.firstChild.htmlFor = 'nm-in'; go.type = 'submit'; no.type = 'button'; no.onclick = cut;
      fm.onsubmit = e => { e.preventDefault(); const v = i.value; i.blur(); root.classList.remove('asking'); fm.remove(); ok(v); }; root.append(fm); root.classList.add('asking'); if (matchMedia('(pointer:fine)').matches) i.focus();
    });
    const showWord = (h, i) => { const n = [...h.han].length, w = el('div', 'nm-w' + (h.last ? ' last' : ''), spell(h.han, true), h.en ? el('p', '', /^["']/.test(h.en) || h.last ? h.en : `"${h.en}"`) : null); w.style.setProperty('--n', n); w.querySelectorAll('.nm-c').forEach((c, k) => { c.style.animationDelay = k * 110 + 'ms'; c.style.setProperty('--tilt', (k * 37 + i * 53) % 11 - 5 + 'deg'); }); big.replaceChildren(w); };
    const cards = r => ask(ok => {
      const box = el('div', 'nm-cards'); let left = 8000, t0 = performance.now(), done = false; const take = i => { if (done) return; done = true; [...box.children].forEach((c, k) => c.classList.add(k === i ? 'yes' : 'no')); ok(i); };
      r.names.forEach((n, i) => { const like = n.like.filter(x => x.part && !N.rudeEn(x.part)).slice(0, 2), b = el('button', 'nm-card', el('div', 'nm-v', spell(n.name, true)), el('div', 'nm-t', el('strong', '', N.tidy(n.pinyin)), el('span', '', n.whyEn), like.length ? el('em', '', ...like.map(x => el('span', '', x.part + ' → ' + ZH.show(x.han)))) : null)); b.type = 'button'; b.style.animationDelay = i * 130 + 'ms'; b.onclick = () => take(i); box.append(b); });
      box.firstChild.classList.add('first'); big.replaceChildren(box); root.classList.add('pick');
      const tick = t => { if (done || dead) return; left -= Math.min(100, Math.max(0, t - t0)); t0 = t; box.style.setProperty('--k', Math.max(0, left / 8000)); if (left <= 0) take(0); else requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    const crown = async r => {                                                      // 毛筆寫出名字、甩旗
      const w = el('div', 'nm-name', spell(r.name, true)); w.querySelectorAll('.nm-c').forEach((c, k) => { c.style.animationDelay = k * 300 + 'ms'; });
      const fl = banner ? el('div', 'nm-flag', el('div', '', el('b', '', ZH.show(r.flag)), el('span', '', ZH.show(r.name)))) : null;
      big.replaceChildren(...[el('div', 'nm-crown', w, el('p', '', spell(r.why)), el('p', 'e', r.whyEn)), fl].filter(Boolean)); res = r; N.savePlayer(r); beat('name', r); word(r.name); root.classList.add('named');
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
        say.className = 'nm-say'; await ask(ok => { const b = el('button', 'nm-b nm-go', 'OK'), c = el('div', 'nm-calm', el('p', '', r.line.en), el('p', 'z', spell(r.line.zh)), b); b.type = 'button'; b.onclick = ok; big.replaceChildren(c); }); big.replaceChildren();
      } else if (r.src === 'default') {
        if (r.kind !== 'rude' && r.line) await line(r.line.who, r.line.zh, r.line.en, r.calm ? 3600 : 1800);
        if (r.kind === 'self') { await line(3, '', r.en + '.', 800); beat('mishear', { who: 'guan', han: r.heard, i: 0, last: true }); showWord({ han: r.heard, en: r.heardEn }, 0); await line(1, `……${r.heard}？`, `...${r.heardEn}?`); await line(2, r.retort, r.retortEn); }
      } else {
        res = r; if (r.en !== N.fallback().en) await line(3, '', r.en + '.', 700); beat('think', {}); say.className = 'nm-say on w1'; say.replaceChildren(el('div', 'nm-who', el('b', '', ZH.show('關羽')), el('span', '', 'Guan Yu')), el('div', 'nm-dots', el('i'), el('i'), el('i'))); await wait(1400);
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
      dead = true; removeEventListener('resize', fit); V?.removeEventListener('resize', fit); V?.removeEventListener('scroll', fit); removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true);
      root.classList.add('bye'); setTimeout(() => root.remove(), 320); beat('done', res);
    }
    return res;
  }
}

function css() {
  if (document.getElementById('nm-css')) return; const s = document.createElement('style'); s.id = 'nm-css';
  s.textContent = `
.nm{position:fixed;z-index:60;box-sizing:border-box;overflow:hidden;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;color:#fbf4e2;transition:opacity .3s;
 --l:max(16px,env(safe-area-inset-left));--r:max(16px,env(safe-area-inset-right));--t:max(12px,env(safe-area-inset-top));--b:max(12px,env(safe-area-inset-bottom));
 --han:"Noto Serif TC","Source Han Serif TC","Songti TC","PMingLiU","MingLiU","Songti SC","SimSun",serif;--ui:system-ui,-apple-system,"Segoe UI",Roboto,"PingFang TC","Microsoft JhengHei",sans-serif;font:500 16px/1.35 var(--ui)}
.nm *{box-sizing:border-box}.nm.bye{opacity:0;pointer-events:none}.nm p{margin:0}.nm b{font-family:var(--han);font-weight:900}.nm i,.nm em{font-style:normal}
.nm-z{white-space:normal}.nm-c{display:inline-flex;align-items:flex-end;white-space:nowrap;vertical-align:bottom}.nm-u{display:inline-flex;flex-direction:column;align-items:center}.nm-py{font:500 11px/1.1 var(--ui);padding:0 2px;opacity:.88}.nm-p{font-family:var(--han);font-weight:900}
.nm-zy{display:inline-flex;align-items:center;font:500 .34em/1 var(--ui);margin-left:.15em;align-self:center;opacity:.9}.nm-zy span{display:flex;flex-direction:column;align-items:center}.nm-zy i{display:block;height:1.02em}.nm-zy em{width:.6em;margin-left:.05em}
.nm-ink{display:inline-block;width:.86em;height:.8em;margin:0 .06em .1em;background:#15110e;border-radius:47% 53% 60% 40%/55% 42% 58% 45%;box-shadow:0 0 .1em .05em #f7efd955}.nm-c:nth-child(2n) .nm-ink{border-radius:58% 42% 45% 55%/44% 60% 40% 56%;transform:rotate(17deg)}
.nm-b{min-width:56px;min-height:56px;padding:0 18px;font:700 17px/1 var(--ui);color:#fbf4e2;background:#17100cd9;border:2px solid #e9c98a90;border-radius:6px 16px 7px 14px;cursor:pointer}.nm-b b{font-size:20px;margin-right:2px}.nm-b:active{transform:scale(.96)}.nm-go{background:#b8402e;border-color:#ffd9a0}
.nm :focus-visible{outline:3px solid #ffc83a;outline-offset:2px}
.nm-skip{position:absolute;right:var(--r);top:var(--t);opacity:.82;z-index:3}.nm.asking .nm-skip{display:none}
.nm-say{position:absolute;left:0;right:0;bottom:0;padding:34px var(--r) var(--b) var(--l);display:none;align-items:flex-end;justify-content:center;gap:14px;background:linear-gradient(#0000,#120c09c4 34%,#120c09e6)}.nm-say.on{display:flex}
.nm-l{flex:0 1 640px;min-width:0;font-size:24px;line-height:1.28;text-shadow:0 2px 4px #000}.nm-l b,.nm-l .nm-p{font-size:24px}.nm-l p{font-size:16px;margin-top:3px;color:#ffe9b8}.nm-say.w3 .nm-l{text-align:center}.nm-say.w3 .nm-l p{font-size:26px;font-weight:700;color:#fff}.nm-l .nm-zy{font-size:9px}
.nm-who{flex:none;display:flex;flex-direction:column;align-items:center;min-width:64px;padding:6px 8px 5px;border-radius:4px 10px 5px 9px;background:#22613d;font-size:12px;line-height:1.2;white-space:nowrap}.nm-who b{font-size:21px;letter-spacing:.05em}.w2 .nm-who{background:#8d2a1e}
.nm-dots{display:flex;gap:9px;padding:22px 0;flex:0 1 640px}.nm-dots i{width:11px;height:11px;border-radius:50%;background:#ffe9b8;animation:nm-dot .9s infinite}.nm-dots i:nth-child(2){animation-delay:.18s}.nm-dots i:nth-child(3){animation-delay:.36s}@keyframes nm-dot{0%,60%,100%{opacity:.25;transform:none}30%{opacity:1;transform:translateY(-8px)}}
.nm-big{position:absolute;inset:0;pointer-events:none}
.nm-w{position:absolute;left:44%;right:var(--r);top:calc(var(--t) + 58px);text-align:center}.nm-w .nm-z,.nm-name .nm-z{display:inline-flex}.nm-w b{font-size:min(84px,calc(44vw/(var(--n)*1.5)));line-height:1.06;-webkit-text-stroke:7px #17100c;paint-order:stroke fill;color:#fff6dc}.nm-w .nm-c{font-size:min(84px,calc(44vw/(var(--n)*1.5)));animation:nm-pop .42s cubic-bezier(.2,1.6,.4,1) both}.nm-w .nm-py{font-size:20px;font-weight:700}.nm-w .nm-py,.nm-w .nm-zy,.nm-w p,.nm-crown p,.nm-name .nm-py,.nm-name .nm-zy{text-shadow:0 0 3px #17100c,0 0 3px #17100c,0 1px 5px #17100c,0 0 9px #17100c}.nm-w .nm-zy{font-size:.23em;font-weight:700}
.nm-w p{margin-top:8px;font-size:22px;font-weight:700;color:#ffd35a}.nm-w.last b{color:#ffd35a}.nm-w.last p{font-size:18px;color:#fbf4e2}@keyframes nm-pop{0%{opacity:0;transform:translateY(34px) scale(1.9) rotate(calc(var(--tilt)*3))}70%{opacity:1}100%{opacity:1;transform:rotate(var(--tilt))}}
.nm-form{position:absolute;right:var(--r);top:calc(var(--t) + 26px);width:min(440px,54%);display:grid;grid-template-columns:1fr 1fr;gap:8px 10px;align-items:center;padding:12px 14px 14px;background:#17100ce6;border:2px solid #e9c98a90;border-radius:8px 20px 9px 18px;z-index:4}
.nm-form label{font-size:20px;font-weight:700}.nm-form small{text-align:right;font-size:14px;color:#ffe9b8}.nm-form input{grid-column:1/-1;min-width:0;width:100%;height:56px;padding:0 14px;font:700 22px var(--ui);color:#1b120d;background:#fbf4e2;border:0;border-radius:5px 12px 6px 10px;user-select:text;-webkit-user-select:text}
.nm.low .nm-form{right:auto;left:50%;top:50%;transform:translate(-50%,-50%);width:min(660px,calc(100% - var(--l) - var(--r)));grid-template-columns:1fr auto auto}.nm.low .nm-form small{grid-column:2/-1}.nm.low .nm-form input{grid-column:1}.nm.low.asking .nm-say{display:none}
.nm-cards{position:absolute;left:var(--l);right:var(--r);bottom:calc(var(--b) + 92px);height:min(240px,calc(100% - var(--t) - var(--b) - 154px));display:flex;justify-content:center;gap:12px;pointer-events:auto}
.nm-card{position:relative;flex:1 1 0;max-width:262px;display:flex;align-items:center;gap:12px;padding:10px 12px;text-align:left;font:500 15px/1.28 var(--ui);color:#2a1408;background:linear-gradient(90deg,#d9bd80,#f0dcaa 9%,#ecd59c 60%,#dcc084);border:0;border-radius:3px;box-shadow:0 5px 16px #000a,inset 0 9px 0 -7px #8d2a1e,inset 0 -9px 0 -7px #8d2a1e;cursor:pointer;animation:nm-up .38s cubic-bezier(.2,1.3,.4,1) both;overflow:hidden;transition:opacity .25s,transform .25s}@keyframes nm-up{0%{opacity:0;transform:translateY(60px)}}
.nm-card .nm-z{display:flex;flex-direction:column;gap:1px}.nm-card .nm-c{font-size:38px;justify-content:flex-start}.nm-card .nm-u{align-items:center;min-width:46px}.nm-card b{font-size:38px;line-height:1.02}.nm-card .nm-py{display:none}.nm-card .nm-zy{font-size:12px;font-weight:700;width:22px}
.nm-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}.nm-t strong{font-size:19px;line-height:1.1}.nm-t em{font-size:14px;font-weight:700;color:#8d2a1e;display:flex;flex-wrap:wrap;gap:0 12px}.nm-t em span{white-space:nowrap}.nm-card.first:after{content:"";position:absolute;left:0;bottom:0;height:5px;width:100%;background:#b8402e;transform-origin:0 50%;transform:scaleX(var(--k,1))}.nm-card.yes{transform:scale(1.06)}.nm-card.no{opacity:0;transform:translateY(20px)}.nm-card.yes:after{display:none}.nm-card:active{filter:brightness(1.08)}
.nm-crown{position:absolute;left:44%;right:calc(var(--r) + 134px);top:calc(var(--t) + 34px);text-align:center}.nm-name b{font-size:min(84px,8.6vw);line-height:1.04;-webkit-text-stroke:8px #17100c;paint-order:stroke fill;color:#fff6dc}.nm-name .nm-c{font-size:min(84px,8.6vw);animation:nm-ink .5s ease-out both}.nm-name .nm-py{font-size:20px;font-weight:700}.nm-name .nm-zy{font-size:.21em;font-weight:700}@keyframes nm-ink{0%{clip-path:inset(-10% 100% -10% -20%);filter:blur(3px)}100%{clip-path:inset(-10% -20% -10% -20%);filter:none}}
.nm-crown p{margin-top:8px;font-size:20px}.nm-crown p b,.nm-crown p .nm-p{font-size:20px}.nm-crown p.e{margin-top:3px;font-size:17px;color:#ffd35a;font-weight:700}
.nm-flag{position:absolute;right:calc(var(--r) + 14px);top:calc(var(--t) + 6px);width:118px;height:216px;border-left:7px solid #5a3a22;filter:drop-shadow(0 6px 12px #000a);transform-origin:0 0;animation:nm-fl .7s .55s cubic-bezier(.3,1.5,.5,1) both}.nm-flag>div{height:176px;padding:12px 6px 20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;color:#fff1cf;background:linear-gradient(95deg,#7d1f16,#b8402e 30%,#a23324 62%,#c04a36);clip-path:polygon(0 0,100% 3%,97% 50%,100% 90%,66% 94%,50% 100%,34% 95%,0 97%);animation:nm-sw 1.6s infinite alternate ease-in-out}.nm-flag b{font-size:78px;line-height:1}.nm-flag span{font:900 20px var(--han);letter-spacing:.12em}@keyframes nm-fl{0%{opacity:0;transform:scaleX(0) skewY(-24deg)}}@keyframes nm-sw{0%{transform:skewY(-2deg)}100%{transform:skewY(3deg)}}
.nm.named .nm-skip{display:none}
.nm-calm{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,calc(100% - 32px));padding:20px 22px;text-align:center;background:#17100cf0;border-radius:12px;pointer-events:auto;font-size:18px}.nm-calm p.z{margin:10px 0 16px;font-size:17px}.nm-calm p.z b,.nm-calm p.z .nm-p{font-size:18px;font-weight:500}.nm-calm .nm-b{min-width:140px}
.nm.tall .nm-w{left:12px;right:12px;top:calc(var(--t) + 78px)}.nm.tall .nm-w b,.nm.tall .nm-w .nm-c{font-size:min(92px,calc(94vw/(var(--n)*1.42)))}.nm.tall .nm-l{flex:1;font-size:23px}.nm.tall .nm-say{gap:10px;align-items:flex-start;padding-top:46px;min-height:176px}
.nm.tall .nm-form{left:12px;right:12px;width:auto}.nm.tall .nm-cards{height:auto;bottom:calc(var(--b) + 172px);gap:8px;left:10px;right:10px}
.nm.tall .nm-card{flex-direction:column;justify-content:flex-start;padding:14px 8px;gap:10px;font-size:14px}.nm.tall .nm-card .nm-c,.nm.tall .nm-card b{font-size:44px}.nm.tall .nm-t{width:100%;text-align:center;align-items:center}.nm.tall .nm-t strong{font-size:17px}.nm.tall .nm-t em{font-size:14px;flex-direction:column;align-items:center}
.nm.tall .nm-crown{left:12px;right:12px;top:calc(var(--t) + 34px)}.nm.tall .nm-name b,.nm.tall .nm-name .nm-c{font-size:min(92px,21vw)}.nm.tall .nm-flag{top:calc(var(--t) + 250px);right:24px;transform:scale(1.1)}
.nm.low.thin .nm-form{grid-template-columns:1fr 1fr}.nm.low.thin .nm-form input{grid-column:1/-1}.nm.low.thin .nm-form small{grid-column:2}
.nm.small .nm-skip{right:auto;left:var(--l)}.nm.small.pick .nm-skip{display:none}.nm.small .nm-w{top:calc(var(--t) + 6px)}.nm.small .nm-cards{height:calc(100% - var(--t) - var(--b) - 92px);bottom:calc(var(--b) + 86px);gap:8px}.nm.small .nm-card{padding:8px;gap:8px;font-size:14px}.nm.small .nm-card .nm-c,.nm.small .nm-card b{font-size:32px}.nm.small .nm-card .nm-u{min-width:34px}.nm.small .nm-t{gap:3px}.nm.small .nm-t strong{font-size:16px}
.nm.small .nm-crown{left:42%;right:calc(var(--r) + 96px);top:calc(var(--t) + 4px)}.nm.small .nm-name b,.nm.small .nm-name .nm-c{font-size:min(56px,8.2vw)}.nm.small .nm-name .nm-py{font-size:17px}.nm.small .nm-crown p b,.nm.small .nm-crown p .nm-p{font-size:17px}.nm.small .nm-crown p.e{font-size:15px}.nm.small .nm-flag{transform-origin:100% 0;right:calc(var(--r) + 4px);width:84px;height:170px}.nm.small .nm-flag>div{height:140px}.nm.small .nm-flag b{font-size:54px}.nm.small .nm-flag span{font-size:16px;letter-spacing:.04em}
@media (prefers-reduced-motion:reduce){.nm *{animation-duration:.01s!important;animation-delay:0s!important}}`;
  document.head.append(s);
}
