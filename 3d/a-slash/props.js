// 第三波場地上的東西：油罈（砍一下就飛出去炸）、糧車（弓手站在上面，會被砍晃、被炸爛、著火衝過來）、到處飛的碎片。
import * as THREE from 'three';
import { Instances, clamp, wrapPi } from '../core/engine.js';
import { PROPS, FIELD } from './tune.js';
import { G as IC } from './icon.js';
import { Chips } from './slim.js';

const D = Math.PI / 180, _p = new THREE.Vector3(), _e = new THREE.Euler(), J = PROPS.jar, B = PROPS.boom, R = PROPS.roll;
export class Props {
  constructor(g) {
    this.g = g; const W = g.W, S = g.engine.stage; this.jars = []; this.carts = []; this.bits = []; this.kinds = {}; this.fire = null; this.rolling = null;
    // 同一種東西合成一次畫
    const inst = (id, max) => { const m = W.mesh(id), l = []; m.updateMatrixWorld(true); m.traverse(o => { if (!o.isMesh) return; const im = new Instances(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material, max, { shadow: !o.userData.text, dynamic: true }); im.frustumCulled = false; im.name = id; S.add(im); l.push(im); }); return l; };
    this.kinds.jar = inst('youtong', 8); this.kinds.cart = inst('liangche', 4); for (const l of Object.values(this.kinds)) for (const m of l) m.visible = false;
    // 碎片：挑大塊的幾片，同時最多 4 台車、5 個罈子的碎片在飛
    const big = id => W.shards(id).map(q => ({ ...q, n: q.mesh.isMesh ? q.mesh.geometry.attributes.position.count : 200 })).sort((a, b) => b.n - a.n); this.chips = { cart: new Chips(g.engine, big('liangche').slice(0, 5), 4), jar: new Chips(g.engine, big('youtong').slice(0, 3), 5) }; for (const c of Object.values(this.chips)) c.show();
  }
  _add(kind, x, y, z, ry) { return this.kinds[kind].map(m => { m.visible = true; return [m, m.add(x, y, z, ry)]; }); }
  _set(o, y = o.y || 0, rot = o.ry) { for (const [m, i] of o.id) m.set(i, o.x, y, o.z, rot); }
  _del(o) { for (const [m, i] of o.id || []) m.remove(i); o.id = []; }

  // ── 擺東西、清東西 ──
  place(jars = PROPS.jars, carts = PROPS.carts) {
    this.clear(); const { g } = this, P = g.physics, nz = g.engine.nozh;
    for (const [x, z] of jars) { const j = { x, z, y: 0, ry: Math.atan2(-x * .3, 1), st: 'sit', id: null, solid: P.cyl({ x, z, r: .36, h: .95, see: false, walk: false }) }; j.id = this._add('jar', x, 0, z, j.ry); if (g.hud) { j.tag = g.hud.tag(nz ? IC.oiljar : '油', o => { o.x = j.x; o.y = 1.5; o.z = j.z; return o; }, { h: .42, color: 'orange' }); j.tag.visible = false; } this.jars.push(j); }
    for (const [x, z, ry] of carts) { const c = { x, z, y: 0, ry, shake: 0, side: 1, id: null, solid: P.box({ x, z, w: 1.9, d: 3, h: PROPS.top, yaw: ry, see: false }) }; c.id = this._add('cart', x, 0, z, ry); this.carts.push(c); }
  }
  // 一個油罈收乾淨：模型、火、頭上的字、碰撞
  _drop(j) { this._del(j); j.fire?.stop(); j.fire = null; j.tag?.remove(); j.tag = null; if (j.solid) this.g.physics.remove(j.solid); j.solid = null; }
  clear() { for (const j of this.jars) this._drop(j); for (const c of this.carts) { this._del(c); if (c.solid) this.g.physics.remove(c.solid); } this.jars.length = this.carts.length = 0; this.stopRoll(); for (const b of this.bits) this._off(b); this.bits.length = 0; }
  _off(b) { b.m.removeFromParent(); b.m.userData.free?.(); }
  // 一塊東西飛出去：q 是一開始的角度
  fling(mesh, p, v, w, { life = 2.2, q = null, floor = .06 } = {}) { this.g.engine.stage.add(mesh); mesh.position.set(p.x, p.y, p.z); if (q) mesh.quaternion.copy(q); mesh.visible = true; this.bits.push({ m: mesh, v: { ...v }, w, t: 0, life, floor, s: mesh.scale.x }); }

