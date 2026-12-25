// 黃巾兵：步兵、領兵、盾兵、弓手。走位和輪流出手由 core/ai-ring.js 決定，這裡管出招、受擊、倒地、飛起來。
import * as THREE from 'three';
import { clamp, wrapPi } from '../core/engine.js';
import { G } from '../core/physics.js';
import { FOE, RULE, FIELD, COMIC, SLOW } from './tune.js';
import { Jolt } from './react.js';
import { clearSpot } from './stage.js';

const D = Math.PI / 180, _v = new THREE.Vector3(), _a = new THREE.Vector3(), TINT = [0xffffff, 0xf0dfc4, 0xd9e2d6, 0xe6d2c2];
const LIT = [1, .84, .58]; let ID = 1;
const SKIN = { shield: 'banditS', archer: 'banditA', elite: 'banditE' }, SIZE = { shield: 1.06, elite: 1.06 };
export class Foe {
  constructor(g, kind, x, z, o = {}) {
    this.g = g; this.kind = kind; this.type = kind === 'lead' ? 'foot' : kind; const S = this.S = FOE[this.type]; this.id = 'e' + ID++; const h = g.hero.pos;
    const c = this.c = g.chars.spawn(SKIN[this.type] || 'bandit', { x, z, yaw: Math.atan2(h.x - x, h.z - z), tint: g.engine.rng.pick(TINT), scale: SIZE[this.type] || (kind === 'lead' ? 1.04 : 1) }); this.guards = !!S.shield; this.plate = this.type === 'elite' ? S.shield : 0; if (o.y) c.warp(x, o.y, z);
    c.autoMove = false; c.foe = this; this.j = Jolt.on(c); this.b = c.attach({ group: G.ENEMY, mass: this.type === 'elite' ? 2.6 : this.guards ? 1.6 : 1 }); this.b.onLand = i => this.onLand(i); this.b.onBump = (o, nx, nz) => this.onBump(o, nx, nz);
    this.hpMax = this.hp = o.hp ?? (kind === 'lead' ? 200 : S.hp); this.items = { dao: this.type !== 'archer', shield: this.type === 'shield', bow: this.type === 'archer', flag: kind === 'lead' }; this.shielded = !!S.shield;
    Object.assign(this, { st: 'move', t: 0, cp: 0, cpT: 0, recT: 0, bounced: 0, fleeT: 0, fleeCd: 0, home: o.home || null, atk: null, dummy: !!o.dummy, dying: false, nap: !!o.nap, run: null, bash: false, plateT: 0, post: null, hook: null });
    this.seat = g.ring.add(c, { role: this.type === 'archer' ? 'ranged' : 'melee', cool: S.cool, reach: S.reach, keep: S.keep }); if (o.dummy || o.nap) this.seat.ready = false;
    c.on('step', () => { if (this.st === 'move' && this.dist < 9) g.sfx.step('dirt', this.pos, .35); }); if (this.shielded) this.tag = g.tag('斷', c, 'cyan');
  }
  get pos() { return this.c.pos; } get alive() { return this.st !== 'dead'; } get alive0() { return this.st !== 'dead'; } get dist() { return Math.hypot(this.pos.x - this.g.hero.pos.x, this.pos.z - this.g.hero.pos.z); }
  get hittable() { return this.st !== 'dead' && this.st !== 'getup'; }
  get weakCh() { return this.type === 'archer' && this.st === 'tell' ? '破' : this.shielded && !['stun', 'air', 'down', 'getup', 'dead'].includes(this.st) ? '斷' : ''; } get weak() { return !!this.weakCh; }
  set(st, t = 0) { this.st = st; this.t = 0; this.recT = t; }
  cancelAtk() { this.dash = 0; this.warn?.end(); this.warn = null; this.tr?.stop(); this.tr = null; this.rel = false; this.atk = null; this.aimTag?.remove(); this.aimTag = null; this.two = false; if (this.seat.token || this.seat.busy) this.seat.end(); }
  wake() { if (!this.nap) return; this.nap = false; if (!this.dummy) this.seat.ready = true; }

