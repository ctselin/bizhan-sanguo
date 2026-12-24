// 波才：騎馬大刀。橫掃、衝鋒、號令輪流；被陷阱打下馬（或血剩一半）改步戰：橫掃、跳劈、號令。血歸零不死，喊「撤！明天再來！」。
import { THREE, clamp } from '../core/engine.js';
import * as zh from '../core/zh.js';
import { cry } from './data/glyphs.js';
import { Horse } from './horse.js';
import { height } from './world.js';
import { TUNE } from './data/level1.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), HP = 600;
export async function loadBoss(g) { const C = g.chars; await C.define('boss', { url: 'bocai.glb', scale: 1.12, dummy: { gear: 'none', detail: 2, color: 0x8a2a20 } });
  // 先生一個、裝上刀再收起來，載入時就畫過；登場那一格才不會卡
  const c = C.spawn('boss', { x: 0, z: 40 }); await c.equip('main', 'gear/bc_dao.glb'); const r = c.root; C.remove(c); g.engine.prewarm(() => r.parent ? [] : [r]); g.warmHorse = new Horse(g, true); g.warmHorse.root.visible = false; g.warmHorse.root.position.y = -40; g.shade.extra.delete(g.warmHorse); }
export class Boss {
  constructor(g, x, z, s) {
    this.g = g; this.F = g.foes; const c = this.c = g.chars.spawn('boss', { x, z, yaw: Math.atan2(-x, -z), scale: 1.12 }); c.attach({ group: g.G.ENEMY, mass: 9, r: .6 }); c.foe = true; c.equip('main', 'gear/bc_dao.glb').then(() => g.shade.off(c.root)); g.shade.off(c.root); c.blade = [.4, 1.9];
    Object.assign(c.data, { hp: HP, cd: 0, stun: 0, kind: 'boss', boss: this, mounted: true, gate: s.k, wave: s.wave, squad: s, tr: [], trT: 0, tint: new THREE.Color(1, 1, 1), long: 1.9, aggro: 0 }); const M = c.data.horse = g.warmHorse && !g.warmHorse.used ? g.warmHorse : new Horse(g, true); M.used = true; M.dead = false; M.free = undefined; g.shade.extra.add(M); M.play('idle', 0); this.F.horses.push(M); this.F.list.push(c); c.ring = g.rings.add({ x, z, r: 1.2, color: 0xe03a20 }); c.play('rideIdle', { fade: 0 });
    this.st = 'enter'; this.t = 0; this.n = 0; this.gap = 1.2; this.did = {}; this.traps = new Set(); this.burn = 0; this.w = null; this.intro();
  }
  get mounted() { return this.c.data.mounted; } get state() { return { hp: Math.max(0, Math.round(this.c.data.hp)), mounted: !!this.mounted, state: this.st, traps: [...this.traps] }; }
  // 登場：鏡頭過去 1.5 秒，點一下就跳過
  intro() { const g = this.g, c = this.c; g.night.bossT = g.night.t; g.log('boss', { gate: c.data.gate }); g.ui.boss(1); g.sfx.play('horn', { vol: 0 }); g.sfx.play('gong', { vol: 1 }); g.sfx.music.intensity(1); g.ui.shout('波才', 'BO CAI', 1.6); g.ui.line('波才', '這種柵欄也想擋我？', 'You think a fence can stop ME?', 3); const slow = g.engine.time.slow(.3, 1.5); g.view = V(c.pos.x * .97, 0, c.pos.z * .97 + .2); g.rig.set({ dist: 8.6, pitch: 47, lead: 0, portrait: { dist: 11, pitch: 50 } }, .5); const end = () => { if (this.st !== 'enter') return; this.st = 'go'; if (g.phase !== 'lost') g.view = null; slow?.cancel?.(); g.cam(); }; g.engine.after(1.5, end, g.engine.time.real); this.skip = end; }
  say(t, en, sec = 2.4) { this.g.ui.line('波才', t, en, sec); }
  hurt(d, nx, nz, { by = '', heavy = false } = {}) {
    const g = this.g, c = this.c, D = c.data; if (this.st === 'end') return; if (by === 'fire') { if ((this.burn += .5) > 8) return; this.trap('fire'); } if (by === 'tree') d = 60; if (by === 'jian') d = 2;
    D.hp -= d; D.lastBy = by; g.ui.boss(clamp(D.hp / HP)); g.fx.number(Math.round(d), V(c.pos.x, (this.mounted ? 3.1 : 2.3), c.pos.z), { key: c.uid, crit: heavy }); c.flash(by === 'fire' ? 0xff9040 : 0xffffff); if (by === 'hero') g.engine.time.hitstop(c, .04);
    if (D.hp <= 0) return this.finish(); if (this.mounted && (by === 'tree' || by === 'rock')) { this.trap(by); return this.fall(by, 2, nx, nz); } if (by === 'rock') { this.trap(by); this.down(1.5); c.body.push(nx, nz, 7); } else if (by === 'tree') { this.trap(by); this.down(1); } if (this.mounted && D.hp <= HP / 2) this.fall('half', 1.6, nx, nz);
  }
  // 每種陷阱第一次給特寫，也算進評分
  trap(k) { if (this.traps.has(k)) return; this.traps.add(k); const g = this.g, p = this.c.pos; g.engine.time.slow(.3, .5); g.focus = { x: p.x, z: p.z, k: .6, t: .9 }; g.log('bossTrap', { k }); g.ink(10); }
  // 踩到坑
  pit() { const g = this.g, c = this.c; this.trap('pit'); if (this.mounted) { this.hurtRaw(80); this.fall('pit', 2.5); } else { this.hurtRaw(40); this.down(2); } this.say('這個坑是誰挖的！', 'WHO dug this hole?!'); }
  hurtRaw(d) { const D = this.c.data; D.hp -= d; this.g.fx.number(d, V(this.c.pos.x, 2.8, this.c.pos.z), { key: this.c.uid, crit: true }); this.g.ui.boss(clamp(D.hp / HP)); if (D.hp <= 0) this.finish(); }
  // 落馬：人飛出去、馬自己跑掉
  fall(by, sec, nx = 0, nz = 0) {
    if (!this.mounted || this.st === 'end') return; const g = this.g, c = this.c, D = c.data, M = D.horse, s0 = M.seat, p = V(c.pos.x, 1.2, c.pos.z), f = c.fwd; this._stop(); D.mounted = false; D.horse = null; M.leave(by === 'pit' ? 'fall' : 'blocked', -f.x, -f.z, by === 'pit' ? 1.3 : 1.75); g.engine.tween(.22, k => { c.sink = -s0 * (1 - k); }, { done: () => { c.sink = 0; } }); c.body.ghost = false; c.body.vel.x = c.body.vel.z = 0;
    c.play('dismountFall', { fade: .06, next: 'poleIdle' }); this.st = 'down'; this.t = sec + .4; g.sfx.play('horseFall', { pos: p, level: 5 }); g.fx.debris(p, UP, 26, 6, 'wood', 2.4, 1.2); g.fx.dustRing(V(p.x, .05, p.z), 3); g.rig.shakePx(12, .4); g.fx.word(cry('落馬！'), V(p.x, 3, p.z), { size: 1.7, color: 'gold', hold: 1 }); g.engine.time.slow(.25, .7); g.focus = { x: p.x, z: p.z, k: .6, t: 1.3 }; g.log('bossDown', { by }); g.emit('unhorse', c, by); if (by === 'half') this.say('我的馬！', 'My horse!');
  }
  down(sec) { const c = this.c; this._stop(); this.st = 'down'; this.t = sec; c.play('hitF', { fade: .04, next: 'poleIdle' }); }
  _stop() { this.w?.end(); this.w = null; this.c.body.ghost = false; this.c.body.gravity = 1; this.hit = null; }
  _aim() { const h = this.g.hero, p = this.c.pos, d = this.c.distTo(h.h.pos); return h.down <= 0 && d < 8 ? { x: h.h.pos.x, z: h.h.pos.z, d, hero: true } : { x: 0, z: 0, d: Math.hypot(p.x, p.z), hero: false }; }
  // 選下一招：騎馬＝橫掃、衝鋒、號令；步戰＝橫掃、跳劈、號令。場上沒有步兵時號令改橫掃
  _pick() { const L = this.mounted ? ['charge', 'sweep', 'order'] : ['leap', 'sweep', 'order'], k = L[this.n++ % 3]; return k === 'order' && !this.F.list.some(c => !c.data.boss && !c.data.mounted && c.data.hp > 0) ? 'sweep' : k; }
  _anim(n, o) { this.c.play(n, { fade: .1, ...o }); }
  start(k, T) {
    const g = this.g, c = this.c, p = c.pos, l = Math.hypot(T.x - p.x, T.z - p.z) || 1, dx = (T.x - p.x) / l, dz = (T.z - p.z) / l; this.k = k; this.st = 'wind'; this.dx = dx; this.dz = dz; c.yaw = Math.atan2(dx, dz); c.body.vel.x = c.body.vel.z = 0; const at = V(p.x, 0, p.z), dir = V(dx, 0, dz);
    if (k === 'sweep') { this.t = .7; this.w = g.fx.warn({ shape: 'fan', pos: at, dir, r: 4, ang: 2.62, time: .7 }); if (this.mounted) { c.data.horse.play('idle', .15); this._anim('rideSlash'); } else this._anim('poleHeavy', { speed: .31 / .7 }); g.sfx.play('hum', { pos: p, level: 3 }); }
    if (k === 'charge') { this.t = 1; this.w = g.fx.warn({ shape: 'line', pos: at, dir, len: 15, w: 2.2, time: 1, fill: 'out' }); c.data.horse.play('charge', .1); this._anim('rideChargeStart'); g.ui.shout('衝！', 'CHARGE!', 1.1); g.sfx.play('shout', { pos: p, level: 5, pitch: -5 }); }
    if (k === 'leap') { this.t = .8; const n = Math.min(l, 9); this.to = { x: p.x + dx * n, z: p.z + dz * n, x0: p.x, z0: p.z }; this.w = g.fx.warn({ shape: 'circle', pos: V(this.to.x, 0, this.to.z), r: 3, time: .8 }); this._anim('jump', { next: 'fall' }); c.body.ghost = true; g.sfx.play('jump', { pos: p, level: 4 }); }
    if (k === 'order') { this.t = 1.2; const gate = this.F.list.some(q => !q.data.boss && !q.data.mounted && q.data.hp > 0 && g.build.grid.near(q.pos.x, q.pos.z, 9, o => /柵/.test(o.name))) && this.o !== 'gate'; this.o = gate ? 'gate' : 'hero'; const [a, b] = gate ? ['衝門！', 'SMASH THE WALL!'] : ['圍住他！', 'GET HIM!']; g.ui.shout(a, b, 1.6); if (this.mounted) { c.data.horse.play('idle', .15); this._anim('rideOrder'); } else this._anim('cheer', { loop: false }); g.sfx.play('shout', { pos: p, level: 5, pitch: -5 }); }
    g.log('telegraph', { id: c.uid, k });
  }
  strike() {
    const g = this.g, c = this.c, p = c.pos, h = g.hero, k = this.k, dx = this.dx, dz = this.dz; this.w = null;
    if (k === 'sweep') { g.sfx.swing(3, p); const hx = h.h.pos.x - p.x, hz = h.h.pos.z - p.z, d = Math.hypot(hx, hz); g.fx.dustRing(V(p.x + dx * 2, .05, p.z + dz * 2), 2.6); if (d < 4 && (hx * dx + hz * dz) / (d || 1) > .26) h.hurt(30, hx / (d || 1), hz / (d || 1), 8); for (const o of this._near(4)) if (((o.x - p.x) * dx + (o.z - p.z) * dz) > 0) g.build.hurt(o, 40, dx, dz); if (Math.hypot(p.x, p.z) < 4) g.hitFlag(12, c); this._rest(.55); }
    else if (k === 'charge') { this.st = 'rush'; this.t = 1.15; this.did = {}; c.play('rideCharge', { fade: .08 }); c.data.horse.play('gallop', .08, 1.8); c.body.ghost = true; g.sfx.play('dash', { pos: p, level: 5, pitch: -6 }); }
    else if (k === 'leap') { c.body.ghost = false; c.sink = 0; this._anim('airSlam', { next: 'poleIdle' }); g.fx.dustRing(V(p.x, .05, p.z), 3.4); g.fx.debris(V(p.x, .3, p.z), UP, 18, 6, 'stone', 1.6, 1); g.sfx.play('crack', { pos: p, level: 4 }); g.rig.shakePx(9, .3); if (c.distTo(h.h.pos) < 3) h.hurt(45, dx, dz, 9); for (const o of this._near(3)) g.build.hurt(o, 40, dx, dz); if (Math.hypot(p.x, p.z) < 3.4) g.hitFlag(12, c); this._rest(1.2, true); }
    else { this.F.order = { type: this.o, t: 6 }; g.log('bossOrder', { type: this.o }); const L = this.F.list.filter(q => !q.data.boss && !q.data.mounted && q.data.hp > 0); if (this.o === 'hero') for (const q of L) q.data.aggro = 6; g.engine.after(.3, () => L.slice(0, 6).forEach(q => q.data.hp > 0 && this.F.say(q, this.o === 'gate' ? '衝門！' : '圍住他！', 'red', 1.8))); this._rest(.2); }
  }
  _rest(sec, stuck) { this.st = 'rest'; this.t = sec; this.gap = 2.5; if (stuck) this.g.fx.tell?.(V(this.c.pos.x, 2.4, this.c.pos.z), 'block'); }
  _near(r) { const p = this.c.pos; return [...this.g.build.grid.items.values()].filter(o => o.built >= 1 && o.k.h > .5 && Math.hypot(o.x - p.x, o.z - p.z) < r); }
  tick(dt) {
    const g = this.g, c = this.c, D = c.data, b = c.body, p = c.pos, h = g.hero, stop = () => { b.vel.x = b.vel.z = 0; }; c.ring.x = p.x; c.ring.z = p.z; if (this.st === 'end') { if (!this.running) stop(); return; } if (this.gap > 0) this.gap -= dt; this.t -= dt;
    if (this.st === 'enter') { stop(); this.et = (this.et || 0) + dt; if (this.et > .15 && g.input.isDown('main')) this.skip(); return; }
    if (this.st === 'down') { stop(); if (this.t <= 0) { this.st = 'go'; this.gap = .6; c.play('poleIdle', { fade: .2 }); } return; }
    if (this.st === 'wind') { stop(); if (this.k === 'leap') { const k = clamp(1 - this.t / .8); b.warp(this.to.x0 + (this.to.x - this.to.x0) * k, height(p.x, p.z), this.to.z0 + (this.to.z - this.to.z0) * k); c.sink = -Math.sin(k * Math.PI) * 3; } if (this.t <= 0) this.strike(); return; }
    if (this.st === 'rush') {
      b.vel.x = this.dx * 13; b.vel.z = this.dz * 13; const j = this.F.jianAt(p.x + this.dx * 1.9, p.z + this.dz * 1.9) || this.F.jianAt(p.x + this.dx * .9, p.z + this.dz * .9); if (j) { g.build.hurt(j, 999, this.dx, this.dz); this.trap('jian'); this.hurtRaw(60); if (this.st !== 'end') this.fall('jian', 3); return; }
      if (!this.did.hero && c.distTo(h.h.pos) < 1.9) { this.did.hero = true; h.hurt(40, this.dx, this.dz, 10); } for (const o of this._near(1.9)) if (o.name !== '磊') { g.build.hurt(o, 999, this.dx, this.dz); g.rig.shakePx(6, .2); } if (!this.did.flag && Math.hypot(p.x, p.z) < 2) { this.did.flag = true; g.hitFlag(18, c); }
      if (this.t <= 0 || Math.abs(p.x) > 27 || p.z < -27 || p.z > 17) { b.ghost = false; stop(); c.data.horse.play('idle', .2); c.play('rideIdle', { fade: .2 }); this._rest(.5); } return;
    }
    if (this.st === 'rest') { stop(); if (this.t <= 0) this.st = 'go'; return; }
    // 走路：靠近目標；進到出招距離、間隔到了就出招
    const T = this._aim(); if (this.gap <= 0) { const k = this.next ||= this._pick(), R = { sweep: 3.6, charge: 13, leap: 8.5, order: 99 }[k]; if (T.d < R) { this.next = null; return this.start(k, T); } if (this.gap < -3.5) { this.next = null; if (T.d < 26 && this.mounted) return this.start('charge', T); if (!this.mounted) return this.start(T.d < 12 ? 'leap' : 'order', T); } }
    const sp = this.mounted ? 5.4 : 4, stopAt = T.hero ? 2.4 : 2.6; let x = T.x - p.x, z = T.z - p.z; if (T.d < stopAt) { stop(); c.face(x, z, 6); this._walk(0, 0); return; }
    if (!T.hero) { const q = g.flow.dir(this.mounted ? 'horse' : 'foot', c), f = q.stuck ? g.flow.dir('foot', c) : q; x = f.x; z = f.z; if (f.attack) { stop(); c.face(x, z, 6); this._walk(0, 0); if (this.gap < 1) this.start('sweep', { x: f.attack.x, z: f.attack.z }); return; } }
    const l = Math.hypot(x, z) || 1, s = sp * g.build.slowAt(p.x, p.z) ** (this.mounted ? 0 : 1); if (!this.mounted && this.F.jianAt(p.x, p.z) && (this.pr = (this.pr || 0) + dt) > .5) { this.pr = 0; this.trap('jian'); this.hurt(2, 0, 0, { by: 'jian' }); } b.vel.x = x / l * s; b.vel.z = z / l * s; c.face(x, z, 6); this._walk(b.vel.x, b.vel.z);
  }
  _walk(x, z) { const c = this.c, s = Math.hypot(x, z); if (this.mounted) { const M = c.data.horse, n = s > .5 ? 'gallop' : 'idle'; M.play(n, .15, s > .5 ? s / 7 : 1); const r = s > .5 ? 'rideGallop' : 'rideIdle'; if (c.base.loop && !c.isPlaying(r)) c.play(r, { fade: .15 }); } else if (s > .5) { if (c.base.loop && !c.isPlaying('run')) c.play('run', { fade: .12, speed: .85 }); } else if (c.base.loop && !c.isPlaying('poleIdle')) c.play('poleIdle', { fade: .15 }); }
  // 打贏：跪下、喊撤退、全部的敵人往外退走，化成墨煙。他沒有死
  finish() {
    if (this.st === 'end') return; const g = this.g, c = this.c, D = c.data, R = g.engine.time.real; if (this.mounted) { this.fall('half', 1); } this._stop(); this.st = 'end'; D.hp = 0; g.ui.boss(0); c.ring.remove(); c.body.noHit = true; c.sink = 0; g.night.won = true; g.log('win', { t: +g.night.t.toFixed(1), traps: [...this.traps] }); g.engine.time.slow(.2, 1); g.focus = { x: c.pos.x, z: c.pos.z, k: .7, t: 3.4 }; g.sfx.play('kill', { pos: c.pos, level: 5 }); g.sfx.play('gong', { vol: 1 }); if (!c.isPlaying('dismountFall')) c.play('knockdown', { fade: .06, next: 'getup' });
    g.engine.after(1.2, () => this.say('撤！明天再來！', 'Retreat! We come back tomorrow!', 3), R); g.engine.after(2.2, () => { const G = D.squad.G; this.F.retreat(); this.running = true; const run = { t: 3.2 }; this.run = g.engine.onTick(() => { const k = g.engine.time.world.dt; if (!c.alive || (run.t -= k) <= 0) { this.run?.(); if (c.alive) { g.fx.poof(V(c.pos.x, 1, c.pos.z), { r: 2.2 }); const i = this.F.list.indexOf(c); if (i >= 0) this.F.list.splice(i, 1); c.remove(); } return; } const x = G.x - c.pos.x, z = G.z - c.pos.z, l = Math.hypot(x, z) || 1; c.body.ghost = true; c.body.vel.x = x / l * 5.5; c.body.vel.z = z / l * 5.5; c.face(x, z, 6); if (!c.isPlaying('run')) c.play('run', { fade: .15 }); }); }, R); g.engine.after(5, () => g.end.win(), R);
  }
}
