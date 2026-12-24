// 影子替身：人、樹、造物都不用自己投影，改由低面的方塊和多面球投影，全部合成 2 個 draw call。
// 人的影子照骨架關節連線，動作跟本人一樣；離鏡頭焦點太遠的不算。
import { THREE } from '../core/engine.js';
import { BONES } from '../core/char.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4(), Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const T = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => M().compose(V(x, y, z), Q(rx, ry, rz), V(sx, sy, sz));
// 每種造物的替身：b＝方塊、s＝多面球（座標是造物自己的，寬沿 x）
const FENCE = { b: [[-.8, 0], [-.27, .06], [.27, -.05], [.8, .03]].map(([x, d]) => T(x, .95 + d, 0, .24, 1.9 + d * 2, .2)).concat(T(0, .95, 0, 2, .16, .12)) };
const SHAPE = { 柵: FENCE, 舊柵: FENCE, 尖: { b: [-.65, 0, .65].map(x => T(x, .55, .1, .13, 1.5, .13, .75)).concat(T(0, .4, 0, 2, .14, .14)) }, 呆: { b: [T(0, .95, 0, .5, 1.3, .4), T(0, 1.3, 0, 1.3, .13, .13), T(0, 1.8, 0, .5, .3, .4)] }, 炎: { b: [T(0, .55, 0, .55, 1.1, .55)] }, 磊: { s: [T(-.5, .55, 0, .6, .6, .6), T(.5, .55, 0, .6, .6, .6), T(0, 1.35, 0, .6, .6, .6)] }, 杏: { b: [T(0, .8, 0, .2, 1.6, .2)], s: [T(0, 2.2, 0, 1.15, .95, 1.15)] } };
// [從哪個關節, 到哪個關節, 多粗]
const LIMB = [['hips', 'neck', .36], ['upperArmL', 'lowerArmL', .13], ['lowerArmL', 'handL', .11], ['upperArmR', 'lowerArmR', .13], ['lowerArmR', 'handR', .11], ['thighL', 'shinL', .19], ['shinL', 'footL', .15], ['thighR', 'shinR', .19], ['shinR', 'footR', .15]];
const HORSE = [['h_pelvis', 'h_chest', .56], ['h_neck1', 'h_neck2', .34], ['h_neck2', 'h_head', .28], ['h_head', 'h_jaw', .24], ['h_shoulderL', 'h_forearmL', .2], ['h_forearmL', 'h_hoofFL', .13], ['h_shoulderR', 'h_forearmR', .2], ['h_forearmR', 'h_hoofFR', .13], ['h_thighL', 'h_gaskinL', .24], ['h_gaskinL', 'h_hoofBL', .13], ['h_thighR', 'h_gaskinR', .24], ['h_gaskinR', 'h_hoofBR', .13], ['h_tail1', 'h_tail3', .14]];
const a = V(), b = V(), d = V(), u = V(), w = V(), m = M(), h = M(), UP = V(0, 1, 0);
export class Shade {
  constructor(g, max = 1100) {
    this.g = g; const E = g.engine, mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), mk = (geo, n) => { const o = new THREE.InstancedMesh(geo, mat, n); o.count = 0; o.n = 0; o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; o.name = 'shade'; o.userData.artSkip = true; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.onBeforeShadow = () => { o.count = o.n; }; o.onAfterShadow = () => { o.count = 0; }; E.stage.add(o); return o; };   // 平常數量是 0：主畫面不畫，只有算影子時才有
    this.box = mk(new THREE.BoxGeometry(1, 1, 1), max); this.ico = mk(new THREE.IcosahedronGeometry(1, 0), 160); this.extra = new Set(); this.crown = {}; E.onFrame(() => this.frame(), 60);
  }
  // 這棵樹的樹冠多大（照模型量）
  tree(kind, geos, r) { const B = new THREE.Box3(); for (const { geometry: q } of geos) { q.computeBoundingBox(); B.union(q.boundingBox); } const c = B.getCenter(V()), s = B.getSize(V()); this.crown[kind] = { b: [T(0, c.y * .5, 0, r * 1.7, c.y, r * 1.7)], s: [T(c.x - s.x * .13, c.y - s.y * .12, c.z + s.z * .06, s.x * .37, s.y * .36, s.z * .4), T(c.x + s.x * .12, c.y + s.y * .13, c.z - s.z * .08, s.x * .34, s.y * .35, s.z * .36)] }; }
  off(root) { root.traverse(o => { if (o.isMesh) o.castShadow = false; }); }
  _put(L, q) { if (L.n < L.instanceMatrix.count) q.toArray(L.instanceMatrix.array, L.n++ * 16); }
  _shape(S, base) { if (S.b) for (const q of S.b) this._put(this.box, m.multiplyMatrices(base, q)); if (S.s) for (const q of S.s) this._put(this.ico, m.multiplyMatrices(base, q)); }
  _bar(p, q, t) { d.subVectors(q, p); const l = d.length() || .01; d.multiplyScalar(1 / l); u.set(d.z, 0, -d.x); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize(); w.crossVectors(u, d); m.makeBasis(u, d, w).scale(b2.set(t, l + t * .5, t)).setPosition((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2); this._put(this.box, m); }
  // 一個人：11 個方塊
  _man(c) {
    const crowd = !!c.type.crowd, J = crowd ? n => { const e = c.wm[IX[n]].elements; return [e[12], e[13], e[14]]; } : n => { const e = c.bones[n].matrixWorld.elements; return [e[12], e[13], e[14]]; }; if (crowd) h.compose(c.root.position, c.root.quaternion, b2.setScalar(c.scale)); const P = (n, o) => { o.fromArray(J(n)); return crowd ? o.applyMatrix4(h) : o; };
    for (const [x, y, t] of LIMB) this._bar(P(x, a), P(y, b), t); P('neck', a); P('head', b); d.subVectors(b, a).normalize(); a.copy(b); b.addScaledVector(d, .27); this._bar(a, b, .25); c.boneWorld('weaponR', a); c.boneWorld('weaponR', b, w2.set(0, c.data.long || .95, 0)); this._bar(a, b, .06);
  }
  _horse(H) { for (const [x, y, t] of HORSE) { const p = H.bones[x], q = H.bones[y]; if (p && q) this._bar(a.setFromMatrixPosition(p.matrixWorld), b.setFromMatrixPosition(q.matrixWorld), t); } }
  frame() {
    const g = this.g; if (!g.build.grid) return; const E = g.engine, f = E.focus, R = E.shadow.half + 3, near = (x, z, r = 0) => Math.abs(x - f.x) < R + r && Math.abs(z - f.z) < R + r; this.box.n = this.ico.n = 0;
    for (const o of g.build.grid.items.values()) { const S = SHAPE[o.name]; if (S && o.y > -5 && near(o.x, o.z)) this._shape(S, h.makeRotationY(-o.rot * Math.PI / 2).setPosition(o.x, o.y, o.z)); }
    for (const t of g.world.trees) if (t.state !== 'gone' && near(t.x, t.z, 5)) this._shape(this.crown[t.kind], t.M || h.makeRotationY(t.yaw).setPosition(t.x, t.y, t.z)); for (const o of g.world.trunks) if (near(o.x, o.z, 4)) this._shape(LOG, h.makeRotationY(o.yaw).scale(b2.set(1, 1, o.len)).setPosition(o.x, o.y, o.z)); for (const o of g.world.rocks) if (o.live && o.type === 'rock' && near(o.x, o.z)) this._shape(ROCK, h.makeTranslation(o.x, o.y, o.z));
    for (const c of g.chars.chars) if (c.visible && !c.hidden && near(c.pos.x, c.pos.z) && (c.sink || 0) < .5) this._man(c); for (const q of this.extra) if (near(q.x, q.z, 2)) q.draw(this);
    for (const L of [this.box, this.ico]) { L.instanceMatrix.clearUpdateRanges(); L.instanceMatrix.addUpdateRange(0, L.n * 16); L.instanceMatrix.needsUpdate = true; }
  }
}
const LOG = { b: [T(0, .25, 0, .55, .5, 1)] }, ROCK = { s: [T(0, .35, 0, .75, .5, .7)] }, b2 = V(), w2 = V(), IX = Object.fromEntries(BONES.map((n, i) => [n, i]));