  tick() {
    const c = this.c, dt = c.clock.dt, h = this.g.hero; this.b.vel.x = this.b.vel.z = 0; if (dt === 0) return; this.t += dt; this.j.tick(dt);
    // 被打飛也不會飛出這一段場地（越過拒馬就走不回來了）
    if (!this.run && this.st !== 'dead') { const Z = this.g.zone, P = this.pos; if (P.z < Z.z0 + .9) P.z = Z.z0 + .9; else if (P.z > Z.z1 - .3) P.z = Z.z1 - .3; }
    if (this.cpT > 0 && (this.cpT -= dt) <= 0) this.cp = 0; if (this.fleeCd > 0) this.fleeCd -= dt; if (this.plateT > 0) this.plateT -= dt; if (this.tag) this.tag.visible = this.weakCh === '斷' && this.dist < 8 && h.alive;
    if (!this.atk && (this.st === 'tell' || this.st === 'strike')) { window.__t.log('noAtk', { by: this.id, st: this.st }); this.c.stopUpper(.08); this.back(); }      // 招被別人取消了（換段、包圍）：收刀站好，不要拿空的招繼續砍
    switch (this.st) {
      case 'move': return this.move(dt); case 'tell': return this.tell(dt); case 'strike': return this.strikeT(dt); case 'air': return this.airT(dt); case 'dead': return this.deadT(dt);
      case 'rec': case 'hurt': case 'stun': if ((this.recT -= dt) <= 0) { if (this.st === 'rec') this.seat.end(); this.back(); } return;
      case 'down': if (this.b.grounded && (this.recT -= dt) <= 0) { if (this.hp <= 0) return this.kill(); this.set('getup', .7); this.b.noPush = false; this.c.play('getup', { fade: .12 }); } return;
      case 'getup': if ((this.recT -= dt) <= 0) this.back(); return;
    }
  }
  // 挨刀那一下：只照亮迎刀的那一側，另一側留著暗面，看得到姿勢和臉
  lit(o, lv) { const P = this.pos, d = o.dir; this.g.fx.light(_v.set(P.x - d.x * .8, P.y + 1, P.z - d.z * .8), lv >= 3 ? 1.9 : 1.4, .2, LIT, 2.1); }
  back() { this.set('move'); this.b.noPush = false; if (!this.c.base.loop) this.c.play(this.gait().idle, { fade: .16 }); }

