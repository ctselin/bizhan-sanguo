// 程遠志：喊什麼就出什麼。介面和 foes.js 的 Foe 一樣（pos、hurt、stunned、hold…），主角打他不用另外寫。數字在 tune.js 的 BOSS。
import * as THREE from 'three';
import { clamp, wrapPi } from '../core/engine.js';
import { G } from '../core/physics.js';
import { BOSS, MODEL, RULE, COMIC } from './tune.js';
import { Jolt } from './react.js';
import { Foe } from './foes.js';
import { slim } from './slim.js';

const D = Math.PI / 180, _v = new THREE.Vector3(), _a = new THREE.Vector3(), OPEN = ['break', 'air', 'down'], SAFE = ['idle', 'roar', 'call', 'dead', 'getup', 'end'];
export class Boss {
  constructor(g, x, z, o = {}) {
    this.g = g; this.kind = this.type = 'boss'; this.id = 'boss'; const h = g.hero.pos, c = this.c = slim(g.chars.spawn('boss', { x, z, yaw: Math.atan2(h.x - x, h.z - z), scale: BOSS.scale })); c.autoMove = false; c.foe = this; c.blade = [.55, 1.75];
    c.equip('main', MODEL.bossBlade); this.j = Jolt.on(c); this.b = c.attach({ group: G.ENEMY, mass: 9, r: BOSS.r }); this.b.onLand = i => this.onLand(i); this.items = {}; this.shielded = false; this.seat = { token: false, busy: false, onScreen: true, end() { }, begin() { return false; } };
    Object.assign(this, { hpMax: BOSS.hp, hp: o.hp ?? BOSS.hp, posture: BOSS.posture, postT: 0, phase: o.phase || 1, st: 'idle', t: 0, recT: 0, wait: .7, side: 1, sideT: 0, mv: null, A: null, last2: ['', ''], combo: false, stuck: false, dying: false, lifted: false, turnUp: false, said: false, hurtCd: 0, moreT: BOSS.moreEvery, tone: o.tone || '' }); c.play('poleIdle', { fade: 0 });
    c.on('step', () => { if (this.st === 'move' && this.dist < 12) g.sfx.step('dirt', this.pos, .8); });
  }
  get pos() { return this.c.pos; } get alive() { return this.st !== 'dead'; } get alive0() { return this.alive; } get dist() { return Math.hypot(this.pos.x - this.g.hero.pos.x, this.pos.z - this.g.hero.pos.z); }
  get hittable() { return !SAFE.includes(this.st); } get weakCh() { return this.st === 'break' && !this.lifted ? '天' : ''; } get weak() { return !!this.weakCh; } get fast() { return this.phase === 2 ? BOSS.phase2 : 1; }
  set(st, t = 0) { this.st = st; this.t = 0; this.recT = t; }
  go() { if (this.st === 'idle') { this.set('move'); this.wait = this.tone === 'taunt' ? .35 : .7; } }
  cancelAtk() { this.first = null; this.warn?.end(); this.warn = null; this.tr?.stop(); this.tr = null; this.mv = null; this.A = null; this.combo = false; this.g.hud.uncall(this); this.b.gravity = 1; this.b.noPush = false; }

