// 黃巾兵：步兵、領兵、盾兵、弓手。走位和輪流出手由 core/ai-ring.js 決定，這裡管出招、受擊、倒地、飛起來。
import * as THREE from 'three';
import { clamp, wrapPi } from '../core/engine.js';
import { G } from '../core/physics.js';
import { FOE, RULE } from './tune.js';
import { Jolt } from './react.js';

const D = Math.PI / 180, _v = new THREE.Vector3(), _a = new THREE.Vector3(), TINT = [0xffffff, 0xf0dfc4, 0xd9e2d6, 0xe6d2c2];
let ID = 1;
const SKIN = { shield: 'banditS', archer: 'banditA' };
export class Foe {
  constructor(g, kind, x, z, o = {}) {
    this.g = g; this.kind = kind; this.type = kind === 'lead' ? 'foot' : kind; const S = this.S = FOE[this.type]; this.id = 'e' + ID++; const h = g.hero.pos;
    const c = this.c = g.chars.spawn(SKIN[this.type] || 'bandit', { x, z, yaw: Math.atan2(h.x - x, h.z - z), tint: g.engine.rng.pick(TINT), scale: this.type === 'shield' ? 1.06 : kind === 'lead' ? 1.04 : 1 });
    c.autoMove = false; c.foe = this; this.j = Jolt.on(c); this.b = c.attach({ group: G.ENEMY, mass: this.type === 'shield' ? 1.6 : 1 }); this.b.onLand = i => this.onLand(i); this.b.onBump = (o, nx, nz) => this.onBump(o, nx, nz);
    this.hpMax = this.hp = o.hp ?? (kind === 'lead' ? 200 : S.hp); this.items = { dao: this.type !== 'archer', shield: !!S.shield, bow: this.type === 'archer', flag: kind === 'lead' }; this.shielded = !!S.shield;
    Object.assign(this, { st: 'move', t: 0, cp: 0, cpT: 0, recT: 0, bounced: 0, fleeT: 0, fleeCd: 0, home: o.home || null, atk: null, dummy: !!o.dummy, dying: false });
    this.seat = g.ring.add(c, { role: this.type === 'archer' ? 'ranged' : 'melee', cool: S.cool, reach: S.reach, keep: S.keep }); if (o.dummy) this.seat.ready = false;
    c.on('step', () => { if (this.st === 'move' && this.dist < 9) g.sfx.step('dirt', this.pos, .35); }); if (this.shielded) this.tag = g.tag('斷', c, 'cyan');
  }
  get pos() { return this.c.pos; } get alive() { return this.st !== 'dead'; } get alive0() { return this.st !== 'dead'; } get dist() { return Math.hypot(this.pos.x - this.g.hero.pos.x, this.pos.z - this.g.hero.pos.z); }
  get hittable() { return this.st !== 'dead' && this.st !== 'getup'; }
  get weakCh() { return this.type === 'archer' && this.st === 'tell' ? '破' : this.shielded && !['stun', 'air', 'down', 'getup', 'dead'].includes(this.st) ? '斷' : ''; } get weak() { return !!this.weakCh; }
  set(st, t = 0) { this.st = st; this.t = 0; this.recT = t; }
  cancelAtk() { this.warn?.end(); this.warn = null; this.tr?.stop(); this.tr = null; this.rel = false; this.atk = null; this.aimTag?.remove(); this.aimTag = null; if (this.seat.token || this.seat.busy) this.seat.end(); }

  tick() {
    const c = this.c, dt = c.clock.dt, h = this.g.hero; this.b.vel.x = this.b.vel.z = 0; if (this.palT && !--this.palT) c.color.copy(this.pal0); if (dt === 0) return; this.t += dt; this.j.tick(dt);
    if (this.cpT > 0 && (this.cpT -= dt) <= 0) this.cp = 0; if (this.fleeCd > 0) this.fleeCd -= dt; if (this.tag) this.tag.visible = this.weakCh === '斷' && this.dist < 8 && h.alive;
    switch (this.st) {
      case 'move': return this.move(dt); case 'tell': return this.tell(dt); case 'strike': return this.strikeT(dt); case 'air': return this.airT(dt); case 'dead': return this.deadT(dt);
      case 'rec': case 'hurt': case 'stun': if ((this.recT -= dt) <= 0) { if (this.st === 'rec') this.seat.end(); this.back(); } return;
      case 'down': if (this.b.grounded && (this.recT -= dt) <= 0) { if (this.hp <= 0) return this.kill(); this.set('getup', .7); this.b.noPush = false; this.c.play('getup', { fade: .12 }); } return;
      case 'getup': if ((this.recT -= dt) <= 0) this.back(); return;
    }
  }
  // 連段中間的刀：只淡淡亮一下（約 40 毫秒），看得到他被打的動作
  pale() { const k = this.c.color; if (!this.palT) this.pal0 = k.clone(); this.palT = 3; k.copy(this.pal0).multiplyScalar(1.7).addScalar(.12); }
  back() { this.set('move'); this.b.noPush = false; if (!this.c.base.loop) this.c.play('idle', { fade: .16 }); }

