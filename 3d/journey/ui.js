// 旅程的介面：地圖上的牌子、章節卡、裝備格子、裝備卡。字都是真的字（可以點來查），圖示用 core/icons.js。
import * as zh from '../core/zh.js';
import { icon } from '../core/icons.js';
import { CHAPTERS, FACES, FX, GEAR, LESS, NAKED, NO_SHIELD, OPEN, SLOTS, TIGER, cover, tigers } from './data.js';
import { best, need, wins } from './need.js';
import { keep } from './wrap.js';
const LOCK = '<svg viewBox="0 0 48 48" width="26" height="26" aria-hidden="true"><path d="M14 22v-6a10 10 0 0 1 20 0v6" fill="none" stroke="currentColor" stroke-width="5"/><rect x="9" y="21" width="30" height="22" rx="3" fill="currentColor"/><path d="M24 28v8" stroke="#f6ecd4" stroke-width="4.5"/></svg>', X = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>', UPA = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 1l7 9h-4v5H5v-5H1z" fill="currentColor"/></svg>';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), h = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
const time = s => s === null || !Number.isFinite(s) ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** 中文＋英文小字；沒有中文模式只留英文 */
const both = (z, en, cls = '') => zh.nozh() ? `<b class="${cls}" lang="en">${esc(en)}</b>` : `<b class="${cls}${z.length > 6 ? ' kp' : ''}" lang="zh-Hant">${z.length > 6 ? keep(z) : esc(zh.show(z))}</b><small lang="en">${esc(en)}</small>`;
/** 裡面可以往下捲的格子：下面還有東西就把下緣壓暗 */
const fade = m => { const f = () => m.classList.toggle('more', m.scrollHeight - m.clientHeight - m.scrollTop > 6); m.onscroll = f; f(); };
/** 整套裝備在關卡裡真的有作用的效果，全部加起來。兩手都拿刀的時候盾是背著的（a-slash/dress.js），擋一下的消耗不會變 */
const worth = E => { const o = {}; for (const q of SLOTS) for (const [k, v] of Object.entries(GEAR.find(g => g.id === E[q.id])?.fx || {})) if (FX[k]) o[k] = (o[k] || 0) + v; if (E.main === 'main_twin') delete o.guard; return o; };
const CAT = { off_repeater: 'crossbow', off_firebow: 'firearrow', item_oiljar: 'oiljar' };
export class UI {
  constructor(engine, on) {
    this.engine = engine; this.on = on; this.items = {}; const R = this.el = h('div', 'j'); engine.root.append(R);
    this.top = h('div', 'j-top'); R.append(this.top); this.pins = h('div', 'j-pins'); R.prepend(this.pins); this.card = h('section', 'j-card'); R.append(this.card); this.room = h('div', 'j-room'); R.append(this.room); this.wipe = h('i', 'j-wipe'); R.append(this.wipe);
    this.foot = h('p', 'j-foot kp', keep('改編自《三國演義》，主角是虛構的，戰役順序與人物相遇經過改編。')); R.prepend(this.foot); this.pop = h('div', 'j-pop'); R.append(this.pop);
    this.tab = h('div', 'j-tab'); R.append(this.tab); this.ask = h('div', 'j-ask', `<div class="box"></div><button class="j-b x2" data-do="unask" aria-label="關閉 Close">${X}</button>`); R.append(this.ask); this.ask.addEventListener('click', e => { if (e.target === this.ask) this.on('unask'); });
    this.new = h('div', 'j-new'); R.append(this.new); this.new.addEventListener('click', e => { if (!e.target.closest('button')) this.on('gnext'); });
    R.addEventListener('click', e => { const t = e.target.closest('[data-do]'); if (!t) return; const [k, a] = t.dataset.do.split(':'); this.on(k, a, t); });
    zh.gloss(R);          // 任何有 data-zh 的字：長按（滑鼠停一下）出現字卡
    for (const c of CHAPTERS) { const b = h('button', 'j-pin' + (c.n > OPEN ? ' lock' : ''), `<i>${c.n > OPEN ? LOCK : c.n}</i><span>${both(c.zh, c.en.split(/,| of | at /)[0] === 'The walls' ? 'Changshe' : c.en.split(',')[0])}</span>`); b.dataset.do = 'ch:' + c.n; b.dataset.zh = c.zh; b.setAttribute('aria-label', `${c.n} ${c.zh} ${c.en}`); this.pins.append(b); (this.pin ||= [])[c.n] = b; }
  }
  // ── 上面一條 ──
  head(s, mode, news = 0) {
    const named = s.story.seen.includes('naming') || s.player.src !== 'default', p = zh.getPlayer(), n = zh.learned(), flag = [...(s.player.flag || '默')][0];
    this.top.innerHTML = `<button class="j-b" data-do="${mode === 'tent' ? 'map' : 'home'}" aria-label="返回 Back">${icon('back', { size: 26 })}</button><h1>${mode === 'tent' ? both('裝備', 'Gear') : both('旅程', 'Journey')}</h1>
<div class="j-me"><u class="j-seal"${named ? ` data-zh="${esc(flag)}"` : ''}>${zh.nozh() ? '★' : named ? esc(zh.show(flag)) : '？'}</u><span>${named ? both(p.zh, p.roman || p.en, 'nm') : both('？？？', 'Chapter 1 gives you a name', 'nm')}</span><em title="Words you know">${icon('scroll', { size: 20 })}<span><b>${n}</b><small>${zh.nozh() ? '' : '詞 '}words</small></span></em></div>
<button class="j-b wide${mode === 'tent' ? '' : ' hot'}" data-do="${mode === 'tent' ? 'map' : 'tent'}">${icon(mode === 'tent' ? 'map' : 'gear', { size: 26 })}<span>${mode === 'tent' ? both('地圖', 'Map') : both('裝備', 'Gear')}</span>${news && mode !== 'tent' ? `<i class="dot">${news}</i>` : ''}</button>`;
    this.el.dataset.mode = mode;
  }
  marks(s, now, sel) { for (const c of CHAPTERS) { const b = this.pin[c.n]; b.classList.toggle('done', !!c.key && wins(s, c.key) > 0); b.classList.toggle('now', c.n === now); b.classList.toggle('sel', c.n === sel); } }
  // ── 章節卡 ──
  /** 「真的假的？」小鈕上的兩個點：綠＝猜對、橘＝猜錯過、空的＝還沒猜 */
  pips(m) { for (const p of this.el.querySelectorAll('.j-ask1 u')) p.innerHTML = m.map(v => `<i class="${v === 1 ? 'y' : v === 0 ? 'n' : ''}"></i>`).join(''); }
  chapter(c, s, now, lit = true, facts = []) {
    const el = this.card, ask = c && c.n <= OPEN && facts.length ? `<button class="j-ask1" data-do="ask:${c.n}">${both('真的假的？', 'Real or made up?')}<u></u></button>` : ''; this.tab.innerHTML = ask; this.tab.classList.toggle('on', !!ask); if (!c) { el.classList.remove('on'); return; } const lock = c.n > OPEN, b = c.key && s.best[c.key], r = c.key ? best(s, c.key) : 0; el.classList.toggle('lock', lock); const pic = ` class="pic" style="--pic:url(${cover(c.n, lit)});--py:${c.n === 3 ? 26 : 9}%"`, num = `<i class="n">${lock ? LOCK : c.n}</i>`, close = `<button class="j-b x" data-do="close" aria-label="關閉 Close">${X}</button>`;
    el.style.setProperty('--pic', lock ? `url(${cover(c.n, false)})` : 'none');
    if (lock) el.innerHTML = `<header>${num}<h2 data-zh="${c.zh}">${both(c.zh, c.en)}</h2>${close}</header><div class="soon">${both('還沒開放', 'Coming soon')}</div><div class="hook">${both(c.hook, c.hookEn)}</div>`;
    else {
      el.innerHTML = `<header${pic}>${num}<h2 data-zh="${c.zh}">${both(c.zh, c.en)}</h2>${close}</header>
<div class="mid"><div class="row who">${c.meet.map(id => { const [z, e, bad] = FACES[id]; return `<button class="face${bad ? ' bad' : ''}" data-do="gloss" data-zh="${z}"><img src="img/face_${id}.webp" alt="" width="56" height="56" onerror="this.remove()">${both(z, e)}</button>`; }).join('')}</div>
${zh.nozh() ? '' : `<div class="row words">${c.words.map(w => { const m = zh.mastery(w); return `<button class="w${m.level ? ' ok' : ''}${[...w].length > 3 ? ' four' : ''}" data-do="gloss" data-zh="${w}" lang="zh-Hant">${esc(zh.show(w))}${m.level ? `<sup>${'★'.repeat(m.level)}</sup>` : ''}</button>`; }).join('')}</div>`}
${ask}</div><div class="go"><div class="best">${r ? `<u${zh.nozh() ? ` class="s${r}"` : ''}>${zh.nozh() ? '★'.repeat(r) : zh.show(c.rank[r - 1])}</u><span>${both('最高', 'Best')}<b class="sc">${Math.round(b.score).toLocaleString('en-US')}</b>${time(b.sec)}</span>` : `<span class="new">${both(c.play, c.playEn)}</span>`}</div><button class="start" data-do="go:${c.n}">${both(r ? '再戰' : '出發', r ? 'AGAIN!' : 'GO!')}</button></div>`;
    }
    if (this.wait) this.going(true); this.pips(facts); el.classList.add('on'); this.more();
  }
  /** 矮的手機放不下整張卡：中段可以往下捲，下面還有東西就把下緣壓暗 */
  more() { const m = this.card.querySelector('.mid'); if (m) fade(m); }
  /** 按了出發、關卡還沒回應：按鈕改寫「還在前往」，放開了再改回來 */
  going(on) { this.wait = on; const b = this.card.querySelector('.start'); if (!b) return; b._go ??= b.innerHTML; b.classList.toggle('wait', on); b.innerHTML = on ? both('還在前往', 'Still loading…') : b._go; }
  // ── 裝備間 ──
  gear(items) { this.items = items; }
  slots(s, sel, news = []) {
    const E = s.gear.equipped, one = q => { const id = GEAR.some(g => g.id === E[q.id]) ? E[q.id] : null, any = news.some(g => SLOT_OF(g) === q.id), ghost = GEAR.find(g => SLOT_OF(g.id) === q.id).id; return `<button class="j-s${sel === q.id ? ' sel' : ''}${id ? '' : ' none'}" data-do="slot:${q.id}" aria-label="${q.zh} ${q.en}"><img${id ? '' : ' class="ghost"'} src="img/${id || ghost}.webp" alt=""><span data-zh="${q.zh}">${both(q.zh, q.en)}</span>${any ? '<i class="dot"></i>' : ''}</button>`; };
    let r = this.room.querySelector('.j-tray'); if (!r) { this.room.innerHTML = '<div class="col l"></div><div class="col r"></div><button class="j-set" data-do="roar"></button><div class="j-tray"></div>'; this.room.querySelector('.j-set').innerHTML = both('黑虎全套', 'Tiger set'); r = this.room.querySelector('.j-tray'); }
    for (const k of ['l', 'r']) this.room.querySelector('.col.' + k).innerHTML = SLOTS.filter(q => q.side === k).map(one).join('');
    this.room.querySelector('.j-set').classList.toggle('on', tigers(E) === TIGER.length); const side = SLOTS.find(q => q.id === sel)?.side || 'l', keep = r.dataset.slot === sel ? [r.scrollTop, r.scrollLeft] : [0, 0]; r.className = 'j-tray ' + side + (sel ? ' on' : ''); r.dataset.slot = sel || ''; if (!sel) return; r.innerHTML = GEAR.filter(g => SLOT_OF(g.id) === sel).sort((a, b) => s.gear.owned.includes(b.id) - s.gear.owned.includes(a.id)).map(g => this._gear(g, s, E, tigers(E))).join(''); [r.scrollTop, r.scrollLeft] = keep; r.querySelectorAll('.sts.long').forEach(fade);
  }
  /** 換上這一件，整套真的差多少：換之前、換之後各算一次（worth），不一樣的全部列出來。踢兩倍換成一倍是 −50%；擋一下從 70 變 100 是 +43%。
   *  順序：會失去的能力（✕）→ 其他會失去的 → 這一件自己的 → 剩下的。穿在身上的那件是跟沒穿比 */
  _fx(g, E, worn, own, tn) {
    const nz = zh.nozh(), st = (cls, z, e, o = {}) => `<span class="st ${cls}">${o.n ? `<i title="Chapter ${o.n}">${o.n}</i>` : ''}${nz ? '' : `<span${o.look ? ` data-zh="${o.look}"` : ''}>${zh.show(z)}</span>`}${o.num ? `<em class="v">${o.num}</em>` : ''}<small>${e}</small></span>`;
    if (own && TIGER.includes(g.id)) return [st('cool', '黑虎全套', 'Tiger set', { num: `<b>${tn}／4</b>` })];
    const slot = SLOT_OF(g.id), A = worth(worn ? { ...E, [slot]: NAKED[slot] || null } : E), B = worth({ ...E, [slot]: g.id }), R = [];
    for (const k of Object.keys(FX)) {
      const a = B[k] || 0, q = A[k] || 0; if (a === q) continue; const [z, e, u, n, look = z] = FX[k], d = u === '%' ? Math.round(((100 + a) / (100 + q) - 1) * 100) : a - q, good = LESS.includes(k) ? d < 0 : d > 0, arrow = d > 0 ? UPA : UPA.replace('<svg', '<svg class="dwn"'), yes = u === '' || u === '=%' && !a;
      const num = yes ? `<b>${a ? '✓' : '✕'}</b>` : arrow + `<b>${u === '=%' ? a + '%' : u === '支' ? (a || 1) + (nz ? '' : `<span lang="zh-Hant">${zh.show(u)}</span>`) : (d > 0 ? '+' : '−') + Math.abs(d) + (u === '%' ? u : '')}</b>`; R.push({ at: !a && !good ? (yes ? 0 : 1) : g.fx?.[k] ? 3 : 5, n, z, e, look, cls: good ? 'up' : 'dn', num });
    }
    const shield = id => !!GEAR.find(q => q.id === id)?.fx?.guard; if (g.fx?.note) R.push({ at: 4, n: 2, z: g.fx.note[0], e: g.fx.note[1], cls: 'nt' }); if (g.id === 'main_twin' || E.main === 'main_twin' && shield(g.id)) R.push({ at: shield(E.offhand) || shield(g.id) ? 2 : 6, n: 1, z: NO_SHIELD[0], e: NO_SHIELD[1], look: '盾', cls: 'dn' });
    if (!R.length) return [g.fx ? st('cool', '跟現在的一樣', 'Same as what you have on') : st('cool', '只是比較帥', 'Just looks cool')]; let ch = 0;
    return R.sort((a, b) => a.at - b.at).map(r => { const n = ch === r.n ? 0 : r.n; ch = r.n; return st(r.cls, r.z, r.e, { n, look: r.look, num: r.num }); });
  }
  /** 怎麼拿、拿到哪裡了 */
  _need(N) {
    const no = zh.nozh(), T = no ? `<b lang="en">${esc(N.enNo || N.en)}</b>` : `<b class="kp" lang="zh-Hant">${keep(N.zh)}</b><small lang="en">${esc(N.en)}</small>`, n = `${N.have}／${N.goal}`;
    return `<span class="need">${T}${N.marks ? `<span class="mk">${N.marks.map(([c, y]) => `<u class="${y ? 'y' : ''}" lang="zh-Hant">${/\d/.test(c) ? c : no ? '★' : esc(zh.show(c))}</u>`).join('')}<em>${n}</em></span>` : `<span class="pg"><i style="width:${Math.round(N.have / N.goal * 100)}%"></i><em>${n} ${no ? '' : `<b lang="zh-Hant">${esc(zh.show(N.unit))}</b> `}${N.unitEn}</em></span>`}</span>`;
  }
  _gear(g, s, E, tn) {
    const i = this.items[g.id] || { zh: '？', en: '' }, own = s.gear.owned.includes(g.id), worn = own && E[SLOT_OF(g.id)] === g.id, say = zh.settings().reading === 'zhuyin' ? i.zhuyin : i.pinyin, nm = zh.nozh() ? `<b lang="en">${esc(i.en)}</b>` : `<b lang="zh-Hant">${esc(zh.show(i.zh))}</b><small>${esc(say || '')}</small><small lang="en">${esc(i.en)}</small>`;
    const N = own ? null : need(g.id, s), how = N ? this._need(N) : `<span class="how"><i>${g.at}</i>${zh.nozh() ? `<b lang="en">Chapter ${g.at}: ${esc(g.howEn || '')}</b>` : `<b lang="zh-Hant">第 ${g.at} 章 ${esc(zh.show(g.how || ''))}</b><small lang="en">Chapter ${g.at}: ${esc(g.howEn || '')}</small>`}</span>`;
    const fx = N ? [] : this._fx(g, E, worn, own, tn);      // 超過四行：這張卡裡面可以捲
    return `<article class="j-g${own ? '' : ' no'}${worn ? ' worn' : ''}" data-id="${g.id}"><button class="pic" data-do="wear:${g.id}" aria-label="${esc(i.zh)} ${esc(i.en)}"><img src="img/${g.id}.webp" alt="">${worn ? `<i class="tick">${icon('check', { size: 18 })}</i>` : ''}${own ? '' : `<i class="lk">${LOCK}</i>`}</button><button class="nm" data-do="name:${g.id}" data-zh="${esc(i.zh)}">${nm}</button><div class="sts${fx.length > 4 ? ' long' : ''}">${own ? '' : how}${fx.join('')}</div></article>`;
  }
  /** 新裝備！ 第 i 件／共 n 件。id 給 null＝收起來 */
  gift(id, i = 1, n = 1, N = null) {
    const el = this.new; if (!id) { el.classList.remove('on'); return; } const g = this.items[id] || { zh: '？', en: '' }, no = zh.nozh(), say = zh.settings().reading === 'zhuyin' ? g.zhuyin : g.pinyin, last = i === n;
    el.innerHTML = `<i class="ray"></i><div class="gb"><h3>${both('新裝備！', 'New gear!')}${n > 1 ? `<em>${i}／${n}</em>` : ''}</h3><img src="img/${id}.webp" alt=""><div class="tx"><button class="nm" data-do="name:${id}" data-zh="${esc(g.zh)}">${no ? '' : `<b lang="zh-Hant">${esc(zh.show(g.zh))}</b><small>${esc(say || '')}</small>`}<strong lang="en">${esc(g.en)}</strong></button>${N ? `<p>${no ? '' : `<b class="kp" lang="zh-Hant">${keep(N.zh)}</b>`}<small lang="en">${esc(no && N.enNo || N.en)}</small>${!no && N.zh.endsWith('：') ? `<span class="mk">${N.marks.map(([c, y]) => `<u class="${y ? 'y' : ''}" lang="zh-Hant">${esc(zh.show(c))}</u>`).join('')}</span>` : ''}</p>` : ''}<div class="bt"><button class="start" data-do="gwear:${id}">${both('穿上', 'WEAR IT')}</button><button class="start nx" data-do="gnext">${last ? both('收下', 'KEEP') : both('下一件', 'NEXT')}</button></div></div></div>${last ? '' : `<button class="j-b x2" data-do="gskip" aria-label="全部收下 Keep all">${X}</button>`}`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }
  /** 主角講一句話（x、y＝頭盔頂在畫面上的位置）。橫的放在頭旁邊；直的放在頭上面，不蓋住頭盔，那時「黑虎全套」鈕先讓開；小手機頭上沒位子，放到腳邊 */
  say(z, en, x, y, sec = 2.6) { this._say?.remove(); const t = this._say = h('div', 'j-say', both(z, en)); this.el.append(t); const w = t.offsetWidth, P = innerHeight > innerWidth, l = Math.max(12, Math.min(innerWidth - w - 12, P ? x - w / 2 : x + 50)), up = y - t.offsetHeight - (P ? 10 : 4); t.style.left = l + 'px'; t.style.top = (P && up < 76 ? innerHeight * .68 : Math.max(76, up)) + 'px'; this.room.classList.add('saying'); setTimeout(() => { t.remove(); if (this._say === t) this.room.classList.remove('saying'); }, sec * 1000); }
  /** 過關那一小段的大字 */
  shout(z, en) { const p = this.pop; p.classList.remove('go'); p.innerHTML = both(z, en); void p.offsetWidth; p.classList.add('go'); }
  tip(el, z, en) { this._tip?.remove(); const r = el.getBoundingClientRect(), t = this._tip = h('div', 'j-tip', both(z, en)); this.el.append(t); t.style.left = Math.max(12, Math.min(innerWidth - t.offsetWidth - 12, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px'; t.style.top = Math.max(12, r.top - t.offsetHeight - 8) + 'px'; setTimeout(() => t.remove(), 1500); }
  sweep(fn) { const w = this.wipe; w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); clearTimeout(this._sw); this._sw = setTimeout(fn, 190); }
}
export const SLOT_OF = id => ({ helm: 'helmet', chest: 'chest', shoulder: 'shoulder', bracer: 'bracer', cape: 'cape', main: 'main', off: 'offhand', item: 'item' })[id.split('_')[0]];
export { CAT, NAKED };