  tick() {
    const c = this.c, dt = c.clock.dt, g = this.g, h = g.hero; this.b.vel.x = this.b.vel.z = 0; const sc = g.rig.toScreen({ x: this.pos.x, y: this.pos.y + 1.2, z: this.pos.z }); this.seat.onScreen = sc.on; if (dt === 0) return; this.t += dt; this.j.tick(dt);
    if (this.hurtCd > 0) this.hurtCd -= dt; if (this.postT > 0) this.postT -= dt; else if (this.posture < BOSS.posture && !OPEN.includes(this.st)) this.posture = Math.min(BOSS.posture, this.posture + BOSS.regen * dt);
    if (this.tag) this.tag.visible = !!this.weakCh; if (this.phase === 2 && this.hittable && h.alive && (this.moreT -= dt) <= 0) { this.moreT = BOSS.moreEvery; g.waves.more(); }
    switch (this.st) {
      case 'idle': if (this.enter > 0) { if (!c.over) c.play('poleIdle', { part: 'upper', fade: .1 }); return; } c.locomote(0, 0, { idle: 'poleIdle' }); c.faceTo(h.pos, 4); return;
      case 'move': if (this.turnUp) return this.call(); return this.move(dt); case 'tell': return this.tellT(dt); case 'strike': return this.strikeT(dt); case 'air': return Foe.prototype.airT.call(this, dt);
      case 'hurt': this.wait -= dt; if ((this.recT -= dt) <= 0) { const w = this.wait; this.back(); this.wait = w; } return;
      case 'rec': case 'stun': if ((this.recT -= dt) <= 0) this.back(); return;
      case 'break': c.fl.x += Math.sin(this.t * 3.1) * .004; if ((this.recT -= dt) <= 0) this.rise(); return;
      case 'down': if (this.b.grounded && (this.recT -= dt) <= 0) { this.set('getup', .7); this.b.noPush = false; c.play('getup', { fade: .12 }); } return;
      case 'getup': if ((this.recT -= dt) <= 0) this.rise(); return;
      case 'roar': case 'call': if (!this.boom && this.t > .32) { this.boom = true; this.shock(this.st === 'call' ? 4 : 3); } if ((this.recT -= dt) <= 0) this.back(); return;
    }
  }
  back() { this.stuck = false; this.set('move'); const w = BOSS.wait[this.phase - 1]; this.wait = this.g.engine.rng.range(w[0], w[1]); this.b.noPush = false; if (!this.c.base.loop) this.c.play('poleIdle', { fade: .18 }); }
  rise() { this.posture = BOSS.posture; if (this.turnUp) this.call(); else this.roar(); }

  // ── 走位：保持 4～5 公尺，左右橫移 ──
  move(dt) {
    const g = this.g, c = this.c, h = g.hero, P = this.pos, d = this.dist; if (h.st === 'dead') { c.stopUpper(); if (!c.isPlaying('laugh')) c.play('laugh', { fade: .25 }); return; }
    if ((this.sideT -= dt) <= 0) { this.sideT = g.engine.rng.range(1.2, 2.6); this.side = g.engine.rng.chance(.5) ? 1 : -1; } const dx = (h.pos.x - P.x) / (d || 1), dz = (h.pos.z - P.z) / (d || 1), e = d - BOSS.keep, k = clamp(e / 1.2, -1, 1), s = Math.abs(e) > 2.5 ? .25 : .8; let vx = dx * k - dz * this.side * s, vz = dz * k + dx * this.side * s;
    const l = Math.hypot(vx, vz) || 1, sp = (e > 4 ? BOSS.run : BOSS.walk) * this.fast; vx = vx / l * sp; vz = vz / l * sp; const Z = g.zone; if (Math.abs(P.x + vx * .4) > 10 || P.z + vz * .4 < Z.z0 + 1.2 || P.z + vz * .4 > Z.z1 - 1.2) { this.side *= -1; this.sideT = 1.5; vx += -P.x * .25; vz += ((Z.z0 + Z.z1) / 2 - P.z) * .25; }
    this.b.vel.x = vx; this.b.vel.z = vz; c.faceTo(h.pos, 7); c.locomote(vx, vz, { idle: 'poleIdle' }); if (!c.over) c.play('poleIdle', { part: 'upper', fade: .15 }); if (h.airborne || h.st === 'down') return; if ((this.wait -= dt) > 0) return;
    if (!g.clearTo(.75) && this.wait > -.5) return; this.begin(this.pick(d));
  }
  pick(d) {
    const T = BOSS.pick.find(p => d < p[0])[1], r = this.g.engine.rng; if (this.first) { const f = this.first; this.first = null; return f; } let l = Object.entries(T); if (this.last2[0] === this.last2[1]) l = l.filter(e => e[0] !== this.last2[0]); let q = r.next() * l.reduce((a, e) => a + e[1], 0);
    if (this.phase === 2 && d > 2.4 && r.chance(BOSS.comboP)) { this.combo = true; return '突刺'; } for (const [n, w] of l) if ((q -= w) <= 0) return n; return l[0][0];
  }