  // ── 走位 ──
  move(dt) {
    const g = this.g, c = this.c, S = this.S, h = g.hero, s = this.seat, P = this.pos, d = this.dist; if (this.run) return this.flee(dt); if (this.post && !this.nap) return this.stand(dt); if (this.dummy || this.nap) { c.faceTo(h.pos, 6); c.locomote(0, 0, this.gait()); return this.guardPose(); }
    if (h.st === 'dead') { if (d < 9 && !c.isPlaying('cheer')) { c.stopUpper(); c.play('cheer', { fade: .2 }); } return; }
    let gx = s.goal.x, gz = s.goal.z, run = d > 6 || s.token;
    if (this.type === 'archer') {
      // 只剩弓手了：不逃，自己走近來讓你砍
      if (!g.foes.some(f => f.alive && f.type !== 'archer' && !f.dummy)) { const k = 1 - S.last / Math.max(S.last, d); this.fleeT = 0; this.home = null; gx = P.x + (h.pos.x - P.x) * k; gz = P.z + (h.pos.z - P.z) * k; run = d > S.last + 1; }
      else if (this.fleeT > 0) { this.fleeT -= dt; const k = 4 / (d || 1); gx = P.x + (P.x - h.pos.x) * k; gz = P.z + (P.z - h.pos.z) * k; run = true; }
      else if (d < S.fear && this.fleeCd <= 0 && !this.home?.cart) { this.fleeT = 1.5; this.fleeCd = 5; if (s.token) s.end(); } else if (this.home && d < 17) { gx = this.home.x; gz = this.home.z; }
    }
    gx = clamp(gx, -11, 11); gz = clamp(gz, g.zone.z0 + .8, g.zone.z1 - .8);
    for (const q of FIELD.gates) if (P.z > q !== gz > q) { const s = P.z > q ? 1 : -1; if (Math.abs(P.x) > 4) { gx = Math.sign(P.x) * 3.4; gz = q + s * 1.4; } else { gx = clamp(P.x, -3.4, 3.4); gz = q - s * 1.8; } run = true; }      // 隔著劈開的拒馬：先走到中間的缺口
    const dx = gx - P.x, dz = gz - P.z, l = Math.hypot(dx, dz), sp = l > .3 ? Math.min(run || l > 3 ? S.run * (d > 7.5 ? 1.35 : 1) : S.walk, l * 3) : 0; if (sp) { this.b.vel.x = dx / l * sp; this.b.vel.z = dz / l * sp; this.around(dt, dx / l, dz / l, sp); } else this.wallT = 0;
    const far = l > 3.5 && d > 5 || this.fleeT > 0; if (far) c.face(dx, dz, 8); else c.faceTo(h.pos, this.guards ? S.turn * D : 8); c.locomote(this.b.vel.x, this.b.vel.z, { ...this.gait(), ...(sp > 2.1 ? {} : { run: 'walk' }), dirs: !far }); this.guardPose();
    if (!s.token) return; if (this.type === 'archer') { if (d < 16 && l < 1.5 && s.onScreen) { if (g.clearTo(S.atk.tell + .3) && s.begin()) { g.due.push(g.engine.time.world.t + S.atk.tell + .3); this.aim(); } } else if (s.tokT > 2) s.end(.6); return; }
    if (d < S.reach && Math.abs(wrapPi(Math.atan2(h.pos.x - P.x, h.pos.z - P.z) - c.yaw)) < .5) { const two = S.then && S.atk.tell + S.atk.dashT + S.then.tell; if (g.clearTo(S.atk.tell) && (!two || g.clearTo(two)) && s.begin()) { const t = g.engine.time.world.t; g.due.push(t + S.atk.tell); if (two) g.due.push(t + two); this.begin(); } } else if (this.b.wall && s.tokT > .5) s.end(.8);
  }
  // 站定一個位置（mid.js 指揮）：走過去；有指定方向就面向那邊，沒有就看著主角
  stand(dt) {
    const c = this.c, P = this.pos, T = this.post, h = this.g.hero, dx = T.x - P.x, dz = T.z - P.z, l = Math.hypot(dx, dz), sp = l > .04 ? Math.min(T.run, l / dt) : 0, far = T.yaw === undefined && l > 2.4; if (sp) { this.b.vel.x = dx / l * sp; this.b.vel.z = dz / l * sp; }
    if (T.yaw !== undefined) c.yaw += wrapPi(T.yaw - c.yaw) * Math.min(1, dt * 9); else if (far) c.face(dx, dz, 9); else c.faceTo(h.pos, 9); if (T.pose) return; const q = l > .12 ? 1 : 0; c.locomote(this.b.vel.x * q, this.b.vel.z * q, { ...this.gait(), ...(sp * q > 2.1 ? {} : { run: 'walk' }), dirs: !far }); this.guardPose();
  }
  // 撲過來砍一刀（mid.js 喊的）：地上一條線指著主角，時間到才動
  lunge(T, o) {
    const g = this.g, c = this.c; this.set('tell'); this.two = this.bash = this.rel = false; this.atk = { tell: T, rec: .6, range: 2.1, leap: true, ...o }; this.swing = 'heavy'; this.hitAt = g.chars.meta.heavy.hits[0][0]; this.poseAt = .19; c.stopUpper(.06); c.play('heavy', { fade: .1, speed: this.poseAt / (T * .4), stopAt: this.poseAt }); this.flashTell(); c.faceTo(g.hero.pos); this.warn = g.fx.warn({ shape: 'line', pos: this.pos, dir: c.fwd, len: Math.max(2, this.dist), w: .7, time: T, fill: 'out', clock: g.engine.time.world });
  }
  leapT() {
    const g = this.g, c = this.c, A = this.atk, h = g.hero, t = this.t, f = c.fwd, go = .24, lead = this.hitAt - this.poseAt; if (t < A.tell - go) { c.faceTo(h.pos, 9); this.warn?.move(this.pos, f); return; }
    if (!this.dash) { this.dash = Math.max(.01, (this.dist - 1.3) / go); this.warn?.end(); this.warn = null; g.fx.dash(this.pos, f); g.sfx.play('dash', { pos: this.pos, vol: .7 }); } if (!this.rel && t >= A.tell - lead) { this.rel = true; c.base.speed = 1; c.release(); this.tr = g.fx.trail((a, b) => { c.boneWorld('weaponR', a, _a.set(0, .15, 0)); c.boneWorld('weaponR', b, _a.set(0, .84, 0)); }, { power: 1.4, dur: lead + .12, color: '#ff9a62', sparks: false }); g.sfx.swing(1, this.pos); }
    if (this.dist > 1.3) { this.b.vel.x = f.x * this.dash; this.b.vel.z = f.z * this.dash; } if (t < A.tell) return; this.dash = 0; const at = p => Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < A.range + h.b.r, on = at(h.pos), r = on || h.st === 'dodge' && at(h.from) ? h.struck({ ghost: !on, kind: 'melee', foe: this, from: this.pos, dmg: A.dmg, guard: A.guard, push: .8 }) : 'miss'; g.mid.landed(this, r); if (this.st === 'tell') this.set('rec', A.rec);
  }
  // 卡在拒馬、糧車後面：沿著邊邊繞過去；拒馬就往中間的缺口走。繞不過去就從旁邊重新跑進來
  around(dt, ux, uz, sp) {
    const P = this.pos, b = this.b, g = this.g; if (this.detT > 0) { this.detT -= dt; b.vel.x = this.det.x * sp; b.vel.z = this.det.z * sp; }
    if ((this.chk = (this.chk || 0) + dt) >= .3) { const m = Math.hypot(P.x - (this.px ?? 99), P.z - (this.pz ?? 99)); this.px = P.x; this.pz = P.z; this.chk = 0; this.wallT = b.wall && m < sp * .12 ? (this.wallT || 0) + .3 : Math.max(0, (this.wallT || 0) - .15);
      if (this.wallT >= .3 && !(this.detT > .2)) { const n = b.wallN || { x: 0, z: 1 }; let tx = -n.z, tz = n.x, k = Math.abs(n.z) > .8 && Math.abs(P.x) > 4 ? -Math.sign(P.x) * Math.sign(tx) : Math.sign(tx * ux + tz * uz) || 1; if (this.tries % 2) k *= -1; this.tries = (this.tries || 0) + 1; this.det = { x: tx * k + n.x * .25, z: tz * k + n.z * .25 }; this.detT = .7 + .3 * Math.min(4, this.tries); }
      if (this.dist > 5 && this.type !== 'archer' && !this.dummy) { if (this.dist > (this.near0 ?? 99) - .8) this.lostT = (this.lostT || 0) + .3; else { this.lostT = 0; this.near0 = this.dist; } if (this.near0 === undefined) this.near0 = this.dist; } else { this.lostT = 0; this.near0 = undefined; if (this.dist < 4) this.tries = 0; }
      if (this.lostT > 7 && Math.hypot(b.vel.x, b.vel.z) > .5) { const h = g.hero.pos, Z = g.zone, s = P.x < h.x ? -1 : 1, q = clearSpot({ x: clamp(h.x + s * 7, -10.6, 10.6), z: clamp(h.z - 3.5, Z.z0 + 1.2, Z.z1 - 1.2) }, Z.z0, Z.z1); window.__t.log('unstuck', { id: this.id, type: this.type, from: [+P.x.toFixed(1), +P.z.toFixed(1)], to: [+q.x.toFixed(1), +q.z.toFixed(1)] }); g.fx.dust({ x: q.x, y: 0, z: q.z }, { r: .8, n: 6 }); this.c.warp(q.x, 0, q.z); b.warp(q.x, 0, q.z); this.lostT = 0; this.near0 = undefined; this.detT = 0; } }
  }
  // 敵將倒了：丟下武器往外跑（收尾用）
  flee(dt) { const c = this.c, r = this.run; r.t += dt; if (r.t < r.wait) { c.faceTo(this.g.boss?.pos || this.g.hero.pos, 9); c.locomote(0, 0); return; } if (!r.on) { r.on = true; this.items = {}; this.plate = 0; this.guards = this.shielded = false; this.tag?.remove(); this.tag = null; c.stopUpper(.05); this.b.noPush = true; } this.b.vel.x = r.x * 5.4; this.b.vel.z = r.z * 5.4; c.face(r.x, r.z, 11); c.locomote(this.b.vel.x, this.b.vel.z, { run: 'run', dirs: false }); }
  gait() { return this.shielded ? { idle: 'idleShield', run: 'runShield' } : this.type === 'archer' ? { idle: 'idleBow', run: 'runBow' } : { idle: 'idle', run: 'run' }; }
  guardPose() { const n = this.shielded ? 'idleShield' : this.type === 'archer' ? 'idleBow' : null; if (n && this.c.base.name === 'walk' && !this.c.over) this.c.play(n, { part: 'upper', fade: .12 }); else if (this.c.over && this.c.base.name !== 'walk' && this.c.over.name === n) this.c.stopUpper(.12); }

