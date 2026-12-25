// 火油罐和爆炸：丟出去的、被打倒的油罐兵掉的、地上撿的、掛在腰上的，全部畫在同一個 InstancedMesh。所有爆炸都走 blow()。
import { THREE, Instances, clamp } from '../core/engine.js';
import { T } from './tune.js';

const J = T.jar, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v3(0, 1, 0), MAX = 40, REAR = [-.25, -1, -1.75], SIDE = [.1, Math.PI - .1, .8];          // 腰上三罐的角度：0 是右邊，負的往後

export class Jars {
  constructor(S) { this.S = S; this.fly = []; this.live = []; this.items = []; }
  async load() {
    const { chars, engine: E } = this.S, g = await chars._gear('gear/item_oiljar.glb'), stage = E.stage; let geo = null, mat = null; if (g) { E.art.applyCharacter?.(g, { outline: false }); g.traverse(o => { if (o.isMesh && !geo) { geo = o.geometry; mat = o.material; } }); }
    const inst = (a, b, n, o = {}) => { const m = new Instances(a, b, n, { dynamic: true, receive: false, ...o }); m.castShadow = false; m.frustumCulled = false; stage.add(m); return m; }, basic = (c, a) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: a, depthWrite: false, toneMapped: false });
    this.mesh = inst(geo || new THREE.SphereGeometry(.09, 8, 6), mat || E.mat('metal', { color: '#6a3a20' }), MAX, { color: true });
    // 包子：白白胖胖的小圓頂
    const p = []; for (const [r, y] of [[0, 0], [.17, .01], [.2, .07], [.17, .14], [.09, .2], [.03, .21], [0, .225]]) p.push(new THREE.Vector2(r, y)); this.bun = inst(new THREE.LatheGeometry(p, 10), E.mat('cloth', { color: '#f6ead2' }), 6);
    // 拋物線的點和落點圈
    this.dots = inst(new THREE.OctahedronGeometry(.075, 0), basic(0xffb45a, .95), 16); this.dots.renderOrder = 6; this.ring = new THREE.Mesh(new THREE.RingGeometry(J.r - .14, J.r, 48).rotateX(-Math.PI / 2), basic(0xff9a3a, .8)); this.ring.renderOrder = 3; this.ring.visible = false; stage.add(this.ring); for (const m of [this.dots, this.ring]) m.userData.artSkip = true;
  }
  reset() { this.fly.length = this.live.length = this.items.length = 0; this.num = 0; this.booms = []; }
  // 落點：不落在糧倉裡、不超出營地（門口可以丟出去一點）
  clampLand(P, x, z) {
    const c = T.camp, gx = Math.abs(z) < 1.8 ? 23 : c.w / 2 - .9, gz = Math.abs(x) < 1.8 ? 17 : c.d / 2 - .9; x = clamp(x, -gx, gx); z = clamp(z, -gz, gz); const w = c.granary.w / 2 + .25, d = c.granary.d / 2 + .25;
    if (Math.abs(x) < w && Math.abs(z) < d) { const e = [[w - x, 1, 0], [w + x, -1, 0], [d - z, 0, 1], [d + z, 0, -1]].map(q => ({ q, k: Math.hypot((q[1] ? q[1] * w : x) - P.x, (q[2] ? q[2] * d : z) - P.z) })).sort((a, b) => a.k - b.k)[0].q; if (e[1]) x = e[1] * w; else z = e[2] * d; } return v3(x, 0, z);
  }
  at(a, b, k, out = v3()) { const d = Math.hypot(b.x - a.x, b.z - a.z), h = 1.1 + d * .16; return out.set(a.x + (b.x - a.x) * k, a.y * (1 - k) + .12 * k + 4 * h * k * (1 - k) * .75, a.z + (b.z - a.z) * k); }
  throw(from, to) { this.fly.push({ a: from, b: to, t: 0, p: from.clone(), s: Math.random() * 6 }); this.S.sfx.play('fly', { pos: from, vol: .5 }); }
  // 油罐兵被打倒：罐子掉地上，0.5 秒後爆
  drop(x, z) { this.live.push({ x, z, t: T.foes.bomber.fuse, b: 0 }); this.S.sfx.play('ding', { pos: { x, y: 0, z }, pitch: 6, vol: .7 }); window.__t.log('jarDrop', { x: +x.toFixed(1), z: +z.toFixed(1) }); }
  loot(kind, x, z) { this.items.push({ kind, x, z, t: 0 }); window.__t.log('loot', { kind }); }
  tick(dt) {
    if (!dt) return; const { hero, foes, physics, sfx, fx } = this.S, h = hero.pos;
    for (const q of this.fly.slice()) {
      q.t += dt; const k = q.t / J.sec; this.at(q.a, q.b, Math.min(1, k), q.p); fx.p?.(fx.K.flame, q.p.x, q.p.y + .2, q.p.z, 0, .4, 0, .5, .4); let hit = false;
      if (Math.hypot(q.p.x - h.x, q.p.z - h.z) > 4.2) for (const s of physics.shots.live) if (/^(f?bolt|farrow)$/.test(s.kind) && seg(s.prev, s.pos, q.p) < .62) { hit = true; physics.shots.free(s); break; }          // 空中被自己的箭射爆：範圍變大。離自己 4 公尺外才算，邊射邊丟不會炸到自己
      if (hit || k >= 1) { this.fly.splice(this.fly.indexOf(q), 1); const big = hero.cards[9], [more, wide] = T.cards.bigPool; this.blow({ x: q.p.x, z: q.p.z, y: Math.max(.5, q.p.y), r: hit ? J.airR : J.r, dmg: J.dmg, hero: T.oil.hero, pool: J.pool + (big ? more : 0), poolR: J.r * (big ? wide : 1), air: hit, by: 'jar', own: true }); }
    }
    for (const q of this.live.slice()) { q.t -= dt; if ((q.b -= dt) <= 0) { q.b = .1; q.on = !q.on; } if (q.t <= 0) { this.live.splice(this.live.indexOf(q), 1); this.blow({ x: q.x, z: q.z, r: T.foes.bomber.r, dmg: T.foes.bomber.foes, hero: T.foes.bomber.dmg, by: 'jar' }); } }
    for (const q of this.items.slice()) { q.t += dt; const d = Math.hypot(q.x - h.x, q.z - h.z); if (q.t > .3 && d < 1.5 && !hero.dead) { if (q.kind === 'jar' && hero.jars >= J.max) continue; this.items.splice(this.items.indexOf(q), 1); sfx.play('pickup', { vol: .9 }); if (q.kind === 'jar') { hero.addJar(); fx.word('+1', v3(q.x, 1.6, q.z), { size: .5, color: 'gold', minPx: 28 }); } else { hero.heal(T.loot.bun); this.S.hud.hurt(); sfx.play('heal', { vol: .6 }); } } else if (q.t > 25) this.items.splice(this.items.indexOf(q), 1); }
  }
  /** 所有的爆炸。granary＝扣糧倉多少（只有油罐兵自己點爆才大於 0） */
  blow({ x, z, y = .6, r, dmg, hero: hd, pool = 0, poolR = r, granary = 0, by = 'jar', src = 'jar', air = false, chain = false, own = false }) {
    const { engine: E, fx, sfx, rig, foes, hero, input, camp, stat } = this.S, p = v3(x, y, z), big = this.S.flash('boom'), k0 = stat.kills, d = Math.hypot(hero.pos.x - x, hero.pos.z - z), t = E.time.real.t; this.num++;
    this.booms = this.booms.filter(q => t - q < .35); const many = this.booms.length; this.booms.push(t); fx.explode(p, { r: r * .66, wood: .4, edge: big && d < 9, life: 8 }); for (let i = 0; i < 9; i++) { const a = i * .698 + Math.random() * .4, v = 2.6 * r * (.6 + Math.random() * .5); fx.p?.(fx.K.fball, x + Math.cos(a) * r * .3, .5, z + Math.sin(a) * r * .3, Math.cos(a) * v, .8, Math.sin(a) * v, .42 * r, .8, Math.random() * .05); } sfx.play('jar', { pos: p, vol: .8 }); if (many < 3) sfx.play('explosion', { pos: p }); E.art.pulse?.(x, z, 7.5, big ? 2.4 : 1, .28); if (big && many < 2) fx.light?.(p, 5, .5, [3, 1.4, .5]);
    if (!chain) E.time.stopAll(.08); rig.shakePx(d < 8 ? 10 : 5, .25); if (d < 8) input.vibrate(40); window.__t.log('boom', { x: +x.toFixed(1), z: +z.toFixed(1), by, granary }); if (pool) camp.pool(x, z, poolR, pool, src, own);
    if (granary) camp.hurtGranary(granary); const n = foes.blast(x, z, r, dmg, { src, push: J.push, quiet: d < 15 && rig.sees(p) && this.S.big('轟', p) }); if (hd && d < r) hero.hurt(hd, { x: hero.pos.x - x, z: hero.pos.z - z }, by === 'bomber' ? 'bomber' : 'oil', 6);
    for (const q of camp.oils) if (q.alive && Math.hypot(q.x - x, q.z - z) < r + .4) this.S.after(.12, () => camp.boom(q, true)); for (const q of camp.boxes) if (q.alive && Math.hypot(q.x - x, q.z - z) < r) camp.smash(q, { x: q.x - x, z: q.z - z }); for (const q of this.live) if (Math.hypot(q.x - x, q.z - z) < r) q.t = Math.min(q.t, .14); if (stat.kills - k0 >= 5) this.S.director.cheer(); return n;
  }
  frame(dt) {
    const m = this.mesh, h = this.S.hero, t = this.S.engine.time.real.t; let n = 0, b = 0; const put = (x, y, z, s, rx = 0, ry = 0, hot = 0) => { if (n >= MAX) return; _q.setFromEuler(_e.set(rx, ry, 0, 'YXZ')); m.setMatrixAt(n, _m.compose(_p.set(x, y, z), _q, _s.setScalar(s))); m.setColorAt(n++, _c.setRGB(1.25 + hot * 3, 1.1 + hot, 1)); };
    for (const q of this.fly) put(q.p.x, q.p.y, q.p.z, 2.1, q.t * 14, q.s); for (const q of this.live) put(q.x, .24, q.z, 2.4, 0, q.x, q.on ? 1 : 0);
    for (const q of this.items) { const y = Math.max(0, .5 - q.t) * 1.6 + .3 + Math.sin(t * 3 + q.x) * .06; if (q.kind === 'jar') put(q.x, y + .1, q.z, 2.4, 0, t * 1.6); else if (b < 6) this.bun.setMatrixAt(b++, _m.compose(_p.set(q.x, y, q.z), _q.setFromAxisAngle(UP, t), _s.setScalar(1.5))); }
    if (h.jarUp) { h.c.boneWorld('handR', _h); put(_h.x, _h.y + .1, _h.z, 2.1, 0, h.c.yaw); }          // 還沒脫手：拿在手上
    if (h.c && !h.dead && h.armed) { h.c.boneWorld('thighL', _a); h.c.boneWorld('thighR', _h); const Y = Math.atan2(_h.z - _a.z, _a.x - _h.x), c = Math.cos(Y), s = Math.sin(Y), on = h.caped; h.c.boneWorld('hips', _h); for (let i = 0; i < h.jars; i++) { const a = (on ? SIDE : REAR)[i], lx = Math.cos(a) * (on ? -.27 : -.24), lz = Math.sin(a) * .2; put(_h.x + lx * c + lz * s, _h.y - .04, _h.z - lx * s + lz * c, 1.05, 0, Y + a); } }          // 剩幾罐，腰上就掛幾罐，跟著骨盆轉。平常掛後腰；穿披風就掛兩側，不會戳穿披風
    m.count = n; m.visible = n > 0; m._dirty = false; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } this.bun.count = b; this.bun.visible = b > 0; this.bun._dirty = false; this.bun.instanceMatrix.needsUpdate = true;
    const A = h.jarAim, D = this.dots; this.ring.visible = D.visible = !!A; if (A) { _a.set(h.c.root.position.x, 1.6, h.c.root.position.z); for (let i = 0; i < 16; i++) { this.at(_a, A, (i + 1) / 17, _p); D.setMatrixAt(i, _m.compose(_p, _q.identity(), _s.setScalar(1 + .25 * Math.sin(t * 12 - i)))); } D.count = 16; D._dirty = false; D.instanceMatrix.needsUpdate = true; this.ring.position.set(A.x, .06, A.z); this.ring.scale.setScalar(1 + Math.sin(t * 8) * .02); }
  }
}
// 水平面上，點到線段的距離（高度不管，俯角看起來打得到就算）
const seg = (a, b, p) => { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1e-6, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l); return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z); };
const _p = v3(), _s = v3(), _h = v3(), _a = v3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _c = new THREE.Color();