  // ── 走位 ──
  move(dt) {
    const g = this.g, c = this.c, S = this.S, h = g.hero, s = this.seat, P = this.pos, d = this.dist; if (this.dummy) { c.faceTo(h.pos, 6); c.locomote(0, 0); return this.guardPose(); }
    if (h.st === 'dead') { if (d < 9 && !c.isPlaying('cheer')) { c.stopUpper(); c.play('cheer', { fade: .2 }); } return; }
    let gx = s.goal.x, gz = s.goal.z, run = d > 6 || s.token;
    if (this.type === 'archer') {
      if (this.fleeT > 0) { this.fleeT -= dt; const k = 4 / (d || 1); gx = P.x + (P.x - h.pos.x) * k; gz = P.z + (P.z - h.pos.z) * k; run = true; }
      else if (d < S.fear && this.fleeCd <= 0) { this.fleeT = 1.5; this.fleeCd = 5; if (s.token) s.end(); } else if (this.home && d < 17) { gx = this.home.x; gz = this.home.z; }
    }
    gx = clamp(gx, -11, 11); gz = clamp(gz, g.zone.z0 + .8, g.zone.z1 - .8); const dx = gx - P.x, dz = gz - P.z, l = Math.hypot(dx, dz), sp = l > .3 ? Math.min(run || l > 3 ? S.run : S.walk, l * 3) : 0; if (sp) { this.b.vel.x = dx / l * sp; this.b.vel.z = dz / l * sp; }
    const far = l > 3.5 && d > 5 || this.fleeT > 0; if (far) c.face(dx, dz, 8); else c.faceTo(h.pos, this.type === 'shield' ? S.turn * D : 8); c.locomote(this.b.vel.x, this.b.vel.z, { run: sp > 2.1 ? 'run' : 'walk', dirs: !far }); this.guardPose();
    if (!s.token) return; if (this.type === 'archer') { if (d < 16 && l < 1.5) { if (g.clearTo(S.atk.tell + .3) && s.begin()) { g.due.push(g.engine.time.world.t + S.atk.tell + .3); this.aim(); } } else if (s.tokT > 2) s.end(.6); return; }
    if (d < S.reach && Math.abs(wrapPi(Math.atan2(h.pos.x - P.x, h.pos.z - P.z) - c.yaw)) < .5) { if (g.clearTo(S.atk.tell) && s.begin()) { g.due.push(g.engine.time.world.t + S.atk.tell); this.begin(); } } else if (this.b.wall && s.tokT > .5) s.end(.8);
  }
  guardPose() { if (this.shielded && !this.c.over) this.c.play('block', { part: 'upper', fade: .12 }); }

