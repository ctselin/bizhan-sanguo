// 手上的東西：主角短劍、敵兵的刀／盾／弓／小旗（全部用同一批合批，掛在骨頭上）、主角的披風。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Instances } from '../core/engine.js';
import { BONES } from '../core/char.js';
import { sameRig } from './slim.js';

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

// 披風：裝備檔裡的披風本來只跟著身體骨頭走。這裡在它背後算一塊 9×7 個點的布，每個點當成一根骨頭，肩膀以下的布面改掛在這些點上，
// 所以破邊、外框、影子都一起飄。甩動全靠主角自己的動作帶出來。沒穿披風就什麼都不算。
// 時間：看主角自己的時鐘走了多少（含畫面內插，跟身體的姿勢同一個時間點），那一格就算剛好那麼多，最多 1/50 秒一小步。手機每秒 60、90、144 格或慢動作都不會有「只有領口在動」的格子；停格、暫停時時鐘不走，一步都不算，整片布跟著肩膀平移。
// 長度：直的每一段最多長一成（LONG）；橫的故意放寬，跳起來下襬才張得開，但每一段最多三成五（OPEN）。兩個都在送出骨頭矩陣之前最後檢查。領口那一排只會往後頂起來，最多 NECK 公尺，相鄰兩點拉長不超過 WIDE 倍。
const X = 7, Y = 9, TOP = 1.36, LONG = 1.1, OPEN = 1.35, ARM = .12, SOFT = .16, NECK = .45, WIDE = 1.3, MID = X >> 1, WOVE = new WeakMap(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const flows = g => { const a = g.attributes._sway; if (!a) return false; for (let i = 0; i < a.count; i++) if (a.getX(i) > .5) return true; return false; };
// 第 (i,j) 點的方向：橫的看左右鄰居、直的看上下鄰居
function facing(p, i, j, m) {
  const at = (v, i, j) => v.fromArray(p, (j * X + i) * 3); at(_a, Math.min(X - 1, i + 1), j).sub(at(_c, Math.max(0, i - 1), j)); at(_b, i, Math.max(0, j - 1)).sub(at(_c, i, Math.min(Y - 1, j + 1))).normalize(); _c.crossVectors(_a, _b); if (_c.lengthSq() < 1e-10) _c.set(0, 0, 1); _c.normalize(); _a.crossVectors(_b, _c);
  const o = (j * X + i) * 3; return m.makeBasis(_a, _b, _c).setPosition(p[o], p[o + 1], p[o + 2]);
}
// 量這件披風：寬度、長度、弧度 → 布的格子；再算每個頂點掛哪四個點、最上面一排怎麼跟著肩背走。量不出來（沒有長度、沒有寬度、肩膀那排找不到骨頭）回傳 null
function weave(o) { const g = o.geometry; if (!WOVE.has(g)) { const w = measure(o); WOVE.set(g, w); if (w) WOVE.set(w.geo, w); } return WOVE.get(g); }
const fine = a => a.every(Number.isFinite);
function measure(o) {
  const g = o.geometry, n = g.attributes.position.count, P = [], J = g.attributes.skinIndex, W = g.attributes.skinWeight, nb = o.skeleton.bones.length; if (!J || !W) return null; for (let i = 0; i < n; i++) P.push(new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.bindMatrix));
  const cloth = P.map(v => v.y < TOP && v.z < -.05), back = P.filter(v => v.z < -.05 && v.y < TOP + .1), lo = Math.min(...P.map(v => v.y)), H = TOP - lo, dy = H / (Y - 1), row = j => TOP - j * dy; if (!(H > .2)) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0; for (let j = 0; j < Y; j++) { const w = Math.max(0, ...back.filter(v => Math.abs(v.y - row(j)) < dy).map(v => Math.abs(v.x))); if (!w) continue; m++; sx += j; sy += w; sxx += j * j; sxy += j * w; } if (m < 2 || !(sy / m > .05)) return null; const slope = (m * sxy - sx * sy) / (m * sxx - sx * sx || 1), wide = j => Math.max(.12, (sy - slope * sx) / m + slope * j);      // 左右多寬：一條直線，不管破邊
  const rest = new Float32Array(X * Y * 3), top = [], soft = (x, y, s, fn) => { let t = 1e-9; P.forEach((v, i) => { if (v.z >= -.05) return; const k = Math.exp(-((v.x - x) ** 2 + (v.y - y) ** 2) / (s * s)); if (k > 1e-6) { t += k; fn(k, i); } }); return t; };
  for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const x = (i / (X - 1) * 2 - 1) * wide(j), y = row(j); let z = 0; const t = soft(x, y, .09, (k, q) => z += P[q].z * k); if (t < 1e-6) return null; rest.set([x, y, z / t], (j * X + i) * 3); }
  for (let i = 0; i < X; i++) { const w = new Map(); soft(rest[i * 3], TOP, .08, (k, q) => { for (let c = 0; c < 4; c++) { const b = J.getComponent(q, c), v = W.getComponent(q, c) * k; if (v) w.set(b, (w.get(b) || 0) + v); } }); const l = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), t = l.reduce((a, b) => a + b[1], 0); if (!(t > 1e-6)) return null; top.push(l.map(([b, v]) => [b, v / t])); }
  const ji = new Uint16Array(n * 4), jw = new Float32Array(n * 4); for (let i = 0; i < n; i++) {
    if (!cloth[i]) { for (let c = 0; c < 4; c++) { ji[i * 4 + c] = J.getComponent(i, c); jw[i * 4 + c] = W.getComponent(i, c); } continue; }
    const v = Math.min(Y - 1.001, (TOP - P[i].y) / dy), j = Math.floor(v), fv = v - j, u = Math.min(X - 1.001, Math.max(0, (P[i].x / wide(v) + 1) / 2 * (X - 1))), k = Math.floor(u), fu = u - k; [[k, j, (1 - fu) * (1 - fv)], [k + 1, j, fu * (1 - fv)], [k, j + 1, (1 - fu) * fv], [k + 1, j + 1, fu * fv]].forEach(([a, b, w], c) => { ji[i * 4 + c] = nb + b * X + a; jw[i * 4 + c] = w; });
  }
  const d = new THREE.BufferGeometry(); for (const k in g.attributes) d.setAttribute(k, g.attributes[k]); d.setAttribute('skinIndex', new THREE.BufferAttribute(ji, 4)); d.setAttribute('skinWeight', new THREE.BufferAttribute(jw, 4)); d.setIndex(g.index);
  const inv = [], side = new Float32Array(X * Y), down = new Float32Array(X * Y), D = (a, b) => Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]); for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const q = j * X + i; inv.push(facing(rest, i, j, new THREE.Matrix4()).invert()); if (i) side[q] = D(q, q - 1); if (j) down[q] = D(q, q - X); }
  if (!fine(rest) || !fine(jw) || !top.flat().every(([b, v]) => b < nb && Number.isFinite(v)) || !inv.every(m => fine(m.elements))) return null; return { geo: d, rest, top, inv, side, down, used: [...new Set(top.flat().map(e => e[0]))] };
}
// 兩塊布能不能共用同一塊布格：量出來的格子一樣，骨頭的順序、位置也一樣
const twin = (o, a) => { const v = weave(o), w = weave(a); return !!v && !!w && sameRig(o, a) && (v === w || v.rest.every((x, i) => Math.abs(x - w.rest[i]) < 1e-3) && v.top.every((l, i) => l.every(([b, x]) => Math.abs(x - (w.top[i].find(e => e[0] === b)?.[1] || 0)) < .02))); };
export class Cape {
  constructor(engine, char) {
    Object.assign(this, { engine, c: char, on: false, first: true, h: 1 / 60, now: 0, t: 0, wide: 0, turn: 0, M: [], hung: [], own: null, segs: ['L', 'R'].flatMap(s => [['upperArm' + s, 'lowerArm' + s, .4, 1], ['lowerArm' + s, 'hand' + s, 0, .7]].map(([a, b, t0, t1]) => ({ a, b, t0, t1 }))) }); const n = this.n = X * Y; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.a = new Float32Array(X * 3); this.pa = new Float32Array(X * 3); this.up0 = new Float32Array(X); this.U = new Float32Array(X); this.bones = Array.from({ length: n }, () => new THREE.Bone()); for (const k of ['H', 'C', 'k1', 'k2', 'up', 'sd', 'bk', 'uu', 'ps', 'v', 'jo']) this[k] = new THREE.Vector3();
    char.cloak = this; char.tidy?.(); this._off = engine.onFrame((dt, a) => this.frame(dt, a), 1); char.on('remove', () => this.off());
  }
  /** 不用了：不再每格算，布的骨架也釋放。角色移除時會自己叫 */
  off() { this._off(); this.release(); if (this.c.cloak === this) this.c.cloak = null; }
  /** 換了披風（或脫掉）：把新的那件掛上來。slim.js 每次整理都會叫，同一件不會重做 */
  fit() {
    const e = this.c.equipped.cape; if (e === this.worn) return; this.release(); this.worn = e; const M = (e?.parts || []).filter(o => o.isSkinnedMesh && flows(o.geometry)); if (!M.length) return;
    const a = M.find(o => !o.userData.artOutline) || M[0], w = weave(a); if (!M.every(o => twin(o, a))) return;      // 量不出來、或幾塊布對不起來：留著原本的蒙皮，不飄但不會壞
    const S = this.sk = a.skeleton, sk = this.own = new THREE.Skeleton([...S.bones, ...this.bones], [...S.boneInverses, ...w.inv]); this.w = w; this.hung = M.map(o => ({ o, geo: o.geometry, sk: o.skeleton })); for (const o of M) { o.geometry = weave(o).geo; o.bind(sk, o.bindMatrix.clone()); } this.on = this.first = true;
  }
  /** 布的骨架是這裡自己建的：每一塊（本體、外框）先掛回原本的骨架，再釋放一次。身體的骨架不碰 */
  release() { const L = this.hung, own = this.own; this.hung = []; this.own = null; this.on = false; this.worn = undefined; try { for (const { o, geo, sk } of L) { o.geometry = geo; o.bind(sk, o.bindMatrix.clone()); } } finally { own?.dispose(); } }
  // 停格時身體會沿受力方向左右抖（core/char.js 的 _place）：那不是移動，布不能把它當成速度。抖了多少 → jo
  jolt(al) { const c = this.c, J = this.jo.set(0, 0, 0); if (!(c.jit > .004) || !c.clock.isFrozen || !c._pp) return; const r = c.root.position, x = r.x - c._pp.x - (c.pos.x - c._pp.x) * al, z = r.z - c._pp.z - (c.pos.z - c._pp.z) * al; if (Math.hypot(x, z) < .2) J.set(x, 0, z); }
  anchors(al = 1) {
    this.jolt(al); const J = this.jo;
    const c = this.c, { top, rest } = this.w, a = this.a, B = this.sk.bones, I = this.sk.boneInverses; c.boneWorld('hips', this.H); c.boneWorld('chest', this.C); c.boneWorld('thighL', this.k1); c.boneWorld('thighR', this.k2); for (const v of [this.H, this.C, this.k1, this.k2]) v.sub(J); const M = this.M; for (const b of this.w.used) { B[b].updateWorldMatrix(true, false); (M[b] ||= new THREE.Matrix4()).multiplyMatrices(B[b].matrixWorld, I[b]); }
    for (let i = 0; i < X; i++) { let x = 0, y = 0, z = 0; for (const [b, w] of top[i]) { _a.fromArray(rest, i * 3).applyMatrix4(M[b]); x += _a.x * w; y += _a.y * w; z += _a.z * w; } a[i * 3] = x - J.x; a[i * 3 + 1] = y; a[i * 3 + 2] = z - J.z; }
    const e = (X - 1) * 3; this.sd.set(a[e] - a[0], a[e + 1] - a[1], a[e + 2] - a[2]).normalize(); this.up.set((a[e] + a[0]) / 2 - this.H.x, (a[e + 1] + a[1]) / 2 - this.H.y, (a[e + 2] + a[2]) / 2 - this.H.z); this.up.normalize(); this.bk.crossVectors(this.sd, this.up).normalize().negate(); this.uu.crossVectors(this.bk, this.sd);
    const R = ARM + SOFT, at = (n, v) => { const b = c.bones[n]; b.updateWorldMatrix(true, false); return v.setFromMatrixPosition(b.matrixWorld); }; for (const g of this.segs) {      // 手臂換成「從背後看」的座標：x 左右、y 上下、d 前後
      at(g.a, _a); at(g.b, _b).sub(_a); _a.sub(J); g.x = _a.dot(this.sd); g.y = _a.dot(this.uu); g.d = _a.dot(this.bk); g.ex = _b.dot(this.sd); g.ey = _b.dot(this.uu); g.ed = _b.dot(this.bk); g.ee = g.ex * g.ex + g.ey * g.ey || 1e-6; g.x0 = Math.min(g.ex * g.t0, g.ex * g.t1) - R; g.x1 = Math.max(g.ex * g.t0, g.ex * g.t1) + R; g.y0 = Math.min(g.ey * g.t0, g.ey * g.t1) - R; g.y1 = Math.max(g.ey * g.t0, g.ey * g.t1) + R;
    }
  }
  reset() { this.first = true; }
  frame(real, alpha = 1) {
    if (!this.on || this.c.visible === false) return; const { p, q, a, pa, bk, sd, w, U } = this, mid = MID * 3; this.anchors(alpha);
    if (this.first || Math.hypot(a[mid] - pa[mid], a[mid + 2] - pa[mid + 2]) > 2.2) { this.first = false; this.wide = this.turn = 0; this.up0.fill(0); this.v.set(0, 0, 0); this.ps.copy(sd); for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const o = (j * X + i) * 3, x = w.rest[o] - w.rest[i * 3], y = w.rest[o + 1] - w.rest[i * 3 + 1], z = w.rest[o + 2] - w.rest[i * 3 + 2]; p[o] = q[o] = a[i * 3] + sd.x * x - bk.x * z; p[o + 1] = q[o + 1] = a[i * 3 + 1] + y; p[o + 2] = q[o + 2] = a[i * 3 + 2] + sd.z * x - bk.z * z; } pa.set(a); }
    const ck = this.c.clock, now = ck.t - ck.dt * (1 - alpha), dt = Math.min(.05, now - this.now); this.now = now; if (!(dt > 1e-4)) { for (let o = 0; o < this.n * 3; o++) { const d = a[o % (X * 3)] - pa[o % (X * 3)]; p[o] += d; q[o] += d; } pa.set(a); return this.send(); }
    const n = Math.max(1, Math.ceil(dt * 60 - .25)), h = dt / n, T0 = dt * 60, S = h * 60; { const k = 1 / dt, s = 1 - .65 ** T0; this.v.x += ((a[mid] - pa[mid]) * k - this.v.x) * s; this.v.y += ((a[mid + 1] - pa[mid + 1]) * k - this.v.y) * s; this.v.z += ((a[mid + 2] - pa[mid + 2]) * k - this.v.z) * s; this.turn += (Math.min(16, this.ps.angleTo(sd) * k) - this.turn) * (1 - .6 ** T0); this.ps.copy(sd); this.wide += (Math.min(1, Math.max(0, Math.abs(this.v.y) - .6) / 2.4) - this.wide) * (1 - .75 ** T0); }
    // 跑得越快抖得越兇，波浪從肩膀往下襬跑；跳起來往兩邊張開、落下來兜風往上鼓；轉身揮刀時下襬被甩出去；翻跟斗人倒過來時，布可以在肩膀上面（over）
    const { wide: W, turn: T } = this, go = Math.min(8, Math.hypot(this.v.x, this.v.z)), lift = Math.min(16, Math.max(0, -this.v.y - .6) * 5), over = Math.max(0, 1 - Math.max(0, this.up.y) * 1.6) * 1.4, A = .8 + go * 1.5, F = 6 + go * 1.3;
    for (let s = 1; s <= n; s++) {
      const f = .93 ** S * h / this.h; this.h = h; this.t += h; const wx = Math.sin(this.t * 1.7) * .9 + 1.1, wz = Math.cos(this.t * 1.1) * .7 - .3, k = s / n; const at = i => pa[i] + (a[i] - pa[i]) * k; for (let i = 0; i < X * 3; i++) p[i] = at(i); this._arms(0, X * 3);
      for (let i = 0; i < X; i++) { const o = i * 3, l = (p[o] - at(o)) * bk.x + (p[o + 1] - at(o + 1)) * bk.y + (p[o + 2] - at(o + 2)) * bk.z, u = this.up0[i] += (l - this.up0[i]) * (1 - (l > this.up0[i] ? .3 : .6) ** S); U[i] = Math.min(NECK, u); }      // 領口被手肘頂起來：頂起快、放下慢，都不會一下彈開
      this._neck(U); for (let i = 0; i < X; i++) { const o = i * 3, u = U[i]; p[o] = at(o) + bk.x * u; p[o + 1] = at(o + 1) + bk.y * u; p[o + 2] = at(o + 2) + bk.z * u; }
      for (let j = 1; j < Y; j++) for (let i = 0; i < X; i++) { const o = (j * X + i) * 3, d = j / (Y - 1), u = i / (X - 1) * 2 - 1, b = .8 + Math.sin(this.t * F + i * .9 - j * .8) * A * d + T * .9 * d, e = u * (3 + d * (W * 18 + T * 1.6)), vx = (p[o] - q[o]) * f, vy = (p[o + 1] - q[o + 1]) * f, vz = (p[o + 2] - q[o + 2]) * f; q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; p[o] += vx + (wx + bk.x * b + sd.x * e) * h * h; p[o + 1] += vy + (T * d + lift * d - 24) * h * h; p[o + 2] += vz + (wz + bk.z * b + sd.z * e) * h * h; }
      for (let it = 0; it < 4; it++) { for (let j = 1; j < Y; j++) for (let i = 0; i < X; i++) { const r = j * X + i; this._len(r * 3, (r - X) * 3, w.down[r], j === 1); if (i) this._len(r * 3, (r - 1) * 3, w.side[r] * (1.04 + W * .3 * j / Y), false); } this._ball(this.C, .19, .05); this._ball(this.C, .19, -.12); this._ball(this.H, .22, .05); this._ball(this.H, .21, -.08); this._ball(this.k1, .15, -.12); this._ball(this.k2, .15, -.12); this._arms(); }
      // 不能穿到身體前面（兩側超出身體寬度的可以往前包）；不能飛過肩膀；不能埋進地裡
      for (let j = 1; j < Y; j++) for (let i = 0; i < X; i++) { const o = (j * X + i) * 3, rx = p[o] - a[mid], rz = p[o + 2] - a[mid + 2], top = a[i * 3 + 1] + .04 - j * .035 + over, fr = (p[o] - a[i * 3]) * bk.x + (p[o + 1] - a[i * 3 + 1]) * bk.y + (p[o + 2] - a[i * 3 + 2]) * bk.z, lim = -.02 - Math.min(.32, Math.max(0, Math.abs(rx * sd.x + rz * sd.z) - .24) * 3); if (fr < lim) { const u = (lim - fr) * .6; p[o] += bk.x * u; p[o + 1] += bk.y * u; p[o + 2] += bk.z * u; q[o] += bk.x * u * .8; q[o + 1] += bk.y * u * .8; q[o + 2] += bk.z * u * .8; } if (p[o + 1] > top) { p[o + 1] = top; q[o + 1] = Math.max(q[o + 1], top); p[o] += bk.x * .012 * S; p[o + 2] += bk.z * .012 * S; } if (p[o + 1] < .04) p[o + 1] = .04; }
      // 一下子衝很快時布不能被拉長：從肩膀往下、從中間往兩邊，一點一點收回來。直的最後收，一定守得住
      this._arms(); for (let j = 1; j < Y; j++) for (let m = 0; m < X; m++) { const i = MID + (m & 1 ? -1 : 1) * (m + 1 >> 1), c = j * X + i, up = c - X, L = w.down[c] * LONG; this._max(c, up, L); if (m) { const l = i < MID ? c + 1 : c - 1, k = w.side[i < MID ? c + 1 : c] * OPEN; for (let t = 0; t < 24 && this._max(c, l, k); t++) if (!this._max(c, up, L)) break; } }
    } pa.set(a); this.send();
  }
  send() { const { x, z } = this.jo; for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const e = facing(this.p, i, j, this.bones[j * X + i].matrixWorld).elements; e[12] += x; e[14] += z; } }
  // 領口相鄰兩點往後頂的差距不能太大，不然那一小段會被拉成尖角：低的那一邊跟著抬高，變成一個圓的弧
  _neck(U) {
    const { a, bk, w } = this, lim = (i, s) => { const o = i * 3, x = a[o] - a[o - 3], y = a[o + 1] - a[o - 2], z = a[o + 2] - a[o - 1], e = x * bk.x + y * bk.y + z * bk.z, L = w.side[i] * WIDE; return -e + s * Math.sqrt(Math.max(0, e * e + L * L - x * x - y * y - z * z)); };
    for (let i = 1; i < X; i++) U[i] = Math.max(U[i], U[i - 1] + lim(i, -1)); for (let i = X - 1; i > 0; i--) U[i - 1] = Math.max(U[i - 1], U[i] - lim(i, 1));
  }
  // 離 r 點最遠 L：超過就拉回來
  _max(c, r, L) { const { p, q } = this, o = c * 3, s = r * 3, dx = p[o] - p[s], dy = p[o + 1] - p[s + 1], dz = p[o + 2] - p[s + 2], l = Math.hypot(dx, dy, dz); if (l <= L * 1.0001) return false; const k = (l - L) / l; p[o] -= dx * k; p[o + 1] -= dy * k; p[o + 2] -= dz * k; q[o] -= dx * k * .7; q[o + 1] -= dy * k * .7; q[o + 2] -= dz * k * .7; return true; }
  // 手臂（上臂下半截、手肘、前臂）：從背後看被布蓋到的地方，布一定在手臂外面，手肘不會從布中間穿出來。領口那一排也會被頂開。旁邊一圈（SOFT）越遠推得越少，布才不會一格一格跳
  _arms(from = X * 3, to = this.n * 3) {
    const { p, q, sd, uu, bk, segs } = this, R = ARM + SOFT; for (let o = from; o < to; o += 3) {
      const x = p[o], y = p[o + 1], z = p[o + 2], sx = x * sd.x + y * sd.y + z * sd.z, sy = x * uu.x + y * uu.y + z * uu.z, d0 = x * bk.x + y * bk.y + z * bk.z; let d = d0;
      // 整段手臂都看，取最外面的那一點。手臂朝正後方伸的時候，相鄰兩點才不會一個算到手肘、一個算到手掌
      for (const g of segs) {
        const px = sx - g.x, py = sy - g.y; if (px < g.x0 || px > g.x1 || py < g.y0 || py > g.y1) continue; const near = Math.min(g.t1, Math.max(g.t0, (px * g.ex + py * g.ey) / g.ee));
        for (let n = 0; n < 5; n++) { const t = n ? g.t0 + (g.t1 - g.t0) * (n - 1) / 3 : near, r = Math.hypot(px - g.ex * t, py - g.ey * t); if (r >= R) continue; let k = g.d + g.ed * t + (r < ARM ? Math.sqrt(ARM * ARM - r * r) : 0) - d0; if (k <= d - d0) continue; if (r > ARM) { const u = 1 - (r - ARM) / SOFT; k *= u * u * (3 - 2 * u); } d = Math.max(d, d0 + k); }
      }
      const k = d - d0; if (k > 0) { p[o] += bk.x * k; p[o + 1] += bk.y * k; p[o + 2] += bk.z * k; q[o] += bk.x * k * .9; q[o + 1] += bk.y * k * .9; q[o + 2] += bk.z * k * .9; }
    }
  }
  _len(o, r, L, pin) { const p = this.p, dx = p[o] - p[r], dy = p[o + 1] - p[r + 1], dz = p[o + 2] - p[r + 2], d = Math.hypot(dx, dy, dz) || 1e-5; if (d < L * .82 || d > L) { const t = d > L ? L : L * .82, k = (d - t) / d * (pin ? 1 : .5); p[o] -= dx * k; p[o + 1] -= dy * k; p[o + 2] -= dz * k; if (!pin) { p[r] += dx * k; p[r + 1] += dy * k; p[r + 2] += dz * k; } } }
  _ball(c, r, up) { const p = this.p, cx = c.x + this.up.x * up, cy = c.y + this.up.y * up, cz = c.z + this.up.z * up; for (let o = X * 3; o < this.n * 3; o += 3) { const dx = p[o] - cx, dy = p[o + 1] - cy, dz = p[o + 2] - cz, d = Math.hypot(dx, dy, dz); if (d < r) { const k = d > 1e-4 ? (r - d) / d : 0; p[o] += dx * k + this.bk.x * (r - d) * .5; p[o + 1] += dy * k; p[o + 2] += dz * k + this.bk.z * (r - d) * .5; } } }
}