  // ── 出招。第 0 毫秒：字、顏色、圖示都出來，而且一定是真的。二階前 350 毫秒起手動作都一樣，地上的範圍也晚 350 毫秒 ──
  begin(name, o = {}) {
    const g = this.g, c = this.c, A = BOSS.moves[name], T = this.tell = o.second ? A.second : A.tell; this.set('tell'); this.mv = name; this.A = A; this.last2 = [this.last2[1], name]; this.fake = this.phase === 2 && !o.second; this.wound = this.rel = this.hitDone = this.up = this.stuck = false; this.hitAt = g.chars.meta[A.clip].hits[0][0]; c.stopUpper(.06);
    const wt = g.engine.time.world.t; g.due.push(wt + T); g.shoutCd = Math.max(g.shoutCd, 1.2); g.hud.call(this, A, T); _v.set(this.pos.x, this.pos.y + 2.2, this.pos.z); g.fx.tell(_v.clone(), A.kind === 'red' ? 'danger' : 'block'); g.sfx.play(A.kind === 'red' ? 'hum' : 'ding', { pos: this.pos }); g.sfx.play('shout', { pos: this.pos, vol: .9 }); g.zh.speak?.(A.zh.replace('！', ''));
    window.__t.log('tell', { by: 'boss', type: name, ms: T * 1000, phase: this.phase, second: !!o.second }); window.__t.log('shout', { by: 'boss', word: name }); window.__t.log('icon', { by: 'boss', kind: A.kind });
    if (this.fake) c.play('bossWindup', { fade: .1 }); else this.windup(T); g.hud.tellBoss(this, A);
  }
  // 各招自己的起手，地上畫出範圍
  windup(span) {
    const g = this.g, c = this.c, A = this.A, f = c.fwd, h = g.hero; this.wound = true; const left = this.tell - this.t;
    if (this.mv === '跳劈') { if (!this.fake) c.play('poleHeavy', { fade: .1, speed: A.pose / (A.up * .85), stopAt: A.pose }); this.to = this.spot(); this.warn = g.fx.warn({ shape: 'circle', pos: this.to, r: A.r, time: left, clock: c }); } else {
      c.play(A.clip, { fade: .09, speed: A.pose / (span * .55), stopAt: A.pose }); const col = this.fake ? null : null; this.warn = this.mv === '橫掃' ? g.fx.warn({ shape: 'fan', pos: this.pos, dir: f, r: A.r, ang: A.deg * D, time: left, fill: 'out', color: '#ffe2a8', clock: c }) : g.fx.warn({ shape: 'line', pos: this.pos, dir: f, len: A.dash + A.reach, w: A.w, time: left, fill: 'out', color: '#ffe2a8', clock: c });
    } window.__t.log('area', { by: 'boss', type: this.mv, at: Math.round(this.t * 1000) });
  }
  spot() { const A = this.A, h = this.g.hero.pos, P = this.pos, d = Math.hypot(h.x - P.x, h.z - P.z) || 1, k = Math.min(1, A.far / d); return { x: clamp(P.x + (h.x - P.x) * k, -10.4, 10.4), y: 0, z: clamp(P.z + (h.z - P.z) * k, this.g.zone.z0 + 1, this.g.zone.z1 - 1) }; }
  tellT(dt) {
    const g = this.g, c = this.c, A = this.A, h = g.hero, t = this.t, T = this.tell; if (this.fake && !this.wound && t >= BOSS.fake - 1e-4) this.windup(T - BOSS.fake); if (this.mv === '跳劈') return this.leapT(dt);
    if (t < T - A.lock) c.faceTo(h.pos, A.turn); else { this.b.vel.x = -c.fwd.x * .6; this.b.vel.z = -c.fwd.z * .6; } this.warn?.move(this.pos, c.fwd);
    if (!this.rel && t >= T - (this.hitAt - A.pose)) { this.rel = true; c.base.speed = 1; c.release(); this.swing(A.hit + .16); } if (t >= T) { this.set('strike'); this.warn?.end(); this.warn = null; if (this.mv === '突刺') { this.b.noPush = true; g.fx.dash(this.pos, c.fwd); g.sfx.play('dash', { pos: this.pos }); } this.strikeT(0); }
  }
  swing(dur) { const g = this.g, c = this.c; this.tr = g.fx.trail((a, b) => c.weaponLine(a, b), { power: 4.6, dur, color: this.A.kind === 'red' ? '#ff6a3c' : '#ffcf8a', life: .26 }); g.sfx.swing(3, this.pos); }
  leapT(dt) {
    const g = this.g, c = this.c, A = this.A, t = this.t, T = this.tell, h = g.hero; if (t < A.up) c.faceTo(h.pos, 7); if (t < A.aim && this.wound) { this.to = this.spot(); this.warn?.move(this.to); } if (!this.to) this.to = this.spot();
    if (t >= A.up) {
      if (!this.up) { this.up = true; this.y0 = this.pos.y; this.b.gravity = 0; this.b.noPush = true; this.b.grounded = false; this.b.vel.y = 0; c.play('poleHeavy', { part: 'upper', from: A.pose, stopAt: A.pose + .02, fade: .08 }); c.play('jump', { part: 'lower', fade: .08 }); g.fx.launch(this.pos, { h: 1.6 }); g.fx.dustRing(this.pos, 1); g.sfx.play('jump', { pos: this.pos }); }
      const k = clamp((t - A.up) / (T - A.up)), q = Math.min(1, dt / Math.max(dt, T - t + dt)), P = this.pos, bx = this.to.x - P.x, bz = this.to.z - P.z, bl = Math.hypot(bx, bz) || 1, s = Math.max(0, 1 - 1.35 / bl); this.b.shift.x += bx * s * q * .97; this.b.shift.z += bz * s * q * .97; const fl = g.physics.floorAt(P.x, P.z, P.y + .4); P.y = fl + 4 * A.h * k * (1 - k); this.b.vel.y = 0; if (k < .8) c.face(this.to.x - P.x || c.fwd.x, this.to.z - P.z || c.fwd.z, 10);
      if (!this.rel && t >= T - .15) { this.rel = true; c.release(); this.swing(A.hit + .25); }
    }
    if (t >= T) { this.set('strike'); this.warn?.end(); this.warn = null; const P = this.pos; this.hitC = { x: this.to.x, z: this.to.z }; P.y = g.physics.floorAt(P.x, P.z, P.y + .5); this.b.gravity = 1; this.b.grounded = true; c.play('poleHeavy', { from: .355, stopAt: .42, fade: 0 }); const p = { x: P.x + c.fwd.x * .9, y: P.y, z: P.z + c.fwd.z * .9 }; g.fx.crack(p, { r: 2.6, level: 4 }); g.fx.dustRing(P, A.r * .8); g.fx.inkMark(p, { r: 2.2 }); g.rig.hit('l', { x: 0, y: -1, z: 0 }); g.sfx.play('crack', { pos: P, level: 5 }); g.input.vibrate(40); this.strikeT(0); }
  }
  strikeT(dt) {
    const g = this.g, A = this.A, c = this.c, h = g.hero, f = c.fwd, P = this.pos, dx = h.pos.x - P.x, dz = h.pos.z - P.z, d = Math.hypot(dx, dz), hr = h.b.r, atk = { foe: this, from: P, dmg: A.dmg, guard: A.guard, push: A.push, down: true, kind: this.mv, red: A.kind === 'red' }, inFan = (x, z) => { const ex = x - P.x, ez = z - P.z, l = Math.hypot(ex, ez); return l < A.r + hr && (l < .8 || Math.abs(wrapPi(Math.atan2(ex, ez) - c.yaw)) < A.deg / 2 * D); };
    if (this.mv === '突刺') {
      const v = A.dash / A.hit; if (this.t < A.hit && Math.abs(P.x + f.x * .6) < 11.2 && P.z + f.z * .6 > g.zone.z0 + .6 && P.z + f.z * .6 < g.zone.z1 - .6) { this.b.vel.x = f.x * v; this.b.vel.z = f.z * v; } const on = (x, z) => { const ex = x - P.x, ez = z - P.z, s = ex * f.x + ez * f.z; return s > -.9 && s < A.reach && Math.abs(ex * f.z - ez * f.x) < A.w / 2 + hr; };
      const in1 = on(h.pos.x, h.pos.z); atk.ghost = !in1; if (!this.hitDone && (in1 || h.st === 'dodge' && on(h.from.x, h.from.z))) { const r = h.struck(atk); if (r !== 'miss') { this.hitDone = true; this.result = r; } }
    } else if (!this.hitDone && (this.mv === '跳劈' ? Math.hypot(h.pos.x - this.hitC.x, h.pos.z - this.hitC.z) < A.r + hr : !(atk.ghost = !inFan(h.pos.x, h.pos.z)) || h.st === 'dodge' && inFan(h.from.x, h.from.z))) { const r = h.struck(atk); if (r !== 'miss') { this.hitDone = true; this.result = r; } }
    if (this.st !== 'strike') return; if (this.t < A.hit) return;
    if (!this.hitDone) window.__t.log('enemyAtk', { type: this.mv, by: 'boss', result: 'miss' }); this.row = this.result === 'hit' && this.hitDone ? (this.row || 0) + 1 : 0; if (this.row === 2 && !this.tip) { this.tip = true; g.after(1, () => this.alive && g.hud.sub('關羽', '別急，等他先動。', 'Easy. Let him move first.', 2.6)); } const was = this.mv, miss = !this.hitDone || this.result === 'pdodge' || this.result === 'miss'; this.b.noPush = false; g.hud.uncall(this);
    if (this.combo && was === '突刺') { this.combo = false; c.faceTo(h.pos); return this.begin('橫掃', { second: true }); }
    this.stuck = was === '突刺' && miss; this.set('rec', A.rec / this.fast * (this.stuck && this.rage ? 1.6 : 1)); if (this.stuck) { this.rage = false; c.hold(.34); const p = { x: P.x + f.x * 1.7, y: P.y, z: P.z + f.z * 1.7 }; g.fx.crack(p, { r: .9, level: 1, dir: f }); g.sfx.play('clang', { pos: p }); } else if (was === '跳劈') c.hold(.42);
  }