  // ── 出招：一定先有預兆 ──
  begin(two = false) {
    const g = this.g, c = this.c, slow = !two && g.slowMan(this), A = slow ? { ...this.S.atk, tell: SLOW.tell, dmg: SLOW.dmg, slow } : two ? this.S.then : this.S.atk; this.saw = false; this.lag = null; this.slowWait = 0; this.set('tell'); this.two = two; this.bash = this.guards && !two; this.atk = A; this.hitDone = this.rel = false; c.stopUpper(.06);
    if (this.bash) c.play('block', { fade: .1 }); else { this.swing = two ? 'atk2' : g.engine.rng.chance(.62) ? 'heavy' : 'atk1'; this.hitAt = g.chars.meta[this.swing].hits[0][0]; this.poseAt = this.swing === 'heavy' ? .19 : .055; c.play(this.swing, { fade: .1, speed: this.poseAt / (A.tell * .42), stopAt: this.poseAt }); }
    this.flashTell(); if (slow) { g.shoutCd = 0; g.shout(this, '我……要……砍……了……', 2.6, "I'm... gonna... hit... you..."); } else if (g.shoutCd <= 0 && g.engine.rng.chance(.4)) g.shout(this, '殺！'); window.__t.log('tell', { by: this.id, type: this.type, ms: A.tell * 1000, two }); g.hud.tellHint(this);
  }
  flashTell() { const q = this.c.root.position; _v.set(q.x, q.y + 2.05, q.z); this.g.fx.tell(_v.clone(), 'block'); this.g.sfx.play('ding', { pos: this.pos }); }
  tell(dt) {
    const g = this.g, c = this.c, A = this.atk, h = g.hero; let t = this.t; if (A.leap) return this.leapT(); if (this.type === 'archer') return this.aimT(dt); if (A.slow) t = this.slowT(t, dt); if (t >= A.tell * .42 && t - dt < A.tell * .42) { c.boneWorld('weaponR', _v, _a.set(0, .7, 0)); g.fx.tell(_v.clone(), 'block'); } if (t < A.tell - .14) c.faceTo(h.pos, 5); const f = c.fwd;
    if (this.bash) { this.b.vel.x = -f.x * .5; this.b.vel.z = -f.z * .5; if (t >= A.tell) { this.set('strike'); c.play('push', { fade: .05 }); g.sfx.play('swingMid', { pos: this.pos }); g.fx.dash(this.pos, f); } return; }
    const lead = this.hitAt - this.poseAt; if (t >= A.tell - lead) {
      if (!this.rel) { this.rel = true; c.base.speed = 1; c.release(); this.tr = g.fx.trail((a, b) => { c.boneWorld('weaponR', a, _a.set(0, .15, 0)); c.boneWorld('weaponR', b, _a.set(0, .84, 0)); }, { power: 1.4, dur: lead + .12, color: '#ff9a62', sparks: false }); g.sfx.swing(1, this.pos); }
      const s = this.dist > 1.5 ? 2.6 : 0; this.b.vel.x = f.x * s; this.b.vel.z = f.z * s;
    } if (t >= A.tell) this.set('strike');
  }
  // 第一波那個慢動作的兵：刀快下來時時間放慢等你；一按「擋」刀就下來，一定擋得漂亮
  slowT(t, dt) {
    const g = this.g, A = this.atk, lead = this.hitAt - this.poseAt, d = this.dist, f = this.c.fwd, v = d > 1.5 && d < 9 ? Math.min(4.5, (d - 1.35) * 4) : 0; this.b.vel.x = f.x * v; this.b.vel.z = f.z * v;
    if (g.hero.st === 'musou') { this.lag?.cancel(); this.lag = null; } if (!this.saw && (d > 1.9 || g.hero.st === 'musou') && t > A.tell - lead - .16 && (this.slowWait += dt) < 3) return this.t = A.tell - lead - .16;      // 你跑開了：舉著刀跟過來，近了才砍
    if (t > .35 && d < 2.4 && g.input.isDown('B')) this.saw = true; if (this.saw) { this.lag?.cancel(); if (t < A.tell - lead - .04) this.t = t = A.tell - lead - .04; } else if (!this.lag && t > A.tell - lead - .12) this.lag = g.engine.time.slow(SLOW.k, SLOW.wait, { out: .12 }); return t; }
  strikeT() {
    const g = this.g, A = this.atk, c = this.c, h = g.hero, f = c.fwd, dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z, d = Math.hypot(dx, dz);
    if (this.bash) {
      const v = A.dash / A.dashT; if (this.t >= A.dashT) { if (this.S.then && !this.two && h.alive) return this.begin(true); this.set('rec', A.rec); c.play('hitF', { fade: .18, speed: .5 }); return; } if (d > .95 && !this.hitDone) { this.b.vel.x = f.x * v; this.b.vel.z = f.z * v; }
      if (!this.hitDone && d < 1.25 && (dx * f.x + dz * f.z) / (d || 1) > .3) { this.hitDone = true; h.struck({ kind: 'bash', foe: this, from: this.pos, dmg: A.dmg, guard: A.guard, push: A.knock, big: this.type === 'elite' }); } return;
    }
    if (!this.hitDone) { const at = (x, z) => { const ex = x - this.pos.x, ez = z - this.pos.z, l = Math.hypot(ex, ez); return l < A.range + h.b.r && (l < .6 || Math.abs(wrapPi(Math.atan2(ex, ez) - c.yaw)) < A.half * D); }; const on = at(h.pos.x, h.pos.z); if (on || h.st === 'dodge' && at(h.from.x, h.from.z)) { this.hitDone = h.struck({ ghost: !on, kind: 'melee', foe: this, from: this.pos, dmg: A.dmg, guard: A.guard, push: .5 }) !== 'miss' || on; } }
    if (this.st === 'strike' && this.t >= .08) this.set('rec', A.rec);
  }