  // ── 主角的刀掃到：油罈踢飛、糧車晃一下（上面的弓手掉下來） ──
  strike(h, m) {
    if (!this.jars.length && !this.carts.length) return; const ring = m.shape === 'ring' || m.shape === 'circle', r = m.shape === 'ring' ? (h.wide ? m.r2 : m.r) : m.r || 2, half = ring ? 180 : Math.max(38, (m.deg || 60) / 2), f = h.c.fwd, inR = (o, pad) => { const dx = o.x - h.pos.x, dz = o.z - h.pos.z, d = Math.hypot(dx, dz); return d < r + pad && (d < .7 || Math.abs(wrapPi(Math.atan2(dx, dz) - h.yaw)) < half * D); };
    for (const j of this.jars) if (j.st === 'sit' && !h.hits.has(j) && inR(j, J.r)) { h.hits.add(j); this.kick(j, ring ? { x: j.x - h.pos.x, z: j.z - h.pos.z } : f, h); }
    for (const c of this.carts) if (!h.hits.has(c) && inR(c, 1.1)) { h.hits.add(c); this.bump(c, f, m.lv >= 3); }
  }
  kick(j, dir, h) {
    const g = this.g; let yaw = Math.atan2(dir.x, dir.z), best = null, bs = 9; for (const e of g.foes) { if (!e.alive) continue; const dx = e.pos.x - j.x, dz = e.pos.z - j.z, d = Math.hypot(dx, dz), a = Math.abs(wrapPi(Math.atan2(dx, dz) - yaw)); if (d < J.aim && a < J.half * D && a + d * .12 < bs) { bs = a + d * .12; best = e; } }
    let T = J.fuse; if (best) { const dx = best.pos.x - j.x, dz = best.pos.z - j.z; yaw = Math.atan2(dx, dz); T = clamp(Math.hypot(dx, dz) / J.kick, .22, J.fuse); } const v = best ? J.kick : J.kick * .62; j.st = 'fly'; j.t = 0; j.v = { x: Math.sin(yaw) * v, y: Math.max(1.6, 10 * T - .4), z: Math.cos(yaw) * v }; j.y = .15; j.spin = 0; if (j.solid) { g.physics.remove(j.solid); j.solid = null; } j.tag?.remove(); j.tag = null;
    const p = { x: j.x, y: .8, z: j.z }; g.fx.hit(p, { x: -dir.x, y: .3, z: -dir.z }, 2, 'stone', { dir: { x: dir.x, y: .2, z: dir.z }, ink: false }); g.sfx.play('jar', { pos: p }); g.sfx.play('ignite', { pos: p, vol: .7 }); j.fire = g.fx.fire({ x: j.x, y: .9, z: j.z }, { size: .5, smoke: false }); if (h) g.engine.time.hitstop([h.c], .06); g.rig.hit('s', { x: dir.x, z: dir.z }); window.__t.log('jar', { target: best?.id || null }); this.used = (this.used || 0) + 1;
  }
  bump(c, dir, hard) { const g = this.g, p = { x: c.x, y: 1, z: c.z }; c.shake = hard ? 1 : .6; c.side = dir.x * Math.cos(c.ry) - dir.z * Math.sin(c.ry) >= 0 ? 1 : -1; g.fx.debris({ x: c.x - dir.x * .8, y: 1, z: c.z - dir.z * .8 }, { x: -dir.x * .3, y: .8, z: -dir.z * .3 }, 8, 3, 'wood', 1, 1); g.sfx.hit('wood', hard ? 3 : 2, p); for (const f of g.foes) if (f.home?.cart === c && f.alive && f.pos.y > .8) this.drop(f, dir, 20); window.__t.log('cart', { hard }); }
  drop(f, dir, dmg) { const at = { x: f.pos.x, y: f.pos.y + 1, z: f.pos.z }, l = Math.hypot(dir.x, dir.z) || 1; f.home = null; f.hurt({ poise: 99, react: 'down', push: 2.2, up: .5, lv: 2 }, { key: '糧車', dir: { x: dir.x / l, y: .2, z: dir.z / l }, dmg, at }); }

