// 手上的東西：主角短劍、敵兵的刀／盾／弓／小旗（全部用同一批合批，掛在骨頭上）、主角的布料披風。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Instances } from '../core/engine.js';
import { BONES } from '../core/char.js';

const tint = (g, c) => { g = g.index ? g.toNonIndexed() : g; const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const join = l => { const g = mergeGeometries(l); g.computeVertexNormals(); return g; };
// 有稜的刀身：len 長、w 寬、t 厚、tip 尖端長度、curve 往後彎多少、one＝單刃
function blade({ y = .1, len = .7, w = .06, t = .014, tip = .14, curve = 0, one = false, waist = 0 }) {
  const N = 7, P = [], I = []; for (let i = 0; i <= N; i++) { const k = i / N, yy = y + (len - tip) * k, ww = w / 2 * (1 - waist * Math.sin(k * Math.PI)), z = curve * k * k; P.push(0, yy, z + ww, t / 2, yy, z + (one ? -ww * .5 : 0), 0, yy, z - ww, -t / 2, yy, z + (one ? -ww * .5 : 0)); }
  P.push(0, y + len, curve * 1.15 + (one ? -w * .28 : 0)); const q = (N + 1) * 4; for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + (j + 1) % 4, c = a + 4, d = b + 4; I.push(a, b, d, a, d, c); } for (let j = 0; j < 4; j++) I.push(N * 4 + j, N * 4 + (j + 1) % 4, q);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); const o = g.toNonIndexed(); o.computeVertexNormals(); return o;
}
const cyl = (r0, r1, h, y, n = 8) => new THREE.CylinderGeometry(r1, r0, h, n, 1).translate(0, y, 0);

