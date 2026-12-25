// 敵將鄧茂：三招（突、掃、擲）、破綻、三個階段。他也放在 foes.list 裡，瞄準、箭、爆炸、張飛都認得他。補兵在 director.js。
import { THREE, clamp, wrapPi } from '../core/engine.js';
import { G } from '../core/physics.js';
import { T } from './tune.js';
import { LIFT } from './foes.js';
import { joinCloth, joinPole, shadeBody } from './models.js';

const _da = new THREE.Vector3(), _db = new THREE.Vector3(), _dh = new THREE.Vector3(), _dx = new THREE.Vector3(), _dq = new THREE.Quaternion();
const B = T.boss, D = Math.PI / 180, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), WORD = { thrust: '突', sweep: '掃', throw: '擲' }, TIPS = { thrust: 'B1', sweep: 'B2', throw: 'B3' }, log = (e, o) => window.__t.log(e, o);

export class Boss {
  constructor(S) { this.S = S; this.f = null; this.pos = v3(); this.on = false; this.doors = []; }
  async load() {
    const { chars, engine: E, camp } = this.S; await chars.define('dengmao', { url: 'dengmao.glb', scale: B.scale, outline: false, dummy: { detail: 2, color: 0xc9a227 } });
    // 天上掉下來的那支槍：複製一份，手上那支同時藏起來。槍頭朝下，原點在槍尖
    const g = await chars._gear('gear/dm_qiang.glb'); this.fly = new THREE.Group(); if (g) { E.art.applyCharacter?.(g, { outline: false }); const q = g.clone(); q.traverse(o => { o.castShadow = false; }); q.scale.setScalar(1.35); q.rotation.x = Math.PI; const b = new THREE.Box3().setFromObject(q); q.position.y = -b.min.y; this.fly.add(q); } this.fly.visible = false; E.stage.add(this.fly);
    camp.south.traverse(o => { if (/^men_door_[lr]$/.test(o.name) && !this.doors.some(d => d.o === o)) this.doors.push({ o, p: o.position.clone(), r: o.rotation.y, s: o.name.endsWith('l') ? -1 : 1 }); }); this.doors = this.doors.filter(d => !this.doors.some(q => q !== d && q.o === d.o.parent));
  }
  spawn() {
    const { chars, sfx } = this.S, c = this.c = chars.spawn('dengmao', { x: 0, z: -30, yaw: Math.PI }); c.attach({ group: G.ENEMY, mass: 14, r: B.r }); c.equip('main', 'gear/dm_qiang.glb').then(o => { this.pole = o; if (o) joinPole(o); c.root.traverse(m => { if (m.isMesh) m.castShadow = m.isSkinnedMesh && !/hair/.test(m.name + m.material.name); }); shadeBody(this.S.engine, c.root); joinCloth(this.S.engine, c.root); });
    c.body.onWall = (s, nx, nz) => { const f = this.f; if (f?.st === 'dash' && f.dir.x * nx + f.dir.z * nz < -.4) f.wall = s; }; c.on('step', () => { if (this.on && !this.dead) sfx.play('stepDirt', { pos: c.pos, vol: .7, pitch: .8 }); }); this.show(false);
  }
  // 藏起來時站在牆外的平地上：不能打、不會推人
  show(v) { const c = this.c; c.hidden = !v; c.root.visible = v; c.body.noHit = c.body.noPush = !v; if (!v) c.warp(0, 0, -30, 0); c.body.vel.set(0, 0, 0); c.body.kb.set(0, 0, 0); }
  reset() {
    this.clear(); this.show(false); if (this.pole) this.pole.visible = true; Object.assign(this, { f: null, on: false, stage: 1, t: 0, dead: false, pending: null, told: {}, toldA: 0, toldT: -99, dullN: 0, clT: -9, last: [], n: 0, wt: -99, off: null }); this.fly.visible = false; this.spear = null; this.S.rig.lock(null); this.S.hud?.boss(false);
    for (const d of this.doors) { d.o.position.copy(d.p); d.o.rotation.set(0, d.r, 0); d.v = null; }
  }
  clear() { this.guard?.remove(); this.guard = null; this.dullT = 0; if (this.poleQ) this.dig(null); this.word?.remove(); this.word = null; this.mark?.end(); this.mark = null; if (this.f) this.f.open = 0; }
  get hp() { return this.f ? Math.max(0, this.f.hp) : 0; }
  // 出招中：大字和喝采先等一下
  get busy() { return !!this.on && ['wind', 'dash', 'again'].includes(this.f?.st); }
  // ── 進場 ── 中場時南門先關上，再被踹開
  shut() { for (const d of this.doors) { const a = d.o.rotation.y; this.S.tween(1.1, k => { if (!this.on) d.o.rotation.y = a * (1 - k); }); } this.S.sfx.play('creak', { pos: v3(0, 0, 14), vol: .8 }); }
  start() {
    const { S } = this, { rig, fx, sfx, engine: E, foes, camp, input } = S, c = this.c; this.on = true; this.t = 0; c.clock.clear(); this.show(true); c.warp(0, 0, 16.4, Math.PI); c.stopUpper(0); c.moveScale = 1; c.play('run', { fade: 0 });
    this.f = { id: 9001, boss: true, type: 'boss', K: { xp: 0, reach: 2 }, c, gate: 'south', squad: null, goal: null, hp: B.hp, shield: 0, hot: 0, st: 'enter', t: 0, near: false, tint: new THREE.Color(1, 1, 1), slow: 0, burn: 0, bt: .5, speed: B.speed, open: 0, cd: .7, plan: 'thrust', dir: { x: 0, z: -1 } }; c.data = this.f; this.lift(1); foes.list.push(this.f);
    for (const d of this.doors) d.v = { x: d.s * (1.2 + Math.random()), y: 4.2 + Math.random(), z: -7.5 - Math.random() * 1.5, rx: -3.4 - Math.random(), ry: d.s * 1.6 };          // 門板往裡面飛
    const p = v3(0, 1.4, 13.6); fx.debris(p, v3(0, .3, -1), 22, 8, 'wood', 2.2, 1.2); fx.dustRing(v3(0, 0, 13), 3); fx.poof(v3(0, 0, 13), { r: 2.2 }); sfx.play('treeFall', { pos: p }); sfx.play('explosion', { pos: p, vol: .5 }); sfx.play('gong', { vol: 1 }); rig.shakePx(9, .35); input.vibrate(60); camp.alert('south', true);
    const P = E.size.portrait; S.dist = S.far(); rig.set({ dist: S.dist }, .8); rig.bias(v3(0, 0, 8), P ? .5 : .6, 1.5); this.pos.copy(S.hero.pos); this.off = { x: 0, z: 0 }; rig.lock(this); S.after(.35, () => this.say('dengIn', 1.9)); S.after(1, () => sfx.play('hornEnemy', { vol: .9, pitch: -3 })); S.after(2.6, () => camp.alert('south', false)); S.hud.boss(true); log('phase', { phase: 'boss' }); log('spawn', { boss: true }); sfx.music?.intensity?.(1);
  }
  // 夜裡提亮，天亮時收回來
  lift(k) { const v = 1 + ((LIFT[this.S.engine.art.name] || 1) - 1) * .8 * k; this.c.setTint(this.f.tint.setRGB(v, v, v)); }
  say(type, sec, who = 'deng') { if (this.told[type]) return; this.told[type] = 1; const l = this.S.director.call.say({ type }); this.S.director.say(l, 2.5, { who, sec }); this.S.sfx.play('shout', { vol: 1, pitch: -3 }); log('callout', { tip: type, who, zh: l?.zh }); }
  // ── 每次邏輯（由 foes 叫）──
  think(f, dt, h) {
    const { S } = this, c = f.c, b = c.body, { foes, hero, physics, sfx } = S, dx = h.x - c.pos.x, dz = h.z - c.pos.z, d = Math.hypot(dx, dz) || .01, go = (x, z, s) => { b.vel.x = x * s; b.vel.z = z * s; }, quick = this.stage > 2 ? B.fast : 1; b.kb.set(0, 0, 0);
    if (f.open > 0 && (f.open -= dt) <= 0) { f.open = 0; if (this.word?.gold) { this.word.remove(); this.word = null; } }
    if (hero.dead && f.st !== 'dash' && f.st !== 'kneel') { go(0, 0, 0); if (f.st !== 'laugh') { this.clear(); f.st = 'laugh'; c.moveScale = 1; c.play('laugh', { fade: .2 }); } return; }
    if (f.st === 'enter') { const s = c.pos.z > 11 ? 5 : 0; go(0, -1, s); if (s) { c.face(0, -1, 9); c.locomote(b.vel.x, b.vel.z); } else if (!f.roar) { f.roar = 1; c.play('cheer', { part: 'upper', fade: .12, loop: false }); sfx.play('hey', { pos: c.pos, pitch: -4 }); S.fx.dustRing(v3(c.pos.x, 0, c.pos.z), 2.2); S.rig.shakePx(5, .25); } if (!s) c.locomote(0, 0); if (f.t >= B.enter && !s) { c.stopUpper(.15); f.st = 'run'; f.t = 0; } return; }
    if (f.st === 'run') {
      f.cd -= dt; const sees = physics.sees(c.pos.x, 1.2, c.pos.z, h.x, 1.2, h.z), rush = f.plan === 'sweep' && f.cd <= 0, stop = f.plan === 'sweep' ? 2.4 : 4.2; let x = dx / d, z = dz / d, s = (rush ? B.sprint : B.speed) * quick;
      if (!sees) { const q = foes.flow.dir('hero', c); if (!q.stuck && (q.x || q.z)) { x = q.x; z = q.z; } } else if (d < stop) s = 0; if (f.cd <= 0 && d > B.near) s = B.sprint * quick; go(x, z, s); if (sees) c.faceTo(h, 9); else c.face(x, z, 9); if (c.base.loop || c.canCancel) c.locomote(b.vel.x, b.vel.z, { idle: 'poleIdle' });
      if (f.cd > 0 || f.cd > -2.5 && (d > B.near || !S.rig.sees(c.root.position, .04))) return;          // 畫面上看得到他，才准出招
      if (f.plan === 'sweep') { if (d < B.sweep.near && sees) return this.wind(f, 'sweep'); if (f.cd > -1.4) return; f.plan = sees ? 'thrust' : 'throw'; } if (f.plan === 'thrust' && !sees) { if (f.cd > -.8) return; f.plan = 'throw'; } return this.wind(f, f.plan);
    }
    if (f.st === 'wind') return this.winding(f, dt, h, dx, dz, d, go);
    if (f.st === 'dash') return this.dashing(f, dt, h, go);
    if (f.st === 'again') { const K = B.thrust; go(0, 0, 0); if (f.t < K.again - K.lock) this.aim(f, dx, dz, dt); this.mark?.move(c.pos, f.dir); if (f.t >= K.again) this.dash(f); return; }          // 第三階段：再瞄一次
    go(0, 0, 0); if (f.st === 'rec') { if (c.base.loop) c.locomote(0, 0, { idle: 'poleIdle' }); if (f.t >= .45) this.rest(f); return; }
    if (f.st === 'stuck') this.jam(f); else if (this.poleQ) this.dig(null);
    if (f.st === 'stuck' && f.t >= f.dur) { this.rise(f, .45); f.t = .1; return; }
    if (f.st === 'kneel' && f.t >= f.dur) { this.rise(f, .25); if (this.pole) this.pole.visible = !this.spear; if (this.stage > 2) { sfx.play('hum', { pos: c.pos, pitch: -4 }); S.fx.dustRing(v3(c.pos.x, 0, c.pos.z), 2.6); } }
  }
  rise(f, from) { f.st = 'rec'; f.t = 0; f.c.moveScale = 1; f.c.play('getup', { fade: .14, from, speed: 1.2 }); this.S.sfx.play('equip', { pos: f.c.pos }); }
  // 兩招之間：先想好下一招，掃要先跑近
  rest(f) { f.st = 'run'; f.t = 0; f.c.moveScale = 1; f.cd = B.gap[this.stage - 1]; f.plan = this.pick(f); }
  pick(f) { const L = this.last, { rng } = this.S.engine; if (this.n < 3) return ['thrust', 'throw', 'sweep'][this.n]; const twice = L.length > 1 && L.at(-1) === L.at(-2) ? L.at(-1) : null, h = this.S.hero.pos, d = Math.hypot(h.x - f.c.pos.x, h.z - f.c.pos.z), w = { thrust: 3, sweep: d < 7 ? 3 : 1.4, throw: 2.2 }; if (twice) w[twice] = 0; let r = rng.next() * (w.thrust + w.sweep + w.throw); for (const k in w) if ((r -= w[k]) < 0) return k; return twice === 'thrust' ? 'throw' : 'thrust'; }
  aim(f, dx, dz, dt) { const a = Math.atan2(f.dir.x, f.dir.z), m = 5.2 * dt, q = a + clamp(wrapPi(Math.atan2(dx, dz) - a), -m, m); f.dir = { x: Math.sin(q), z: Math.cos(q) }; f.c.face(f.dir.x, f.dir.z, 30); }
  wind(f, move) {
    const { S } = this, c = f.c, { fx, sfx, zh, director } = S, h = S.hero.pos, l = Math.hypot(h.x - c.pos.x, h.z - c.pos.z) || 1; f.st = 'wind'; f.t = 0; f.move = move; f.ground = f.locked = f.swung = false; f.dash = 0; f.gk = -1; this.n++; this.last.push(move); if (this.last.length > 4) this.last.shift(); f.dir = { x: (h.x - c.pos.x) / l, z: (h.z - c.pos.z) / l };
    c.stopUpper(0); c.moveScale = 0; c.body.vel.x = c.body.vel.z = 0; c.yaw = Math.atan2(f.dir.x, f.dir.z); c.play('bossWindup', { fade: .08 }); this.word?.remove(); this.word = fx.tag(zh.show(WORD[move]) + '!', () => _t.set(c.root.position.x, 3.5, c.root.position.z), { h: .95, color: 'red', bob: false }); fx.tell(v3(c.pos.x, 2.5, c.pos.z), 'danger'); sfx.play('drum', { pos: c.pos, vol: 1, pitch: 2 }); sfx.play('hum', { pos: c.pos, vol: .7, pitch: .6 }); S.input.vibrate(25);
    log('windup', { id: f.id, foe: 'dengmao', move }); const k = TIPS[move]; f.wind = B[move].wind;
    // 第一次看到這招：多給一點時間，人和紅圈先出來，張飛才喊
    if (!this.told[k]) { this.told[k] = 1; f.wind += B.learn; S.after(B.ground + .12, () => { if (f.st !== 'wind' || this.dead || S.over) return; const line = director.call.say({ type: k }); director.say(line, 3, { sec: 2 }); sfx.play('shout', { vol: .9 }); S.ally.shout(); log('callout', { tip: k, zh: line?.zh }); }); }
  }
  winding(f, dt, h, dx, dz, d, go) {
    const { S } = this, c = f.c, K = B[f.move], { fx, sfx } = S, left = f.wind - f.t; go(0, 0, 0); this.glow(f);
    if (!f.ground && f.t >= B.ground - 1e-6) {
      f.ground = true; const time = left, clock = c.clock; if (f.move === 'thrust') this.mark = fx.warn({ shape: 'line', pos: c.pos, dir: f.dir, len: K.len, w: K.w, time, clock, fill: 'out' }); else if (f.move === 'sweep') this.mark = fx.warn({ shape: 'fan', pos: c.pos, dir: f.dir, r: K.r, ang: K.arc * D, time, clock, fill: 'out' }); else this.mark = fx.warn({ shape: 'circle', pos: f.spot = { x: h.x, z: h.z }, r: K.r, time, clock }); log('ground', { id: f.id, move: f.move });
      if (f.move === 'throw') c.play('throw', { fade: .05, from: .12, speed: 1.8 });
    }
    if (f.move === 'thrust') { if (left > K.lock) this.aim(f, dx, dz, dt); else if (!f.locked) { f.locked = true; sfx.play('ding', { pos: c.pos, pitch: 7, vol: .8 }); } if (f.ground) this.mark?.move(c.pos, f.dir); }
    else if (f.move === 'sweep') { if (!f.ground) this.aim(f, dx, dz, dt); if (!f.swung && left <= .16) { f.swung = true; c.play('poleAtk3', { fade: .05, from: .03 }); this.trail(f, .34); } }
    else { if (f.ground && left > K.lock) { f.spot = { x: h.x, z: h.z }; this.mark?.move(f.spot); } else if (f.ground && !f.locked) { f.locked = true; if (this.pole) this.pole.visible = false; this.spear = { t: 0, ux: c.pos.x, uz: c.pos.z, ...f.spot }; sfx.play('fly', { pos: c.pos, vol: 1 }); log('lock', { id: f.id }); } if (!f.locked) c.faceTo(h, 9); }
    if (left > 1e-6) return; const m = f.move; this.mark?.end(); this.mark = null; if (m === 'thrust') return this.dash(f); this.word?.remove(); this.word = null; f.st = 'rec'; f.t = 0; if (m === 'sweep') this.sweep(f); else this.land(f);
  }
  // 身上一閃一閃紅光
  glow(f) { const k = Math.floor(f.t / .14); if (k === f.gk) return; f.gk = k; if (k % 2 === 0) f.c.flash(0xff2a10, .07); const p = f.c.pos, { fx } = this.S; for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; fx.p?.(fx.K.ember, p.x + Math.cos(a) * .7, .3 + Math.random() * 1.8, p.z + Math.sin(a) * .7, 0, 2.2, 0, 1.5, .5); } }
  trail(f, dur) { const c = f.c; this.S.fx.trail((r, q) => { c.boneWorld('weaponR', r, _a.set(0, .9, 0)); c.boneWorld('weaponR', q, _a.set(0, 2.1, 0)); }, { power: 2, dur, color: '#ff5a30' }); }
  // ── 突 ──
  dash(f) {
    const c = f.c, K = B.thrust, { sfx, fx } = this.S; this.mark?.end(); this.mark = null; f.st = 'dash'; f.t = 0; f.dash++; f.wall = null; f.hit = new Set(); f.from = { x: c.pos.x, z: c.pos.z }; f.dust = 0; c.yaw = Math.atan2(f.dir.x, f.dir.z); c.moveScale = 0; c.play('poleAtk4', { fade: .03, from: .14, stopAt: .3 }); sfx.play('swingHeavy', { pos: c.pos }); sfx.play('dash', { pos: c.pos }); fx.dash(c.pos, f.dir); this.trail(f, (K.len - K.tip) / K.speed); log('strike', { id: f.id, foe: 'dengmao', move: 'thrust' });
  }
  dashing(f, dt, h, go) {
    const { S } = this, c = f.c, K = B.thrust, { fx, hero, foes, camp, rig, sfx } = S, x = f.dir.x, z = f.dir.z; go(x, z, K.speed); const gone = Math.hypot(c.pos.x - f.from.x, c.pos.z - f.from.z); if ((f.dust -= dt) <= 0) { f.dust = .05; fx.dust(v3(c.pos.x, 0, c.pos.z), { r: .8, n: 3, dir: v3(-x, 0, -z) }); }
    // 槍尖和身體：離這條線夠近就撞到，往旁邊彈開。槍尖剛好停在紅條末端；站在紅條外面（起點後面、末端前面，各留半個身體 K.body）就打不到
    const near = (p, r) => { const a = p.x - c.pos.x, e = p.z - c.pos.z, k = clamp(a * x + e * z, -.3, Math.min(K.tip, K.len - gone)), u = (p.x - f.from.x) * x + (p.z - f.from.z) * z; return u > -K.body && u < K.len + K.body && Math.hypot(a - x * k, e - z * k) < r; }, aside = p => { const s = (p.x - c.pos.x) * z - (p.z - c.pos.z) * x > 0 ? 1 : -1; return { x: x * .7 + z * s * .7, z: z * .7 - x * s * .7 }; };
    if (!f.hit.has('hero') && near(h, .95)) { f.hit.add('hero'); if (hero.hurt(K.dmg, aside(h), 'dengmao', K.push)) { log('bossHit', { move: 'thrust' }); rig.shakePx(9, .25); S.engine.time.hitstop([c], .06); } }
    for (const o of foes.list.slice()) if (o !== f && !f.hit.has(o.id) && o.st !== 'enter' && near(o.c.pos, 1)) { f.hit.add(o.id); const q = aside(o.c.pos); fx.bump(v3(o.c.pos.x, 1, o.c.pos.z), v3(q.x, .3, q.z), 2); sfx.play('bodyHit', { pos: o.c.pos }); foes.launch(o, q.x, q.z, { speed: 10, up: 4, sec: .35, down: 1 }); foes.damage(o, K.foe, q, { src: 'dengmao', power: 2 }); log('crash', { a: f.id, b: o.id }); }          // 自己人也撞
    for (const q of camp.boxes) if (q.alive && near(q, 1.1)) camp.smash(q, f.dir); for (const q of camp.oils) if (q.alive && near(q, 1.1)) camp.boom(q);
    if (f.st !== 'dash' || !f.wall && gone < K.len - K.tip - .1 && f.t < K.len / K.speed + .15) return; go(0, 0, 0); const wall = !!f.wall;
    if (wall) { const p = v3(c.pos.x + x * 1.4, 1.2, c.pos.z + z * 1.4); fx.bump(p, v3(-x, .3, -z), 3); fx.debris(p, v3(-x, .6, -z), 12, 5, 'wood', 1.4); sfx.play('hitWood', { pos: p }); rig.shakePx(9, .3); }
    if (this.stage > 2 && f.dash < 2 && !wall) { f.st = 'again'; f.t = 0; this.mark = fx.warn({ shape: 'line', pos: c.pos, dir: f.dir, len: K.len, w: K.w, time: K.again, clock: c.clock, fill: 'out' }); c.play('bossWindup', { fade: .08 }); log('ground', { id: f.id, move: 'thrust', again: true }); return; }
    f.st = 'stuck'; f.t = 0; f.dur = K.open + (wall ? K.wall : 0); f.stuck = 0; c.play('poleHeavy', { fade: .04, from: K.from, stopAt: .42 }); this.weak(f, f.dur, wall ? 'wall' : 'thrust');          // 槍卡在地上
  }
  // ── 掃 ── 背後 90 度是空的
  sweep(f) {
    const { S } = this, c = f.c, K = B.sweep, { hero, fx, sfx, rig } = S, h = hero.pos, y = Math.atan2(f.dir.x, f.dir.z), dx = h.x - c.pos.x, dz = h.z - c.pos.z, d = Math.hypot(dx, dz), a = Math.abs(wrapPi(Math.atan2(dx, dz) - y)); sfx.play('swingHeavy', { pos: c.pos, pitch: -2 }); for (let i = 0; i < 18; i++) { const q = y + (i / 17 - .5) * K.arc * D, r = K.r * (.75 + Math.random() * .25); fx.dust(v3(c.pos.x + Math.sin(q) * r, 0, c.pos.z + Math.cos(q) * r), { r: .5, n: 1, dir: v3(Math.sin(q), 0, Math.cos(q)) }); } rig.shakePx(5, .2);
    const hit = d < K.r + .2 && a <= K.arc / 2 * D && hero.hurt(K.dmg, { x: dx, z: dz }, 'dengmao', K.push); if (hit) { log('bossHit', { move: 'sweep' }); rig.shakePx(9, .25); } log('strike', { id: f.id, foe: 'dengmao', move: 'sweep', hit: !!hit });
  }
  // ── 擲 ── 屋頂擋不住，但也不傷糧倉
  land(f) {
    const K = B.throw, { hero, fx, sfx, rig } = this.S, p = f.spot, h = hero.pos, q = v3(p.x, 0, p.z); fx.dustRing(q, K.r); fx.debris(v3(p.x, .1, p.z), v3(0, 1, 0), 12, 5, 'stone', 1.4); fx.bump(v3(p.x, .4, p.z), v3(0, 1, 0), 3); sfx.play('hitWood', { pos: q, pitch: -5 }); sfx.play('land', { pos: q }); rig.shakePx(7, .25);
    const hit = Math.hypot(h.x - p.x, h.z - p.z) < K.r + .1 && hero.hurt(K.dmg, { x: h.x - p.x || .1, z: h.z - p.z }, 'dengmao', 8); if (hit) log('bossHit', { move: 'throw' }); log('strike', { id: f.id, foe: 'dengmao', move: 'throw', hit: !!hit }); if (this.spear) this.spear.down = 0;
  }
  // ── 甲 ── 打太快、又沒有破綻：箭彈開，頭上出「甲」，血條變鐵灰。頭兩次張飛會講
  clank(p, x, z) {
    const { fx, sfx, engine: E, director, zh } = this.S, f = this.f, t = E.time.world.t; this.dullT = .45; if (t - (this.clT ?? -9) < .11) return; this.clT = t; const q = p || v3(f.c.pos.x, 1.4, f.c.pos.z); fx.block(v3(q.x - x * .5, Math.min(q.y, 1.5), q.z - z * .5), v3(-x, .35, -z), 1, {}); sfx.play('hitArmor', { pos: q, vol: .5, pitch: 5 });
    if ((this.dullN = (this.dullN || 0) + 1) > 6 && (this.toldA || 0) < 2 && this.t - (this.toldT ?? -99) > 18) { this.toldA = (this.toldA || 0) + 1; this.toldT = this.t; this.dullN = 0; director.lane('他有甲！等「破綻」再打！', zh.nozh() ? 'His armor cuts the damage. Shoot when his health bar turns gold!' : 'His armor cuts the damage. Shoot when 破綻 (his weak spot) turns gold!', 2.6, 2); sfx.play('hey', { vol: .8 }); log('callout', { tip: 'armor' }); }
  }
  // ── 破綻 ──
  // 槍卡在地上：舉起往下劈 → 槍尖落地那一刻噴土 → 往後拔兩下，拔不出來
  jam(f) {
    const { fx, sfx, rig } = this.S, c = f.c, K = B.thrust, { x, z } = f.dir, p = v3(c.pos.x + x * 1.9, .1, c.pos.z + z * 1.9), n = f.stuck; if (n > 0) this.dig(f, clamp((f.t - .31 + K.from) / .04 + .4, 0, 1));
    if (n === 0 && f.t >= .31 - K.from) { f.stuck = 1; fx.debris(p, v3(0, 1, 0), 12, 4.5, 'stone', 1.3); fx.dustRing(v3(p.x, 0, p.z), 1.4); sfx.play('hitWood', { pos: c.pos, pitch: -3 }); sfx.play('land', { pos: c.pos, vol: .8, pitch: -2 }); rig.shakePx(6, .16, { x: 0, z: 1 }); }
    else if (n > 0 && n <= K.tug.length && f.t >= K.tug[n - 1] && f.t < f.dur - .2) { f.stuck++; c.flinch(-x, -z, 1.3); c.play('poleHeavy', { fade: .05, from: .36, stopAt: .42 }); fx.debris(p, v3(-x * .5, 1, -z * .5), 5, 2.6, 'stone', .9); fx.dust(p, { r: .35, n: 3 }); sfx.play('hitWood', { pos: c.pos, vol: .45, pitch: 4 }); }
  }
  // 把槍轉到槍尖真的埋進地面（動作本身停在離地半公尺）。f 給 null 就轉回來
  dig(f, k = 1) {
    const q = this.pole; if (!q) return; if (!f) { if (this.poleQ) q.quaternion.copy(this.poleQ); this.poleQ = null; return; } this.poleQ ||= q.quaternion.clone(); f.c.weaponLine(_da, _db); const h = q.parent.getWorldPosition(_dh), l = _db.distanceTo(h) || 1, a = Math.asin(clamp((_db.y - h.y) / l, -1, 1)) - Math.asin(clamp((-.12 - h.y) / l, -1, 1)); _dx.set(_db.z - h.z, 0, -(_db.x - h.x)).normalize().applyQuaternion(q.parent.getWorldQuaternion(_dq).invert()); q.quaternion.copy(this.poleQ).premultiply(_dq.setFromAxisAngle(_dx, a * k));
  }
  weak(f, sec, why) {
    const { fx, zh, director, sfx, ally } = this.S, c = f.c; f.open = Math.max(f.open, sec); this.word?.remove(); this.word = null; const tag = () => { if (!(f.open > 0) || f.hp <= 0 || this.f !== f || this.word) return; this.word = fx.tag(zh.show('破綻') + '!', () => _t.set(c.root.position.x, 3.1, c.root.position.z), { h: .75, color: 'gold' }); this.word.gold = true; }; const big = this.S.big('破', v3(c.pos.x, 1.6, c.pos.z), 0); fx.hit(v3(c.pos.x, 1.6, c.pos.z), v3(0, 1, 0), 3, 'armor', { crit: !big && 'break', color: big && fx.col.gold, ink: false }); fx._broke(); this.S.after(big ? .3 : .6, tag);          /* 真正破防：爆炸框的「破」出不來，就用共用檔的大「破！」。連數在這裡歸零，不看畫面上出的是字還是圖示 */ sfx.play('chargeReady', { vol: 1 }); zh.use('破綻'); log('open', { why, sec });
    if (why === 'stage' || this.t - this.wt < 6) return; this.wt = this.t; director.say(director.call.say({ type: 'W5' }), 3, { sec: 1.4 }); sfx.play('shout', { vol: .8 }); ally.shout(); log('callout', { tip: 'W5' });
  }
  // 受傷以後：跨過 66%、33% 就跪下；正在出的招取消
  onHurt(f) {
    this.S.hud.bossHp(); const k = f.hp / B.hp, s = k <= B.stages[1] ? 3 : k <= B.stages[0] ? 2 : 1; if (f.hp <= 0 || s <= this.stage) return; this.stage = s; const { fx, sfx, rig, parts, cards, engine: E } = this.S, c = f.c, p = c.pos; this.mark?.end(); this.mark = null; if (this.spear && this.spear.down === undefined) { this.spear = null; this.fly.visible = false; }
    f.st = 'kneel'; f.t = 0; f.dur = B.kneel; f.plan = 'thrust'; c.moveScale = 0; c.stopUpper(0); c.body.vel.x = c.body.vel.z = 0; c.play('pickup', { fade: .08, stopAt: .24 }); E.time.stopAll(.09); rig.shakePx(10, .35); sfx.play('gong', { vol: 1 }); sfx.play('hitArmor', { pos: p }); fx.debris(v3(p.x, 1.4, p.z), v3(0, 1, 0), 14, 6, 'metal', 1.2); fx.dustRing(v3(p.x, 0, p.z), 2.6); log('stage', { stage: s, hp: Math.round(f.hp) });
    if (this.S.director.cur?.pri === 3) this.S.director.cur.until = 0; this.weak(f, B.kneel, 'stage'); for (let i = 0; i < 3; i++) { const a = i * 2.1 + Math.random(); parts.drop(p.x + Math.cos(a) * 2.2, p.z + Math.sin(a) * 2.2, null, true); } cards.drop(p.x, p.z, B.xp); this.S.after(.4, () => { if (!this.dead) this.say(s === 3 ? 'bRemember' : 'dengWeak', 2); });
  }
  // ── 打倒 ── 等這一步全部算完再定輸贏：同時糧倉沒了或你倒了，算輸
  fall(f, dir) { if (f.st === 'die') return; f.st = 'die'; f.hp = 0; this.pending = dir; }
  // 每一步的最後（場景和飛箭都算完）才判勝負：主角或糧倉在同一步也倒了，算輸
  judge() { const d = this.pending; if (!d) return; this.pending = null; if (!this.S.over && !this.S.hero.dead && this.S.camp.hp > 0) this.S.end.win(d); else { this.f.hp = 1; this.f.st = 'run'; this.f.t = 0; } }
  tick(dt) {
    if (!this.on) return; if (dt) this.t += dt; const { fx, sfx } = this.S;
    if (dt) for (const { o, v } of this.doors) { if (!v || v.hit) continue; v.y -= 16 * dt; o.position.x += v.x * dt; o.position.y = Math.max(.12, o.position.y + v.y * dt); o.position.z += v.z * dt; o.rotation.x = Math.max(-Math.PI / 2, o.rotation.x + v.rx * dt); o.rotation.y += v.ry * dt * .3; if (o.position.y <= .12) { v.hit = 1; o.rotation.x = -Math.PI / 2; o.getWorldPosition(_a); fx.dustRing(v3(_a.x, 0, _a.z), 1.6); sfx.play('hitWood', { pos: _a }); } }
    const s = this.spear; if (s && dt) { s.t += dt; const m = this.fly, L = B.throw.lock, k = clamp((s.t - L * .55) / (L * .45)); if (s.down === undefined) { if (s.t < L * .45) { m.visible = true; m.position.set(s.ux, 2 + s.t / L * 40, s.uz); m.rotation.set(Math.PI, 0, 0); } else { m.visible = k > 0; m.position.set(s.x + (1 - k) * 3, (1 - k) * 15 + .05, s.z + (1 - k) * 2.4); m.rotation.set(-.1, 0, .16); } } else { s.down += dt; m.visible = true; m.position.set(s.x, .05, s.z); m.rotation.set(-.1 + Math.sin(s.down * 40) * .1 * Math.max(0, 1 - s.down * 3), 0, .16); if (s.down >= B.throw.gone) { this.spear = null; m.visible = false; fx.poof(v3(s.x, 0, s.z), { r: .8 }); if (this.pole) this.pole.visible = true; sfx.play('equip', { pos: this.c.pos, vol: .6 }); } } }

  }
  // 鏡頭看主角和敵將的中間（直式畫面窄，偏少一點）；離太遠就只跟主角，敵將用邊緣箭頭指
  frame(dt) {
    if (!this.on || !this.off) return; { const { fx, zh, hud } = this.S, f = this.f, on = (this.dullT = Math.max(0, (this.dullT || 0) - dt)) > 0 && !(f?.open > 0) && !this.dead, r = this.c.root.position; if (on && !this.guard) this.guard = fx.tag(zh.show('甲'), () => _t.set(r.x, 2.75, r.z), { h: .62, color: '#b9c6d6' }); else if (!on && this.guard) { this.guard.remove(); this.guard = null; } if (this.guard) this.guard.visible = !this.word; hud.bossMood(f?.open > 0 && !this.dead ? 'open' : on ? 'dull' : ''); }
    const { hero, engine: E, hud, rig } = this.S, h = hero.c.root.position, p = this.c.root.position, P = E.size.portrait, dx = p.x - h.x, dz = p.z - h.z, far = Math.hypot(dx, dz) > B.far || this.dead && this.S.end.t > 1.8, mx = this.dead ? 3 : T.cam.lock.x[P ? 1 : 0], mz = T.cam.lock.z[P ? 1 : 0], k = 1 - Math.exp(-3.2 * dt); this.off.x += ((far ? 0 : clamp(dx, -mx, mx)) - this.off.x) * k; this.off.z += ((far ? 0 : this.dead ? clamp(dz, -4, 2.5) : clamp(dz, P ? -mz : -9, mz)) - this.off.z) * k; this.pos.set(h.x + this.off.x, h.y, h.z + this.off.z);
    hud.arrows.boss.v.set(p.x, 1.6, p.z); hud.arrow('boss', !this.dead && !this.S.over && !rig.sees(p, .02));
  }
}
const _t = v3(), _a = v3();