  // ── 出招：一定先有預兆 ──
  begin() {
    const g = this.g, c = this.c, A = this.S.atk; this.set('tell'); this.atk = A; this.hitDone = this.rel = false; c.stopUpper(.06);
    if (this.type === 'shield') c.play('block', { fade: .1 }); else { this.swing = g.engine.rng.chance(.62) ? 'heavy' : 'atk1'; this.hitAt = g.chars.meta[this.swing].hits[0][0]; this.poseAt = this.swing === 'heavy' ? .19 : .055; c.play(this.swing, { fade: .1, speed: this.poseAt / (A.tell * .42), stopAt: this.poseAt }); }
    this.flashTell(); if (g.shoutCd <= 0 && g.engine.rng.chance(.4)) g.shout(this, '殺！'); window.__t.log('tell', { by: this.id, type: this.type, ms: A.tell * 1000 }); g.hud.tellHint(this);
  }
  flashTell() { const q = this.c.root.position; _v.set(q.x, q.y + 2.05, q.z); this.g.fx.tell(_v.clone(), 'block'); this.g.sfx.play('ding', { pos: this.pos }); }
  tell(dt) {
    const g = this.g, c = this.c, A = this.atk, h = g.hero, t = this.t; if (this.type === 'archer') return this.aimT(dt); if (t >= A.tell * .42 && t - dt < A.tell * .42) { c.boneWorld('weaponR', _v, _a.set(0, .7, 0)); g.fx.tell(_v.clone(), 'block'); } if (t < A.tell - .14) c.faceTo(h.pos, 5); const f = c.fwd;
    if (this.type === 'shield') { this.b.vel.x = -f.x * .5; this.b.vel.z = -f.z * .5; if (t >= A.tell) { this.set('strike'); c.play('push', { fade: .05 }); g.sfx.play('swingMid', { pos: this.pos }); g.fx.dash(this.pos, f); } return; }
    const lead = this.hitAt - this.poseAt; if (t >= A.tell - lead) {
      if (!this.rel) { this.rel = true; c.base.speed = 1; c.release(); this.tr = g.fx.trail((a, b) => { c.boneWorld('weaponR', a, _a.set(0, .15, 0)); c.boneWorld('weaponR', b, _a.set(0, .84, 0)); }, { power: 1.4, dur: lead + .12, color: '#ff9a62', sparks: false }); g.sfx.swing(1, this.pos); }
      const s = this.dist > 1.5 ? 2.6 : 0; this.b.vel.x = f.x * s; this.b.vel.z = f.z * s;
    } if (t >= A.tell) this.set('strike');
  }
  strikeT() {
    const g = this.g, A = this.atk, c = this.c, h = g.hero, f = c.fwd, dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z, d = Math.hypot(dx, dz);
    if (this.type === 'shield') {
      const v = A.dash / A.dashT; if (this.t >= A.dashT) { this.set('rec', A.rec); c.play('hitF', { fade: .18, speed: .5 }); return; } if (d > .95 && !this.hitDone) { this.b.vel.x = f.x * v; this.b.vel.z = f.z * v; }
      if (!this.hitDone && d < 1.25 && (dx * f.x + dz * f.z) / (d || 1) > .3) { this.hitDone = true; h.struck({ kind: 'bash', foe: this, from: this.pos, dmg: A.dmg, guard: A.guard, push: A.knock }); } return;
    }
    if (!this.hitDone) { const at = (x, z) => { const ex = x - this.pos.x, ez = z - this.pos.z, l = Math.hypot(ex, ez); return l < A.range + h.b.r && (l < .6 || Math.abs(wrapPi(Math.atan2(ex, ez) - c.yaw)) < A.half * D); }; if (at(h.pos.x, h.pos.z) || h.st === 'dodge' && at(h.from.x, h.from.z)) { this.hitDone = true; h.struck({ kind: 'melee', foe: this, from: this.pos, dmg: A.dmg, guard: A.guard, push: .5 }); } }
    if (this.st === 'strike' && this.t >= .08) this.set('rec', A.rec);
  }

