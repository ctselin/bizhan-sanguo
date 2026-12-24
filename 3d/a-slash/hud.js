// 介面：血條、詞軌、招名預覽、氣勢、連擊、喊話泡泡、畫面外箭頭、提示手指、暫停選單。
import { inkTrack } from '../core/fx.js';
import * as zh from '../core/zh.js';
import { ico, FX_FONT, WORD_ICON } from './icon.js';
const el = (p, c, t = '') => { const e = document.createElement('div'); e.className = c; if (t) e.innerHTML = t; p.append(e); return e; }, re = (e, c) => { e.classList.remove(c); void e.offsetWidth; e.classList.add(c); };
// 詞軌的字：讀取時先全部畫好存起來，打鬥中只貼圖，不重算（一個字重算要 5～10 毫秒）
const GL = new Map(), DP = Math.min(3, window.devicePixelRatio || 1);
export async function cacheGlyphs(chars, style) {
  const l = [...new Set(chars)], t = inkTrack(document.createElement('div'), { n: l.length + 1, size: 44, style, font: FX_FONT }); GL.set('', t.cells[l.length].c); for (let i = 0; i < l.length; i++) { t.stamp(i, l[i]); GL.set(l[i], t.cells[i].c); if (i % 4 === 3) await new Promise(r => setTimeout(r, 0)); } await new Promise(r => setTimeout(r, 260));
}
class Rail {
  constructor(p) { this.ch = ['', '', '', '']; this.c = this.ch.map(() => { const d = el(p, 'h-c', '<canvas></canvas><canvas></canvas>'); for (const k of d.children) { k.width = k.height = Math.round(57 * DP); } this.put(d.children[0], ''); this.put(d.children[1], ''); return d; }); }
  put(k, ch) { const g = GL.get(ch) || GL.get('□') || GL.get(''), x = k.getContext('2d'); x.clearRect(0, 0, k.width, k.height); if (g) x.drawImage(g, 0, 0, k.width, k.height); }
  set(i, ch) { if (this.ch[i] === ch) return; const d = this.c[i], [a, b] = d.children, was = this.ch[i]; this.put(a, was); this.put(b, ch); this.ch[i] = ch; d.className = 'h-c'; void d.offsetWidth; d.classList.add(was ? 'swap' : 'stamp'); }
  clear() { this.c.forEach((d, i) => { if (this.ch[i] || d.className !== 'h-c') { this.ch[i] = ''; this.put(d.children[0], ''); this.put(d.children[1], ''); d.className = 'h-c'; } }); }
  out(c) { this.c.forEach((d, i) => { if (this.ch[i]) { this.put(d.children[0], ''); d.className = 'h-c'; void d.offsetWidth; d.classList.add(c); this.ch[i] = ''; } }); }
  get n() { return this.ch.filter(Boolean).length; }
}
export const RANKS = ['', '勇', '猛', '霸', '神'];