  // ── 弓手 ──
  aim() {
    const g = this.g, c = this.c; this.set('tell'); this.atk = this.S.atk; c.faceTo(g.hero.pos); c.locomote(0, 0); c.play('bowDraw', { part: 'upper', fade: .12 }); this.flashTell(); if (g.shoutCd <= 0) g.shout(this, '放箭！');
    this.aimTag = g.tag('破', c, 'orange'); this.warn = g.fx.warn({ shape: 'line', pos: this.pos, dir: c.fwd, len: 15, w: this.S.warn, time: this.atk.tell, fill: 'out', clock: c }); g.sfx.play('bow', { pos: this.pos, vol: .6 }); window.__t.log('tell', { by: this.id, type: 'archer', ms: this.atk.tell * 1000 }); g.hud.tellHint(this);
  }
  aimT() {
    const g = this.g, c = this.c, A = this.atk, h = g.hero; if (!this.seat.onScreen) { this.cancelAtk(); c.stopUpper(.12); window.__t.log('aimLost', { by: this.id }); return this.set('move'); }      // 你把鏡頭轉開、看不到他了：這一箭不射，等你看得到再重新瞄
    if (this.t < A.tell - A.lock) { c.faceTo(h.pos, 7); this.warn?.move(this.pos, c.fwd); } if (this.t < A.tell) return;
    c.boneWorld('weaponL', _v); const p = { x: _v.x, y: _v.y, z: _v.z }, f = c.fwd, d = Math.max(3, this.dist), v = { x: f.x * A.speed, y: (h.pos.y + 1.15 - p.y) / d * A.speed, z: f.z * A.speed };
    c.play('bowShoot', { part: 'upper', fade: .02 }); this.warn?.end(); this.warn = null; this.aimTag?.remove(); this.aimTag = null; g.sfx.play('bow', { pos: this.pos }); this.set('rec', A.rec); this.shoot(p, v);
  }
  shoot(p, v) {
    const g = this.g, foe = this, ep = g.epoch, view = g.fx.arrow({ pos: p, vel: v, g: 0, life: 1.4 }), A = this.S.atk; g.sfx.play('arrowFly', { pos: p });
    const shot = g.physics.shoot({ ...p, vx: v.x, vy: v.y, vz: v.z, g: 0, r: .12, life: 1.4, mask: G.PLAYER, onEnd: () => { g.arrows.delete(shot); if (!view.dead) view.end(); }, onHit: hit => {
      if (ep !== g.epoch) return false; if (!hit.body) { view.stick(hit); return false; } const r = g.hero.struck({ kind: 'arrow', foe, from: { x: hit.x - v.x, z: hit.z - v.z }, dmg: A.dmg, guard: A.guard, push: .3 }); if (r === 'miss' || r === 'pdodge') return true; view.end(); if (r === 'parry') this.reflect(hit); return false;
    } }); shot._foe = foe; g.arrows.add(shot);
  }
  // 完美格擋：箭原路彈回去
  reflect(at) {
    const g = this.g, ep = g.epoch, T = this.alive ? this : g.hero.nearest(20), p = { x: at.x, y: at.y, z: at.z }; if (!T) return;
    g.after(.1, () => {
      if (ep !== g.epoch) return;
      const q = T.pos, d = Math.hypot(q.x - p.x, q.z - p.z) || 1, v = { x: (q.x - p.x) / d * 34, y: (q.y + 1.2 - p.y) / d * 34, z: (q.z - p.z) / d * 34 }, view = g.fx.arrow({ pos: p, vel: v, g: 0, life: 1.6, color: '#ffc83a' }); g.sfx.play('arrowFly', { pos: p });
      g.physics.shoot({ ...p, vx: v.x, vy: v.y, vz: v.z, g: 0, r: .3, life: 1.6, mask: G.ENEMY, onEnd: () => { if (!view.dead) view.end(); }, onHit: hit => {
        if (ep !== g.epoch) return false; const e = hit.body?.owner?.foe; if (!e) { view.stick(hit); return false; } view.end(); g.sfx.play('arrowKill', { pos: hit }); const l = Math.hypot(v.x, v.z), dir = { x: v.x / l, y: .3, z: v.z / l };
        e.hurt({ dmg: 200, poise: 99, react: 'down', push: 2.5, up: .4, lv: 3 }, { key: '箭', dir, dmg: 200, at: hit, source: 'reflect' }); window.__t.log('hit', { move: '彈箭', source: 'reflect', targets: [e.id], dmg: [200] }); g.fx.hit(hit, { x: -dir.x, y: .3, z: -dir.z }, 3, 'flesh', { dir }); g.engine.time.hitstop([e.c], .08); return false;
      } });
    }, g.engine.time.real);
  }