  // ── 弓手 ──
  aim() {
    const g = this.g, c = this.c; this.set('tell'); this.atk = this.S.atk; c.faceTo(g.hero.pos); c.locomote(0, 0); c.play('bowDraw', { part: 'upper', fade: .12 }); this.flashTell(); if (g.shoutCd <= 0) g.shout(this, '放箭！');
    this.aimTag = g.tag('破', c, 'orange'); this.warn = g.fx.warn({ shape: 'line', pos: this.pos, dir: c.fwd, len: 15, w: .16, time: this.atk.tell, fill: 'out' }); g.sfx.play('bow', { pos: this.pos, vol: .6 }); window.__t.log('tell', { by: this.id, type: 'archer', ms: 1200 }); g.hud.tellHint(this);
  }
  aimT() {
    const g = this.g, c = this.c, A = this.atk, h = g.hero; if (this.t < A.tell - A.lock) { c.faceTo(h.pos, 7); this.warn?.move(this.pos, c.fwd); } if (this.t < A.tell) return;
    c.boneWorld('weaponL', _v); const p = { x: _v.x, y: _v.y, z: _v.z }, f = c.fwd, d = Math.max(3, this.dist), v = { x: f.x * A.speed, y: (h.pos.y + 1.15 - p.y) / d * A.speed, z: f.z * A.speed };
    c.play('bowShoot', { part: 'upper', fade: .02 }); this.warn?.end(); this.warn = null; this.aimTag?.remove(); this.aimTag = null; g.sfx.play('bow', { pos: this.pos }); this.set('rec', A.rec); this.shoot(p, v);
  }
  shoot(p, v) {
    const g = this.g, foe = this, view = g.fx.arrow({ pos: p, vel: v, g: 0, life: 1.4 }), A = this.S.atk; g.sfx.play('arrowFly', { pos: p });
    const shot = g.physics.shoot({ ...p, vx: v.x, vy: v.y, vz: v.z, g: 0, r: .12, life: 1.4, mask: G.PLAYER, onEnd: () => { g.arrows.delete(shot); if (!view.dead) view.end(); }, onHit: hit => {
      if (!hit.body) { view.stick(hit); return false; } const r = g.hero.struck({ kind: 'arrow', foe, from: { x: hit.x - v.x, z: hit.z - v.z }, dmg: A.dmg, guard: A.guard, push: .3 }); if (r === 'miss' || r === 'pdodge') return true; view.end(); if (r === 'parry') this.reflect(hit); return false;
    } }); shot._foe = foe; g.arrows.add(shot);
  }
  // 完美格擋：箭原路彈回去
  reflect(at) {
    const g = this.g, T = this.alive ? this : g.hero.nearest(20), p = { x: at.x, y: at.y, z: at.z }; if (!T) return;
    g.after(.1, () => {
      const q = T.pos, d = Math.hypot(q.x - p.x, q.z - p.z) || 1, v = { x: (q.x - p.x) / d * 34, y: (q.y + 1.2 - p.y) / d * 34, z: (q.z - p.z) / d * 34 }, view = g.fx.arrow({ pos: p, vel: v, g: 0, life: 1.6, color: '#ffc83a' }); g.sfx.play('arrowFly', { pos: p });
      g.physics.shoot({ ...p, vx: v.x, vy: v.y, vz: v.z, g: 0, r: .3, life: 1.6, mask: G.ENEMY, onEnd: () => { if (!view.dead) view.end(); }, onHit: hit => {
        const e = hit.body?.owner?.foe; if (!e) { view.stick(hit); return false; } view.end(); g.sfx.play('arrowKill', { pos: hit }); const l = Math.hypot(v.x, v.z), dir = { x: v.x / l, y: .3, z: v.z / l };
        e.hurt({ dmg: 200, poise: 99, react: 'down', push: 2.5, up: .4, lv: 3 }, { key: '箭', dir, dmg: 200, at: hit, source: 'reflect' }); window.__t.log('hit', { move: '彈箭', source: 'reflect', targets: [e.id], dmg: [200] }); g.fx.hit(hit, { x: -dir.x, y: .3, z: -dir.z }, 3, 'flesh', { dir }); g.engine.time.hitstop([e.c], .08); return false;
      } });
    }, g.engine.time.real);
  }

