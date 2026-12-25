// 真的假的？ 一句問句 → 真的／假的 → 翻面蓋大印章＋答案。旅程頁（main.js）和關卡載入時的等待畫面（wait.js）共用這一個檔。
// 文字在 facts.json（中文組校對），不要抄進程式。猜對記 1、猜錯記 0，在存檔的 facts 裡；猜錯的以後會再問，猜對就改成 1。
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
import { keep } from './wrap.js';
const at = f => new URL(f, import.meta.url).href, esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const both = (z, e, tag = 'b') => (zh.nozh() ? '' : `<${tag} lang="zh-Hant">${esc(zh.show(z))}</${tag}>`) + `<small lang="en">${esc(e)}</small>`, long = (z, e, tag) => (zh.nozh() ? '' : `<${tag} class="kp" lang="zh-Hant">${keep(z)}</${tag}>`) + `<small lang="en">${esc(e)}</small>`;      // long：會換行的句子，詞不拆開
const good = f => f && Number.isInteger(f.n) && typeof f.real === 'boolean' && ['id', 'q', 'qEn', 'a', 'aEn', 'src'].every(k => typeof f[k] === 'string' && f[k]);
let all = null;
/** 讀小知識和樣式。讀不到就當作沒有，不擋任何事 */
export const load = () => all ||= Promise.all([fetch(at('facts.json')).then(r => r.ok ? r.json() : []).then(l => Array.isArray(l) ? l.filter(good) : []).catch(() => []), new Promise(ok => { if (document.querySelector('link[data-fc]')) return ok(true); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = at('facts.css'); l.dataset.fc = 1; l.onload = () => ok(true); l.onerror = () => { l.remove(); ok(false); }; document.head.append(l); })]).then(([l, css]) => css ? l : []);      // 沒有樣式就不出卡片：按鈕會被載入畫面壓在下面，手機按不到
const marks = () => { const f = SAVE.load().facts; return f && typeof f === 'object' ? f : {}; };
/** 0 猜錯過　1 猜對　null 還沒猜 */
export const mark = id => { const v = marks()[id]; return v === 1 ? 1 : v === 0 ? 0 : null; };
const note = (id, right) => SAVE.update(o => { o.facts = o.facts && typeof o.facts === 'object' && !Array.isArray(o.facts) ? o.facts : {}; if (right) o.facts[id] = 1; else if (o.facts[id] !== 1) o.facts[id] = 0; });
/** 第 n 章等待時要問的，照順序：這一章沒猜過的 → 前面章節沒猜過的 → 猜錯過的。後面的章節不出現（不劇透）。全部猜對就是空的 */
export const queue = (list, n) => { const L = list.filter(f => f.n <= n), near = (a, b) => b.n - a.n; return [...L.filter(f => mark(f.id) === null).sort(near), ...L.filter(f => mark(f.id) === 0).sort(near)]; };
export class FactCard {
  /** el：放卡片的格子。play(音效名)；more()：還有沒有下一張；next()：按了下一張；done(猜對沒)：猜完 */
  constructor(el, o = {}) { this.o = o; this.el = el; el.classList.add('fc'); el.addEventListener('click', e => this._tap(e)); }
  show(f, open = false) {
    zh.closeGloss(); this.f = f; this.open = open; const nz = zh.nozh(), tag = `<i class="fc-tag">${both('真的假的？', 'Real or made up?')}</i>`;
    this.el.innerHTML = `<div class="fc-in${open ? ' back now' : ''}"><section class="fc-f"${open ? ' inert' : ''}>${tag}<div class="fc-q">${long(f.q, f.qEn, 'h3')}</div><div class="fc-two"><button data-g="1">${both('真的', 'Real')}</button><button data-g="0">${both('假的', 'Made up')}</button></div></section>
<section class="fc-b"${open ? '' : ' inert'}><u class="fc-st ${f.real ? 'yes' : 'no'}${nz ? ' en' : ''}">${nz ? (f.real ? 'REAL' : 'FAKE') : f.real ? '真' : '假'}</u><div class="fc-a"><p class="fc-r"></p>${long(f.a, f.aEn, 'p')}</div><div class="fc-w">${nz ? '' : (f.words || []).slice(0, 2).map(w => `<button data-w="${esc(w)}" lang="zh-Hant">${esc(zh.show(w))}</button>`).join('')}<button class="fc-n" data-next="1">${both('下一張', 'Next')}</button></div>${nz ? '' : `<cite>${esc(f.src)}</cite>`}</section></div>`;
    if (open) this._say(mark(f.id)); this._next();
  }
  _say(r) { this.el.querySelector('.fc-r').innerHTML = r === 1 ? both('猜對了！', 'You got it!') : both('被騙了！', 'Fooled you!'); this.el.querySelector('.fc-b').classList.toggle('miss', r !== 1); }
  _next() { this.el.querySelector('.fc-n').hidden = !this.o.more?.(this.f); }
  _tap(e) {
    const b = e.target.closest('button'); if (!b || !this.f) { zh.closeGloss(); return; } e.stopPropagation(); if (b.dataset.w) { this.o.play?.('uiTap'); zh.openGloss(b.dataset.w, { el: b }); return; } zh.closeGloss(); if (b.dataset.next) { this.o.play?.('uiCard'); this.o.next?.(this.f); return; }
    if (b.dataset.g === undefined || this.open) return; const right = (b.dataset.g === '1') === this.f.real; this.open = true; note(this.f.id, right); this._say(right ? 1 : 0); this._next(); const i = this.el.querySelector('.fc-in'); i.querySelector('.fc-f').inert = true; i.querySelector('.fc-b').inert = false; i.classList.add('back'); this.o.play?.('uiCard'); setTimeout(() => this.o.play?.('glyph'), 430); setTimeout(() => this.o.play?.(right ? 'perfect' : 'jar'), 720); this.o.done?.(right, this.f);
  }
}