  // ── 炸：半徑裡的敵人飛出去；旁邊的油罈跟著炸、糧車炸爛 ──
  boom(x, z, y = .5, o = {}) {
    const g = this.g, r = o.r || B.r, p = { x, y, z }; g.fx.explode({ x, y: Math.max(.5, y), z }, { r: 2.5, wood: o.wood ?? .3, life: 5 }); g.sfx.play('explosion', { pos: p, level: 4 }); g.rig.hit('l'); g.input.vibrate(50); let n = 0, sum = 0;
    for (const e of g.foes) {
      if (!e.hittable) continue; const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz); if (d > r + .3) continue; const dir = d > .2 ? { x: dx / d, y: .5, z: dz / d } : { x: 0, y: 1, z: 1 }, at = { x: e.pos.x, y: e.pos.y + 1, z: e.pos.z }; if (e.home?.cart) e.home = null;
      const q = e.hurt({ poise: 99, react: 'down', push: B.push * (1.2 - d / r * .5), up: B.up, lv: 4, breaks: 1 }, { key: '炸', dir, dmg: o.dmg || B.dmg, at }); if (q.dmg) { n++; sum += q.dmg; if (g.opt.num) g.fx.number(q.dmg, { x: at.x + dir.x * .7, y: at.y + .5 + n % 3 * .5, z: at.z + dir.z * .7 }, { crit: true, color: 'orange' }); } }
    if (n) { g.score.hit({}, '炸', n, { first: true, dmg: sum }); g.score.add(6); } window.__t.log('boom', { n, dmg: sum });
    for (const j of this.jars) if (j.st === 'sit' && Math.hypot(j.x - x, j.z - z) < 3) { j.st = 'lit'; j.t = .13; } for (const c of [...this.carts]) if (Math.hypot(c.x - x, c.z - z) < 3) this.wreck(c, { x: c.x - x, z: c.z - z });
    return n;
  }
  wreck(c, dir) {
    const g = this.g, l = Math.hypot(dir.x, dir.z) || 1, i = this.carts.indexOf(c); if (i >= 0) this.carts.splice(i, 1); this._del(c); if (c.solid) g.physics.remove(c.solid); c.solid = null; for (const f of g.foes) if (f.home?.cart === c && f.alive) this.drop(f, dir, 90); const cs = Math.cos(c.ry), sn = Math.sin(c.ry), q = new THREE.Quaternion().setFromEuler(_e.set(0, c.ry, 0));
    for (const m of this.chips.cart.take()) { const { home } = m.userData, x = home.x * cs + home.z * sn, z = -home.x * sn + home.z * cs; this.fling(m, { x: c.x + x, y: home.y, z: c.z + z }, { x: x * 2.4 + dir.x / l * 3, y: 4 + home.y * 1.6, z: z * 2.4 + dir.z / l * 3 }, { x: 5 * (home.z > 0 ? 1 : -1), y: 3, z: 6 * (home.x > 0 ? 1 : -1) }, { q, floor: .18 }); }
    g.fx.debris({ x: c.x, y: 1, z: c.z }, { x: 0, y: 1, z: 0 }, 22, 6, 'wood', 1.6, 1.2); g.fx.dust({ x: c.x, y: 0, z: c.z }, { r: 1.8, n: 10 }); g.sfx.play('crack', { pos: { x: c.x, y: 1, z: c.z }, level: 4 }); g.sfx.hit('wood', 4, { x: c.x, y: 1, z: c.z });
  }

  // ── 著火的糧車從前面衝下來：地上紅線＝會走過的地方。敵人被撞到一樣會飛 ──
  roll() {
    const g = this.g, h = g.hero, z = g.zone.z0 + 2, x = clamp(h.pos.x * .4, -4, 4), c = { x, z, y: 0, ry: 0, id: null }; c.id = this._add('cart', x, 0, z, 0); const o = this.rolling = { c, t: 0, went: 0, hit: false, tell: true, foes: new Set(), dir: { x: 0, z: 1 } }; this.aim(o); this.fire = g.fx.fire({ x, y: 1.5, z }, { size: 1.5, spread: .4 }); o.warn = g.fx.warn({ shape: 'line', pos: { x, y: 0, z }, dir: o.dir, len: R.len, w: R.half * 2, time: R.tell, fill: 'out', clock: g.engine.time.world }); g.fx.tell({ x, y: 2.6, z }, 'danger'); g.sfx.play('hum', { pos: c }); g.sfx.play('ignite', { pos: { x, y: 1, z } }); g.sfx.play('crowd', { vol: .6 }); g.hud.alarm('快躲開！', 'Dodge!', R.tell); g.hud.hint('D', 'cart', 1.4); window.__t.log('tell', { by: 'cart', type: '火車', ms: R.tell * 1000 });
  }
  aim(o) { const h = this.g.hero.pos, dx = h.x - o.c.x, dz = h.z - o.c.z, l = Math.hypot(dx, dz) || 1; o.dir.x = dx / l; o.dir.z = dz / l; o.c.ry = Math.atan2(dx, dz); }
  stopRoll() { const o = this.rolling; this.rolling = null; this.fire?.stop(); this.fire = null; if (o) { o.warn?.end(); this._del(o.c); } }
  rollTick(dt) {
    const g = this.g, o = this.rolling, c = o.c, h = g.hero; o.t += dt; if (o.t < R.tell) { if (o.t < R.tell - .45) { this.aim(o); o.warn?.move({ x: c.x, y: 0, z: c.z }, o.dir); } this._set(c, Math.abs(Math.sin(o.t * 21)) * .05); this.fire.pos.set(c.x, 1.5, c.z); return; }
    if (o.tell) { o.tell = false; o.warn?.end(); o.warn = null; g.sfx.play('rockRoll', { pos: { x: c.x, y: 1, z: c.z } }); g.sfx.play('dash', { pos: { x: c.x, y: 1, z: c.z } }); } const s = Math.min(R.speed, 4 + (o.t - R.tell) * 30) * dt; c.x += o.dir.x * s; c.z += o.dir.z * s; o.went += s; this._set(c, Math.abs(Math.sin(o.went * 2.2)) * .07); this.fire.pos.set(c.x - o.dir.x * .3, 1.5, c.z - o.dir.z * .3); g.fx.dust({ x: c.x, y: 0, z: c.z }, { r: .8, n: 1 });
    const on = (p, pad) => { const dx = p.x - c.x, dz = p.z - c.z, f = dx * o.dir.x + dz * o.dir.z; return f > -1.6 && f < 2.1 && Math.abs(dx * o.dir.z - dz * o.dir.x) < R.half - .35 + pad; };
    const near = on(h.pos, h.b.r); if (!o.hit && h.alive && (near || h.st === 'dodge' && on(h.from, h.b.r))) { const r = h.struck({ ghost: !near, kind: 'cart', from: { x: h.pos.x - o.dir.x, z: h.pos.z - o.dir.z }, dmg: R.dmg, guard: 0, push: 3, red: true, down: true }); if (r !== 'miss') o.hit = true; }
    for (const e of g.foes) if (e.hittable && !o.foes.has(e) && on(e.pos, .3)) { o.foes.add(e); const sd = Math.sign((e.pos.x - c.x) * o.dir.z - (e.pos.z - c.z) * o.dir.x) || 1, dir = { x: o.dir.x * .7 + o.dir.z * sd * .7, y: .4, z: o.dir.z * .7 - o.dir.x * sd * .7 }, at = { x: e.pos.x, y: e.pos.y + 1, z: e.pos.z }; e.hurt({ poise: 99, react: 'down', push: 3.6, up: 1.1, lv: 4, breaks: 1 }, { key: '撞', dir, dmg: R.dmg, at }); g.fx.hit(at, { x: -dir.x, y: .2, z: -dir.z }, 3, 'flesh', { dir }); g.sfx.play('bodyHit', { pos: at, level: 4 }); }
    if (o.went > R.len || c.z > g.zone.z1 - .6 || Math.abs(c.x) > FIELD.x - 1) { const { x, z } = c; this.stopRoll(); this.boom(x, z, .9, { wood: .9 }); this.wreck({ x, z, ry: c.ry }, o.dir); window.__t.log('cartEnd', { hit: o.hit, foes: o.foes.size }); }
  }

  tick(dt) {
    const g = this.g, h = g.hero; if (!dt) return; let near = false;
    for (const j of [...this.jars]) {
      if (j.st === 'sit') { const d = Math.hypot(j.x - h.pos.x, j.z - h.pos.z); if (j.tag) j.tag.visible = d < 6.5 && h.alive && g.section !== 'finish'; if (d < 6.5) near = true; continue; }
      if (j.st === 'lit') { if ((j.t -= dt) <= 0) this.burst(j); continue; }
      j.t += dt; j.v.y -= 20 * dt; j.x += j.v.x * dt; j.y += j.v.y * dt; j.z += j.v.z * dt; j.spin += dt * 13; const a = Math.atan2(j.v.x, j.v.z); this._set(j, j.y, _e.set(j.spin, a, 0, 'YXZ')); j.fire?.pos.set(j.x, j.y + .5, j.z); let go = j.y < .05 && j.t > .1 || j.t > J.fuse + .15; if (!go && j.t > .05) { for (const e of g.foes) if (e.alive && e.hittable && Math.hypot(e.pos.x - j.x, e.pos.z - j.z) < .85 && e.pos.y < j.y + 1.5 && e.pos.y + 2 > j.y) go = true; for (const c of this.carts) if (Math.hypot(c.x - j.x, c.z - j.z) < 1.4) go = true; } if (go) this.burst(j);
    }
    if (near && !this.told && g.section === 'wave3') { this.told = true; g.after(.1, () => g.hud.sub('張飛', '油罐！打過去！', 'Oil jars! Knock one at them!', 2.4)); }
    for (const c of this.carts) if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 2.2); this._set(c, 0, _e.set(0, c.ry, Math.sin(c.shake * 16) * .11 * c.shake * c.side, 'YXZ')); }
    if (this.rolling) this.rollTick(dt);
  }
  burst(j) { const i = this.jars.indexOf(j); if (i >= 0) this.jars.splice(i, 1); this._drop(j); for (const m of this.chips.jar.take()) { const { home } = m.userData; this.fling(m, { x: j.x + home.x, y: j.y + home.y, z: j.z + home.z }, { x: home.x * 16, y: 5 + home.y * 3, z: home.z * 16 }, { x: 9, y: 5, z: 7 }, { life: 1.1 }); } this.boom(j.x, j.z, j.y + .4); }
  // 碎片用真的時間走，慢動作時也跟著慢
  frame(dt) {
    for (let i = this.bits.length; i--;) { const b = this.bits[i], p = b.m.position; b.t += dt; b.v.y -= 20 * dt; p.x += b.v.x * dt; p.y += b.v.y * dt; p.z += b.v.z * dt; if (p.y < b.floor) { p.y = b.floor; b.v.y = Math.abs(b.v.y) > 2 ? -b.v.y * .3 : 0; b.v.x *= .55; b.v.z *= .55; for (const k of 'xyz') b.w[k] *= .45; } b.m.rotateX(b.w.x * dt); b.m.rotateY(b.w.y * dt); b.m.rotateZ(b.w.z * dt); if (b.t > b.life) { const k = b.s * Math.max(0, 1 - (b.t - b.life) / .4); b.m.scale.setScalar(Math.max(.001, k)); if (k <= 0) { this._off(b); this.bits.splice(i, 1); } } }
  }
}