  // ── 受擊：平常霸體，看得到身體被震，但不會停下來 ──
  hurt(m, o) {
    const g = this.g, c = this.c, dir = o.dir, R = { dmg: 0, killed: false, blocked: false, broke: false, weak: false, crit: false, mat: 'armor' }; if (!this.hittable || g.hero.st === 'dead' || g.over) { R.blocked = true; return R; }
    const open = OPEN.includes(this.st), big = m.lv >= 3, w = this.st; let dmg = o.dmg; if (open) { dmg *= BOSS.breakDmg; R.crit = true; R.mat = 'flesh'; R.weak = this.st === 'break' && !this.lifted && m.react === 'launch'; } else if (this.stuck && o.hero && Math.abs(wrapPi(Math.atan2(o.hero.pos.x - this.pos.x, o.hero.pos.z - this.pos.z) - c.yaw)) > 90 * D) { dmg *= BOSS.backDmg; R.crit = true; }
    R.dmg = dmg = Math.round(dmg); this.hp -= dmg; this.last = dir; Foe.prototype.lit.call(this, o, m.lv || 1); R.stop = open || w === 'stun' ? undefined : big ? BOSS.bigStop : BOSS.armorStop;
    if (this.phase === 1 && this.hp <= BOSS.hp * BOSS.half) { this.turnUp = true; this.hp = Math.max(this.hp, BOSS.hp * BOSS.half - 300); } if (this.hp <= 0) { R.killed = true; this.kill(dir); return R; }
    if (this.st === 'air') { this.airHurt(dir); return R; } if (!open) { this.cut(BOSS.cut[o.key] ?? BOSS.cut.def); if (this.posture <= 0) { this.shatter(dir); R.broke = R.crit = true; R.stop = undefined; return R; } }
    if (this.st === 'break' && m.react === 'launch' && !this.lifted) { this.lifted = true; this.tag?.hit(); this.tag = null; this.launch(dir); return R; } if (this.st === 'down') { c.flinch(dir.x, dir.z, .6); return R; }
    if (this.st === 'break') { this.j.hit(dir.x, dir.z, { tw: .7, back: .4, arm: .5, roll: .35 }); return R; } if (this.turnUp && ['rec', 'hurt', 'stun'].includes(w)) { this.call(); return R; }
    if (big && this.hurtCd <= 0 && ['move', 'rec'].includes(this.st)) { this.hurtCd = 1.1; if (this.st !== 'rec' || this.recT < .2) { const l = this.recT; this.set('hurt', this.st === 'rec' ? Math.max(l, .2) : .2); } c.stopUpper(0); c.react(dir.x, dir.z, { power: 1.1, speed: 1.4 }); this.j.hit(dir.x, dir.z, { tw: .7, back: .4, arm: .6 }); this.b.push(dir.x, dir.z, 2); } else this.j.hit(dir.x, dir.z, { tw: .42, back: .16, arm: .22, roll: .16, snap: .7 }); return R;
  }
  cut(n) { this.posture = Math.max(0, this.posture - n); this.postT = BOSS.regenWait; this.g.hud.bossCut?.(); }
  // 架勢打光：跪下來喘氣 4 秒，頭上亮「天」
  shatter(dir) {
    const g = this.g, c = this.c; g.comic(COMIC.broke); this.cancelAtk(); this.stuck = false; this.posture = 0; this.lifted = false; if (this.pos.y > .4) this.pos.y = g.physics.floorAt(this.pos.x, this.pos.z, this.pos.y); this.set('break', this.breakLen = BOSS.breakT); c.stopUpper(0); c.play('scoop', { fade: .16, speed: .9, stopAt: .3 }); this.j.hit(dir.x, dir.z, { tw: .8, back: .5, arm: 1 }); this.tag?.remove(); this.tag = g.tag('天', c, 'red', 1.62);
    const p = { x: this.pos.x, y: this.pos.y + 1.3, z: this.pos.z }; g.fx.hit(p, { x: -dir.x, y: .2, z: -dir.z }, 1, 'armor', { dir, floor: false }); g.fx.items = g.fx.items.filter(i => i.st !== 'pop'); g.after(.1, () => { g.fx.debris(p, { x: dir.x * .5, y: .8, z: dir.z * .5 }, 12, 5, 'shield', 1.4, .9); g.ringBack(p, 1.5); }, g.engine.time.real); g.sfx.play('shieldBreak', { pos: p }); g.sfx.play('gong', { vol: .6 }); g.rig.hit('l', dir); g.engine.time.slow(.3, .35, { out: .2 }); g.hud.open(true, BOSS.breakT); window.__t.log('bossBreak', { hp: this.hp }); g.hud.show('LLLH', 'tian');
  }
  // 被完美格擋
  stunned(sec, dir) { if (!this.alive || SAFE.includes(this.st)) return; const g = this.g, c = this.c; this.cancelAtk(); this.cut(BOSS.cut.完美格擋); if (this.pos.y > .3) this.pos.y = g.physics.floorAt(this.pos.x, this.pos.z, this.pos.y); if (this.posture <= 0) return this.shatter({ x: -dir.x, z: -dir.z }); c.stopUpper(0); c.react(-dir.x, -dir.z, { power: 1.6, speed: .42 / sec }); this.j.hit(-dir.x, -dir.z, { tw: .6, back: .8, arm: 1.2 }); this.b.push(-dir.x, -dir.z, 4); this.set('stun', sec); if (!this.said) { this.said = true; g.after(.5, () => this.alive && g.hud.sub('程遠志', '你擋得了一次，擋不了兩次！', "You won't block me twice!", 2.2)); } }
  launch(dir) { const g = this.g; g.hud.open(false); this.set('air'); const vy = Math.sqrt(2 * RULE.gravity * BOSS.lift); this.air = { v: vy, held: false }; this.b.kb.set(0, 0, 0); this.b.push(dir.x, dir.z, .8); this.b.launch(vy); this.b.noPush = true; this.c.faceTo(g.hero.pos); this.c.play('knockdown', { fade: .05, speed: .5, stopAt: .22 }); this.j.hit(dir.x, dir.z, { tw: .3, back: .7, arm: 1.2 }); g.fx.launch(this.pos, { h: 2 }); g.sfx.play('launch', { pos: this.pos }); }
  airHurt(dir) { Foe.prototype.airHurt.call(this, dir); }
  onLand(imp) { if (this.st === 'air') { this.set('down', .6); this.b.gravity = 1; this.c.base.stopAt = Infinity; this.c.base.speed = 1; } else return; const g = this.g; if (imp > 2) { g.fx.dust(this.pos, { r: 1, n: 8 }); g.fx.dustRing(this.pos, .9, 0, .6); g.sfx.play('bodyHit', { pos: this.pos, level: 3 }); } }
  // 大吼：把人震開，不傷害
  roar() { const g = this.g; g.hud.open(false); this.cancelAtk(); this.tag?.remove(); this.tag = null; this.set('roar', 1); this.boom = false; this.c.stopUpper(0); this.c.play('cheer', { fade: .12, speed: 1.2 }); g.sfx.play('shout', { pos: this.pos }); }
  shock(m) { const g = this.g, h = g.hero, dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1; g.fx.dustRing(this.pos, 3); g.fx.dustRing(this.pos, 1.5, .06); g.fx.crack(this.pos, { r: 1.6, level: 2 }); g.fx.onPunch?.(.5, .5, .5); g.rig.hit('l'); g.sfx.play('drum', { level: 4 }); g.sfx.play('crowd', { vol: .6 }); if (d < 6) h.shove({ x: dx / d, z: dz / d }, m); }
  // 血剩一半：「來人！」
  call() { const g = this.g; g.hud.open(false); this.cancelAtk(); this.tag?.remove(); this.tag = null; this.turnUp = false; this.phase = 2; this.posture = BOSS.posture; this.moreT = BOSS.moreEvery; this.stuck = false; if (this.pos.y > .3) this.pos.y = g.physics.floorAt(this.pos.x, this.pos.z, this.pos.y); this.set('call', 2); this.boom = false; this.c.stopUpper(0); this.c.play('cheer', { fade: .12 }); g.waves.phase2(this); }
  kill(dir) { if (this.st === 'dead') return; this.cancelAtk(); this.tag?.remove(); this.tag = null; this.hp = 0; this.dying = true; this.st = 'dead'; this.t = 0; this.b.noHit = this.b.noPush = true; this.b.gravity = 1; this.c.stopUpper(0); this.g.waves.bossDown(this, dir); }
  remove() { this.cancelAtk(); this.tag?.remove(); this.c.foe = null; const L = []; this.c.root.traverse(o => { if (o.isSkinnedMesh) L.push(o.skeleton); }); this.c.remove(); for (const s of L) s.dispose(); }      // 骨架的貼圖要自己還，不然每重打一次多三張
}
for (const k of ['hold', 'drag']) Boss.prototype[k] = Foe.prototype[k];
// 被「降」帶到地上：躺一下才爬起來，這段時間照樣是破綻
Boss.prototype.ground = function () { this.set('down', .8); this.b.gravity = 1; this.b.noPush = false; this.pos.y = this.g.physics.floorAt(this.pos.x, this.pos.z, this.pos.y + .5); this.b.grounded = true; this.b.vel.y = 0; this.c.base.stopAt = Infinity; this.c.base.speed = 1; };