  // ── 受擊 ──
  front(from) { return Math.abs(wrapPi(Math.atan2(from.x - this.pos.x, from.z - this.pos.z) - this.c.yaw)) < this.S.front * D; }
  hurt(m, o) {
    const g = this.g, c = this.c, dir = o.dir, R = { dmg: 0, killed: false, blocked: false, broke: false, weak: false, crit: false, mat: 'flesh' }; if (this.st === 'dead') return R; if (this.hook) { const q = this.hook(m, o, this); if (q) return q; } if (this.st === 'tell' && this.atk?.slow) { c.flinch(dir.x, dir.z, .5); this.hp = Math.max(1, this.hp - Math.round(o.dmg * .3)); R.dmg = Math.round(o.dmg * .3); return R; } this.wake(); this.run = null;
    let dmg = o.dmg; const lying = this.st === 'down' && this.b.grounded, up = this.shielded && !['stun', 'rec', 'air', 'down'].includes(this.st);
    // 盾還舉著：正面的輕刀砍不進去
    if (up && o.hero && m.light && this.front(o.hero.pos)) { dmg = Math.max(1, Math.round(dmg * .1)); this.hp -= dmg; R.dmg = dmg; R.blocked = true; R.mat = 'shield'; c.flinch(dir.x, dir.z, .35); this.b.push(dir.x, dir.z, .8); if (o.key === 'L3' && ++this.bounced >= 2) { this.bounced = 0; this.seat.cd = 0; this.seat.wait = 9; } if (this.hp <= 0) { R.killed = true; this.kill(dir); } return R; }
    if (this.shielded && m.breaks && this.plateT <= 0) { this.breakShield(dir); R.broke = R.weak = R.crit = true; } else { if (this.weakCh === '破') R.weak = true; if (this.S.back && o.hero && Math.abs(wrapPi(Math.atan2(o.hero.pos.x - this.pos.x, o.hero.pos.z - this.pos.z) - this.c.yaw)) > (180 - this.S.front) * D) dmg *= this.S.back; } if (lying) dmg *= .5; R.dmg = dmg = Math.round(dmg); this.hp -= dmg; if (this.weakCh === '破') { this.aimTag?.hit(); this.aimTag = null; } this.lit(o, m.lv || 1); this.last = dir; g.hud.hush(this);
    this.cp += m.poise || 0; this.cpT = 3; if (this.st === 'air') { this.airHurt(dir); return R; }
    const dead = this.hp <= 0, heavy = ['down', 'launch', 'slam'].includes(m.react); if (dead) R.killed = m.react !== 'launch'; if (lying && !dead) { c.flinch(dir.x, dir.z, .8); if (m.react === 'slam') this.fly(dir, .3, m.up, true); return R; } if (this.cp < this.S.poise && !heavy && !dead) { c.flinch(dir.x, dir.z, .8); return R; }
    // 盾兵隊長：盾還在的時候推得動、打不飛
    if (this.type === 'elite' && this.shielded && !R.broke && !dead) { c.flinch(dir.x, dir.z, 1.4); this.b.push(dir.x, dir.z, 3); if (this.st !== 'tell' && this.st !== 'strike') { this.cp = 0; c.stopUpper(0); this.reel({ react: 'small', push: .4 }, o); this.set('hurt', .3); } return R; }
    this.cp = 0; this.cancelAtk(); c.stopUpper(0);
    if (m.react === 'launch') { this.launch(dir); return R; } if (R.broke && !dead) { this.set('stun', this.shielded ? 1.5 : 2.5); c.react(dir.x, dir.z, { power: 2.2, speed: .32 }); this.b.push(dir.x, dir.z, 5); return R; }
    if (m.react === 'down' || m.react === 'slam') { this.fly(dir, m.push ?? .6, m.up, m.react === 'slam'); if (dead) this.pre(); return R; } if (dead) { this.kill(dir, m.push); return R; }
    this.reel(m, o); this.set('hurt', m.stun || .25); return R;
  }
  // 站著挨刀：左右刀往兩邊扭（腳站住），重一點的往後踩一步，最後一刀才飛出去
  reel(m, o) {
    const c = this.c, j = this.j; let { x, z } = o.dir; if (m.back && o.hero) { const f = o.hero.c.fwd; x = x * .3 + f.x; z = z * .3 + f.z; const l = Math.hypot(x, z); x /= l; z /= l; }
    const lx = x * Math.cos(c.yaw) - z * Math.sin(c.yaw), lz = x * Math.sin(c.yaw) + z * Math.cos(c.yaw), st = m.react === 'stun';
    const clip = m.side === 'O' ? 'hitOut' : lz > .5 ? 'hitB' : st ? 'hitLow' : lx > 0 ? 'hitL' : 'hitR';
    c.play(clip, { fade: .02 }); c.base.t = c.base.pt = .03; c.flinch(x, z, st ? 1 : .8); j.hit(x, z, { tw: .3, back: .12, arm: .35, roll: .15 });
    this.b.push(x, z, (m.push || .3) * 6);
  }
  breakShield(dir) {
    const g = this.g, f = this.c.fwd, p = { x: this.pos.x + f.x * .4, y: this.pos.y + 1.15, z: this.pos.z + f.z * .4 }; this.plateT = .55;
    // 隊長的盾：第一次裂開，第二次才碎成兩半飛出去
    if (this.plate > 1) { this.plate = 1; g.comic(COMIC.broke); this.tag?.hit(true); this.c.stopUpper(0); g.fx.block(p, { x: -dir.x, y: .2, z: -dir.z }, 3, { dir }); g.fx.debris(p, { x: dir.x * .3, y: .8, z: dir.z * .3 }, 9, 4, 'shield', 1.2, .8); g.sfx.play('shieldBreak', { pos: p }); g.sfx.play('crack', { pos: p, level: 3 }); g.rig.hit('m', dir); window.__t.log('shield', { by: this.id, left: 1 }); g.after(.25, () => this.alive && this.shielded && g.hud.sub('關羽', '裂了！再一次！', "It's cracked! Once more!", 1.7)); return; }
    g.comic(COMIC.broke); this.shielded = false; this.items.shield = false; this.tag?.hit(); this.tag = null; this.c.stopUpper(0); if (this.plate) { this.plate = 0; g.arms.split(this, dir); } g.fx.shieldBreak(p, dir); g.sfx.play('shieldBreak', { pos: p }); g.rig.hit('l', dir); window.__t.log('shield', { by: this.id, left: 0 });
  }
  // 旁邊有人被打飛、或被完美格擋震住：嚇退一步。正要出手的、站好位置聽命令的不算
  awe(sec) { if (this.st !== 'move' || this.nap || this.dummy || this.run || this.post?.pose !== undefined || this.post?.yaw !== undefined || this.pos.y > .5) return; const h = this.g.hero.pos, x = this.pos.x - h.x, z = this.pos.z - h.z, l = Math.hypot(x, z) || 1; if (this.seat.token) this.seat.end(.6); this.set('hurt', sec); this.c.stopUpper(0); this.c.play('hitLow', { fade: .08, speed: .8 }); this.c.flinch(x / l, z / l, 1.2); this.b.push(x / l, z / l, 2.6); }
  // 被完美格擋：站不穩。dir 是主角被打的方向，他往反方向退
  stunned(sec, dir) { if (this.st === 'dead') return; this.cancelAtk(); if (this.type === 'elite' && this.shielded) { this.breakShield({ x: -dir.x, z: -dir.z }); sec = this.shielded ? 1.5 : 2.5; } this.c.stopUpper(0); this.c.react(-dir.x, -dir.z, { power: 2, speed: .42 / sec }); this.b.push(-dir.x, -dir.z, 6); this.set('stun', sec); }
  // 被打飛：有弧線、會撞倒人
  fly(dir, push, up = .5, bounce = false) { const vy = Math.sqrt(2 * RULE.gravity * Math.max(.15, up || .4)), T = 2 * vy / RULE.gravity; this.set('down', .55); this.b.kb.set(0, 0, 0); this.b.push(dir.x, dir.z, push * 6 / (1 - Math.exp(-6 * (T + .35)))); this.b.launch(vy); this.b.noPush = false; this.bumped = new Set(); this.c.face(-dir.x, -dir.z); this.c.play('knockdown', { fade: .02, speed: clamp(.34 / T, .55, 1.25) }); this.c.base.t = this.c.base.pt = .05; this.c.flinch(dir.x, dir.z, 1.2); this.j.hit(dir.x, dir.z, { tw: .25, back: -.85, arm: 1, snap: .85 }); this.flying = !bounce; }
  pre() { if (this.dying) return; this.dying = true; this.g.killed(this); }
  launch(dir) { const g = this.g; this.set('air'); this.air = { v: RULE.air.vy, held: false }; this.b.kb.set(0, 0, 0); this.b.push(dir.x, dir.z, .8); this.b.launch(RULE.air.vy); this.b.noPush = true; this.c.faceTo(g.hero.pos); this.c.play('knockdown', { fade: .03, speed: .5, stopAt: .22 }); this.j.hit(dir.x, dir.z, { tw: .4, back: .8, arm: 1.3, snap: .7 }); g.fx.launch(g.behind(this.pos, .55), { h: 2.4 }); g.sfx.play('launch', { pos: this.pos }); }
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
    if (this.st === 'dead') return; const lying = this.st === 'down'; this.pre(); this.cancelAtk(); this.st = 'dead'; this.t = 0; this.hp = Math.min(0, this.hp); this.b.noHit = this.b.noPush = true; this.b.gravity = 1; this.tag?.remove(); this.tag = null; this.home = null; this.c.stopUpper(0);
    if (!lying) { const d = dir || this.last || { x: 0, z: 1 }; this.b.push(d.x, d.z, 6 + push * 4); this.c.face(-d.x, -d.z); this.c.play('death', { fade: .05, speed: 1.35 }); this.c.flinch(d.x, d.z, 2); }
  }
  deadT() { if (this.t <= 1.5) return; const k = Math.min(1, (this.t - 1.5) / .5); if (!this.puff) { this.puff = true; this.g.fx.kill({ x: this.pos.x, y: this.pos.y + .3, z: this.pos.z }, { x: 0, y: 1, z: 0 }, { level: 1 }); this.items = {}; this.plate = 0; } this.c.sink = k * .55; if (k >= 1) this.gone = true; }
  remove() { this.cancelAtk(); this.tag?.remove(); this.g.ring.remove(this.c); this.c.foe = null; this.c.remove(); }
}
