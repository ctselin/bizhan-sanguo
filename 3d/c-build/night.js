// 黃昏到夜戰的導演：軍令、紅點、箭頭、出兵、聽懂了、下一波倒數、快照。時間都用世界時間（慢動作會一起慢）。
import { THREE, clamp } from '../core/engine.js';
import * as SAVE from '../core/save.js';
import * as zh from '../core/zh.js';
import { GATES, SEEDS, DUSK, WAVES, NEWS, DOT, ARROW, MAXFOE, UNIT, ORDERS, TORCH } from './data/waves.js';
import { height } from './world.js';
import { Boss } from './boss.js';
import { TUNE, FLAG } from './data/level1.js';
import { cry } from './data/glyphs.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), q = new URLSearchParams(location.search), engineNext = (g, fn) => g.engine.after(.05, fn);
export class Night {
  constructor(g) { this.g = g; const s = +q.get('seed') || (SAVE.load().best.c ? 1 + Math.floor(Math.random() * 6) : 1); this.layout(s); this.reset(); this.tries = 0; g.on('done', o => this._built(o)); }
  layout(s) { this.seed = s; const L = SEEDS[(s - 1 + 600) % 6]; this.at = { A: L[0], B: L[1], C: L[2] }; }
  reset() { this.on = this.started = false; this.t = 0; this.i = 0; this.q = []; this.base ||= {}; this.squads = []; this.W = WAVES.map(w => ({ S: w.t, w })); this.told = {}; this.know = {}; this.lit = {}; this.boss = null; this.won = false; this.wonT = null; this.news = null; this.said = 0; this.done = false; }
  gate(k) { return GATES[this.at[k]]; }
  // 左上那一行：現在最該管的是哪一隊（離帥旗最近的；波才在場就是他）。沒有敵人時叫你補洞
  line(force) {
    if (!this.on || this.won || this.g.over) return; let s = null, b = 1e9; for (const q of this.squads) for (const c of q.list) if (c.alive && c.data.hp > 0 && !c.data.pit) { const f = q.kind === 'boss' ? -1 : Math.hypot(c.pos.x, c.pos.z); if (f < b) { b = f; s = q; } } const w = this.W[this.i], n = !s && w?.dot ? w.w.sq[0] : null, k = s ? s.k + s.kind : n ? this.at[n[0]] + n[1] : this.started ? 'fix' : 'dusk'; if (k === this.lk && !force) return; this.lk = k;
    if (s || n) this.g.ui.battle(s ? s.G : this.gate(n[0]), UNIT[s ? s.kind : n[1]]); else if (k === 'fix') this.g.ui.goal('趁現在補洞！', 'Quick, fix the gaps!'); else this.g.ui.goal('天黑了要打仗！補洞、放陷阱', 'Night falls soon. Plug holes, set traps!');
  }
  // 這個入口現在有沒有敵人（或馬上要來）
  hot(d) { const w = this.W[this.i]; return !!(w?.dot && w.w.sq.some(q => this.at[q[0]] === d)) || this.squads.some(s => s.k === d && (this.q.includes(s) || s.list.some(c => c.alive && c.data.hp > 0 && !c.data.pit))); }
  load() {
    const g = this.g, E = g.engine; const s = new THREE.Shape(); s.moveTo(0, 2.2); s.lineTo(1.5, .3); s.lineTo(.65, .3); s.lineTo(.65, -2); s.lineTo(-.65, -2); s.lineTo(-.65, .3); s.lineTo(-1.5, .3); const geo = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI), mat = new THREE.MeshBasicMaterial({ color: 0xff2a1c, transparent: true, opacity: .9, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); this.arrows = {}; this.torch = {}; this.lamp = E.art.lamp(new THREE.Object3D(), { size: .001, radius: 9 }); E.stage.add(this.lamp); (g.torches ||= []).push(this.lamp); g.own(geo, mat);   // 主角手上的火光，夜裡才看得清楚自己周圍
    for (const k in GATES) this.base[k] = g.flow.path('foot', GATES[k].x * .97, GATES[k].z * .97).time;
    for (const k in GATES) {
      const G = GATES[k], m = new THREE.Mesh(geo, mat); m.userData.artSkip = true; m.renderOrder = 3; m.visible = false; m.rotation.y = Math.atan2(G.dx, G.dz); E.stage.add(m); this.arrows[k] = { m, t: 0, G };
      const T = this.torch[k] = []; for (const [x, z] of TORCH[k]) { const f = E.art.fire(.75); f.position.set(x, height(x, z) + 1.3, z); f.visible = false; E.art.untrackFire?.(f); E.stage.add(f); T.push(f); }
    }
  }
  // 路口沒有牆擋：這一隊用跑的，還會喊「沒有牆！衝啊！」。蓋了牆（要繞路或要拆）就恢復走的
  _rush() { const f = this.g.flow; for (const s of this.squads) if (s.wave < 3) { s.rush = f.path('foot', s.G.x * .97, s.G.z * .97).time <= this.base[s.k] * 1.06; if (s.rush && !s.more && s.wave > 0 && s.wave < 3 && this.q.includes(s)) { s.more = true; s.n += Math.ceil(s.n * TUNE.rushMore); } } }
  // ── 黃昏 ──
  dusk() {
    const g = this.g; this.reset(); this.on = true; g.phase = 'dusk'; if (g.hero.mode === 'act') g.cam(1.6); g.log('dusk', { seed: this.seed, at: this.at }); this.line(true); g.sfx.music.intensity(.25); g.sfx.play('gong', { vol: .8 }); g.sunMax = this.W[0].S; if (zh.nozh()) g.ui.say('天要黑了！', 'Night is coming! Build whatever you want!', 4); return this;
  }
  _orders() { if (zh.nozh()) return; while (this.said < ORDERS.length && this.t >= ORDERS[this.said].t) { const o = ORDERS[this.said++], A = this.gate('A'), B = this.gate('B'), C = this.gate('C'); this.told[o.k] = this.t; this.g.ui.order(o.k ? o.zh(this.gate(o.k)) : o.zh(A, B, C), 6); this.g.log('order', { k: o.k, gate: o.k ? this.at[o.k] : this.at.C, t: +this.t.toFixed(2) }); } }
  // 照軍令在那個入口的走廊裡蓋好兩件＝聽懂了
  _built(o) { if (!this.on) return; for (const k of ['A', 'B', 'C']) { if (this.told[k] === undefined || this.lit[k] || this.know[k] === true) continue; const b = this.gate(k).box; if (o.x < b[0] || o.x > b[2] || o.z < b[1] || o.z > b[3]) continue; this.know[k] = (this.know[k] || 0) + 1; if (this.know[k] >= 2) { this.know[k] = true; const g = this.g, G = this.gate(k); g.ink(25); g.ui.orderOff(); g.ui.say('好！你聽懂了。', 'Yes! You understood the order.', 3); g.sfx.play('perfect', { level: 3 }); { const p = g.hero.h.pos; g.fx.word(cry('聽懂了！'), V(p.x, 2.7, p.z), { size: 1.1, color: 'gold', hold: 1 }); g.fx.levelUp?.(V(p.x, 0, p.z), { ch: '' }); } g.log('understood', { k, gate: this.at[k] }); for (const w of [G.zh, G.place, UNIT[{ A: 'foot', B: 'horse', C: 'boss' }[k]].zh]) SAVE.word(w, 'fast'); } } }
  // ── 紅點（−8 秒）、火把、箭頭和墨線（−3 秒） ──
  _dot(w) { const g = this.g; w.dot = true; for (const [k, kind] of w.w.sq) { const d = this.at[k]; this.lit[k] = true; g.ui.dots[d] = { kind, t: 0 }; for (const f of this.torch[d]) if (!f.visible) { f.visible = true; g.engine.art.trackFire?.(f); } } g.sfx.play({ n: 'drumN', e: 'drumE', w: 'drumW' }[this.at[w.w.sq[0][0]]], { vol: .9 }); g.sunMax = Math.max(1, w.S - this.t); g.log('dot', { wave: this.i + 1, t: +this.t.toFixed(2) }); }
  _arrow(w) { const g = this.g; w.arrow = true; for (const [k, kind] of w.w.sq) { const d = this.at[k]; this.arrows[d].t = ARROW + 2.5; g.paths.gate(d, kind === 'horse' || kind === 'boss' ? 'horse' : 'foot', true); } g.sfx.music.stinger?.('wave'); g.log('arrow', { wave: this.i + 1, t: +this.t.toFixed(2) }); }
  _go(w) {
    const g = this.g; w.out = true; if (!this.started) { this.started = true; g.ui.say('我躺著看，你加油。', "I'll lie here and watch. Good luck.", 3.4); } g.phase = 'wave' + (this.i + 1); g.sfx.music.intensity(.5); g.log('wave', { n: this.i + 1, t: +this.t.toFixed(2) });
    engineNext(g, () => this._rush()); for (const [k, kind, n] of w.w.sq) { const s = { kind, k: this.at[k], G: this.gate(k), wave: this.i, n, list: [], cd: 0 }; this.squads.push(s); this.q.push(s); s.flag = g.flags.add(kind, () => { const c = s.list.find(c => c.alive && c.data.hp > 0 && !c.data.pit); if (c) { const f = c.fwd; return { x: c.root.position.x - f.x * .3 + f.z * .3, y: c.root.position.y - .1, z: c.root.position.z - f.z * .3 - f.x * .3 }; } return s.n > 0 ? { x: s.G.x, y: 0, z: s.G.z } : null; }); } this.i++; const N = this.W[this.i]; if (N) g.sunMax = Math.max(1, N.S - this.t);
  }
  _feed(dt) { const g = this.g; for (let i = this.q.length; i--;) { const s = this.q[i]; if ((s.cd -= dt) > 0) continue; let on = g.foes.list.filter(c => c.data.hp > 0).length; const m = Math.min(s.n, s.kind === 'horse' ? 2 : 3); if (on + m > MAXFOE) continue; s.cd = s.kind === 'horse' ? .8 : .6; for (let j = 0; j < m; j++) { const o = (j - (m - 1) / 2) * s.G.half * .9 + g.engine.rng.range(-.15, .15), c = s.kind === 'boss' ? (this.boss = new Boss(g, s.G.x * .76, s.G.z * .76, s)).c : g.foes.spawn(s.G.x - s.G.dz * o, s.G.z + s.G.dx * o, { wave: s.wave, squad: s, gate: s.k, kind: s.kind }); s.list.push(c); } s.n -= m; g.log('spawn', { n: m, kind: s.kind, gate: s.k }); if (s.n <= 0) { this.q.splice(i, 1); g.sfx.play('hey', { pos: V(s.G.x, 1, s.G.z) }); } } }
  left(i) { return this.q.some(s => s.wave === i) || this.g.foes.list.some(c => c.data.wave === i && c.data.hp > 0); }
  tick(dt) {
    if (!this.on) return; const g = this.g; this.t += dt; const t = this.t, w = this.W[this.i]; this._orders(); if (this.won) return;
    if (w) { let free = this.i > 0 && !this.left(this.i - 1); if (w.w.boss) { if (this.news === null && (free || t >= NEWS.t)) { this.news = t; w.S = t + NEWS.lead; const G = this.gate('C'); this.told.C = t; delete this.lit.C; if (this.know.C !== true) this.know.C = 0; if (zh.nozh()) g.ui.say('', 'Someone big is coming!', 5); else g.ui.order(NEWS.zh(G), 7); g.sfx.play('gong', { vol: .8 }); g.sunMax = NEWS.lead; g.log('order', { k: 'boss', gate: this.at.C, t: +t.toFixed(2) }); } if (this.news === null) w.S = 1e9; free = false; } if (!w.dot && (t >= w.S - DOT || free)) { w.S = free ? Math.min(w.S, t + DOT) : w.S; this._dot(w); } if (w.dot && !w.arrow && t >= w.S - ARROW) this._arrow(w); g.sunT = w.S > 1e8 ? null : Math.max(0, w.S - t); if (t >= w.S) this._go(w); }
    else { g.sunT = null; if (!this.done && !this.left(this.i - 1)) { this.done = true; g.log('clear', { wave: this.i }); } }
    this._feed(dt); if (this.on && (this._r = (this._r || 0) - dt) <= 0) { this._r = .5; this._rush(); this.line(); for (const s of this.squads) if (s.rush && !s.cry) { const c = s.list.find(c => c.data.hp > 0 && Math.hypot(c.pos.x, c.pos.z) < 15); if (c) { s.cry = true; if (this.W[s.wave]) this.W[s.wave].rushed = true; g.foes.say(c, '沒有牆！衝啊！', 'red', 2); g.sfx.play('shout', { pos: c.pos, level: 3 }); g.log('rush', { gate: s.k }); } } }
    // 有牆擋著打完一波：簡雍把帥旗補一補（+30）
    for (let j = 0; j < Math.min(this.i, 3); j++) { const v = this.W[j]; if (v.fixed || !v.out || this.left(j)) continue; v.fixed = true; if (!v.rushed && g.flagHp > 0 && !g.over) { g.flagHp = Math.min(FLAG, g.flagHp + 30); g.fx.levelUp?.(V(0, .05, 0)); g.sfx.play('done', { level: 3 }); g.ui.say('牆有用！我把帥旗補好一點了。', 'Your walls worked! I patched up the flag.', 3); g.log('patch', { wave: j + 1 }); } }
    if (w && w.w.tip && !w.tip && t >= w.S - 4) { w.tip = true; g.ui.say(...w.w.tip, 4.5); }
    for (const s of this.squads) if (!s.seen && s.flag && Math.hypot(s.flag.p.x - g.hero.h.pos.x, s.flag.p.z - g.hero.h.pos.z) < 30) { s.seen = true; g.log('flagSeen', { kind: s.kind }); }
    
  }
  frame(dt) {
    const g = this.g, hp = g.hero.h.pos; this.lamp.position.set(hp.x, 1, hp.z); this.lamp.userData.flame.size = this.on ? Math.max(.001, clamp((this.t - 6) / 16) * .6) : .001; const T = this.on ? clamp(this.t / DUSK) : 0; if (this.on) { const k = this.t < DUSK ? .55 + .2 * T : clamp(.75 + (this.t - DUSK) / 14 * .23, 0, .98); if (Math.abs(k - (this._k ?? -1)) > .004) { this._k = k; g.engine.setTime(k); } }
    for (const k in this.arrows) { const a = this.arrows[k]; if (a.t > 0) { a.t -= dt; const s = 4 + (1 - (a.t * 1.3 % 1)) * 3; a.m.visible = a.t > 0; a.m.position.set(a.G.x + a.G.dx * s, height(a.G.x + a.G.dx * s, a.G.z + a.G.dz * s) + .12, a.G.z + a.G.dz * s); } else a.m.visible = false; }
  }
  clear() { for (const k in this.torch) for (const f of this.torch[k]) { f.visible = false; this.g.engine.art.untrackFire?.(f); } for (const k in this.arrows) this.arrows[k].t = 0; }
}
