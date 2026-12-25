// 主角：狀態、出招、連段、閃避、格擋、空中追打。數字在 tune.js，命中時間在 anim.json。
import * as THREE from 'three';
import { STEP, clamp, wrapPi, smooth } from '../core/engine.js';
import { G } from '../core/physics.js';
import { MOVES, TIER, RULE, HERO, WEAPON, GEAR, COMIC, CAM, BOSS } from './tune.js';
import { G as IC } from './icon.js';
import { slim } from './slim.js';

const D = Math.PI / 180, V = () => new THREE.Vector3(), curve = (c, t) => { if (t <= c[0][0]) return c[0][2]; for (let i = 1; i < c.length; i++) if (t <= c[i][0]) { const a = c[i - 1], b = c[i]; return a[2] + (b[2] - a[2]) * (t - a[0]) / (b[0] - a[0] || 1); } return c[c.length - 1][2]; };
const PRI = { D: 4, B: 3, H: 2, L: 1 };
const PDZ = { x: 0, z: 0 };

const CUT = { react: 'small', stun: .2, push: .1, poise: 6, light: 1, lv: 1, sw: 1 };      // 雙刀左手那一刀
export class Hero {
  constructor(g) {
    this.g = g; const c = this.c = slim(g.chars.spawn('hero', { x: 0, z: g.startZ, yaw: Math.PI })); this.b = c.attach({ group: G.PLAYER, mass: 4, r: .34 }); this.wp = WEAPON.main_daqin; this.swings = this.no = 0; c.autoMove = false; this.clock = c.clock; this.blade = (a, b) => { c.weaponLine(a, b); }; this.bladeL = (a, b) => { c.weaponLine(a, b, 'offhand'); };
    this.d = { x: 0, z: 0 }; this.A = V(); this.B = V(); this.reset(); this.b.onLand = imp => this.onLand(imp);
    c.on('step', () => { if (this.st === 'free' && this.speed > 1.5) { g.fx.step(this.pos, { power: 1, dir: c.fwd }); g.sfx.step('dirt', this.pos, .7); } });
  }
  get pos() { return this.c.pos; } get root() { return this.c.root; } get yaw() { return this.c.yaw; } get airborne() { return this.st === 'air' || !this.b.grounded; }
  get alive() { return this.st !== 'dead'; }
  reset() {
    Object.assign(this, { st: 'free', t: 0, hp: HERO.hp, guard: RULE.guard.max, ink: 0, mv: null, key: '', hits: new Set(), target: null, inv: 0, chainT: 0, counterT: 0, counterKind: '', speed: 0, dodges: 0, dodgeLock: 0, chargeK: 0, charging: false, wasFree: true, recoverT: 0, pdDone: false, deadT: 0, parryDmg: 0, guardT: 0, swingLit: false, linger: 0 });
    this.b.vel.set(0, 0, 0); this.b.kb.set(0, 0, 0); this.b.gravity = 1; this.b.noPush = false; this.air = null; this.trail?.stop(); this.trail = null; this.stopCharge();
  }
  revive(z) { this.c.warp(0, 0, z, Math.PI); this.b.warp(0, 0, z); this.reset(); this.c.play('idle', { fade: 0 }); this.g.cape.reset(); }
  get invuln() { if (this.inv > 0 || this.st === 'down' || this.st === 'dead') return true; const m = this.mv?.invuln; return !!(this.st === 'atk' && m && this.c.time >= m[0] && this.c.time <= m[1]) || (this.st === 'dodge' && this.t >= RULE.dodge.inv[0] && this.t <= RULE.dodge.inv[1]) || this.st === 'air' && this.air.slam; }
  get armored() { if (this.charging) return true; const m = this.mv?.armor; return this.st === 'atk' && !!m && this.c.time >= m[0] && this.c.time <= m[1]; }

  // ── 指令：同一次邏輯按了好幾顆照優先序（閃＞擋＞劈＞斬），不同次的取最新 ──
  command(ids) {
    const I = this.g.input, l = I._find(ids, RULE.buffer, 'down'); if (!l.length) return null; const last = l[l.length - 1].t, same = l.filter(e => last - e.t < STEP * .5).sort((a, b) => PRI[b.id] - PRI[a.id]); return same[0];
  }
  use(e) { const I = this.g.input; I.queue = I.queue.filter(q => q.kind !== 'down' || q.t > e.t + 1e-6 || (q.t > e.t - 1e-6 && PRI[q.id] === undefined)); I.engine._fb.push(e); return e; }

  // ── 每次邏輯 ──
  tick(world) {
    const g = this.g, I = g.input, dt = this.clock.dt, real = STEP, c = this.c, m = g.rig.dir(I.move, this.d); this.b.vel.x = this.b.vel.z = 0;
    if (this.counterT > 0) this.counterT -= real; if (this.inv > 0) this.inv -= dt; if (this.dodgeLock > 0) this.dodgeLock -= dt; if (this.linger > 0) this.linger -= dt;
    if (this.guardT > 0) this.guardT -= dt; else if (this.guard < RULE.guard.max && this.st !== 'broken') this.guard = Math.min(RULE.guard.max, this.guard + RULE.guard.regen * dt);
    if (this.st === 'dead') return; if (dt === 0) return; this.t += dt; if (this.st === 'musou') return; if (this.chainT > 0 && (this.chainT -= dt) <= 0) g.chain.drop('time');
    this.pick(); const S = this.st, D = this.command('D');
    if (D && this.canDodge()) { this.use(D); return this.dodge(); }
    if (S === 'air') return this.tickAir(dt);
    if (S === 'atk') this.tickAttack(dt); else if (S === 'dodge') this.tickDodge(dt); else if (S === 'down') this.tickDown(dt); else if (S === 'hurt' || S === 'recoil' || S === 'broken' || S === 'land' || S === 'parry' || S === 'blockHit') { this.recoverT -= dt; this.slide(dt); if (this.recoverT <= 0) this.free(); }
    if (this.st === 'dead' || this.st === 'air') return;
    // 被包圍的時候：往關羽喊的那邊推＋斬，手上在做什麼都能馬上衝過去
    const q = g.mid.call && !['musou', 'down', 'broken', 'air'].includes(this.st) && this.command(['L', 'H']), T = q && g.mid.answer(this); if (T) { this.use(q); return this.rush(T); }
    const e = this.command(['L', 'H', 'B']); if (e && e.id !== 'B' && this.canAttack(e.id)) { this.use(e); this.attack(e.id); } else if (I.isDown('B') && this.canGuard()) this.enterGuard();
    if (this.st === 'free') this.walk(dt, m); else if (this.st === 'guard') this.tickGuard(dt, m);
    if (this.st === 'atk' && this.canWalk() && I.move.len > .3 && !this.command(['L', 'H'])) { this.free(); this.walk(dt, m); }
  }
  free() { this.st = 'free'; this.t = 0; this.mv = null; this.b.noPush = false; this.b.gravity = 1; this.endTrail(); if (!this.c.base.loop) this.c.play('idle', { fade: .14, part: 'full' }); }
  walk(dt, m) {
    const I = this.g.input, sp = I.move.len > .08 ? HERO.run * Math.min(1, I.move.len * 1.1) : 0; this.speed += clamp(sp - this.speed, -HERO.run / .08 * dt, HERO.run / HERO.accel * dt); if (sp) { this.c.face(m.x, m.z, HERO.turn * D * (1 + 1.2 * Math.max(0, .1 - this.t) / .1)); this._wx = m.x / I.move.len; this._wz = m.z / I.move.len; }
    this.b.vel.x = (this._wx || 0) * this.speed; this.b.vel.z = (this._wz || 0) * this.speed; if (!this.c.base.loop && this.speed > .3) this.c.play('run', { fade: .1, part: 'full' }); this.c.locomote(this.b.vel.x, this.b.vel.z, { dirs: false }); if (this.c.over) this.c.stopUpper(.1);
  }
  get windowAt() { const w = this.mv?.win; return w ? (this.hits.size ? w[0] : w[1]) : Infinity; }
  canWalk() { return this.c.time >= (this.mv?.free ?? 9) && !this.charging; }
  canDodge() { if (this.dodgeLock > 0 || !this.b.grounded || ['air', 'down', 'dead', 'broken', 'musou'].includes(this.st)) return false; if (this.st === 'hurt') return this.t >= RULE.hurt.dodgeAt; if (this.st === 'dodge') return this.dodges < 2 && this.t >= RULE.dodge.out; if (this.st === 'land') return this.recoverT < .12; if (this.st === 'atk' && this.mv?.ground && this.key === '降') return this.c.time >= .5; return true; }
  canAttack(id) {
    const s = this.st; if (s === 'free' || s === 'guard') return true; if ((s === 'parry' || s === 'blockHit') && this.counterT > 0) return s === 'parry' ? this.t >= .02 : true; if (s === 'blockHit' || s === 'parry') return this.t >= .12;
    if (s === 'dodge') return this.counterT > 0 ? this.t >= .12 : this.t >= (id === 'L' ? RULE.dodge.dash : RULE.dodge.out); if (s === 'atk') return !this.charging && (this.c.time >= this.windowAt || this.c.time >= (this.mv.free ?? 9)); return false;
  }
  canGuard() { const s = this.st; return s === 'free' || s === 'dodge' && this.t >= RULE.dodge.out || s === 'atk' && !this.charging && (this.c.time >= this.windowAt || this.c.time >= this.mv.free); }