  // ── 受擊 ──
  front(from) { return Math.abs(wrapPi(Math.atan2(from.x - this.pos.x, from.z - this.pos.z) - this.c.yaw)) < this.S.front * D; }
  hurt(m, o) {
    const g = this.g, c = this.c, dir = o.dir, R = { dmg: 0, killed: false, blocked: false, broke: false, weak: false, crit: false, mat: 'flesh' }; if (this.st === 'dead') return R;
    let dmg = o.dmg; const lying = this.st === 'down' && this.b.grounded, up = this.shielded && !['stun', 'rec', 'air', 'down'].includes(this.st);
    // 盾還舉著：正面的輕刀砍不進去
    if (up && o.hero && m.light && this.front(o.hero.pos)) { dmg = Math.max(1, Math.round(dmg * .1)); this.hp -= dmg; R.dmg = dmg; R.blocked = true; R.mat = 'shield'; c.flinch(dir.x, dir.z, .35); this.b.push(dir.x, dir.z, .8); if (o.key === 'L3' && ++this.bounced >= 2) { this.bounced = 0; this.seat.cd = 0; this.seat.wait = 9; } if (this.hp <= 0) { R.killed = true; this.kill(dir); } return R; }
    if (this.shielded && m.breaks) { this.breakShield(dir); R.broke = R.weak = R.crit = true; } else { if (this.weakCh === '破') R.weak = true; if (this.S.back && o.hero && Math.abs(wrapPi(Math.atan2(o.hero.pos.x - this.pos.x, o.hero.pos.z - this.pos.z) - this.c.yaw)) > (180 - this.S.front) * D) dmg *= this.S.back; } if (lying) dmg *= .5; R.dmg = dmg = Math.round(dmg); this.hp -= dmg; if (o.big !== false) c.flash(0xffffff, .045); else this.pale(); this.last = dir; g.hud.hush(this);
    this.cp += m.poise || 0; this.cpT = 3; if (this.st === 'air') { this.airHurt(dir); return R; }
    const dead = this.hp <= 0, heavy = ['down', 'launch', 'slam'].includes(m.react); if (dead) R.killed = m.react !== 'launch'; if (lying && !dead) { c.flinch(dir.x, dir.z, .8); if (m.react === 'slam') this.fly(dir, .3, m.up, true); return R; } if (this.cp < this.S.poise && !heavy && !dead) { c.flinch(dir.x, dir.z, .8); return R; }
    this.cp = 0; this.cancelAtk(); c.stopUpper(0);
    if (m.react === 'launch') { this.launch(dir); return R; } if (R.broke && !dead) { this.set('stun', 2.5); c.react(dir.x, dir.z, { power: 2.2, speed: .32 }); this.b.push(dir.x, dir.z, 5); return R; }
    if (m.react === 'down' || m.react === 'slam') { this.fly(dir, m.push ?? .6, m.up, m.react === 'slam'); if (dead) this.pre(); return R; } if (dead) { this.kill(dir, m.push); return R; }
    this.reel(m, o); this.set('hurt', m.stun || .25); return R;
  }
  // 站著挨刀：左右刀往兩邊扭（腳站住），重一點的往後踩一步，最後一刀才飛出去
  reel(m, o) {
    const c = this.c, j = this.j; let { x, z } = o.dir; if (m.back && o.hero) { const f = o.hero.c.fwd; x = x * .3 + f.x; z = z * .3 + f.z; const l = Math.hypot(x, z); x /= l; z /= l; }
    if (m.react === 'stun') { c.react(x, z, { power: 1.5, speed: 1, fade: .02 }); c.base.t = c.base.pt = .03; j.hit(x, z, { tw: .75, back: .62, arm: 1.15, step: .9 }); this.stepT = .16; } else { if (c.base.name !== 'idle') c.play('idle', { fade: .03 }); c.flinch(x, z, 1.5); c.fl.x += x * .12; c.fl.z += z * .12; j.hit(x, z, { tw: 1.05, back: .22, arm: .85, roll: .42 }); }
    this.b.push(x, z, (m.push || .3) * 6);
  }
  breakShield(dir) { const g = this.g, f = this.c.fwd, p = { x: this.pos.x + f.x * .4, y: this.pos.y + 1.15, z: this.pos.z + f.z * .4 }; this.shielded = false; this.items.shield = false; this.tag?.remove(); this.tag = null; this.c.stopUpper(0); g.fx.shieldBreak(p, dir); g.sfx.play('shieldBreak', { pos: p }); g.rig.hit('l', dir); window.__t.log('shield', { by: this.id }); }
  // 被完美格擋：站不穩。dir 是主角被打的方向，他往反方向退
  stunned(sec, dir) { if (this.st === 'dead') return; this.cancelAtk(); this.c.stopUpper(0); this.c.react(-dir.x, -dir.z, { power: 2, speed: .42 / sec }); this.b.push(-dir.x, -dir.z, 6); this.set('stun', sec); }
  // 被打飛：有弧線、會撞倒人
  fly(dir, push, up = .5, bounce = false) { const vy = Math.sqrt(2 * RULE.gravity * Math.max(.15, up || .4)), T = 2 * vy / RULE.gravity; this.set('down', .55); this.b.kb.set(0, 0, 0); this.b.push(dir.x, dir.z, push * 6 / (1 - Math.exp(-6 * (T + .35)))); this.b.launch(vy); this.b.noPush = false; this.bumped = new Set(); this.c.face(-dir.x, -dir.z); this.c.play('knockdown', { fade: .02, speed: clamp(.34 / T, .55, 1.25) }); this.c.base.t = this.c.base.pt = .05; this.c.flinch(dir.x, dir.z, 1.2); this.j.hit(dir.x, dir.z, { tw: .25, back: -.85, arm: 1, snap: .85 }); this.flying = !bounce; }
  pre() { if (this.dying) return; this.dying = true; this.g.killed(this); }
  launch(dir) { const g = this.g; this.set('air'); this.air = { v: RULE.air.vy, held: false }; this.b.kb.set(0, 0, 0); this.b.push(dir.x, dir.z, .8); this.b.launch(RULE.air.vy); this.b.noPush = true; this.c.faceTo(g.hero.pos); this.c.play('knockdown', { fade: .03, speed: .5, stopAt: .22 }); this.j.hit(dir.x, dir.z, { tw: .4, back: .8, arm: 1.3, snap: .7 }); g.fx.launch(this.pos, { h: 2.4 }); g.sfx.play('launch', { pos: this.pos }); }
  hold(on) { if (this.st !== 'air') return; this.air.held = on; this.b.gravity = on ? 0 : 1; if (on) { this.air.v = clamp(this.b.vel.y, 1.2, 3); this.b.vel.y = 0; this.b.grounded = false; } else this.b.vel.y = Math.min(this.b.vel.y, 0); }
  drag(x, y, z) { this.b.shift.x += (x - this.pos.x) * .35; this.b.shift.z += (z - this.pos.z) * .35; this.pos.y = y; this.air.v = 0; }
  // 被「降」拖到地面：接著吃傷害、彈起來
  ground() { this.set('hurt', .1); this.b.gravity = 1; this.b.noPush = false; this.pos.y = this.g.physics.floorAt(this.pos.x, this.pos.z, this.pos.y + .5); this.b.grounded = true; this.b.vel.y = 0; }
  airT(dt) { const A = this.air; if (A.held) { this.pos.y += A.v * dt; A.v *= Math.exp(-7 * dt); } }
  airHurt(dir) { this.air.v = RULE.air.up; this.c.play('knockdown', { fade: .03, from: .06, speed: .8, stopAt: .24 }); this.c.flinch(dir.x, dir.z, 2.2); this.j.hit(dir.x, dir.z, { tw: 1, back: .3, arm: 1, roll: .4 }); this.b.push(dir.x, dir.z, .8); }
  onLand(imp) {
    if (this.st === 'air') { this.set('down', .7); this.b.gravity = 1; this.c.base.stopAt = Infinity; this.c.base.speed = 1; } else if (this.st !== 'down' && this.st !== 'dead') return;
    const g = this.g; if (imp > 2.5) { g.fx.dust(this.pos, { r: .7, n: 6 }); g.fx.dustRing(this.pos, .55, 0, .6); g.sfx.play('bodyHit', { pos: this.pos, level: 1, vol: .55 }); } this.b.noPush = true; if (this.hp <= 0) this.kill();
  }
  onBump(o) {
    if (this.st !== 'down' || !this.flying || this.b.grounded && this.t > .12) return; const e = o.owner?.foe; if (!e || ['dead', 'down', 'air'].includes(e.st) || this.bumped.has(e)) return; const k = this.b.kb, v = Math.hypot(k.x, k.z); if (v < 1.6) return; this.bumped.add(e); const dir = { x: k.x / v, y: .2, z: k.z / v }; k.multiplyScalar(.5);
    const r = e.hurt({ poise: 99, react: 'small', stun: .35, push: .8, lv: 1 }, { key: '撞', dir, dmg: 30 }), p = { x: e.pos.x, y: e.pos.y + 1, z: e.pos.z }; this.g.fx.bump(p, dir, 2); this.g.sfx.play('bodyHit', { pos: p, level: 2 }); window.__t.log('bump', { by: this.id, to: e.id, dmg: r.dmg });
  }
  // 死：滑出去、倒下，1.5 秒後散成墨
  kill(dir = null, push = 0) {
    if (this.st === 'dead') return; const lying = this.st === 'down'; this.pre(); this.cancelAtk(); this.st = 'dead'; this.t = 0; this.hp = Math.min(0, this.hp); this.b.noHit = this.b.noPush = true; this.b.gravity = 1; this.tag?.remove(); this.tag = null; this.c.stopUpper(0);
    if (!lying) { const d = dir || this.last || { x: 0, z: 1 }; this.b.push(d.x, d.z, 6 + push * 4); this.c.face(-d.x, -d.z); this.c.play('death', { fade: .05, speed: 1.35 }); this.c.flinch(d.x, d.z, 2); }
  }
  deadT() { if (this.t <= 1.5) return; const k = Math.min(1, (this.t - 1.5) / .5); if (!this.puff) { this.puff = true; this.g.fx.kill({ x: this.pos.x, y: this.pos.y + .3, z: this.pos.z }, { x: 0, y: 1, z: 0 }, { level: 1 }); this.items = {}; } this.c.sink = k * .55; if (k >= 1) this.gone = true; }
  remove() { this.cancelAtk(); this.tag?.remove(); this.g.ring.remove(this.c); this.c.foe = null; this.c.remove(); }
}