// 大秦短劍：比真的長一點點，遠遠看才有份量
export function makeGladius() {
  const g = new THREE.Group(), add = (geo, name, c) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true })); m.material.name = name; m.name = 'gladius_' + name; m.castShadow = true; g.add(m); };
  add(join([tint(blade({ y: .115, len: .80, w: .075, t: .018, tip: .17, waist: .16 }), '#d9dee6'), tint(new THREE.BoxGeometry(.03, .022, .13).translate(0, .105, 0), '#c39a45'), tint(new THREE.SphereGeometry(.03, 10, 8).translate(0, -.115, 0), '#c39a45')]), 'metal');
  add(join([tint(cyl(.017, .019, .17, .01), '#5b3423'), tint(new THREE.TorusGeometry(.019, .005, 5, 10).rotateX(Math.PI / 2).translate(0, .05, 0), '#3a2014'), tint(new THREE.TorusGeometry(.019, .005, 5, 10).rotateX(Math.PI / 2).translate(0, -.03, 0), '#3a2014')]), 'leather');
  return g;
}
const DAO = () => join([tint(blade({ y: .1, len: .74, w: .055, t: .013, tip: .09, curve: -.02, one: true }), '#b9bec7'), tint(new THREE.BoxGeometry(.03, .02, .075).translate(0, .1, 0), '#6d4b26'), tint(cyl(.015, .016, .19, 0, 6), '#4a2c1c'), tint(new THREE.TorusGeometry(.032, .008, 5, 12).rotateY(Math.PI / 2).translate(0, -.125, 0), '#a7833f')]);
const BOW = () => { const pts = []; for (let i = 0; i <= 12; i++) { const k = i / 6 - 1; pts.push(new THREE.Vector3(0, k * .62, .02 - .24 * (1 - Math.cos(k * 1.25)) * -1 * -1 + (Math.abs(k) > .85 ? .05 * (Math.abs(k) - .85) / .15 : 0))); } const a = pts[0], b = pts[12]; const s = new THREE.CylinderGeometry(.003, .003, a.distanceTo(b), 3).translate(0, 0, a.z); return join([tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, .014, 5), '#6a3f22'), tint(cyl(.02, .02, .14, 0, 6).translate(0, 0, .02), '#2c1a12'), tint(s, '#d8ccb0')]); };
const FLAG = () => { const f = new THREE.PlaneGeometry(.62, .46, 5, 3).translate(.32, 1.22, 0), p = f.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * .05 * p.getX(i) * 1.6); const b = f.clone(); const I = b.index.array; for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; return join([tint(cyl(.014, .012, 1.7, .62, 6), '#4a2c1c'), tint(f, '#f0b02c'), tint(b, '#d89a20'), tint(new THREE.ConeGeometry(.03, .1, 6).translate(0, 1.52, 0), '#c9cdd4')]).rotateY(Math.PI * .5); };

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _s = new THREE.Vector3(), _o = new THREE.Matrix4(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
// 敵兵裝備：一種東西一次畫完。foe.items = {dao, shield, bow, flag}
export class Arms {
  constructor(engine, W, max = 14) {
    this.engine = engine;
    const mk = (geo, kind, o = {}) => { const m = new Instances(geo, engine.mat(kind, { vertexColors: true, ...o }), max, { shadow: false, dynamic: true }); m.frustumCulled = false; engine.stage.add(m); return m; };
    const off = (rx, ry, rz, x, y, z, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
    this.kinds = { dao: { bone: 'weaponR', off: new THREE.Matrix4(), l: [mk(DAO(), 'metal', { rim: true })] }, bow: { bone: 'weaponL', off: off(0, 0, 0, 0, 0, 0), l: [mk(BOW(), 'wood')] }, flag: { bone: 'back', off: off(-.12, 0, 0, 0, -.1, -.04), l: [mk(FLAG(), 'cloth')] }, shield: { bone: 'lowerArmL', off: SHIELD.clone(), l: [] } };
    for (const { geometry, material } of W.geos('dun')) { const m = new Instances(geometry.clone(), material, max, { shadow: true, dynamic: true }); m.frustumCulled = false; engine.stage.add(m); this.kinds.shield.l.push(m); }
    for (const k in this.kinds) this.kinds[k].i = BONES.indexOf(this.kinds[k].bone); engine.onFrame(() => this.sync(), 2);
  }
  attach(foes) { this.foes = foes; }
  // 盾兵隊長的大盾：好的、裂的、碎成兩半的。一次只有一個隊長，所以各做一份就好
  async plates(chars, urls) {
    const E = this.engine, L = await Promise.all(urls.map(u => chars._gear(u))); this.pl = L.map(o => { const g = new THREE.Group(); g.add(o); E.art.applyCharacter?.(g, { outline: false }); g.matrixAutoUpdate = false; g.visible = false; g.traverse(m => { if (m.isMesh) { m.frustumCulled = false; m.castShadow = true; } }); return g; }); E.stage.add(this.pl[0], this.pl[1]);
    this.halves = []; this.pl[2].updateMatrixWorld(true); this.pl[2].traverse(m => { if (m.isMesh) this.halves.push(m); }); this.plOff = new THREE.Matrix4().makeRotationZ(-Math.PI / 2); this.plI = BONES.indexOf('lowerArmL');
  }
  split(f, dir) { const g = f.g, L = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / L, dz = dir.z / L, q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); this.plateAt(f, _o); _o.decompose(p, q, s); this.halves.forEach((h, i) => { const k = i ? 1 : -1, m = h.clone(); m.scale.setScalar(s.x); g.props.fling(m, p, { x: dx * 3 + dz * 3.6 * k, y: 4.6 + i, z: dz * 3 - dx * 3.6 * k }, { x: 7 * k, y: 4, z: 9 }, { q, life: 2.6 }); }); }
  plateAt(f, out) { const c = f.c, r = c.root; _r.compose(r.position, r.quaternion, _s.setScalar(c.scale)); return out.multiplyMatrices(_r, c.wm[this.plI]).multiply(SHIELD).multiply(this.plOff); }
  sync() {
    if (!this.foes) return; if (this.pl) { let e = null; for (const f of this.foes) if (f.plate && f.c.visible && !f.c.hidden && f.c.wm) e = f; for (let i = 0; i < 2; i++) { const m = this.pl[i], on = !!e && (i === 0 ? e.plate === 2 : e.plate === 1); m.visible = on; if (on) { this.plateAt(e, m.matrix); m.matrixWorldNeedsUpdate = true; } } }
    for (const k in this.kinds) { const K = this.kinds[k]; let n = 0; for (const f of this.foes) { const c = f.c; if (!f.items[k] || !c.visible || c.hidden || !c.wm || n >= K.l[0].max) continue; const r = c.root; _r.compose(r.position, r.quaternion, _s.setScalar(c.scale)); _m.multiplyMatrices(_r, c.wm[K.i]).multiply(K.off); for (const m of K.l) m.setMatrixAt(n, _m); n++; } for (const m of K.l) { m.count = n; m.visible = n > 0; m._dirty = false; m.instanceMatrix.needsUpdate = true; } }
  }
}
export const SHIELD = new THREE.Matrix4();

// 披風：9×7 個點的布。甩動全靠主角自己的動作帶出來，停格時布也停
export class Cape {
  constructor(engine, char, { color = '#9c2f25', len = 1.02 } = {}) {
    Object.assign(this, { engine, c: char, X: 7, Y: 9, len }); const n = this.n = this.X * this.Y; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); const uv = [], I = [];
    for (let j = 0; j < this.Y; j++) for (let i = 0; i < this.X; i++) uv.push(i / (this.X - 1), 1 - j / (this.Y - 1)); for (let j = 0; j < this.Y - 1; j++) for (let i = 0; i < this.X - 1; i++) { const a = j * this.X + i, b = a + 1, c = a + this.X, d = c + 1; I.push(a, c, b, b, c, d); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(I);
    const m = this.mesh = new THREE.Mesh(g, engine.mat('cloth', { color, side: THREE.DoubleSide, rim: true })); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; engine.stage.add(m); this.first = true; this.acc = 0; this.w = (i, j) => (i / (this.X - 1) * 2 - 1); engine.onFrame(dt => this.frame(dt), 1);
    this.L = new THREE.Vector3(); this.R = new THREE.Vector3(); this.N = new THREE.Vector3(); this.H = new THREE.Vector3(); this.C = new THREE.Vector3(); this.k1 = new THREE.Vector3(); this.k2 = new THREE.Vector3(); this.up = new THREE.Vector3(); this.sd = new THREE.Vector3(); this.bk = new THREE.Vector3(); this.a = new Float32Array(this.X * 3); this.pa = new Float32Array(this.X * 3); this.t = 0;
  }
  anchors() {
    const c = this.c; c.boneWorld('upperArmL', this.L); c.boneWorld('upperArmR', this.R); c.boneWorld('neck', this.N); c.boneWorld('hips', this.H); c.boneWorld('chest', this.C); c.boneWorld('thighL', this.k1); c.boneWorld('thighR', this.k2);
    const mx = (this.L.x + this.R.x) / 2, my = (this.L.y + this.R.y) / 2, mz = (this.L.z + this.R.z) / 2; this.up.set(mx - this.H.x, my - this.H.y, mz - this.H.z).normalize(); this.sd.subVectors(this.L, this.R); const w = this.sd.length() / 2; this.sd.normalize(); this.bk.crossVectors(this.sd, this.up).normalize().negate();
    for (let i = 0; i < this.X; i++) { const u = i / (this.X - 1) * 2 - 1, k = u * w * 1.02, h = .055 * (1 - u * u) + .035, b = .10 - .055 * u * u; this.a[i * 3] = mx + this.sd.x * k + this.up.x * h + this.bk.x * b; this.a[i * 3 + 1] = my + this.sd.y * k + this.up.y * h + this.bk.y * b; this.a[i * 3 + 2] = mz + this.sd.z * k + this.up.z * h + this.bk.z * b; }
  }
  reset() { this.first = true; }
  frame(real) {
    this.mesh.visible = this.c.visible !== false && !this.c.hidden; const { X, Y, p, q, a, pa } = this; this.anchors();
    if (this.first || Math.hypot(a[0] - pa[0], a[2] - pa[2]) > 2.2) { this.first = false; for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const o = (j * X + i) * 3, d = j / (Y - 1) * this.len; p[o] = q[o] = a[i * 3] + this.bk.x * d * .15; p[o + 1] = q[o + 1] = a[i * 3 + 1] - d; p[o + 2] = q[o + 2] = a[i * 3 + 2] + this.bk.z * d * .15; } pa.set(a); }
    const dt = Math.min(.05, real * (this.c.clock.isFrozen ? .3 : this.c.clock.rate)); this.acc += dt; let n = Math.min(3, Math.floor(this.acc * 60 + .001)); this.acc -= n / 60; if (this.acc > .02) this.acc = 0; const h = 1 / 60;
    for (let s = 1; s <= n; s++) {
      this.t += h; const wx = Math.sin(this.t * 1.7) * .9 + 1.1, wz = Math.cos(this.t * 1.1) * .7 - .3; const k = s / n; for (let i = 0; i < X * 3; i++) { q[i] = p[i]; p[i] = pa[i] + (a[i] - pa[i]) * k; }
      for (let j = 1; j < Y; j++) for (let i = 0; i < X; i++) { const o = (j * X + i) * 3, f = .93, fl = Math.sin(this.t * 6 + i * .9 + j * .7) * .8 * j / Y; const vx = (p[o] - q[o]) * f, vy = (p[o + 1] - q[o + 1]) * f, vz = (p[o + 2] - q[o + 2]) * f; q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; p[o] += vx + (wx + this.bk.x * (.8 + fl)) * h * h; p[o + 1] += vy - 24 * h * h; p[o + 2] += vz + (wz + this.bk.z * (.8 + fl)) * h * h; }
      const dy = this.len / (Y - 1), wd = Math.hypot(a[0] - a[3], a[1] - a[4], a[2] - a[5]);
      for (let it = 0; it < 4; it++) { for (let j = 1; j < Y; j++) for (let i = 0; i < X; i++) { this._len((j * X + i) * 3, ((j - 1) * X + i) * 3, dy, j === 1); if (i) this._len((j * X + i) * 3, (j * X + i - 1) * 3, wd * (1 + j * .055), false); } this._ball(this.C, .19, .05); this._ball(this.C, .19, -.12); this._ball(this.H, .22, .05); this._ball(this.H, .21, -.08); this._ball(this.k1, .15, -.12); this._ball(this.k2, .15, -.12); }
      for (let j = 1; j < Y; j++) for (let i = 0; i < X; i++) { const o = (j * X + i) * 3, top = a[i * 3 + 1] + .04 - j * .035, bk = this.bk, fr = (p[o] - a[i * 3]) * bk.x + (p[o + 1] - a[i * 3 + 1]) * bk.y + (p[o + 2] - a[i * 3 + 2]) * bk.z; if (fr < -.02) { const u = (-.02 - fr) * .6; p[o] += bk.x * u; p[o + 1] += bk.y * u; p[o + 2] += bk.z * u; q[o] += bk.x * u * .8; q[o + 1] += bk.y * u * .8; q[o + 2] += bk.z * u * .8; } if (p[o + 1] > top) { p[o + 1] = top; q[o + 1] = Math.max(q[o + 1], top); p[o] += this.bk.x * .012; p[o + 2] += this.bk.z * .012; } if (p[o + 1] < .04) p[o + 1] = .04; }
    } if (n) pa.set(a); else for (let i = 0; i < X * 3; i++) p[i] = a[i];
    this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals();
  }
  _len(o, r, L, pin) { const p = this.p, dx = p[o] - p[r], dy = p[o + 1] - p[r + 1], dz = p[o + 2] - p[r + 2], d = Math.hypot(dx, dy, dz) || 1e-5; if (d < L * .82 || d > L) { const t = d > L ? L : L * .82, k = (d - t) / d * (pin ? 1 : .5); p[o] -= dx * k; p[o + 1] -= dy * k; p[o + 2] -= dz * k; if (!pin) { p[r] += dx * k; p[r + 1] += dy * k; p[r + 2] += dz * k; } } }
  _ball(c, r, up) { const p = this.p, cx = c.x + this.up.x * up, cy = c.y + this.up.y * up, cz = c.z + this.up.z * up; for (let o = this.X * 3; o < this.n * 3; o += 3) { const dx = p[o] - cx, dy = p[o + 1] - cy, dz = p[o + 2] - cz, d = Math.hypot(dx, dy, dz); if (d < r) { const k = d > 1e-4 ? (r - d) / d : 0; p[o] += dx * k + this.bk.x * (r - d) * .5; p[o + 1] += dy * k; p[o + 2] += dz * k + this.bk.z * (r - d) * .5; } } }
}
