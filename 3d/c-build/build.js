// 造物：墨影、敲打完工、柵尖坑油炎磊板、呆木人、杏樹、小雨、呂布的影子、墨團，還有火怎麼燒。格子和尋路用 core/build.js、core/flow.js。
import { THREE, clamp, lerp, smooth } from '../core/engine.js';
import { BuildGrid } from '../core/build.js';
import * as zh from '../core/zh.js';
import { G as GL, cry } from './data/glyphs.js';
import { Shards } from './cull.js';
import { TUNE, RING, SLOTS, RIVER, BRIDGE } from './data/level1.js';
import { height } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), Q90 = Math.PI / 2, R = Math.random;
export class Build {
  constructor(g) { this.g = g; this.pits = []; this.oils = []; this.fires = []; this.dais = []; this.fruits = []; this.blobs = []; this.rolls = []; this.lights = new Map(); this.under = new Set(); this.auto = 2; this.counts = {}; this.lv = false; this.lost = { fire: 0, foe: 0 }; this.fresh = new Set(); this.free = null; this.later = []; }
  alive(o) { return o.plank ? this.under.has(o) : this.grid.items.has(o.id); }
  load() {
    const g = this.g, E = g.engine, W = g.world.W, grid = this.grid = new BuildGrid(E, { physics: g.physics, flow: g.flow, max: 60, rule: (x, z, k, r) => this.rule(x, z, k, r) }), parts = (id, ...w) => (w.length ? w : ['body']).flatMap(n => W.geos(id, n).map(q => [q.geometry, q.material]));
    for (const [ch, d] of Object.entries(GL)) if (d.id) grid.kind(ch, { shadow: false, w: d.w, d: d.d, h: d.h, hp: d.hp, join: d.join, ground: d.ground, max: d.max ? d.max + 2 : d.ground ? 14 : 60, parts: d.id === 'xing' ? parts('xing', 'body', 'xing_crown') : parts(d.id) });
    grid.kind('舊柵', { shadow: false, w: 2, d: 1, h: 2, hp: 90, join: true, parts: parts('zha', 'damaged') }); grid.kind('明坑', { w: 2, d: 2, h: 0, ground: true, parts: parts('keng', 'damaged'), max: 14 });
    for (const [x, z, r] of RING) grid.place('舊柵', x, z, r, { force: true });
    grid.on('destroy', o => this._broke(o)); grid.on('hit', o => g.sfx.play('hitWood', { pos: V(o.x, 1, o.z), level: 2 })); grid.on('done', o => this._done(o)); grid.on('remove', o => { const f = this.lights.get(o); if (f) { f.removeFromParent(); E.art.untrackFire?.(f); this.lights.delete(o); } o.fx?.stop(); });
    this.fruitI = W.geos('xing', 'xing_fruit').map(({ geometry, material }) => { const q = new THREE.InstancedMesh(geometry, material, 30); q.count = 0; q.name = 'fruit'; q.frustumCulled = false; q.receiveShadow = true; E.stage.add(q); g.own(q); return q; });      // 杏子：一次畫完
    this.shards = new Shards(g, new Set(['zha', ...Object.values(GL).filter(d => d.id && !d.ground).map(d => d.id)])); for (const k of grid.kinds.values()) g.cull.add(...k.meshes);
    // 先放一個在地底，讓墨影的著色器在載入時就編好
    const warm = W.mesh('zha'); warm.position.set(0, -30, 0); E.stage.add(warm); E.art.ghost(warm).progress(.5); this.prev = {}; this.hammerM = this._hammer(); this.hammerM.visible = false; E.stage.add(this.hammerM);
  }
  _hammer() { const g = new THREE.Group(), E = this.g.engine, a = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, 1.1, 7), E.mat('wood')), b = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .5, 8).rotateZ(Q90), E.mat('wood', { color: '#6b4a2c' })); a.position.y = .5; b.position.y = 1.05; g.add(a, b); g.traverse(o => { o.castShadow = true; }); return g; }
  // ── 能不能放。回傳字串＝不能放的原因 ──
  rule(x, z, k, rot) {
    const g = this.g, n = k.name, [w, d] = rot % 2 ? [k.d, k.w] : [k.w, k.d]; if (n === '明坑' || n === '舊柵') return null;
    if (n === '板') return '要放在斷橋或破掉的坑上'; if (Math.abs(x) + w / 2 > 28 || Math.abs(z) + d / 2 > 28) return '太遠了'; if (Math.abs(z - RIVER.z) < RIVER.half + .6 + d / 2) return '河上不能放'; if (Math.hypot(x, z) < 2) return '離帥旗太近'; if (n === '坑' && Math.max(Math.abs(x), Math.abs(z)) < 10.5) return '營寨裡不能挖坑';
    const y = height(x, z); if (Math.abs(height(x - w / 2, z - d / 2) - y) > .45 || Math.abs(height(x + w / 2, z + d / 2) - y) > .45) return '這裡太斜'; const hw = w / 2, hd = d / 2;
    for (const s of g.physics.solids) { if (s.y0 > 1.2 || s.owner?.k) continue; const c = Math.abs(s.c ?? 1), q = Math.abs(s.s ?? 0), ex = s.box ? c * s.hx + q * s.hz : s.r * .8, ez = s.box ? q * s.hx + c * s.hz : s.r * .8; if (Math.abs(s.x - x) < hw + ex - .05 && Math.abs(s.z - z) < hd + ez - .05) { if (s.box && q > .05 && c > .05) { const X = x - s.x, Z = z - s.z, C = s.c, T = s.s; if (Math.abs(X * C - Z * T) > s.hx + hw * c + hd * q - .05 || Math.abs(X * T + Z * C) > s.hz + hw * q + hd * c - .05) continue; } return '這裡有東西'; } } return null;      // 斜放的樹幹照真的斜框算，不是外接的方框
  }
  slot(name, x, z, r = 1.75) {
    if (name === '板') { const p = this.pits.find(p => p.open && Math.hypot(p.x - x, p.z - z) < 2.4); if (p) return { x: p.x, z: p.z, rot: 0, pit: p }; return !this.bridged && Math.hypot(BRIDGE.x - x, BRIDGE.z - z) < 4.4 ? { x: BRIDGE.x, z: BRIDGE.z, rot: 0 } : null; }
    if (!GL[name]?.join) return null; let b = null; for (const [sx, sz, rot] of this.g.step === 'lay' && this.g.want2 || SLOTS) { const d = Math.hypot(sx - x, sz - z); if (d < r && this.grid.can(name, sx, sz, rot).ok) { r = d; b = { x: sx, z: sz, rot }; } } return b;
  }
  woodFor(ch) { const n = GL[ch].cost.木, have = this.g.res.木; return { n, lack: Math.max(0, n - have) }; }
  gapsLeft(side) { return SLOTS.filter(s => (!side || s[3] === side) && !(this.grid.at(s[0], s[1])?.built >= 1)).length; }
  // ── 墨影預覽 ──
  preview(name, x, z, rot) {
    if (!name) { this.grid.ghost(null); if (this.pv) { this.pv.obj.visible = false; this.pv = null; } return null; } const s = this.slot(name, x, z); let q;
    if (name === '板') q = s ? { ...s, ok: true } : { ...this.grid.align(name, x, z, rot), ok: false, why: '要放在斷橋或破掉的坑上' }; else { q = this.grid.ghost(name, s ? s.x : x, s ? s.z : z, s ? s.rot : rot); q.group.visible = false; }
    let p = this.prev[name]; if (!p) { const obj = this.g.world.W.mesh(GL[name].id); this.g.engine.stage.add(obj); p = this.prev[name] = { obj, gh: this.g.engine.art.ghost(obj) }; p.gh.progress(0); obj.visible = false; } if (this.pv !== p) { if (this.pv) this.pv.obj.visible = false; this.pv = p; p.obj.visible = true; p.obj.position.set(q.x, height(q.x, q.z), q.z); p.obj.rotation.y = -q.rot * Q90; p.born = 0; }
    p.x = q.x; p.z = q.z; p.rot = q.rot; p.ok = q.ok; p.gh.ok(q.ok); return { x: q.x, z: q.z, rot: q.rot, ok: q.ok, why: q.why, pit: q.pit };
  }
  frame(dt) {
    this.shards.frame(dt); for (const q of this.fruitI) { q.count = 0; for (const f of this.fruits) if (q.count < 30) { f.m.updateMatrix(); q.setMatrixAt(q.count++, f.m.matrix); } if (q.visible = q.count > 0) q.instanceMatrix.needsUpdate = true; }
    this._nf = 0; if (this.later.length) for (const o of this.later.splice(0, 6)) this.finish(o);
    const p = this.pv; if (p) { const k = 1 - Math.exp(-24 * dt), o = p.obj; p.born = Math.min(1, p.born + dt / .5); o.position.x += (p.x - o.position.x) * k; o.position.z += (p.z - o.position.z) * k; o.position.y = Math.abs(p.z - RIVER.z) < 2 ? 0 : height(p.x, p.z); let a = -p.rot * Q90 - o.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a)); o.rotation.y += a * k; o.scale.set(1, .02 + .98 * smooth(p.born), 1); p.gh.moved(); }
    const H = this.hs; if (H) { H.t += dt; const k = H.t / .42, up = k < .55 ? smooth(k / .55) : 1 - clamp((k - .55) / .2) ** 2, m = this.hammerM; m.visible = H.t < .6; m.position.set(H.x, H.y + 1.35 + up * .45, H.z + .9); m.rotation.set(-1.45 + up * 1.35, 0, 0); if (H.t > .6) this.hs = null; }
    for (const b of this.blobs) { const m = b.obj, q = b.y > .02 ? 1.2 : 1 - .3 * Math.sin(clamp(b.hop / .28) * Math.PI); m.position.set(b.x, height(b.x, b.z) + b.y, b.z); m.scale.set(b.s / Math.sqrt(q), b.s * q, b.s / Math.sqrt(q)); m.rotation.y = b.yaw; }
  }
  // ── 放下／敲 ──
  place(name, q) {
    const g = this.g, d = GL[name]; if (name === '板') return this._plank(q);
    const o = this.grid.place(name, q.x, q.z, q.rot, { built: 0 }); if (!o) return null; o.ch = name; o.need = d.taps; o.taps = 0; o.realY = o.y; g.world.clearStump(o.x, o.z); g.log('place', { ch: name, x: o.x, z: o.z }); g.fx.inkRise(V(o.x, 0, o.z), { w: d.w, d: Math.max(.6, d.d * .8), h: Math.max(.5, d.big || 1), ry: -o.rot * Q90 }); g.sfx.play('equip', { pos: V(o.x, 1, o.z), vol: .7 });
    if (!d.taps) { this.finish(o); return o; } o.y = -60; this._ghost(o); if (this._instant(o)) return o;
    if (this.auto > 0 && name === '柵') { this.auto--; o.autoH = true; g.engine.after(.1, () => { this.hs = { x: o.x, y: o.realY, z: o.z, t: 0 }; }); g.engine.after(.42, () => { if (this.grid.items.has(o.id) && o.built < 1) this.tap(o, true); }); } return o;
  }
  _ghost(o) { const g = this.g, m = g.world.W.mesh(GL[o.ch].id); m.position.set(o.x, o.realY, o.z); m.rotation.y = -o.rot * Q90; g.engine.stage.add(m); o.gm = m; o.gh = g.engine.art.ghost(m); o.gh.progress(0); o.pk = 0; this.under.add(o); }
  // 夜裡：今晚第一次現合的字免費瞬成；不然扣 20 墨氣瞬成；都沒有就手敲
  _instant(o) {
    const g = this.g; if (!g.night.started) return false; const gift = this.free === o.ch; if (!gift && g.hero.ink < 20) { g.ui.say('墨氣不夠，自己敲！', 'Out of ink. Hammer it yourself!', 2.4); return false; } if (gift) this.free = null; else g.ink(-20); const p = V(o.x, o.realY, o.z), d = GL[o.ch]; g.log('instant', { ch: o.ch, gift }); o.quick = true; this.under.delete(o); g.fx.inkRise(p, { w: d.w * 1.2, d: Math.max(1, d.d), h: d.big + 1.2, ry: -o.rot * Q90, dur: .3 }); g.fx.ink(V(o.x, o.realY + .3, o.z), UP, 14, 6, 1.4); g.sfx.play('fuse', { pos: p, level: 4, pitch: -5 }); g.rig.shakePx(4, .18, { x: 0, y: 1, z: 0 });
    g.tween(.28, k => { o.gh?.progress(k); }, { done: () => { if (o.plank || this.grid.items.has(o.id)) this.finish(o); } }); return true;
  }
  // 板：吸在斷橋缺口或破掉的坑上，敲一下完工
  _plank(q) { const g = this.g, o = { plank: true, id: 'ban' + this.grid._id++, ch: '板', name: '板', k: { w: 1, d: 3, h: 0, ground: true }, x: q.x, z: q.z, rot: 0, built: 0, taps: 0, need: 1, hp: 1, max: 1, realY: q.pit ? height(q.x, q.z) : 0, pit: q.pit || null }; g.fx.inkRise(V(q.x, 0, q.z), { w: 1, d: 2.6, h: .5 }); g.sfx.play('equip', { pos: V(q.x, 1, q.z), vol: .7 }); g.log('place', { ch: '板', x: q.x, z: q.z }); this._ghost(o); this._instant(o); return o; }
  _plankDone(o) {
    const g = this.g, q = o, p = o.pit; o.built = 1; g.fx.poof(V(q.x, .2, q.z), { r: 1.2 }); g.sfx.play('done', { pos: V(q.x, 0, q.z), level: 3 }); g.log('done', { ch: '板', pit: !!p });
    if (p) { if (!this.pits.includes(p)) return; g.flow.put(p.x, p.z, 2, 2, null); this.grid.remove(p.o); Object.assign(p, { open: false, left: 3, own: null, t: undefined }); p.o = this.grid.place('坑', p.x, p.z, 0, { force: true, data: { re: true } }); p.o.ch = '坑'; return; }
    this.bridged = true; const m = g.world.W.mesh('ban'); m.position.set(q.x, 0, q.z); g.engine.stage.add(m); g.world.bridge(); g.fx.inkRipple(V(q.x, .2, q.z), { r: 2.2 }); g.log('bridge', { by: 'plank' }); g.emit('done', o); g.emit('bridge', 'plank');
  }
  tap(o, auto) {
    if (o.built >= 1 || !this.alive(o)) return; const g = this.g, p = V(o.x, o.realY + Math.max(.4, GL[o.ch].big * .7), o.z); o.taps++; g.sfx.play('hammer', { pos: p, level: 3, pitch: o.taps * 2 }); g.fx.debris(p, UP, 7, 3.4, o.ch === '磊' ? 'stone' : 'wood', 1.4, 1); g.fx.dust(V(o.x, 0, o.z), { r: 1, n: 4 }); g.rig.shakePx(auto ? 1.5 : 3, .12, { x: 0, y: 1, z: 0 });
    if (o.taps >= o.need) this.finish(o); else { const a = o.pk, b = o.taps / o.need; g.tween(.12, k => { o.pk = lerp(a, b, k); o.gh?.progress(o.pk); }); }
  }
  finish(o) {
    if ((this._nf = (this._nf || 0) + 1) > 6) { if (!this.later.includes(o)) this.later.push(o); return; }      // 一格最多長出 6 座，其他的下一格再長
    const g = this.g; this.under.delete(o); if (o.gm) { o.gh.done(); o.gm.removeFromParent(); o.gm = o.gh = null; } if (o.plank) return this._plankDone(o); o.y = o.realY; o.show = .5; this.grid.progress(o, 1); o.shake = .22; o.sx = 0; o.sz = 1;
    const p = V(o.x, o.y + .1, o.z); g.fx.poof(p, { r: 1.25 }); g.fx.inkRipple(p, { r: 2.2 }); g.sfx.play('done', { pos: p, level: 3 });
  }
  _done(o) {
    const g = this.g; if (o.data?.re || !GL[o.name]) return; o.ch ||= o.name; this.counts[o.ch] = (this.counts[o.ch] || 0) + 1; g.log('done', { ch: o.ch, x: o.x, z: o.z }); this._live(o); if (o.ch === '杏') this._fruit(o); g.emit('done', o);
  }
  // 完工的東西開始有作用（還原快照也走這裡）
  _live(o) {
    const g = this.g, E = g.engine; if (o.ch === '坑') this.pits.push({ o, x: o.x, z: o.z, open: false, left: 3 }); if (o.ch === '油') this.oils.push({ o, x: o.x, z: o.z });  if (o.ch === '呆') { o.born = E.time.world.t; this.dais.push(o); }
    if (o.ch === '炎') { const f = E.art.fire(.8); f.position.set(o.x, o.y + .95, o.z); E.stage.add(f); this.lights.set(o, f); g.sfx.play('ignite', { pos: f.position }); }
  }
  _fruit(o) {
    const g = this.g, E = g.engine; for (let i = 0; i < 3; i++) { const a = i * 2.1 + .5, m = new THREE.Object3D(); m.scale.setScalar(1.7); m.position.set(o.x + Math.cos(a) * 1.3, .22, o.z + Math.sin(a) * 1.3); this.fruits.push({ m, t: i * .15 }); }
  }
  hurt(o, dmg, dx = 0, dz = 0, foe = false) { if (o.built < 1 || !this.grid.items.has(o.id)) return; this.g.fx.debris(V(o.x - dx * .3, 1.1, o.z - dz * .3), V(-dx, .6, -dz), 6, 3, o.name === '磊' ? 'stone' : 'wood', 1.5, .9); this.foe = foe; this.grid.hit(o, dmg, dx, dz); this.foe = false; }
  _broke(o) {
    const g = this.g, id = GL[o.name]?.id || 'zha', p = V(o.x, 1, o.z), a = -o.rot * Q90, c = Math.cos(a), s = Math.sin(a); g.fx.dustRing(V(o.x, 0, o.z), 1.4); g.fx.debris(p, UP, 16, 5, id === 'lei' ? 'stone' : 'wood', 2.2, 1.2); g.sfx.play('hitWood', { pos: p, level: 5 }); this.dais = this.dais.filter(d => d !== o); g.log('broke', { ch: o.name }); if (this.foe && /[柵磊]/.test(o.name)) g.boom('砰', p, 2.5); if (/柵/.test(o.name)) this.lost[o.burn > 0 ? 'fire' : 'foe']++; if (o.name === '炎') this.burn(o.x, o.z, 1.3, 4);
    this.shards.burst(id, h => ({ x: o.x + h.x * c + h.z * s, y: o.y + h.y, z: o.z - h.x * s + h.z * c, vx: (R() - .5) * 3 + (h.x * c + h.z * s) * 1.5 + o.sx * 3, vy: 2.5 + R() * 3, vz: (R() - .5) * 3 - h.x * s + h.z * c + o.sz * 3, wx: (R() - .5) * 12, wz: (R() - .5) * 12, yaw: a })); g.emit('broke', o);
  }
  demolish(o) { const g = this.g, old = o.name === '舊柵', c = old ? { 木: 1 } : GL[o.name]?.cost || {}; for (const k in c) g.give(k, o.built >= 1 && !old ? Math.ceil(c[k] * .5) : c[k], V(o.x, 1, o.z)); this.under.delete(o); if (o.gm) { o.gm.removeFromParent(); o.gm = null; } this.oils = this.oils.filter(p => p.o !== o); this.dais = this.dais.filter(p => p !== o); const p = this.pits.find(p => p.o === o); if (p) { if (p.own) g.flow.put(p.x, p.z, 2, 2, null); this.pits.splice(this.pits.indexOf(p), 1); } g.fx.poof(V(o.x, .3, o.z), { r: 1.1 }); g.log('demolish', { ch: o.name }); this.grid.remove(o); }
  // 不退料、不放特效地拿掉一座（快照和「全部拆掉」用）
  remove(o) { this.under.delete(o); o.gm?.removeFromParent(); o.gm = o.gh = null; this.oils = this.oils.filter(p => p.o !== o); this.dais = this.dais.filter(p => p !== o); const i = this.pits.findIndex(p => p.o === o); if (i >= 0) { if (this.pits[i].own) this.g.flow.put(o.x, o.z, 2, 2, null); this.pits.splice(i, 1); } if (!o.plank) this.grid.remove(o); }
  wipe() { for (const o of [...this.under]) if (o.plank) this.remove(o); for (const o of [...this.grid.items.values()]) this.remove(o); for (const f of this.fires) f.fx.stop(); for (const b of this.blobs) b.obj.removeFromParent(); for (const r of this.rolls) r.m.removeFromParent(); for (const f of this.fruits) f.m.removeFromParent(); this.fires = []; this.blobs = []; this.rolls = []; this.fruits = []; this.lost = { fire: 0, foe: 0 }; this.fresh.clear(); this.free = null; this.preview(null); }
  snap() { return { lv: this.lv, items: [...this.grid.items.values()].map(o => { const p = this.pits.find(p => p.o === o); return { n: o.name, x: o.x, z: o.z, rot: o.rot, hp: o.hp, up: o.built >= 1, taps: o.taps || 0, left: p?.left, open: p?.open, fill: p?.own?.hp }; }), fruits: this.fruits.map(f => [f.m.position.x, f.m.position.z]) }; }
  restore(s) {
    const g = this.g; this.lv = s.lv; g.world._late?.(); for (const q of s.items) { const o = this.grid.place(q.n, q.x, q.z, q.rot, { force: true, built: q.up ? 1 : 0 }); if (!o) continue; o.hp = q.hp; o.show = o.built; o.ch = GL[q.n] ? q.n : undefined; o.realY = o.y; o.need = GL[q.n]?.taps; o.taps = q.taps; if (q.n === '明坑') { const p = { o, x: o.x, z: o.z, open: true, left: q.left }; p.own = { name: '明坑', hp: q.fill, pit: p, x: o.x, z: o.z }; this.pits.push(p); g.flow.put(o.x, o.z, 2, 2, p.own); } else if (!q.up) { o.y = -60; this._ghost(o); o.gh.progress(o.pk = o.taps / o.need); } else if (o.ch) { this._live(o); const p = this.pits.find(p => p.o === o); if (p) p.left = q.left; } }
    for (const [x, z] of s.fruits) { const m = new THREE.Object3D(); m.scale.setScalar(1.7); m.position.set(x, .22, z); this.fruits.push({ m, t: 1 }); }
  }
  // ── 火 ──
  burn(x, z, r = 1.5, life = 4) { const g = this.g, f = { x, z, r, t: life, tick: 0, fx: g.fx.firePool(V(x, .05, z), { r, life }) }; this.fires.push(f); g.sfx.play('ignite', { pos: V(x, 0, z), level: 3 }); g.engine.art.pulse?.(x, z, 7, 1.6, .5); return f; }
  kick(o, dx, dz) {
    const g = this.g, m = g.world.W.mesh('yan'), x0 = o.x, z0 = o.z, ax = V(dz, 0, -dx).normalize(); this.grid.remove(o); g.engine.stage.add(m); g.sfx.play('hitWood', { pos: V(x0, 1, z0), level: 3 }); let last = -1; g.log('kick', {});
    g.tween(.55, k => { const d = k * 3.4, x = x0 + dx * d, z = z0 + dz * d; m.position.set(x, height(x, z) + .35, z); m.quaternion.setFromAxisAngle(ax, k * 7); if (d - last > 1) { last = d; this.burn(x, z, 1.25, 4.5); } }, { ease: k => 1 - (1 - k) ** 2, clean: () => m.removeFromParent(), done: () => { m.removeFromParent(); g.fx.debris(V(x0 + dx * 3.4, .5, z0 + dz * 3.4), UP, 12, 4, 'wood', 1.6, 1); } });
  }
  light(o) { o.burn = 6; o.bt = .5; o.fx = this.g.fx.fire(V(o.x, .7, o.z), { size: 1, life: 6, spread: .7 }); }
  _fire(dt) {
    const g = this.g, wood = o => (GL[o.name]?.wood || o.name === '舊柵') && o.burn === undefined && o.built >= 1;
    for (let i = this.fires.length; i--;) { const f = this.fires[i]; f.t -= dt; if (f.t <= 0) { f.fx.stop(); this.fires.splice(i, 1); continue; } if ((f.tick -= dt) > 0) continue; f.tick = .5; for (const h of g.physics.circle(f.x, 0, f.z, f.r, { mask: g.G.ENEMY })) if (h.owner?.foe) g.foes.hurt(h.owner, 6, 0, 0, { by: 'fire', soft: true });
      for (let j = this.oils.length; j--;) { const o = this.oils[j]; if (Math.hypot(o.x - f.x, o.z - f.z) < f.r + 1.5) { this.oils.splice(j, 1); this.grid.remove(o.o); this.burn(o.x, o.z, 2.1, 8); g.fx.explode(V(o.x, .4, o.z), { r: 2.2, wood: .2 }); g.sfx.play('explosion', { pos: V(o.x, 0, o.z), level: 3 }); g.rig.shakePx(6, .3); g.fx.word(cry('轟！'), V(o.x, 2, o.z), { size: 1, color: 'orange' }); g.log('oilFire', {}); } }
      for (const o of [...this.grid.items.values()]) if (wood(o) && Math.hypot(o.x - f.x, o.z - f.z) < f.r + .9) this.light(o); }
    for (const o of [...this.grid.items.values()]) if (o.burn > 0) { o.burn -= dt; if ((o.bt -= dt) <= 0) { o.bt = .5; this.grid.hit(o, 3); if (!this.grid.items.has(o.id)) continue; } if (o.burn < 3 && !o.spread) { o.spread = true; const n = this.grid.near(o.x, o.z, 2.3, q => q !== o && wood(q)); if (n) this.light(n); } if (o.burn <= 0) { o.fx?.stop(); o.burn = 0; } }
  }
  // ── 坑：完工是暗坑，敵人看不出來；第一個人踩破後變明坑，之後的人會繞 ──
  _pit(p) {
    const g = this.g; if (!p.open && p.left > 0) for (const c of g.foes.list) { if (c.data.pit || c.data.hp <= 0 || c.data.stun > 0 || c.data.boss && c.data.boss.st !== 'go' && c.data.boss.st !== 'rush' && c.data.boss.st !== 'rest' || Math.abs(c.pos.x - p.x) > .95 || Math.abs(c.pos.z - p.z) > .95) continue; p.left--; p.t ??= .35; g.foes.trap(c, p); g.log('trap', { ch: '坑' }); if (p.left <= 0) break; }
    if (p.t !== undefined && !p.open) { p.t -= g.engine.time.world.dt; if (p.t <= 0 || p.left <= 0) { p.t = undefined; p.open = true; this.grid.remove(p.o); p.o = this.grid.place('明坑', p.x, p.z, 0, { force: true }); p.own = { name: '明坑', hp: 25, pit: p, x: p.x, z: p.z }; g.flow.put(p.x, p.z, 2, 2, p.own); } }
  }
  fillPit(p, d) { p.own.hp -= d; if (p.own.hp <= 0) { this.g.flow.put(p.x, p.z, 2, 2, null); this.grid.remove(p.o); this.pits.splice(this.pits.indexOf(p), 1); this.g.fx.poof(V(p.x, .1, p.z), { r: 1.2 }); } else this.g.flow.touch(); }
  // ── 拼錯的東西 ──
  blob(x, z) {
    const g = this.g, m = g.world.W.mesh('motuan'); g.engine.stage.add(m); const a = R() * 6.283, b = { obj: m, x, z, y: 0, vx: 0, vz: 0, yaw: a, hop: 0, t: 0, s: .01, hits: new Set() }; this.blobs.push(b); g.sfx.play('ink', { pos: V(x, .5, z), level: 3 }); g.fx.inkMark(V(x, 0, z), { r: 1.6, life: 4 }); g.log('blob', {}); return b;
  }
  _blob(dt) {
    const g = this.g; for (let i = this.blobs.length; i--;) {
      const b = this.blobs[i]; b.t += dt; b.s = b.t < .25 ? smooth(b.t / .25) : b.t > 4.7 ? Math.max(.02, (5 - b.t) / .3) : 1; const was = b.hop; b.hop += dt * 2.6; if (was < .28 && b.hop >= .28) { let tx = null, td = 6; for (const c of g.foes.list) if (!b.hits.has(c)) { const d = Math.hypot(c.pos.x - b.x, c.pos.z - b.z); if (d < td) { td = d; tx = c; } } b.yaw = tx && R() < .6 ? Math.atan2(tx.pos.x - b.x, tx.pos.z - b.z) : b.yaw + (R() - .5) * 2.6; b.vx = Math.sin(b.yaw) * 5; b.vz = Math.cos(b.yaw) * 5; g.sfx.play('ink', { pos: V(b.x, 0, b.z), level: 1, pitch: 4 + R() * 5, vol: .6 }); } if (b.hop >= 1) { b.hop -= 1; g.fx.inkMark(V(b.x, 0, b.z), { r: .7, life: 3 }); }
      const h = clamp((b.hop - .28) / .72); b.y = Math.sin(h * Math.PI) * 1.1; if (h > 0) { const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt; if (this._open(nx, nz) || !this._open(b.x, b.z)) { b.x = nx; b.z = nz; } else { b.yaw += Math.PI; b.vx *= -1; b.vz *= -1; } }
      if (b.y < .8) for (const q of g.physics.circle(b.x, 0, b.z, .85, { mask: g.G.ENEMY | g.G.PLAYER })) { const c = q.owner; if (!c || b.hits.has(c) || b.t < .5) continue; b.hits.add(c); c.data.ink = 2; g.fx.kill(V(c.pos.x, 1.1, c.pos.z), UP, { level: 1, cloth: null }); g.fx.word(cry('黏！'), V(c.pos.x, 2.3, c.pos.z), { size: .55 }); g.sfx.play('ink', { pos: c.pos, level: 2 }); g.log('blobHit', { who: c.foe ? 'foe' : 'hero' }); }
      if (b.t >= 5) { g.fx.kill(V(b.x, .5, b.z), UP, { level: 3, cloth: null }); g.fx.inkMark(V(b.x, 0, b.z), { r: 1.8, life: 5 }); b.obj.removeFromParent(); this.blobs.splice(i, 1); }
    }
  }
  _open(x, z) { for (const s of this.g.physics.solids) if (s.y0 < 1 && Math.abs(s.x - x) < s.R + .5 && Math.abs(s.z - z) < s.R + .5 && this.g.physics._pen(s, x, z, .35, _pen)) return false; return Math.abs(x) < 28 && Math.abs(z) < 28; }
  rain(x, z) {
    const g = this.g, E = g.engine, h = g.fx.rain(V(x, 0, z), { r: 5.6, dur: 5 }), ring = g.rings.add({ x, z, r: 6, color: 0x7fc4e8 }); let t = 0; g.sfx.play('ink', { pos: V(x, 2, z), vol: .6 }); g.log('rain', {}); g.fx.word(cry('下雨啦！'), V(x, 2.6, z), { size: .9, color: '#d6efff', hold: .6 });
    const off = g.every(dt => { t += dt; for (const f of this.fires) if (Math.hypot(f.x - x, f.z - z) < 6) f.t = Math.min(f.t, .1); for (const o of this.grid.items.values()) if (o.burn > 0 && Math.hypot(o.x - x, o.z - z) < 6) o.burn = .01; if (t > 5) off(); }, () => { ring.remove(); h.stop(); });
  }
  // 呂布的影子：從主角面前橫掃 28 公尺，不分敵我
  lubu(h) {
    const g = this.g, E = g.engine, f = h.fwd, m = g.world.W.mesh('lv'), side = { x: f.z, z: -f.x }, cx = h.pos.x + f.x * 5, cz = h.pos.z + f.z * 5, a = V(cx - side.x * 14, 0, cz - side.z * 14); m.scale.setScalar(1.25); m.rotation.y = Math.atan2(side.x, side.z); m.position.copy(a); E.stage.add(m); this.lv = true; const hit = new Set(); let last = 0; g.sfx.play('drumroll', {}); g.log('lubu', {}); E.time.slow(.55, .9, { out: .3 }); g.rig.shakePx(8, .9);
    g.tween(1.15, k => { const d = k * 28; m.position.set(a.x + side.x * d, .1 + Math.abs(Math.sin(k * 22)) * .35, a.z + side.z * d); if (d - last > .8) { last = d; const p = V(m.position.x, .8, m.position.z); g.fx.inkMark(p, { dir: V(side.x, 0, side.z), r: 1.7, life: 4 }); g.fx.ink(p, V(-side.x, .5, -side.z), 9, 5, 1.6); g.fx.dustRing(p, 1.2); }
      for (const q of g.physics.circle(m.position.x, 0, m.position.z, 1.7, { mask: g.G.ENEMY | g.G.PLAYER })) { const c = q.owner; if (!c || hit.has(c)) continue; hit.add(c); if (c.foe) g.foes.hurt(c, 40, side.x, side.z, { power: 2, heavy: true, by: 'lubu' }); else g.hero.hurt(40, side.x, side.z, 9); } for (const o of [...this.grid.items.values()]) if (!hit.has(o) && !o.k.ground && Math.hypot(o.x - m.position.x, o.z - m.position.z) < 1.5) { hit.add(o); this.hurt(o, 40, side.x, side.z); } }, { ease: k => k, clean: () => m.removeFromParent(), done: () => { g.fx.inkOut(m); E.after(.1, () => m.removeFromParent()); } });
  }
  // 推滾石：三顆往前滾 14 公尺
  push(o, dx, dz) {
    const g = this.g, S = g.world.W.shards('lei'); this.grid.remove(o); g.sfx.play('rockRoll', { pos: V(o.x, 0, o.z), level: 4 }); g.log('push', {}); g.rig.shakePx(5, .3); S.forEach(({ mesh }, i) => { const k = i - 1; mesh.position.set(o.x - dz * k * .75, .6, o.z + dx * k * .75); g.engine.stage.add(mesh); this.rolls.push({ m: mesh, x: mesh.position.x, z: mesh.position.z, dx, dz, d: 0, hits: new Set(), dl: i * .07, sp: 6, far: height(o.x, o.z) > 1.4 ? 22 : 14 }); });
  }
  _roll(dt) {
    const g = this.g; for (let i = this.rolls.length; i--;) { const r = this.rolls[i]; if ((r.dl -= dt) > 0) continue; r.sp = Math.min(r.far > 14 ? 14 : 11, r.sp + dt * 9); const s = r.sp * dt; r.x += r.dx * s; r.z += r.dz * s; r.d += s; r.m.position.set(r.x, height(r.x, r.z) + .55 + Math.abs(Math.sin(r.d * 1.4)) * .12, r.z); r.m.rotateOnWorldAxis(V(r.dz, 0, -r.dx).normalize(), s / .55); if (R() < .3) g.fx.dust(V(r.x, .1, r.z), { r: .7, n: 2 });
      for (const q of g.physics.circle(r.x, 0, r.z, .95, { mask: g.G.ENEMY })) if (q.owner?.foe && !r.hits.has(q.owner)) { r.hits.add(q.owner); g.foes.hurt(q.owner, 70, r.dx, r.dz, { power: 2, heavy: true, by: 'rock' }); g.rig.shakePx(4, .15); } const w = this.grid.at(r.x + r.dx * .7, r.z + r.dz * .7), wall = w && w.built >= 1 && !w.k.ground; if (wall || r.d > r.far || Math.max(Math.abs(r.x), Math.abs(r.z)) > 29) { if (wall) this.hurt(w, 60, r.dx, r.dz); g.fx.debris(V(r.x, .5, r.z), UP, 10, 4, 'stone', 2, 1); g.fx.dustRing(V(r.x, 0, r.z), 1); r.m.removeFromParent(); this.rolls.splice(i, 1); } }
  }
  // 主角旁邊能踢、能推的東西
  touch(h) { const f = h.fwd; return this.grid.near(h.pos.x + f.x * .8, h.pos.z + f.z * .8, 2, o => (o.ch === '炎' || o.ch === '磊') && o.built >= 1); }
  slowAt(x, z) { let k = 1; const o = this.grid.at(x, z); if (o && o.built >= 1 && o.name === '尖') k = .5; for (const q of this.oils) if (Math.abs(q.x - x) < 1.5 && Math.abs(q.z - z) < 1.5) k = Math.min(k, .7); return k; }
  tick(dt) {
    this._fire(dt); this._blob(dt); this._roll(dt); for (const p of [...this.pits]) this._pit(p); const h = this.g.hero.h;
    for (let i = this.fruits.length; i--;) { const f = this.fruits[i]; f.t += dt; f.m.position.y = .22 + Math.abs(Math.sin(f.t * 3)) * .12; if (f.t > .8 && this.g.hero.hp < TUNE.hero.hp && Math.hypot(h.pos.x - f.m.position.x, h.pos.z - f.m.position.z) < .9) { f.m.removeFromParent(); this.fruits.splice(i, 1); this.g.hero.heal(15); } }
  }
}
const _pen = { x: 0, z: 0, p: 0 };