  // ── 自動選目標 ──
  pick() {
    const g = this.g, I = g.input, p = this.pos, dir = I.move.len > .35 ? this.d : null; let best = null, bs = 1e9, keep = this.target;
    if (keep && (!keep.alive || Math.hypot(keep.pos.x - p.x, keep.pos.z - p.z) > RULE.target.lose)) keep = null; const yaw = dir ? Math.atan2(dir.x, dir.z) : this.yaw, T = RULE.target;
    for (const e of g.foes) { if (!e.alive) continue; const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz), a = Math.abs(wrapPi(Math.atan2(dx, dz) - yaw)); let s; if (dir) { if (a > T.stick * D || d > T.far) continue; s = d + a * 1.2; } else { if (d > T.near) continue; s = d + (a > T.front * D ? 4 : a * .9); } if (e.st === 'air') s -= 6; else if (e.st === 'tell') s -= 1.1; if (e.weak) s -= .7; if (e.st === 'down') s += 2.2; if (e === keep) s -= .8; if (s < bs) { bs = s; best = e; } }
    this.target = best || (dir ? null : keep) || g.mid.aim(this, dir);
  }
  nearest(r = 5, f = null) { let b = null, bd = r; for (const e of this.g.foes) if (e.alive && (!f || f(e))) { const d = this.dist(e); if (d < bd) { bd = d; b = e; } } return b; }
  dist(e) { return Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z); }

  // ── 出招 ──
  attack(id) {
    const g = this.g, ch = g.chain, was = this.st; if (this.counterT > 0 && this.counterKind) { ch.enter(this.counterKind === 'parry' ? 'parry' : id === 'L' ? 'pdodge' : 'stand'); } else if (was === 'dodge' && id === 'L') ch.enter('dash'); else if (this.chainT <= 0 || this.key === '反擊') ch.reset();
    let r = ch.press(id); if (!r.ok) { ch.reset(); r = ch.press(id); if (!r.ok) return; } this.counterT = 0; this.start(r); if (r.move === '劈') { this.charging = true; this.chargeK = 0; this.lit = false; }
  }
  start(r) {
    const g = this.g, key = r.move, m = (this.wp.moves || MOVES)[key], c = this.c, meta = g.chars.meta[m.clip]; this.stopCharge(); this.st = 'atk'; this.t = 0; this.no++; this.mv = m; this.key = key; this.res = r; this.meta = meta; this.hits = new Set(); this.count = 0; this.swung = false; this.idiomed = false; this.launched = []; this.impact = false; this.b.noPush = !!m.pierce;
    c.stopUpper(0); const p = c.play(m.clip, { fade: m.clip === 'atk1' || m.clip === 'atk2' ? .05 : .06, speed: (m.speed || 1) * (m.light ? this.wp.speed : 1), from: m.from ?? 0 }); this.fourth = ++this.swings % 4 === 0 ? this.wp.fourth : 1; this._pk = p; this._pt = m.from ?? 0; this.chainT = meta.dur / (m.speed || 1) + RULE.tail; g.hud.rail(r);
    // 目標和要走多遠
    let T = this.target; const I = g.input; if (m.far && g.foes.some(e => e.alive && e.weakCh === '破')) { const yaw = I.move.len > .35 ? Math.atan2(this.d.x, this.d.z) : this.yaw; let bs = 9; for (const e of g.foes) if (e.alive && e.weakCh === '破') { const d = this.dist(e), a = Math.abs(wrapPi(Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z) - yaw)); if (d < m.far.reach && a < 80 * D && a + d * .1 < bs) { bs = a + d * .1; T = e; } } this.longDash = bs < 9; } else this.longDash = false;
    this.move = this.longDash ? m.far.move : m.move || 0; this.aim = null; if (T?.alive) { this.aim = T; const need = this.dist(T) - RULE.stopAt; if (!m.pierce && need <= this.move * (this.move > 2 ? 1.2 : RULE.snap)) this.move = Math.max(0, need); if (m.blink && this.dist(T) < (r.front ? 9 : m.blink)) this.blink(T, r.front); } else if (I.move.len > .35) this.aimYaw = Math.atan2(this.d.x, this.d.z); if (!this.aim && I.move.len <= .35) this.aimYaw = this.yaw;
    if (m.r2 && g.crowdLit) this.wide = true; else this.wide = false;
    const tr = meta.raw.trail?.t || meta.hits; this.trailT = tr; this.trailOn = false; g.fx.dust(this.pos, { r: .4, n: 2, dir: this.c.fwd }); if (m.pierce || key === '衝鋒') { g.fx.dash(this.pos, this.c.fwd); g.sfx.play('dash', { pos: this.pos }); }
    window.__t.log('move', { move: key, clip: m.clip });
  }
  // 跳到糧車上空，再一刀劈到底（mid.js 叫；落地會走 touch → mid.strike）。正在空中追打的話，先放開被挑起來的人，不然他們會一直停在半空中
  pounce(at) { const g = this.g, c = this.c; if (this.air?.group.length) { for (const e of this.air.group) e.hold(false); g.chain.drop('air'); } this.drop0(); this.inv = Math.max(this.inv, 1.6); this.st = 'air'; this.t = 0; this.b.gravity = 0; this.b.noPush = true; this.b.grounded = false; this.b.vel.y = 0; this.b.kb.set(0, 0, 0); c.stopUpper(0); this.air = { T: null, group: [], ph: 'pounce', t: 0, hang: 9, from: { x: this.pos.x, y: this.pos.y, z: this.pos.z }, to: at, n: 0, wait: 0 }; c.face(at.x - this.pos.x, at.z - this.pos.z); c.play('jump', { fade: .04, speed: 1.5 }); g.fx.launch(g.behind(this.pos, .4), { h: 2 }); g.sfx.play('jump', { pos: this.pos }); this.chainT = 9; }
  // 往被喊的那個人衝過去，一刀
  rush(T) { const g = this.g; g.chain.reset(); this.counterT = 0; this.counterKind = ''; this.b.kb.set(0, 0, 0); this.inv = Math.max(this.inv, .3); this.target = T; this.start({ ok: true, move: '反擊', cells: ['反', '擊'], done: null, dmg: 1, front: true }); g.mid.call.go = this.no; }
  blink(T, front) { const g = this.g, p = this.pos, l = this.dist(T) || 1, f = front ? { x: (T.pos.x - p.x) / l, z: (T.pos.z - p.z) / l } : T.c.fwd; g.fx.ghost(this.root, { max: 1 }); let x = T.pos.x - f.x * 1.25, z = T.pos.z - f.z * 1.25; if (!g.physics.free(x, z, .3, { bodies: false })) { x = T.pos.x + f.x * 1.25; z = T.pos.z + f.z * 1.25; } this.c.warp(x, p.y, z, Math.atan2(T.pos.x - x, T.pos.z - z)); this.b.kb.set(0, 0, 0); this.move = 0; g.fx.dash(this.pos, this.c.fwd); g.cape.reset(); g.sfx.play('dash', { pos: this.pos }); }
  tickAttack(dt) {
    const g = this.g, m = this.mv, c = this.c, t = c.time, I = g.input; if (c.base.name !== m.clip) { this.free(); return; }
    if (this.charging) { this.tickCharge(dt); if (this.mv !== m) return; }
    // 預備的前 80 毫秒轉向目標，出刀後方向就定了
    if (this.t <= RULE.turn + STEP || this.charging) { const y = this.aim?.alive ? Math.atan2(this.aim.pos.x - this.pos.x, this.aim.pos.z - this.pos.z) : this.charging && I.move.len > .35 ? Math.atan2(this.d.x, this.d.z) : this.aimYaw ?? this.yaw, left = Math.max(STEP, RULE.turn - this.t), w = wrapPi(y - c.yaw); c.yaw += this.charging ? clamp(w, -9 * dt, 9 * dt) : w * Math.min(1, dt / left * 1.4); }
    this.slide(dt); const tr = this.trailT?.[0]; if (tr) { const on = t >= tr[0] - .02 && t <= tr[1]; if (on && !this.trailOn) { this.trailOn = true; this.trail = g.fx.trail(this.blade, { power: m.tp || (m.sw >= 3 ? 4.6 : 3), life: m.sw >= 3 ? .24 : .19 }); if (this.wp.hands && !m.light) this.trail2 = g.fx.trail(this.bladeL, { power: 2.6, life: .17 }); g.sfx.swing(m.sw, this.pos); if (m.pierce) g.fx.ghost(this.root, { max: 1 }); } else if (!on && this.trailOn) this.endTrail(); }
    if (this.key === '沖天' || this.key === '掄起') { const [a, b] = m.chase; if (t >= a && t <= b && this.launched.length) { const e = this.command('L'); if (e) { this.use(e); return this.jumpUp(); } } }
    if (this.key === '降') return;
    if (c.base.ended || c.base.loop) this.free();
  }
  slide() { const c = this.c, k = c.base.m.curve, m = this.st === 'atk' ? this.move : 0; if (!k || this.st !== 'atk') { if (this.st === 'parry' || this.st === 'hurt') return; return; } const z = k[k.length - 1][2] || 1, d = (curve(k, c.base.t) - curve(k, this._pt ?? 0)) / z; this._pt = c.base.t; if (this._pk !== c.base) { this._pk = c.base; this._pt = c.base.t; return; } const f = c.fwd; this.b.shift.x += f.x * d * m; this.b.shift.z += f.z * d * m; }
  endTrail() { this.trailOn = false; this.trail?.stop(); this.trail2?.stop(); this.trail = this.trail2 = null; }

  // ── 蓄力：按住「劈」 ──
  tickCharge(dt) {
    const g = this.g, R = RULE.charge, c = this.c, down = g.input.isDown('H'), t = this.t; if (this.lit === undefined) this.lit = false;
    if (!down && t < R.full) { this.charging = false; this.stopCharge(); c.release(); return; }
    if (t >= R.pose && !this.chg) { c.hold(R.pose + .02); this.chg = g.fx.charge(this.blade); g.sfx.play('charge', { pos: this.pos }); this.chainT = 9; } if (this.chg) this.chg.k = clamp((t - R.pose) / (R.full - R.pose));
    if (t >= R.full && !this.lit) { this.lit = true; this.chg?.full(); g.sfx.play('chargeReady', { pos: this.pos }); this.c.flash(0xfff0c0, .08); g.input.vibrate(12); }
    if (this.lit && (!down || t >= R.max)) { this.charging = false; const r = g.chain.press('P'); this.start(r.ok ? r : { move: '掄起', cells: ['掄', '起'], done: null }); }
  }
  stopCharge() { this.charging = false; this.chg?.stop(); this.chg = null; }

  // ── 命中判定（物理算完之後才跑，敵人的位置是這一格的） ──
  strike() {
    if (this.st !== 'atk' && this.st !== 'air' || !this.mv || this.clock.dt === 0) return; const g = this.g, m = this.mv, b = this.c.base; if (b.name !== m.clip) return; const h = g.chars.meta[m.clip].hits[0]; if (!h) return;
    if (this.key === '降') return this.strikeSlam(b); if (b.t < h[0] || b.pt > h[1]) return; const p = this.pos, f = this.c.fwd; let l;
    if (!this.swung) { this.swung = true; g.props.strike(this, m); g.mid.strike(this, m); if (m.ground) this.impactAt(); }
    const R = m.r + this.wp.reach;
    if (m.shape === 'fan') l = g.physics.fan(p.x, p.y, p.z, f.x, f.z, R, m.deg / 2 * D); else if (m.shape === 'circle') l = g.physics.circle(p.x, p.y, p.z, m.r); else if (m.shape === 'ring') l = g.physics.circle(p.x, p.y, p.z, this.wide ? m.r2 : m.r); else if (m.shape === 'line') l = g.physics.capsule(p.x - f.x * .3, p.y + 1, p.z - f.z * .3, p.x + f.x * m.r, p.y + 1, p.z + f.z * m.r, m.w); else l = g.physics.fan(p.x, p.y, p.z, f.x, f.z, m.r, 1.9, { below: 1.4, above: 2.6 });
    l = l.filter(h => h.owner?.foe && !this.hits.has(h.owner.foe) && h.owner.foe.hittable); if (m.sweep) { const k = clamp((b.t - h[0]) / (h[1] - h[0])), s = m.side === 'L' ? -1 : 1, a = (k * 2 - 1) * m.deg / 2 * D * 1.15; l = l.filter(q => { const e = q.owner.pos, rel = -wrapPi(Math.atan2(e.x - p.x, e.z - p.z) - this.yaw) * s; return rel <= a + .12 || k >= 1 || b.pt + STEP * 1.5 >= h[1]; }); } if (m.max) l = l.slice(0, Math.max(0, m.max - this.count)); if (l.length) this.land(l);
  }
  // 受力方向跟著刀走
  force(h, side) { const y = this.yaw, f = this.c.fwd, r = { x: -Math.cos(y), z: Math.sin(y) }; let x = f.x, z = f.z; if (side === 'R') { x = r.x * .85 + f.x * .55; z = r.z * .85 + f.z * .55; } else if (side === 'L') { x = -r.x * .85 + f.x * .55; z = -r.z * .85 + f.z * .55; } else if (side === 'O') { x = h.pos.x - this.pos.x; z = h.pos.z - this.pos.z; } const l = Math.hypot(x, z) || 1; return { x: x / l, y: side === 'U' ? 1.4 : side === 'D' ? -.8 : .12, z: z / l }; }
  land(list, o = {}) {
    const g = this.g, m = o.m || this.mv, first = this.count === 0 && !o.more, res = []; let kills = 0, blocked = 0, n = 0, late = !first, broke = false; const big = first && (['L1', '衝鋒', '反擊', '劈', '降'].includes(this.key) || !!this.res?.done) && g.bigFlash();
    for (const h of list) {
      const e = h.owner.foe; this.hits.add(e); this.count++; const dir = this.force(e, m.side), r = e.hurt(m, { key: this.key, dir, dmg: (o.dmg ?? m.dmg) * (this.res?.dmg || 1) * this.wp.dmg * this.fourth + (this.key === '以牙還牙' ? this.parryDmg : 0), at: h, hero: this, no: this.no, big }); res.push([e, r, h, dir]); if (r.killed) kills++; if (r.blocked) blocked++; else n++; if (r.broke) broke = true; if (e.st === 'air') this.launched.push(e);
    }
    // 停格：多一人 +10、擊殺 +30；同一揮後來才掃到的人只補一點點，不會一卡一卡
    let stop = m.stop + (list.length - 1) * RULE.stopMore + (kills ? RULE.stopKill : 0); stop = late ? RULE.stopLate : Math.min(stop, Math.max(m.cap || 0, RULE.stopCap)); if (res.every(r => r[1].stop !== undefined)) stop = Math.min(stop, Math.max(...res.map(r => r[1].stop))); if (!n && blocked) stop = 0; if (stop) g.engine.time.hitstop([this.c, ...res.filter(r => !r[1].blocked).map(r => r[0].c)], stop / 1000);
    if (n && !late && !o.quiet && (n >= CAM.low.n || CAM.low.on.includes(this.key))) g.low(n); const lead = res[0], d = lead[3]; if (n && !late) { if (m.shake) g.rig.hit(m.shake, d); else g.rig.kick(d.x, d.z, .035); g.input.vibrate({ s: 12, m: 25, l: 50 }[m.shake] || 10); } else if (blocked) g.rig.kick(-this.c.fwd.x, -this.c.fwd.z, .04);
    for (const [e, r, h, dir] of res) this.spark(m, e, r, h, dir, lead[0] === e);
    const tier = n && !late && !o.quiet && (TIER.of[this.key] || this.wp.tier?.[this.key]); if (tier) g.feel(tier, d, res.map(r => r[0]));
    if (n && !late) g.comic(COMIC.last[this.key] || res.some(([e, r]) => !r.blocked && (r.killed || e.st === 'air' || e.st === 'down')) && COMIC.fly[this.key]);
    window.__t.log('hit', { move: this.key, targets: res.map(r => r[0].id), dmg: res.map(r => r[1].dmg), hitstop: stop, shake: m.shake || '', blocked, kills, late });
    if (n) { if (this.key === '掄起' || this.key === '反擊') g.run.moves[this.key] = 1; g.score.hit(m, this.key, n, { first, kills, dmg: res.reduce((a, r) => a + r[1].dmg, 0), air: this.st === 'air', weak: res.some(r => r[1].weak) }); if (!this.idiomed && this.res?.done && !this.res.partial) { this.idiomed = true; g.idiom(this.res, lead[2], lead[0]); } }
    if (blocked && !n) { if (this.key === 'L3') this.recoil(lead[0]); }
    if (n && !o.quiet && this.wp.echo) this.echo(m, res.filter(r => !r[1].blocked).map(r => r[0]), o.dmg ?? m.dmg);      // 同一揮分幾批掃到人：每一批都要補到
    if (n && !late && !o.quiet) { const W = this.wp; if (W.smash) g.sfx.play('crack', { pos: { x: lead[2].x, y: lead[2].y, z: lead[2].z }, level: Math.min(3, m.lv - 1), vol: .45 }); }
    return res;
  }
  // 雙刀左手的刀光：往右手的反方向畫一道，跟右手那道交叉（現在的動作左手揮得很小，看不出來）
  cross(side) { const g = this.g, W = g.engine.time.world, t0 = W.t, T = .1, s = side === 'R' ? -1 : 1, y0 = this.yaw, up = side === 'U' ? 1.2 : .35; g.fx.trail((a, b) => { const k = clamp((W.t - t0) / T), y = y0 + s * (1.25 - 2.5 * k) * -1, p = this.pos, h = p.y + .85 + up * k, x = Math.sin(y), z = Math.cos(y); a.set(p.x + x * .55, h, p.z + z * .55); b.set(p.x + x * 1.75, h + .15, p.z + z * 1.75); }, { power: 2.4, life: .13, dur: T, sparks: false }); g.sfx.swing(1, this.pos); }
  // 雙刀：右手砍中 t 秒後，左手跟著補一刀。很輕，不停格、不打斷右手的招；同一招不管掃到幾批，刀光只畫一次。hit(這一招的編號, 往哪邊砍, 左手的招式資料, 右手的幾成)
  left(from, hit) { const E = this.wp.echo, no = this.no, side = { R: 'L', L: 'R' }[from] || from; if (E) this.g.after(E.t, () => { if (this.wp.echo !== E || this.st !== 'atk' && this.st !== 'air') return; if (this.st === 'atk' && this.crossed !== no) { this.crossed = no; this.cross(side); } hit(no, side, CUT, E.dmg); }, this.clock); }
  // dmg：右手這一下實際用的傷害（提早落地的「降」只有七成，左手也跟著七成）
  echo(m, list, dmg) {
    const g = this.g, base = dmg * (this.res?.dmg || 1) * this.wp.dmg;
    this.left(m.side, (no, side, cut, k) => { let n = 0, sum = 0; for (const e of list) { if (!e.alive || e.dying || !e.hittable) continue;          /* 右手已經打倒、還在飛的不補 */ const at = { x: e.pos.x, y: e.pos.y + 1.15, z: e.pos.z, pos: e.pos }, dir = this.force(at, side), r = e.hurt(cut, { key: '左手', dir, dmg: base * k, at, hero: this, no }); if (r.blocked) continue; n++; sum += r.dmg; this.spark(cut, e, r, at, dir, n === 1); } if (n) { g.score.hit(cut, '左手', n, { dmg: sum }); window.__t.log('echo', { n, dmg: sum }); } });
  }
  // 打中那一格的火花、聲音、數字
  spark(m, e, r, h, dir, main) {
    const g = this.g, p = { x: h.x, y: clamp(h.y, e.pos.y + .5, e.pos.y + 1.6), z: h.z }, nx = this.pos.x - e.pos.x, nz = this.pos.z - e.pos.z, l = Math.hypot(nx, nz) || 1, n = { x: nx / l, y: .25, z: nz / l };
    // 數字放在敵人外側的肩膀再出去一點，不蓋臉和刀
    const rx = -Math.cos(g.rig.yaw), rz = Math.sin(g.rig.yaw), s = -nx * rx - nz * rz >= 0 ? 1 : -1, i = e.numI = ((e.numI ?? -1) + 1) % 3, q = s * (.8 + [0, .34, .14][i]), big = m.lv >= 4, num = (v, o) => g.fx.number(v, { x: e.pos.x + rx * q, y: e.pos.y + 1.2 + [.22, 0, -.24][i], z: e.pos.z + rz * q }, o);
    if (r.blocked) { g.fx.block(p, n, 1, { dir }); if (main) g.sfx.play('block', { pos: p, level: m.lv }); num(r.dmg, {}); return; }
    // 前 0.1 秒只有接觸點的火星，看得清楚誰打中誰；墨、碎屑、圈晚一點才出來
    const lv = main ? m.lv : Math.min(2, m.lv); g.fx.hit(p, n, 1, r.mat, { dir, floor: false }); if (lv >= 2) g.after(lv >= 3 ? .1 : .05, () => g.burst(p, dir, lv, r.mat, main && lv >= 3 && !m.ground), g.engine.time.real); if (main && big) g.after(.1, () => g.fx.screen({ flash: .16, lines: .4, dur: .16, at: p }), g.engine.time.real);
    if (main || m.lv < 3) g.sfx.hit(r.mat, m.fs || m.lv, p); if (main && m.lv >= 3) g.sfx.play('bodyHit', { pos: p, level: TIER.of[this.key] === 'finish' ? 5 : m.lv }); if (g.opt.num) { const o = { crit: r.crit || big }; if (m.ground) g.after(.1, () => num(r.dmg, o), g.engine.time.real); else num(r.dmg, o); }
  }
  impactAt() { const g = this.g, m = this.mv, f = this.c.fwd, k = this.key === '千軍' ? 0 : 1.3, p = { x: this.pos.x + f.x * k, y: this.pos.y, z: this.pos.z + f.z * k }; if (this.key === '千軍') { const R = this.wide ? m.r2 : m.r; g.fx.crack(p, { r: 2.1, level: 3 }); g.fx.dustRing(p, R * .62, 0, .45); g.rig.hit('l'); g.sfx.play('crack', { pos: p, level: 4 }); } else { g.fx.crack(p, { r: m.lv >= 4 ? 1.7 : 1, level: Math.min(2, m.lv - 1), dir: f }); g.fx.inkMark(p, { dir: f, r: m.lv >= 4 ? 1.7 : 1.1 }); g.sfx.play('crack', { pos: p, level: m.lv - 1, vol: .7 }); if (!this.hits.size) g.rig.hit('s', { x: 0, z: 0 }); } }      // 成語算在 land()：真的打到人才算
  recoil(e) { const g = this.g; this.st = 'recoil'; this.t = 0; this.recoverT = RULE.recoil; this.mv = null; this.endTrail(); this.b.push(-this.c.fwd.x, -this.c.fwd.z, 3); this.c.play('blockHit', { fade: .03 }); g.chain.drop('blocked'); g.hud.shieldHint(); g.sfx.play('clang', { pos: this.pos }); window.__t.log('recoil', { by: e.id }); }

  // ── 閃 ──
  dodge() {
    const g = this.g, I = g.input, c = this.c; if (this.st === 'dodge') this.dodges++; else this.dodges = 1; this.st = 'dodge'; this.t = 0; this.mv = null; this.stopCharge(); this.endTrail(); this.b.noPush = false; this.b.gravity = 1; this.pdDone = false; this.b.kb.set(0, 0, 0);
    let x, z; if (I.move.len > .25) { x = this.d.x; z = this.d.z; } else { const f = c.fwd; x = -f.x; z = -f.z; } const l = Math.hypot(x, z) || 1; this.dir = { x: x / l, z: z / l }; c.yaw = Math.atan2(x, z); this.from = { x: this.pos.x, z: this.pos.z }; c.stopUpper(0); c.play('dodge', { fade: .04 }); this._pk = null; if (this.dodges >= 2) this.dodgeLock = RULE.dodge.lock + .3; g.chain.drop('dodge'); this.chainT = 0; g.sfx.play('dodge', { pos: this.pos }); g.fx.dash(this.pos, this.dir); g.fx.ghost(this.root, { life: .22, max: 1 }); window.__t.log('move', { move: '閃', clip: 'dodge' });
  }
  tickDodge(dt) { const k = this.c.base.m.curve, t = this.c.base.t; if (this.c.base.name !== 'dodge') return this.free(); if (k) { const d = curve(k, t) - curve(k, Math.max(0, t - dt)), s = RULE.dodge.dist / k[k.length - 1][2]; this.b.shift.x += this.dir.x * d * s; this.b.shift.z += this.dir.z * d * s; } if (t >= .46 - 1e-3 || (t > .34 && this.g.input.move.len > .3 && !this.command(['L', 'H']))) this.free(); }

  // ── 擋 ──
  enterGuard() { const g = this.g; if (this.st === 'guard') return; if (this.st === 'atk') g.chain.drop('guard'); this.st = 'guard'; this.t = 0; this.mv = null; this.endTrail(); if (this.c.equipped.offhand?.shield) this.c.play('parry', { fade: .05, stopAt: .04 }); else this.c.play('block', { fade: .05 }); const e = this.threat() || this.target || this.nearest(6); if (e) this.c.faceTo(e.pos); }
  // 擋的時候面向誰：最快會打到自己的那個（要出手的敵人，或正在飛過來的箭）
  threat() {
    const g = this.g, p = this.pos; let r = null, best = 9, near = 9;
    for (const e of g.foes) { if (!e.alive || e.st !== 'tell' && e.st !== 'strike') continue; const A = e.A || e.atk || {}, d = this.dist(e); if (d > (A.leap ? 9 : e === g.boss || A.speed ? 5 : Math.min(5, (A.range || 2) + (A.dash || 0) + 1))) continue; const t = (e.st === 'strike' ? 0 : Math.max(0, (A.tell ?? 1) - e.t)) + (A.speed ? d / A.speed : 0); if (t < best || t === best && d < near) { best = t; near = d; r = e; } }
    // 箭：會擦過身體、還沒飛過去、中間沒東西擋的才算
    for (const a of g.arrows) {
      const x = a.pos.x, z = a.pos.z, v = Math.hypot(a.vel.x, a.vel.z) || 1, ux = a.vel.x / v, uz = a.vel.z / v, go = (p.x - x) * ux + (p.z - z) * uz, off = Math.abs((p.x - x) * uz - (p.z - z) * ux), R = this.b.r + (a.r || .12) + .15; if (go <= 0 || off > R) continue;
      const l = Math.max(0, go - Math.sqrt(R * R - off * off)), t = l / v; if (t >= best || t > (a.life ?? 9)) continue; const L = Math.hypot(v, a.vel.y || 0); if (l > .05 && g.physics.ray(x, a.pos.y, z, a.vel.x / L, (a.vel.y || 0) / L, a.vel.z / L, l * L / v, { mask: 0, seeOnly: true })) continue; best = t; r = { pos: { x: p.x - a.vel.x, z: p.z - a.vel.z } };
    }
    return r;
  }
  tickGuard(dt, m) { const g = this.g, I = g.input; if (!I.isDown('B')) { if (this.t > .1) return this.free(); } const e = this.threat() || this.nearest(6); if (e) this.c.faceTo(e.pos, 9); else if (I.move.len > .2) this.c.face(m.x, m.z, 9); const s = RULE.guard.walk; this.b.vel.x = m.x * s; this.b.vel.z = m.z * s; }

  // ── 被打。kind：'melee'｜'bash'｜'arrow'；from 是攻擊者位置。回傳 'miss' 'pdodge' 'parry' 'block' 'hit' 'armor' ──
  struck(a) {
    const g = this.g, c = this.c, dx = this.pos.x - a.from.x, dz = this.pos.z - a.from.z, l = Math.hypot(dx, dz) || 1, dir = { x: dx / l, y: .1, z: dz / l }, log = r => { window.__t.log('enemyAtk', { type: a.kind, by: a.foe?.id, result: r }); return r; }; if (this.st === 'dead') return 'miss';
    if (this.st === 'dodge' && this.t >= RULE.dodge.perfect[0] && this.t <= RULE.dodge.perfect[1] && !this.pdDone) { this.pdDone = true; this.perfectDodge(a); return log('pdodge'); } if (a.ghost) return 'miss';      // 人已經閃出範圍，只有原本站的地方會中：只算完美閃避，不扣血
    if (this.invuln || this.airborne) return log('miss');
    const can = !a.red && (this.canGuard() || this.st === 'guard' || this.st === 'blockHit' || this.st === 'parry'), sure = can && a.foe?.saw, q = can ? sure ? 'perfect' : g.input.guard('B') : null, front = sure || Math.abs(wrapPi(Math.atan2(-dx, -dz) - c.yaw)) <= RULE.guard.front * D + .02;
    if (q === 'perfect' && front) { this.parry(a, dir); return log('parry'); } if (q === 'block' && front && this.st !== 'broken') { this.block(a, dir); return log('block'); }
    // 被打到
    const p = { x: this.pos.x - dir.x * .25, y: this.pos.y + 1.15, z: this.pos.z - dir.z * .25 }, dmg = Math.round(a.dmg * (g.easy ? .7 : g.soft && a.foe === g.boss ? BOSS.soft : 1)); this.hp = Math.max(0, this.hp - dmg); g.fx.hit(p, { x: -dir.x, y: .2, z: -dir.z }, 2, 'flesh', { dir }); g.fx.number(dmg, { x: p.x, y: this.pos.y + 2, z: p.z }, { color: 'red', key: 'hero' }); g.sfx.hit('flesh', 2, p); g.fx.light({ x: this.pos.x - dir.x * .8, y: this.pos.y + 1, z: this.pos.z - dir.z * .8 }, 1.8, .25, [1, .28, .16], 2.2); g.hud.hurt(dir); this.ink = Math.min(100, this.ink + 2);
    this.lastHit = a; g.run.hits++; if (this.hp <= 0 || a.down || !this.armored) g.lowOut(); if (this.hp <= 0) { this.die(dir); return log('dead'); } if (a.down) { this.floored(dir, a); return log('hit'); } if (this.armored) { g.engine.time.hitstop([c], RULE.stopArmor / 1000); g.rig.hit('s', dir); return log('armor'); }
    g.score.hurt(); g.chain.drop('hurt'); this.chainT = 0; this.counterT = 0; this.stopCharge(); this.endTrail(); this.mv = null; this.st = 'hurt'; this.t = 0; this.recoverT = RULE.hurt.stun; this.inv = RULE.hurt.stun + RULE.hurt.inv; this.b.noPush = false; c.stopUpper(0); c.react(dir.x, dir.z, { power: a.kind === 'bash' ? 2 : 1.2 }); this.b.push(dir.x, dir.z, (a.push || .5) * 6); g.engine.time.hitstop([c, ...(a.foe && a.kind !== 'arrow' ? [a.foe.c] : [])], .06); g.rig.hit('m', dir); g.input.vibrate(25); g.ring.hurt(); return log('hit');
  }
  block(a, dir) { const g = this.g, c = this.c, p = { x: this.pos.x - dir.x * .5, y: this.pos.y + 1.2, z: this.pos.z - dir.z * .5 }; this.guard -= a.guard * (c.equipped.offhand?.shield ? GEAR.shield.guard : 1); this.guardT = RULE.guard.wait; g.fx.block(p, { x: -dir.x, y: .2, z: -dir.z }, 1, {}); g.sfx.play('block', { pos: p, level: 2 }); g.engine.time.hitstop([c, ...(a.foe && a.kind !== 'arrow' ? [a.foe.c] : [])], RULE.guard.stop / 1000); g.rig.hit('s', dir); g.input.vibrate(12); this.b.push(dir.x, dir.z, RULE.guard.slide * 6); this.t = 0; this.mv = null; if (this.guard <= 0) { this.guard = 0; this.st = 'broken'; this.recoverT = RULE.guard.broken; c.play('hitF', { fade: .04, speed: .5 }); g.sfx.play('shieldBreak', { pos: p }); this.guard = 30; } else { this.st = 'blockHit'; this.recoverT = .24; c.play('blockHit', { fade: .03 }); } }
  parry(a, dir) {
    const g = this.g, c = this.c, P = RULE.parry, p = { x: this.pos.x - dir.x * .6, y: this.pos.y + 1.25, z: this.pos.z - dir.z * .6 }; if (this.st === 'atk') g.chain.drop(); this.st = 'parry'; this.t = 0; this.recoverT = .3; this.mv = null; this.endTrail(); c.yaw = Math.atan2(-dir.x, -dir.z); c.play('parry', { fade: .02 }); g.engine.time.hitstop([c, ...(a.foe && a.kind !== 'arrow' ? [a.foe.c] : [])], P.stop / 1000); g.engine.time.slow(P.slow, P.sec, { except: c }); g.fx.block(p, { x: -dir.x, y: .15, z: -dir.z }, 1, {}); g.after(.1, () => this.parried(p, dir, a), g.engine.time.real); g.sfx.play('parry', { pos: p }); g.sfx.play('perfect'); g.input.vibrate(50);
    g.comic(COMIC.parry); g.feel('parry', dir, a.foe ? [a.foe] : []); this.counterT = P.counter + P.stop / 1000; this.counterKind = 'parry'; this.parryDmg = a.dmg; this.inv = Math.max(this.inv, .25); g.chain.enter('parry'); this.chainT = P.counter + .3; g.hud.railSet(g.chain.cells); g.score.add(RULE.rank.parry, '擋'); g.inkUp(12); window.__t.log('parry', { by: a.foe?.id, type: a.kind }); if (a.foe && a.kind !== 'arrow') a.foe.stunned(P.stun, dir); if (a.foe?.saw) g.after(.6, () => g.hud.sub('關羽', '漂亮！就是這樣擋！', "Nice! That's how you block!", 1.8), g.engine.time.real); if (g.target) g.target = null; this.target = a.foe?.alive ? a.foe : this.target;
  }
  // 完美格擋的後半拍：火花炸開、一圈光在背後
  parried(p, dir, a) {
    const g = this.g, F = g.fx, K = F.K, l = F.col.gold; for (let i = 0; i < 26; i++) { const t = Math.random() * 6.28, v = 4 + Math.random() * 8, u = Math.cos(t), w = Math.sin(t); F.p(K.spark, p.x, p.y, p.z, (-dir.z * u) * v - dir.x * 2, w * v + 1.5, dir.x * u * v - dir.z * 2, 1.1, 1.1, 0, l[0], l[1]); } g.ringBack(p, 1.25); F.screen({ flash: .12, lines: .4, dur: .2, at: p, color: l[0] }); F.edge(undefined, .4, .6);
  }
  perfectDodge(a) { const g = this.g, R = RULE.pd; g.engine.time.slow(R.slow, R.sec, { except: this.c }); this.counterT = R.counter; this.counterKind = 'pdodge'; this.chainT = R.counter; this.inv = Math.max(this.inv, .3); g.fx.edge(undefined, .7, 1); g.fx.char(g.engine.nozh ? IC.dodge : '閃', { x: this.pos.x, y: this.pos.y + 2.2, z: this.pos.z }, { level: 3 }); g.fx.ghost(this.root, { life: .5, max: 1 }); g.sfx.play('perfect'); g.input.vibrate(25); g.score.add(RULE.rank.pd, '閃'); g.inkUp(8); this.target = a.foe?.alive ? a.foe : this.target; window.__t.log('pdodge', { by: a.foe?.id, type: a.kind }); }
  die(dir) { const g = this.g; this.st = 'dead'; this.stopCharge(); this.endTrail(); this.b.push(dir.x, dir.z, 9); this.c.face(-dir.x, -dir.z); this.c.stopUpper(0); this.c.play('death', { fade: .05 }); g.lose(this.lastHit); }
  // 放無雙前把手上的事都放下（不算被打斷）
  drop0() { this.stopCharge(); this.endTrail(); this.mv = null; this.counterT = this.chainT = 0; this.counterKind = ''; this.b.noPush = false; this.b.gravity = 1; this.g.chain.reset(); }
  drop() { const g = this.g; g.score.hurt(); g.chain.drop('hurt'); this.chainT = 0; this.counterT = 0; this.stopCharge(); this.endTrail(); this.mv = null; this.b.noPush = false; this.c.stopUpper(0); }
  // 敵將的重擊：整個人飛出去、躺平、爬起來；全程無敵，爬起來後再無敵 0.6 秒
  floored(dir, a) { const g = this.g, c = this.c; this.drop(); this.st = 'down'; this.t = 0; this.recoverT = 1.5; c.face(-dir.x, -dir.z); c.play('knockdown', { fade: .03, next: 'getup' }); this.b.push(dir.x, dir.z, (a.push || 2) * 5); this.b.launch(4.2); g.engine.time.hitstop([c, ...(a.foe ? [a.foe.c] : [])], .1); g.rig.hit('l', dir); g.input.vibrate(50); g.sfx.play('bodyHit', { pos: this.pos, level: 4 }); g.fx.dust(this.pos, { r: .8, n: 6 }); g.ring.hurt(); }
  // 被大吼震開：退幾公尺，不扣血
  shove(dir, m) { if (this.st === 'musou' || this.st === 'dead' || this.st === 'down' || this.airborne) return; const c = this.c; this.drop(); this.st = 'hurt'; this.t = 0; this.recoverT = .4; this.inv = .7; c.face(-dir.x, -dir.z); c.play('hitF', { fade: .04, speed: .9 }); this.b.push(dir.x, dir.z, m * 6); this.g.fx.dash(this.pos, dir); }
  tickDown(dt) { this.recoverT -= dt; if (this.recoverT <= 0) { this.inv = .6; this.free(); } }

  // ── 空中追打 ──
  jumpUp() {
    const g = this.g, c = this.c, l = this.launched.filter(e => e.st === 'air' && e.alive0); if (!l.length) return; g.lowOut(); let T = l[0], bd = 99; for (const e of l) { const d = this.dist(e); if (d < bd) { bd = d; T = e; } } this.st = 'air'; this.t = 0; this.endTrail(); this.b.gravity = 0; this.b.noPush = true; this.b.grounded = false; this.b.vel.y = 0;
    this.air = { T, group: l, ph: 'fly', t: 0, hang: RULE.air.hang, from: { x: this.pos.x, y: this.pos.y, z: this.pos.z }, slam: false, n: 0, next: null, wait: 0 }; for (const e of l) e.hold(true); g.chain.enter('air'); const r = g.chain.press('L'); this.air.next = r; c.play('jump', { fade: .04, speed: 1.6 }); g.fx.launch(g.behind(this.pos, .55), { h: 2.2 }); g.sfx.play('jump', { pos: this.pos }); g.hud.railSet([]); g.hud.rail(r); g.rig.set({ pitch: 12, dist: 6.2 }, .25); this.chainT = 9;
  }
  spot(T) { const f = this.c.fwd; return { x: T.pos.x - f.x * RULE.air.gap, y: T.pos.y - .1, z: T.pos.z - f.z * RULE.air.gap }; }
  toward(p, k) { this.b.shift.x += (p.x - this.pos.x) * k; this.b.shift.z += (p.z - this.pos.z) * k; this.pos.y += (p.y - this.pos.y) * k; }
  tickAir(dt) {
    const g = this.g, A = this.air, c = this.c; A.t += dt; if (A.ph === 'pounce') { const k = clamp(A.t / .32), q = k * k * (3 - 2 * k), F = A.from, W = A.to; this.b.shift.x += F.x + (W.x - F.x) * q - this.pos.x; this.b.shift.z += F.z + (W.z - F.z) * q - this.pos.z; this.pos.y = F.y + (W.y - F.y) * Math.sin(k * Math.PI / 2); c.faceTo({ x: W.x + (W.x - F.x), z: W.z + (W.z - F.z) }, 20); if (k >= 1) { this.slam({ move: '降', cells: ['降'], done: null, dmg: 1, partial: false }); A.at = { x: W.x, z: W.z }; A.fl = 0; } return; } if (A.ph !== 'slam' && A.ph !== 'fall') { A.hang -= dt; if (!A.T.alive0 || A.T.st !== 'air') { A.T = A.group.find(e => e.st === 'air' && e.alive0) || null; if (!A.T) return this.fall(); } c.faceTo(A.T.pos, 20); }
    if (A.ph === 'fly') { const k = clamp(A.t / RULE.air.fly); this.toward(this.spot(A.T), 1 - Math.pow(1 - k, 1.6) > .98 ? 1 : .34); if (k >= 1) this.airHit(A.next); return; }
    if (A.ph === 'hit') { this.toward(this.spot(A.T), .3); const t = c.base.name === 'airAtk' ? c.base.t : 1, tr = [.015, .18]; if (t >= tr[0] && t < tr[1] && !this.trailOn && !A.tr) { A.tr = true; this.trailOn = true; this.trail = g.fx.trail(this.blade, { power: this.key === '而' ? 3.4 : 3, life: .19 }); if (this.wp.hands) this.trail2 = g.fx.trail(this.bladeL, { power: 2.6, life: .17 }); g.sfx.swing(this.mv.sw, this.pos); } else if (t >= tr[1]) this.endTrail();
      if (t >= .14) { const e = this.command(['L', 'H']); if (e) { const r = g.chain.press(e.id); this.use(e); if (r.ok) { g.hud.rail(r); return r.move === '降' ? this.slam(r) : this.airHit(r); } } } if (t >= .26) { if (c.base.name === 'airAtk') c.play('fall', { fade: .1 }); A.wait += dt; if (A.wait > .28 || A.hang <= 0) return this.fall(); } return; }
    if (A.ph === 'slam') { const t = c.base.name === 'airSlam' ? c.base.t : 1, h = A.h0, fl = A.fl; if (t < .3) { const up = Math.sin(clamp(t / .15) * Math.PI / 2) * .55, k = clamp((t - .13) / .17); this.pos.y = Math.max(fl, (h + up) * (1 - k * k) + fl * k * k); const s = A.at, q = Math.min(1, dt * 14); this.b.shift.x += (s.x - this.pos.x) * q; this.b.shift.z += (s.z - this.pos.z) * q; if (A.T?.alive0) { const T = A.T, y = Math.max(fl, this.pos.y - .15 - k * .3); const sx = -Math.cos(g.rig.yaw) * .34, sz = Math.sin(g.rig.yaw) * .34; T.drag(this.pos.x + c.fwd.x * .95 + sx, k > 0 ? y : T.pos.y, this.pos.z + c.fwd.z * .95 + sz); } if (t >= .12 && !this.trailOn && !A.tr) { A.tr = true; this.trailOn = true; this.trail = g.fx.trail(this.blade, { power: 5, life: .24 }); g.sfx.swing(3, this.pos); } } else { this.endTrail(); this.pos.y = fl; this.b.gravity = 1; this.b.grounded = true; this.b.vel.y = 0; if (!A.done) this.touch(); if (t >= this.mv.free || c.base.loop) { this.air = null; this.free(); } } return; }
    if (A.ph === 'fall' && this.b.grounded) this.landed();
  }
  airHit(r) { const A = this.air, m = (this.wp.moves || MOVES)[r.move]; this.no++; this.res = r; this.mv = m; this.key = r.move; this.hits = new Set(); this.count = 0; this.swung = true; A.ph = 'hit'; A.t = 0; A.wait = 0; A.tr = false; A.n++; this.endTrail(); this.c.play('airAtk', { fade: .04 }); window.__t.log('move', { move: r.move, clip: 'airAtk' }); }
  fall() { const A = this.air; A.ph = 'fall'; A.t = 0; for (const e of A.group) e.hold(false); this.b.gravity = 1; this.b.vel.y = Math.min(0, this.b.vel.y); this.b.grounded = false; this.b.noPush = false; this.endTrail(); this.mv = null; this.g.chain.drop('air'); this.chainT = 0; if (this.c.base.name !== 'fall') this.c.play('fall', { fade: .1 }); this.g.camBack(); }
  onLand() { if (this.st === 'air' && this.air?.ph === 'fall') this.landed(); }
  landed() { this.air = null; this.st = 'land'; this.t = 0; this.recoverT = .22; this.c.play('land', { fade: .05 }); this.g.sfx.play('land', { pos: this.pos }); this.g.fx.dust(this.pos, { r: .6, n: 5 }); }
  slam(r) { const g = this.g, A = this.air, m = (this.wp.moves || MOVES)['降'], f = this.c.fwd; this.no++; this.res = r; this.mv = m; this.key = '降'; this.full = !r.partial; this.hits = new Set(); this.count = 0; this.idiomed = false; A.ph = 'slam'; A.t = 0; A.slam = true; A.tr = false; A.done = false; this.endTrail(); A.h0 = this.pos.y; A.at = { x: this.pos.x + f.x * .25, z: this.pos.z + f.z * .25 }; A.fl = g.physics.floorAt(A.at.x, A.at.z, this.pos.y + .4); A.h0 -= 0; for (const e of A.group) if (e !== A.T) e.hold(false); this.c.play('airSlam', { fade: .04, from: 0 }); g.rig.set({ pitch: 17, dist: 6 }, .16); window.__t.log('move', { move: '降', clip: 'airSlam', full: this.full }); }
  strikeSlam() { }
  // 觸地：目標吃 160，周圍 3.2 公尺吃震波 100（同一個人只算一筆）
  touch() {
    const g = this.g, A = this.air, m = this.mv, k = this.full ? 1 : m.weak, p = { x: this.pos.x + this.c.fwd.x * .8, y: this.pos.y, z: this.pos.z + this.c.fwd.z * .8 }; A.done = true; A.slam = false; g.props.strike(this, { shape: 'circle', r: 2.6, lv: 5 }); g.mid.strike(this, m.ring ? { ...m, shape: 'circle', r: 2.6 } : m); this.inv = Math.max(this.inv, .25); this.b.noPush = false; g.fx.crack(p, { r: 2.3, level: 4 }); g.fx.dustRing(p, 2.2, 0, .5); g.fx.inkMark(p, { r: 1.9 }); g.rig.hit('l', { x: 0, y: -1, z: 0 }); g.sfx.play('crack', { pos: p, level: 5 }); g.sfx.play('launch', { pos: p, vol: .5 }); g.input.vibrate(50); g.engine.time.hitstop([this.c], m.stop / 1000); this.res.dmg ||= 1;
    const T = A.T?.alive0 ? A.T : null; if (T) { T.hold(false); T.ground(); this.land([{ owner: T.c, x: T.pos.x, y: T.pos.y + .5, z: T.pos.z }], { dmg: m.dmg * k }); } const R = m.ring, l = g.physics.circle(p.x, p.y, p.z, R.r).filter(h => h.owner?.foe && !this.hits.has(h.owner.foe) && h.owner.foe.hittable); if (l.length) this.land(l, { m: { ...m, react: 'down', side: 'O', push: R.push, up: R.up, dmg: R.dmg, stop: m.stop, lv: 3 }, dmg: R.dmg * k });
    this.idiomed = false; this.chainT = .3; g.after(.12, () => g.camBack(), this.clock);
  }
  frame() { }
}
