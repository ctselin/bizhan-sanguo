// 介面：血條、下中那一列連招（唯一讀按法的地方）、頭上的弱點字、氣勢、連擊、喊話泡泡、畫面外箭頭、提示手指、暫停選單。
import { hidden } from './see.js';
import * as zh from '../core/zh.js';
import { ico, WORD_ICON } from './icon.js';
const el = (p, c, t = '') => { const e = document.createElement('div'); e.className = c; if (t) e.innerHTML = t; p.append(e); return e; }, re = (e, c) => { e.classList.remove(c); void e.offsetWidth; e.classList.add(c); };
const KEYNAME = { L: '斬', H: '劈', P: '劈' }, PRE = { parry: 'B', pdodge: 'D', dash: 'D' }, NEED = { 斷: '一刀兩斷', 掃: '橫掃千軍', 破: '勢如破竹', 天: '一飛沖天' };
export const RANKS = ['', '勇', '猛', '霸', '神'];

// 中文大、英文小（看不懂中文的模式只留英文）
export const BI = (h, z, en) => h.nz ? en : `<span data-zh="${z}">${h.t(z)}</span><small>${en}</small>`;
// 從旅程頁進來的（網址有 from=journey）：首頁的位置都換成「回地圖」
export const JOURNEY = new URLSearchParams(location.search).get('from') === 'journey', HOME = JOURNEY ? { url: '../journey/index.html?art=comic', zh: '回地圖', en: 'Map' } : { url: '../index.html', zh: '首頁', en: 'Home' };
export const HM = h => `<button class="hm">${BI(h, HOME.zh, HOME.en)}</button>`;
export class Hud {
  constructor(g) {
    this.g = g; const R = g.engine.root, H = this.el = el(R, 'h'), nz = this.nz = g.engine.nozh;
    this.hurtEl = el(H, 'h-hurt'); this.hurtDir = el(H, 'h-hdir', '<i></i>'); this.bars = el(H, 'h-bars', '<div class="h-bar"><s></s><u></u></div><div class="h-bar g"><u></u></div><div class="h-bar m"><u></u></div>'); const b = this.bars.children; this.hpS = b[0].children[0]; this.hpU = b[0].children[1]; this.gU = b[1].firstChild; this.mU = b[2].firstChild;
    this.foe = el(H, 'h-foe'); this.rankEl = el(H, 'h-rank', '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/></svg><b></b>'); this.ring = this.rankEl.querySelector('circle'); this.rankB = this.rankEl.querySelector('b'); this.comboEl = el(H, 'h-combo'); this.banEl = el(H, 'h-banner'); this.go = el(H, 'h-go', ico('up', 48));
    this.railEl = el(H, 'h-rail', '<div class="rw"></div><div class="ks"></div>'); this.nm = this.railEl.children[0]; this.ks = this.railEl.children[1]; this.fin = el(H, 'h-fin', ico('tap', 38)); this.says = []; this.tags = []; this.ars = Array.from({ length: 6 }, () => el(H, 'h-ar', '<svg viewBox="0 0 30 30"><path d="M27 15 9 5l4 10-4 10z" fill="#ffc861" stroke="#2a1408" stroke-width="2"/></svg>'));
    this.hints = {}; this.hintOn = null; this.seq = null; this.goldT = 0; this.rkey = ''; this.line = null; this.last = {};
    const M = this.menu = el(R, 'm', `<div><h1>${BI(this, '暫停', 'Paused')}</h1><button class="a" data-a="go">${BI(this, '繼續', 'Resume')}</button><div class="r"><button data-a="re">${BI(this, '從這一段重來', 'Restart this part')}</button><button data-a="new">${BI(this, '從頭', 'Start over')}</button></div><div class="r"><button data-a="num"></button><button data-a="home">${BI(this, HOME.zh, HOME.en)}</button></div><p>改編自《三國演義》，主角是虛構的，戰役順序與人物相遇經過改編。</p></div>`); const num = M.querySelector('[data-a=num]'), lab = () => { num.innerHTML = BI(this, g.opt.num ? '傷害數字：開' : '傷害數字：關', `Damage numbers: ${g.opt.num ? 'on' : 'off'}`); }; lab();
    M.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; g.sfx.play('uiTap'); if (a === 'home') return void (location.href = HOME.url); if (a === 'num') { g.opt.num = !g.opt.num; try { localStorage.setItem('bz3.a.num', g.opt.num ? 1 : 0); } catch {} return lab(); } g.engine.resume(); if (a === 're') g.retry(); if (a === 'new') g.replay(); }); g.engine.on('pause', () => { M.classList.add('on'); this.hush(); }); g.engine.on('resume', () => M.classList.remove('on'));
    this.loseEl = el(R, 'lose'); this.loseEl.addEventListener('click', e => { if (e.target.closest('.hm')) return void (location.href = HOME.url); if (e.target.closest('button')) { g.sfx.play('uiOk'); g.retry(); } });
    // 敵將：血條＋架勢條、喊招的橫幅和頭上的話框、對話
    this.boss = el(H, 'h-boss', `<b${nz ? ' class="en"' : ' data-zh="程遠志"'}>${nz ? 'Cheng Yuanzhi' : this.t('程遠志')}</b><div class="h-bar"><s></s><u></u></div><div class="h-bar p"><u></u></div>`); const q = this.boss.children; this.bS = q[1].children[0]; this.bU = q[1].children[1]; this.bP = q[2].firstChild; this.openEl = el(H, 'h-open', `${nz ? ico('axe', 30) : `<b data-zh="破綻">${this.t('破綻！')}</b>`}<small>Now! Hit him!</small><s></s>`); this.callEl = el(H, 'h-call'); this.bub = el(H, 'h-bub'); this.subEl = el(H, 'h-sub'); this.callT = this.subT = 0;
  }
  t(s) { return zh.show(s); }
  // ── 下中一列：上面是招名（打出的字亮起來），下面是按法（按過的打勾、下一顆亮橘色）。看按法只看這裡 ──
  rail(r) { this.goldT = 0; this.solo = null; this.fresh = false; this.rkey = ''; this.g.sfx.play('glyph', { vol: .5 }); if (r.done && !r.idiom && !r.partial && r.done.zh.length === 2) { this.solo = r.done.zh; this.goldT = .5; this.rkey = ''; } }
  railSet() { this.goldT = 0; this.solo = null; this.fresh = false; this.rkey = ''; }
  gold(first) { this.goldT = .8; this.fresh = first; this.rkey = ''; }
  break() { if (this.goldT > 0) return; this.rkey = ''; }
  // 接下來要教哪一招：軍令 → 正在示範的 → 場上亮著的弱點字 → 最少打出過的
  aim(n) {
    const g = this.g, L = n.lines.filter(l => !l.partial && l.keys.length > n.d && l.w.length > 1), by = w => w && L.find(l => l.w === w), home = n === g.chain.home; let l = by(g.order?.shown) || by(this.seq?.w); if (!l) for (const c of g.chain.hot) if (l = by(NEED[c])) break;
    if (l || home) return l || null; if (this.line && L.includes(this.line)) return this.line; return L.filter(l => l.w.length === 4).sort((a, b) => zh.heard(a.w) - zh.heard(b.w))[0] || L[0] || null;
  }
  railTick(dt) {
    const g = this.g, C = g.chain, n = C.node, R = this.railEl; if (this.goldT > 0 && (this.goldT -= dt) <= 0) { this.solo = null; this.fresh = false; this.rkey = ''; }
    const off = g.hero.st === 'musou' || !!g.scene, gold = this.goldT > 0, key = off ? 'x' : gold ? 'g' + this.fresh + this.solo : this.nid(n) + '|' + [...C.hot].join('') + '|' + (g.order?.shown || '') + (this.seq?.w || ''); if (key === this.rkey) return; this.rkey = key; this.next(''); if (off) { R.classList.remove('on'); return; } let l = this.line, lit = 9, d = 9;
    if (!gold) { const t = this.aim(n); if (t) { l = t; d = n.d; lit = C.cells.length; } else if (n.d > 0 && n.end && n.end.w.length === 4 && !n.end.partial) l = n.end; else l = null; this.line = l; } else if (this.solo) l = { w: this.solo, keys: '', from: 'stand' };
    R.classList.toggle('on', !!l); R.classList.toggle('gold', gold); if (!l) return; if (!gold && l.keys[d] && (this.seq?.w === l.w || g.order?.shown === l.w || [...C.hot].some(c => NEED[c] === l.w))) this.next(l.keys[d]); const all = zh.heard(l.w) > 0 || gold || this.seq?.w === l.w || g.order?.shown === l.w, nz = this.nz;
    if (all && !nz) this.nm.dataset.zh = l.w; else delete this.nm.dataset.zh;      // 「字」模式查得到：整個詞揭露了就查整個詞，沒揭露的只能查看得到的那幾個字
    this.nm.innerHTML = (this.fresh ? `<em>${nz ? ico('star', 18) : this.t('新招！')}</em>` : '') + [...l.w].map((c, i) => `<span class="${i < lit ? 'on' : ''}"${!nz && !all && (i < lit || C.hot.has(c)) ? ` data-zh="${c}"` : ''}>${nz ? zh.icon(c) || '·' : all || i < lit || C.hot.has(c) ? this.t(c) : '□'}</span>`).join(''); if (this.fresh) re(this.nm, 'new'); else this.nm.classList.remove('new');
    const pre = PRE[l.from], chip = (k, s) => `<u class="${s}"${nz ? '' : ` data-zh="${k === 'B' ? '擋' : k === 'D' ? '閃' : KEYNAME[k]}"`}>${nz ? ico(k === 'B' ? 'shield' : k === 'D' ? 'dodge' : k === 'L' ? 'sword' : 'axe', 20) : this.t(k === 'B' ? '擋' : k === 'D' ? '閃' : KEYNAME[k])}</u>`; this.ks.innerHTML = (pre ? chip(pre, 'ok') : '') + [...l.keys].map((k, i) => chip(k, i < d ? 'ok' : i === d ? 'nx' : '')).join('');
  }
  // 弱點字亮著、軍令、正在教一招的時候：下一顆該按的鈕自己發亮（看不懂字也知道按哪顆）
  next(k) { if (this.nk === k) return; const b = k => (k ? this.g.input.button(k) : null); b(this.nk)?.set({ glow: false }); this.nk = k; b(k)?.set({ glow: true }); }
  nid(n) { return n._id ??= (this._n = (this._n || 0) + 1); }
  // ── 頭上的弱點字：提示的時候是空心的，真的打成了才填滿 ──
  tag(ch, at, { color = 'cyan', h = .5 } = {}) {
    const e = document.createElement('div'), t = { e, at, h, visible: true, t: 0, remove: () => { t.gone = true; e.remove(); this.tags = this.tags.filter(x => x !== t); }, hit: keep => { if (t.done) return; t.t = keep ? .3 : .42; t.done = !keep; t.visible = true; const p = at(t.p || (t.p = {})); t.fix = keep ? null : { x: p.x, y: p.y, z: p.z }; re(e, 'hit'); } }; e.className = 'h-tag'; this.el.prepend(e); e.dataset.c = e.textContent = ch; if (!this.nz) e.dataset.zh = ch; e.style.setProperty('--c', COL[color] || color); this.tags.push(t); return t;
  }
  tagTick(dt) {
    const g = this.g, cam = g.engine.camera, H = innerHeight / (2 * Math.tan(cam.fov * Math.PI / 360)); for (const t of [...this.tags]) { if (t.t > 0 && (t.t -= dt) <= 0) { if (t.done) { t.remove(); continue; } t.e.classList.remove('hit'); } let on = t.visible; if (on) { const p = t.fix || t.at(t.p ||= {}), s = g.rig.toScreen(p, 0); on = s.on; if (on) { const c = cam.position, k = t.h * H / Math.max(1, Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)) / 40; t.e.style.transform = `translate(${s.x.toFixed(1)}px,${Math.max(s.y, 74).toFixed(1)}px) scale(${k.toFixed(3)})`; } } if (on !== t.on) { t.on = on; t.e.style.display = on ? 'block' : 'none'; } }
  }
  // ── 提示：只讓該按的鈕發亮，加一根手指。同一個提示給三次還沒照做就不再出現 ──
  hint(id, why, sec = 1.6) { const H = this.hints[why] ||= { n: 0, ok: false }; if (H.ok || H.n >= 3 || this.hintOn) return false; H.n++; const b = this.g.input.button(id); b.set({ glow: true }); this.hintOn = { id, why, t: sec, b }; this.fin.classList.add('on'); this.place(this.fin, b); return true; }
  done(why) { (this.hints[why] ||= { n: 0, ok: false }).ok = true; if (this.hintOn?.why === why) this.clearHint(); }
  clearHint() { const h = this.hintOn; if (!h) return; h.b.set({ glow: this.nk === h.id }); this.hintOn = null; this.fin.classList.remove('on'); }
  place(e, b) { e.style.left = b.cx + b.r * .15 + 'px'; e.style.top = b.cy + b.r * .1 + 'px'; }
  // 示範一招：在下中那一列把整串按法亮出來
  show(seq, why) { const H = this.hints[why] ||= { n: 0, ok: false }, l = this.g.chain.def.lines.find(l => l.keys === seq && l.from === 'stand' && l.w.length === 4); if (H.ok || H.n >= 3 || !l) return; H.n++; this.seq = { w: l.w, why, left: 9 }; }
  hideShow(why) { if (this.seq && (!why || this.seq.why === why)) this.seq = null; }
  tellHint(f) { if (f.type === 'elite') { if (f.dist < 5) this.hint('B', 'elite', .9); return; } if (f.dist < 4 || f.type === 'archer') this.hint(f.type === 'shield' ? 'D' : 'B', f.type === 'shield' ? 'dodge' : 'guard', f.type === 'archer' ? 1.2 : .7); }
  shieldHint() { this.g.shieldBounce = (this.g.shieldBounce || 0) + 1; if (this.g.shieldBounce >= 2) this.show('LLH', 'duan'); }
  // ── 其他 ──
  // 整片紅邊算大面積閃光，跟 fx 共用額度（0.35 秒最多一次）；被擋下來就只剩血條和主角身邊的小紅標，標記指向打你的人
  hurt(dir) { const y = this.g.rig.yaw, c = Math.cos(y), n = Math.sin(y), r = -c * dir.x + n * dir.z, f = n * dir.x + c * dir.z, p = this.g.hero.pos, q = this.g.rig.toScreen({ x: p.x, y: p.y + 1, z: p.z }); this.hurtDir.style.transform = `translate(${q.x}px,${q.y}px) rotate(${Math.atan2(-r, -f)}rad)`; re(this.hurtDir, 'on'); if (!this.g.fx._flashOk()) return; this.hurtEl.style.setProperty('--hx', 50 + r * 38 + '%'); this.hurtEl.style.setProperty('--hy', 50 - f * 38 + '%'); re(this.hurtEl, 'on'); }
  combo(n, sum = 0) { const e = this.comboEl; if (n < 2) return e.classList.remove('on'); e.innerHTML = n + (this.nz ? '' : '<small>連</small>'); e.innerHTML += `<em>${this.nz ? 'Total' : '共'} ${Math.round(sum)}</em>`; e.classList.add('on'); re(e, 'pop'); }
  rank(i, k, up) { this.rankEl.classList.toggle('on', i > 0 || k > .02); this.ring.style.strokeDashoffset = 151 * (1 - k); if (this.last.r !== i) { this.last.r = i; this.rankB.textContent = i ? this.t(RANKS[i]) : ''; if (up) re(this.rankEl, 'up'); } }
  banner(t) { this.banEl.textContent = t; if (!this.nz) this.banEl.dataset.zh = ''; re(this.banEl, 'on'); }
  // 正中間偏上的紅色大警告（火車）
  alarm(t, en, sec = 1.4) { this.alEl ||= el(this.el, 'h-alarm'); this.alEl.innerHTML = this.nz ? ico('alert', 44) : `<b data-zh="${t}">${this.t(t)}</b><small>${en}</small>`; this.alEl.style.animationDuration = sec + 's'; re(this.alEl, 'on'); }
  // 主角喊一句（無雙）
  shoutHero(t, sec = 1) { this.says = this.says.filter(s => s.foe !== this.g.hero || (s.e.remove(), false)); this.say(this.g.hero, t, sec); this.says.at(-1)?.e.classList.add('me'); }
  say(foe, text, sec = 1.2, en = '') { if (this.says.length > 2) return; const e = el(this.el, 'h-say'); if (this.nz) e.innerHTML = en ? `<small>${en}</small>` : ico('alert', 20); else { e.textContent = text; if (en) e.insertAdjacentHTML('beforeend', `<small>${en}</small>`); } this.says.push({ e, foe, t: sec }); }
  hush(foe) { this.says = this.says.filter(s => foe && s.foe !== foe || (s.e.remove(), false)); }
  // ── 敵將 ──
  bossBar(b) { this.b = b; this.boss.classList.toggle('on', !!b); this.el.classList.toggle('duel', !!b); this.last.bh = this.last.bp = -1; if (!b) this.open(false); }
  // 敵將破綻：貼在他的血條下面，橫線縮完就沒了
  open(on) { if (on) { re(this.openEl, 'on'); this.uncall(); } else this.openEl.classList.remove('on'); }
  bossCut() { re(this.boss, 'cut'); }
  // 喊招：第 0 毫秒，畫面上方大橫幅＋頭上話框。白底盾牌＝可以擋；紅底叉叉＝要閃
  call(who, A, sec) {
    const w = A.zh.replace(/！/g, ''), sign = A.kind === 'red' ? 'cross' : A.kind === 'block' ? 'shield' : 'flag', en = this.nz ? '' : zh.english(w) ? `<small>${A.en}</small>` : '', h = ico(sign, 34) + (this.nz ? ico(WORD_ICON[w] || 'alert', 40) : `<b data-zh="${w}">${this.t(A.zh)}</b>` + en); this.callEl.innerHTML = h; this.bub.innerHTML = ico(sign, 17) + (this.nz ? ico(WORD_ICON[w] || 'alert', 20) : `<b data-zh="${w}">${this.t(A.zh)}</b>`); for (const e of [this.callEl, this.bub]) { e.classList.remove('block', 'red', 'call'); e.classList.add(A.kind); re(e, 'on'); } this.callT = sec; this.callWho = who; this.hush(who); if (!this.nz && zh.word(w)) zh.seen(w);
  }
  uncall(who) { if (who && this.callWho !== who) return; this.callT = 0; this.callWho = null; this.callEl.classList.remove('on'); this.bub.classList.remove('on'); }
  tellBoss(b, A) { this.hint(A.kind === 'red' || b.mv === '突刺' ? 'D' : 'B', A.kind === 'red' ? 'red' : 'white', .9); }
  // 台詞：畫面下方，不蓋按鈕。中文在上、英文小字在下
  // soft：旁白，第一個敵人靠近就自己收掉
  // 橫式紅牌和對話同一個位置：要讀的話一出來，紅牌就收
  sub(who, s, en = '', sec = 2, soft = false) { this.alEl?.classList.remove('on'); this.soft = soft; this.subEl.innerHTML = (who ? `<i>${this.nz ? '' : this.t(who)}</i>` : '') + `<div>${this.nz ? '' : `<b>${zh.ruby(zh.fill(s), { reading: 'none' })}</b>`}<small>${zh.fill(en, true)}</small></div>`; this.subT = sec; re(this.subEl, 'on'); this.subB = this.subEl.offsetTop + this.subEl.offsetHeight; }
  lose(on, by) {
    if (on) { const k = by?.kind, [i, z, e] = by?.red ? ['cross', '紅光要閃！', 'Red light: dodge!'] : k === '橫掃' ? ['shield', '白光可以擋！', 'White light: block!'] : k === '突刺' ? ['dodge', '往旁邊閃！', 'Dodge to the side!'] : k === 'arrow' ? ['shield', '箭也擋得掉！', 'You can block arrows!'] : k === 'bash' ? ['dodge', '盾牌撞過來，閃！', 'Shield charge: dodge!'] : ['shield', '刀亮的時候，按「擋」！', 'Blade flashes: block!']; this.loseEl.innerHTML = `<div><p>${ico(i, 30)}${this.nz ? '' : `<b data-zh="${z}">${this.t(z)}</b>`}<small>${e}</small></p><button class="a">${ico('retry', 30)} ${BI(this, '再來！', 'Try again')}</button>${HM(this)}</div>`; } this.loseEl.classList.toggle('on', on);
  }
  frame(dt) {
    const g = this.g, h = g.hero, L = this.last, set = (k, v, f) => { if (L[k] !== v) { L[k] = v; f(v); } }; if (!h) return; set('hp', h.hp / 1000, v => { this.hpU.style.transform = this.hpS.style.transform = `scaleX(${v})`; this.bars.classList.toggle('h-low', v < .3); }); set('g', Math.round(h.guard) / 100, v => { this.gU.style.transform = `scaleX(${v})`; }); set('m', Math.round(h.ink) / 100, v => { this.mU.style.transform = `scaleX(${v})`; }); const B = this.b; if (B) { set('bh', Math.max(0, B.hp) / B.hpMax, v => { this.bU.style.transform = this.bS.style.transform = `scaleX(${v})`; }); set('bp', Math.round(B.posture) / 200, v => { this.bP.style.transform = `scaleX(${v})`; }); const p = this.callT > 0 && B.alive && g.rig.toScreen({ x: B.c.root.position.x, y: B.c.root.position.y + 2.5, z: B.c.root.position.z }); if (p) { const low = p.y < 128; this.bub.style.left = p.x + (low ? (p.x < innerWidth / 2 ? -78 : 78) : 0) + 'px'; this.bub.style.top = (low ? Math.max(p.y + 34, 134) : p.y) + 'px'; this.bub.style.opacity = p.on && !(p.y < 190 && Math.abs(p.x - innerWidth / 2) < 230) ? '' : 0; } } if (this.callT > 0 && (this.callT -= dt) <= 0) this.uncall(); if (this.subT > 0 && ((this.subT -= dt) <= 0 || this.soft && g.foes.some(f => f.alive && (f.dist < 3 || f.st === 'tell')))) { this.subT = 0; this.subEl.classList.remove('on'); } const left = B ? 0 : g.left; set('foe', left, v => { this.foe.innerHTML = v ? ico('saber', 20) + '<b>' + v + '</b>' : ''; });
    const O = g.boss; if (O && this.openEl.classList.contains('on')) { if (O.st === 'break') this.openK = Math.min(1, Math.max(0, O.recT / (O.breakLen || 4))); this.openEl.lastChild.style.transform = `scaleX(${(this.openK ?? 1).toFixed(3)})`; }
    this.railTick(dt); this.tagTick(dt); if (this.seq && (this.seq.left -= dt) <= 0) this.seq = null; if (this.hintOn) { if ((this.hintOn.t -= dt) <= 0) this.clearHint(); else this.place(this.fin, this.hintOn.b); }
    for (let i = this.says.length; i--;) { const s = this.says[i]; s.t -= dt; const p = g.rig.toScreen({ x: s.foe.pos.x, y: s.foe.pos.y + 2.35, z: s.foe.pos.z }); s.e.style.left = p.x + 'px'; s.e.style.top = Math.max(p.y, g.order?.cur ? g.order.el.offsetTop + g.order.el.offsetHeight + 46 : this.subT > 0 ? (this.subB || 92) + 46 : 92) + 'px'; s.e.style.display = p.on ? '' : 'none'; if (s.t <= 0 || !s.foe.alive) { s.e.remove(); this.says.splice(i, 1); } }
    let n = 0; for (const f of g.foes) { if (!f.alive || n >= this.ars.length) continue; const p = g.rig.toScreen({ x: f.pos.x, y: f.pos.y + 1, z: f.pos.z }, 30); const hid = p.on && f.dist < 6 && hidden(g.engine.camera, f.pos); if (p.on && !hid) continue; if (hid) { p.y = innerHeight - 34; p.angle = Math.PI / 2; } const a = this.ars[n++], hot = f.st === 'tell'; a.style.display = 'block'; a.style.left = p.x + 'px'; a.style.top = p.y + 'px'; a.style.opacity = hot ? '' : .55; a.classList.toggle('hot', hot); a.firstChild.style.transform = `rotate(${p.angle}rad)`; } for (; n < this.ars.length; n++) this.ars[n].style.display = 'none'; this.go.classList.toggle('on', !!g.goOn);
  }
}
const COL = { cyan: '#6fe6f5', orange: '#ff9b3c', white: '#ffffff', gold: '#ffc83a', red: '#ff5a3c' };