const HM = h => `<button class="hm">${h.nz ? 'Home' : h.t('首頁')}</button>`;      // 結算時回首頁
export class Hud {
  constructor(g) {
    this.g = g; const R = g.engine.root, H = this.el = el(R, 'h'), nz = this.nz = g.engine.nozh;
    this.hurtEl = el(H, 'h-hurt'); this.bars = el(H, 'h-bars', '<div class="h-bar"><s></s><u></u></div><div class="h-bar g"><u></u></div><div class="h-bar m"><u></u></div>'); const b = this.bars.children; this.hpS = b[0].children[0]; this.hpU = b[0].children[1]; this.gU = b[1].firstChild; this.mU = b[2].firstChild;
    this.foe = el(H, 'h-foe'); this.rankEl = el(H, 'h-rank', '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/></svg><b></b>'); this.ring = this.rankEl.querySelector('circle'); this.rankB = this.rankEl.querySelector('b'); this.comboEl = el(H, 'h-combo'); this.banEl = el(H, 'h-banner'); this.newEl = el(H, 'h-new'); this.go = el(H, 'h-go', ico('up', 48));
    this.railEl = el(H, 'h-rail'); this.track = new Rail(this.railEl); this.fin = el(H, 'h-fin', ico('tap', 38)); this.demo = el(H, 'h-demo'); this.says = []; this.ars = Array.from({ length: 6 }, () => el(H, 'h-ar', '<svg viewBox="0 0 30 30"><path d="M27 15 9 5l4 10-4 10z" fill="#ffc861" stroke="#2a1408" stroke-width="2"/></svg>'));
    this.hints = {}; this.hintOn = null; this.demoT = 0; this.seq = null; this.pvKey = ''; this.railT = 0; this.last = {};
    const M = this.menu = el(R, 'm', `<div><h1 data-zh>暫停</h1><button class="a" data-a="go">繼續</button><button data-a="re">從這一波重來</button><div class="r"><button data-a="num"></button><button data-a="home">首頁</button></div><p>改編自《三國演義》，主角是虛構的，戰役順序與人物相遇經過改編。</p></div>`); const num = M.querySelector('[data-a=num]'), lab = () => { num.textContent = '傷害數字：' + (g.opt.num ? '開' : '關'); }; lab();
    M.addEventListener('click', e => { const a = e.target.dataset?.a; if (!a) return; g.sfx.play('uiTap'); if (a === 'home') return void (location.href = '../index.html'); if (a === 'num') { g.opt.num = !g.opt.num; try { localStorage.setItem('bz3.a.num', g.opt.num ? 1 : 0); } catch {} return lab(); } g.engine.resume(); if (a === 're') g.retry(); }); g.engine.on('pause', () => { M.classList.add('on'); this.hush(); }); g.engine.on('resume', () => M.classList.remove('on'));
    this.loseEl = el(R, 'lose'); this.loseEl.addEventListener('click', e => { if (e.target.closest('.hm')) return void (location.href = '../index.html'); if (e.target.closest('button')) { g.sfx.play('uiOk'); g.retry(); } });
    // 敵將：血條＋架勢條、喊招的橫幅和頭上的話框、對話
    this.boss = el(H, 'h-boss', `<b${nz ? ' class="en"' : ' data-zh="程遠志"'}>${nz ? 'Cheng Yuanzhi' : this.t('程遠志')}</b><div class="h-bar"><s></s><u></u></div><div class="h-bar p"><u></u></div>`); const q = this.boss.children; this.bS = q[1].children[0]; this.bU = q[1].children[1]; this.bP = q[2].firstChild; this.callEl = el(H, 'h-call'); this.bub = el(H, 'h-bub'); this.subEl = el(H, 'h-sub'); this.callT = this.subT = 0;
  }
  t(s) { return zh.show(s); }
  // ── 詞軌：打出的字一個一個蓋上去 ──
  rail(r) { const cs = r.cells.slice(0, 4).map(c => this.nz ? zh.icon(c) || '□' : c), T = this.track; if (cs.length < T.n || !T.n) T.clear(); this.railEl.classList.add('on'); this.railEl.classList.remove('new'); this.railT = 0; cs.forEach((c, i) => T.set(i, c)); this.g.sfx.play('glyph', { vol: .5 }); }
  railSet(cs) { this.track.clear(); cs.forEach((c, i) => this.track.set(i, this.nz ? zh.icon(c) || '□' : c)); this.railEl.classList.toggle('on', cs.length > 0); this.railT = 0; }
  gold(first) { this.track.out('gold'); if (first) this.railEl.classList.add('new'); this.railT = .3; }
  break() { if (this.railT > 0) return; this.track.out('fade'); this.railT = .32; }
  // ── 兩顆攻擊鈕上方：再按一下會變成什麼字 ──
  preview(force) {
    const g = this.g, h = g.hero, P = g.chain.preview(), k = JSON.stringify([P.L?.chars, P.H?.chars, h.counterT > 0, g.demoing]); if (k === this.pvKey && !force) return; this.pvKey = k;
    for (const id of ['L', 'H']) { const b = g.input.button(id), p = P[id], ch = p && p.chars.length > 1 ? p.chars : []; b.set({ preview: ch.map(c => [...c.label][0] || '□').join(''), lit: ch.filter(c => c.lit).length, text: this.nz ? this.t(id === 'L' ? '斬' : '劈') : b.o.text }); [...b.el.querySelector('.pv').children].forEach((n, i) => { const c = ch[i]; n.style.color = c?.hot ? COL[c.color] || '#ffd36b' : ''; n.style.opacity = c?.hot ? 1 : ''; n.style.transform = c?.hot && !c.lit ? 'scale(1.18)' : ''; }); }
  }
  // ── 提示：只讓該按的鈕發亮，加一根手指。同一個提示給三次還沒照做就不再出現 ──
  hint(id, why, sec = 1.6) { const H = this.hints[why] ||= { n: 0, ok: false }; if (H.ok || H.n >= 3 || this.hintOn) return false; H.n++; const b = this.g.input.button(id); b.set({ glow: true }); this.hintOn = { id, why, t: sec, b }; this.fin.classList.add('on'); this.place(this.fin, b); return true; }
  done(why) { (this.hints[why] ||= { n: 0, ok: false }).ok = true; if (this.hintOn?.why === why) this.clearHint(); }
  clearHint() { const h = this.hintOn; if (!h) return; h.b.set({ glow: false }); this.hintOn = null; this.fin.classList.remove('on'); }
  place(e, b) { e.style.left = b.cx + b.r * .15 + 'px'; e.style.top = b.cy + b.r * .1 + 'px'; }
  // 示範一串按鍵：斬→劈→劈
  show(seq, why) { const H = this.hints[why] ||= { n: 0, ok: false }; if (H.ok || H.n >= 3) return; H.n++; this.seq = { seq, why, i: -1, t: 0, left: 9 }; this.demo.innerHTML = [...seq].map(k => `<i class="${k}">${this.t(k === 'L' ? '斬' : '劈')}</i>`).join('›'); this.demo.classList.add('on'); }
  hideShow(why) { if (this.seq && (!why || this.seq.why === why)) { this.seq = null; this.demo.classList.remove('on'); } }
  tellHint(f) { if (f.dist < 4 || f.type === 'archer') this.hint(f.type === 'shield' ? 'D' : 'B', f.type === 'shield' ? 'dodge' : 'guard', f.type === 'archer' ? 1.2 : .7); }
  shieldHint() { this.g.shieldBounce = (this.g.shieldBounce || 0) + 1; if (this.g.shieldBounce >= 2) this.show('LLH', 'duan'); }
  // ── 其他 ──
  hurt(dir) { const y = this.g.rig.yaw, c = Math.cos(y), n = Math.sin(y), r = -c * dir.x + n * dir.z, f = n * dir.x + c * dir.z; this.hurtEl.style.setProperty('--hx', 50 + r * 38 + '%'); this.hurtEl.style.setProperty('--hy', 50 - f * 38 + '%'); re(this.hurtEl, 'on'); }
  combo(n, sum = 0) { const e = this.comboEl; if (n < 2) return e.classList.remove('on'); e.innerHTML = n + (this.nz ? '' : '<small>連</small>'); e.innerHTML += `<em>${this.nz ? 'Σ' : '共'} ${Math.round(sum)}</em>`; e.classList.add('on'); re(e, 'pop'); }
  rank(i, k, up) { this.rankEl.classList.toggle('on', i > 0 || k > .02); this.ring.style.strokeDashoffset = 151 * (1 - k); if (this.last.r !== i) { this.last.r = i; this.rankB.textContent = i ? this.t(RANKS[i]) : ''; if (up) re(this.rankEl, 'up'); } }
  banner(t) { this.banEl.textContent = t; re(this.banEl, 'on'); }
  newMove(t) { this.newEl.textContent = t; re(this.newEl, 'on'); }
  say(foe, text, sec = 1.2) { if (this.says.length > 2) return; const e = el(this.el, 'h-say'); if (this.nz) e.innerHTML = ico('alert', 20); else e.textContent = text; this.says.push({ e, foe, t: sec }); }
  hush(foe) { this.says = this.says.filter(s => foe && s.foe !== foe || (s.e.remove(), false)); }
  // ── 敵將 ──
  bossBar(b) { this.b = b; this.boss.classList.toggle('on', !!b); this.el.classList.toggle('duel', !!b); this.last.bh = this.last.bp = -1; }
  bossCut() { re(this.boss, 'cut'); }
  // 喊招：第 0 毫秒，畫面上方大橫幅＋頭上話框。白底盾牌＝可以擋；紅底叉叉＝要閃
  call(who, A, sec) {
    const w = A.zh.replace(/！/g, ''), sign = A.kind === 'red' ? 'cross' : A.kind === 'block' ? 'shield' : 'flag', en = this.nz ? '' : zh.english(w) ? `<small>${A.en}</small>` : '', h = ico(sign, 34) + (this.nz ? ico(WORD_ICON[w] || 'alert', 40) : `<b data-zh="${w}">${this.t(A.zh)}</b>` + en); this.callEl.innerHTML = h; this.bub.innerHTML = ico(sign, 17) + (this.nz ? ico(WORD_ICON[w] || 'alert', 20) : `<b data-zh="${w}">${this.t(A.zh)}</b>`); for (const e of [this.callEl, this.bub]) { e.classList.remove('block', 'red', 'call'); e.classList.add(A.kind); re(e, 'on'); } this.callT = sec; this.callWho = who; this.hush(who); if (!this.nz && zh.word(w)) zh.seen(w);
  }
  uncall(who) { if (who && this.callWho !== who) return; this.callT = 0; this.callWho = null; this.callEl.classList.remove('on'); this.bub.classList.remove('on'); }
  tellBoss(b, A) { this.hint(A.kind === 'red' || b.mv === '突刺' ? 'D' : 'B', A.kind === 'red' ? 'red' : 'white', .9); }
  // 台詞：畫面下方，不蓋按鈕。中文在上、英文小字在下
  sub(who, s, en = '', sec = 2) { this.subEl.innerHTML = (who ? `<i>${this.nz ? '' : this.t(who)}</i>` : '') + `<div>${this.nz ? '' : `<b>${zh.ruby(zh.fill(s), { reading: 'none' })}</b>`}<small>${zh.fill(en, true)}</small></div>`; this.subT = sec; re(this.subEl, 'on'); }
  win(on) { this.loseEl.innerHTML = `<div><h1>${this.nz ? ico('star', 60) : this.t('打贏了！')}</h1><button class="a">${ico('retry', 26)} ${this.t('再戰')}</button>${HM(this)}</div>`; this.loseEl.classList.toggle('on', on); }
  lose(on, by) {
    if (on) { const k = by?.kind, [i, z, e] = by?.red ? ['cross', '紅光要閃！', 'Red light: dodge!'] : k === '橫掃' ? ['shield', '白光可以擋！', 'White light: block!'] : k === '突刺' ? ['dodge', '往旁邊閃！', 'Dodge to the side!'] : k === 'arrow' ? ['shield', '箭也擋得掉！', 'You can block arrows!'] : k === 'bash' ? ['dodge', '盾牌撞過來，閃！', 'Shield charge: dodge!'] : ['shield', '刀亮的時候，按「擋」！', 'Blade flashes: block!']; this.loseEl.innerHTML = `<div><p>${ico(i, 30)}${this.nz ? '' : `<b data-zh="${z}">${this.t(z)}</b>`}<small>${e}</small></p><button class="a">${ico('retry', 30)} ${this.t('再來')}${this.nz ? '' : '！'}</button>${HM(this)}</div>`; } this.loseEl.classList.toggle('on', on);
  }
  frame(dt) {
    const g = this.g, h = g.hero, L = this.last, set = (k, v, f) => { if (L[k] !== v) { L[k] = v; f(v); } }; if (!h) return; set('hp', h.hp / 1000, v => { this.hpU.style.transform = this.hpS.style.transform = `scaleX(${v})`; this.bars.classList.toggle('h-low', v < .3); }); set('g', Math.round(h.guard) / 100, v => { this.gU.style.transform = `scaleX(${v})`; }); set('m', Math.round(h.ink) / 100, v => { this.mU.style.transform = `scaleX(${v})`; }); const B = this.b; if (B) { set('bh', Math.max(0, B.hp) / B.hpMax, v => { this.bU.style.transform = this.bS.style.transform = `scaleX(${v})`; }); set('bp', Math.round(B.posture) / 200, v => { this.bP.style.transform = `scaleX(${v})`; }); const p = this.callT > 0 && B.alive && g.rig.toScreen({ x: B.c.root.position.x, y: B.c.root.position.y + 2.5, z: B.c.root.position.z }); if (p) { const low = p.y < 128; this.bub.style.left = p.x + (low ? (p.x < innerWidth / 2 ? -78 : 78) : 0) + 'px'; this.bub.style.top = (low ? Math.max(p.y + 34, 134) : p.y) + 'px'; this.bub.style.opacity = p.on ? '' : 0; } } if (this.callT > 0 && (this.callT -= dt) <= 0) this.uncall(); if (this.subT > 0 && (this.subT -= dt) <= 0) this.subEl.classList.remove('on'); const left = B ? 0 : g.left; set('foe', left, v => { this.foe.innerHTML = v ? ico('saber', 20) + '<b>' + v + '</b>' : ''; });
    if (this.railT > 0 && (this.railT -= dt) <= 0) this.railEl.classList.remove('on', 'new'); this.preview(); if (this.hintOn) { if ((this.hintOn.t -= dt) <= 0) this.clearHint(); else this.place(this.fin, this.hintOn.b); }
    const S = this.seq; if (S) { S.left -= dt; S.t -= dt; if (S.t <= 0) { S.i = (S.i + 1) % (S.seq.length + 1); S.t = S.i === S.seq.length ? .5 : .34; [...this.demo.querySelectorAll('i')].forEach((n, i) => n.classList.toggle('on', i === S.i)); } const b = g.input.button('H'); this.demo.style.right = g.engine.size.w - b.cx + b.r + 14 + 'px'; this.demo.style.top = b.cy - 72 + 'px'; if (S.left <= 0) this.hideShow(); }
    for (let i = this.says.length; i--;) { const s = this.says[i]; s.t -= dt; const p = g.rig.toScreen({ x: s.foe.pos.x, y: s.foe.pos.y + 2.35, z: s.foe.pos.z }); s.e.style.left = p.x + 'px'; s.e.style.top = p.y + 'px'; s.e.style.display = p.on ? '' : 'none'; if (s.t <= 0 || !s.foe.alive) { s.e.remove(); this.says.splice(i, 1); } }
    let n = 0; for (const f of g.foes) { if (!f.alive || n >= this.ars.length) continue; const p = g.rig.toScreen({ x: f.pos.x, y: f.pos.y + 1, z: f.pos.z }, 30); if (p.on) continue; const a = this.ars[n++], hot = f.st === 'tell'; a.style.display = 'block'; a.style.left = p.x + 'px'; a.style.top = p.y + 'px'; a.style.opacity = hot ? '' : .55; a.classList.toggle('hot', hot); a.firstChild.style.transform = `rotate(${p.angle}rad)`; } for (; n < this.ars.length; n++) this.ars[n].style.display = 'none'; this.go.classList.toggle('on', !!g.goOn);
  }
}
const COL = { cyan: '#6fe6f5', orange: '#ff9b3c', white: '#ffffff', gold: '#ffc83a', red: '#ff5a3c' };
