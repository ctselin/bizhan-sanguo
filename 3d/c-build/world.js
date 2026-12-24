// 地形、樹（砍、倒、樹幹）、石堆、土丘、河、井、營地擺設。會動的樹全用 InstancedMesh，倒下只是轉矩陣，不多花 draw call。
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, Instances, mergeStatic, clamp, lerp, smooth } from '../core/engine.js';
import { loadWorld } from '../world/world.js';
import * as zh from '../core/zh.js';
import { cry } from './data/glyphs.js';
import { TUNE, TREES, ROCKS, MOUNDS, WELL, CAMP, BOARD, CART, LEARN, RIVER, BRIDGE, HILL, CHEST, CAMP2, SIGNS } from './data/level1.js';
import { TORCH } from './data/waves.js';

const ss = (a, b, x) => smooth(clamp((x - a) / (b - a)));
export function height(x, z) {
  const d = Math.hypot((x - HILL[0]) / HILL[2], (z - HILL[1]) / HILL[3]); let y = HILL[4] * ss(1, .25, d);
  const far = ss(29, 44, Math.max(Math.abs(x), Math.abs(z))); y += far * (2.4 + 1.6 * Math.sin(x * .19) * Math.cos(z * .23));
  const r = Math.abs(z - RIVER.z); y = lerp(y, -1.15, ss(RIVER.half + .75, RIVER.half - .55, r)); return y;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = V(), _one = V(1, 1, 1);
const SPEC = { shu: { body: 'shu', crown: 'shu_crown', len: 7, r: .32, hp: 3, wood: 3 }, shu2: { body: 'shu2', crown: 'shu2_crown', len: 7, r: .4, hp: 3, wood: 3 }, dashu: { body: 'dashu', crown: 'dashu_crown', len: 11, r: .6, hp: 8, wood: 4 } };
const kindOf = o => o.material.userData.kind || o.material.name;
export const IDS = ['zha', 'jian', 'keng', 'you', 'yan', 'lei', 'ban', 'dai', 'xing', 'lv', 'motuan', 'shu', 'shu2', 'yuanshu', 'yuanshu2', 'dashu', 'daomu', 'daomu9', 'shuzhuang', 'shidui', 'tuqiu', 'jing', 'yinghuo', 'shibei', 'gaoshi', 'daqi', 'duanqiao', 'zhuzi', 'yuanshan', 'cao', 'guanmu', 'shi1', 'shi2', 'shi3', 'liangche', 'zhangpeng', 'muxiang', 'huopen', 'baoxiang'];

let kit = null;     // 場景零件整頁只載入一次：美術材質有快取，重載會讓 see() 綁到舊的座標
export class World {
  constructor(g) { this.g = g; this.trees = []; this.trunks = []; this.rocks = []; this.learn = []; this.drops = []; this.t = 0; }
  async load() {
    const g = this.g, E = g.engine, S = E.stage, W = this.W = kit ||= await loadWorld(IDS, { art: E.art }); this.dyn = [];
    // ── 地面 ──
    { const n = 60, geo = new THREE.PlaneGeometry(120, 120, n, n).rotateX(-Math.PI / 2), p = geo.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { let x = p.getX(i), z = p.getZ(i); const k = Math.max(Math.abs(x), Math.abs(z)) / 60, q = .55 + .45 * k * k; x *= q; z *= q; p.setXYZ(i, x, height(x, z), z); const road = Math.min(Math.abs(x + Math.sin(z * .22) * .5) + (z > 8 ? 9 : 0), Math.abs(z - Math.sin(x * .2) * .7) + (Math.abs(x) < 6 ? 3 : 0)), R = Math.hypot(x, z), bank = Math.abs(z - RIVER.z); c[i * 3] = ss(1.0, 3.6, road) * lerp(.36, 1, ss(5, 12, R)) * ss(RIVER.half + .2, RIVER.half + 1.6, bank); c[i * 3 + 1] = ss(RIVER.half + 1.8, RIVER.half, bank); }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, E.mat('ground', { world: true, splat: true, vertexColors: true })); m.receiveShadow = true; m.name = 'ground'; S.add(m); }
    { const w = new THREE.Mesh(new THREE.PlaneGeometry(120, RIVER.half * 2 + 1.2, 30, 1).rotateX(-Math.PI / 2), E.mat('water', {})); w.position.set(0, -.42, RIVER.z); w.receiveShadow = true; S.add(w); }
    const far = W.mesh('yuanshan', 'body', { shadow: false }); far.position.y = -3; S.add(far); this.far = far; this.farR = 1e3; far.updateMatrixWorld(true); far.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { _a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); this.farR = Math.min(this.farR, Math.hypot(_a.x, _a.z)); } });
    // ── 樹 ──
    this.inst = {}; for (const k in SPEC) { const n = TREES.filter(t => t[0] === k).length; this.inst[k] = { body: this._inst(W.geos(k), n, true), crown: this._inst(W.geos(k, SPEC[k].crown), n, true) }; g.shade.tree(k, W.geos(k, SPEC[k].crown), SPEC[k].r); }
    this.trunkI = this._inst(W.geos('daomu'), 24, true); this.trunk9 = this._inst(W.geos('daomu9'), 3, true); this.stumpI = this._inst(W.geos('shuzhuang'), 24, false); this.rockI = this._inst(W.geos('shidui'), ROCKS.length, true); this.moundI = this._inst(W.geos('tuqiu'), MOUNDS.length, true);
    for (const [k, x, z] of TREES) this._tree(k, x, z, true);
    // 外圈不能砍的樹（遠景，不佔玩法）
    const r = E.rng, ring = []; for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283 + r.range(-.04, .04), d = r.range(30, 37), x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) < 4 && z < 0 || Math.abs(z - RIVER.z) < 4 || Math.abs(z) < 3 || z > 22 && Math.abs(x) < 24) continue; ring.push([x, z, r.range(1, 1.45)]); } { const T = W.treeline(ring, { y: height }), I = []; S.add(T); T.traverse(o => { if (o.isInstancedMesh) I.push(o); }); g.cull.add(...I); }
    // 擋住人的樹冠換成淡淡的一份（先建好，第一次出現才不會卡）
    this.pale = []; for (const k in SPEC) for (let i = 0; i < (k === 'shu' ? 2 : 1); i++) { const m = new THREE.Group(); for (const q of W.geos(k, SPEC[k].crown, { transparent: true, opacity: .2, depthWrite: false })) { q.material.forceSinglePass = true; m.add(new THREE.Mesh(q.geometry, q.material)); } m.matrixAutoUpdate = false; m.visible = false; S.add(m); this.pale.push({ kind: k, m, t: null }); }
    for (const [x, z] of ROCKS) this._rock(x, z); for (const [x, z] of MOUNDS) this._rock(x, z, true);
    // 草、灌木、石頭
    { const G = this._inst(W.geos('cao'), 180, false), B = this._inst(W.geos('guanmu'), 15, false), s1 = this._inst(W.geos('shi1'), 8, false), s3 = this._inst(W.geos('shi3'), 8, false), z0 = this._inst(W.geos('zhuzi'), 26, false);
      const ok = (x, z) => Math.abs(z - RIVER.z) > 3 && Math.abs(x) > 2.4 && Math.abs(z) > 2.2 && !(Math.max(Math.abs(x), Math.abs(z)) > 8.4 && Math.max(Math.abs(x), Math.abs(z)) < 10.8);
      for (let i = 0; i < 900 && G[0].count < 180; i++) { const x = r.range(-27, 27), z = r.range(-27, 27); if (ok(x, z) && Math.hypot(x, z) > 7) this._put(G, x, z, r.range(6.28), r.range(.7, 1.25)); }
      for (let i = 0; i < 80 && B[0].count < 15; i++) { const x = r.range(-27, 27), z = r.range(-27, 27); if (ok(x, z) && Math.hypot(x, z) > 15 && !this.trees.some(t => Math.hypot(t.x - x, t.z - z) < 2)) this._put(B, x, z, r.range(6.28), r.range(.8, 1.3)); }
      for (const [x, z, s] of [[-24, -20, 1.6], [22, -22, 1.4], [25, 9, 1.5], [-25, 14, 1.3], [-6.3, 16.6, 1], [19, 16.4, 1.1], [-22, -6, 1.2]]) { this._put(s1, x, z, r.range(6.28), s); g.physics.cyl({ x, z, r: .8 * s, h: 1.1 * s }); }
      for (const [x, z, s] of [[-14, 17, 1], [14.6, 17.2, .9], [-2, 23.4, 1], [24, -7, 1.3]]) this._put(s3, x, z, r.range(6.28), s);
      for (let i = 0; i < 26; i++) { const k = i % 2 ? 1 : -1, x = 21 + (i >> 1) % 7 * 1.6 + r.range(-.4, .4), z = k * (3.6 + r.range(0, 5.5)); this._put(z0, x, z, r.range(6.28), r.range(.8, 1.1)); } }
    this._camp(); this._river();
  }
  _inst(geos, max, shadow) { return geos.map(({ geometry, material }) => { const m = new Instances(geometry, material, max, { shadow: false, dynamic: true }); m.frustumCulled = false; this.g.engine.stage.add(m); this.g.cull.add(m); return m; }); }
  _put(L, x, z, rot, s, y = height(x, z)) { return L.map(m => m.add(x, y, z, rot, s)); }
  _set(L, ids, x, y, z, q, s) { L.forEach((m, i) => m.set(ids[i], x, y, z, q, s)); }
  _tree(kind, x, z, live, scale = 1) {
    const P = SPEC[kind], I = this.inst[kind], yaw = this.g.engine.rng.range(6.283), y = height(x, z), t = { type: 'tree', kind, x, z, y, yaw, s: scale, hp: P.hp, max: P.hp, r: P.r, len: P.len, wood: P.wood, state: 'stand', a: 0, v: 0, dx: 0, dz: -1, live, ids: this._put(I.body, x, z, yaw, scale, y), idc: this._put(I.crown, x, z, yaw, scale, y) };
    if (!live) return t; this.trees.push(t); this._stand(t); return t;
  }
  _stand(t) { const P = SPEC[t.kind], big = t.kind === 'dashu', { x, z } = t; t.solid = this.g.physics.cyl({ x, z, r: P.r, h: 3, owner: t }); t.leaf = this.g.physics.cyl({ x, z, r: big ? 2.6 : 1.5, y: big ? 4 : 2.3, h: P.len - 2.3, see: false, walk: false, owner: t }); this.g.flow.terrain(x, z, 1, 1, Infinity); }
  // 樹 t 的樹冠換成淡的／換回來
  _pale(t) { if (t.pale) return; const p = this.pale.find(p => p.kind === t.kind && !p.t); if (!p) return; p.t = t; t.pale = p; p.m.visible = true; p.m.matrix.compose(_a.set(t.x, t.y, t.z), _q.setFromAxisAngle(UP, t.yaw), _one); this.inst[t.kind].crown.forEach((m, i) => m.set(t.idc[i], t.x, -60, t.z, t.yaw, .01)); }
  _solid(t) { const p = t.pale; if (!p) return; t.pale = p.t = null; p.m.visible = false; this.inst[t.kind].crown.forEach((m, i) => m.set(t.idc[i], t.x, t.y, t.z, t.yaw, t.s)); }
  // 哪些樹冠擋住了主角、敵人或要補的缺口（從鏡頭看過去）
  _hide() {
    const g = this.g, m = g.engine.camera.matrixWorld.elements, n = Math.hypot(m[8], m[10]) || 1, bx = m[8] / n, bz = m[10] / n, tan = m[9] / n, p = g.hero.h.pos, Q = [[p.x, p.z, 0]], T = []; for (const c of g.foes.list) if (c.data.hp > 0 && c.distTo(p) < 13) Q.push([c.pos.x, c.pos.z, 1]); if (g.gap?.at) Q.push([g.gap.at[0], g.gap.at[1], 1]); const want = g.hero.want?.type === 'tree' ? g.hero.want.o : null;
    for (const t of this.trees) { if (t.state !== 'stand') continue; const R = t.kind === 'dashu' ? 2.7 : 1.55; let hit = 0; for (const [x, z, k] of Q) { const dx = x - t.x, dz = z - t.z, b = -(dx * bx + dz * bz), a = Math.abs(dx * bz - dz * bx); if (b < .3 || b > 11) continue; const y = b * tan + .9, w = R * Math.min(1, Math.max(.15, (t.len - y) / t.len * 1.35)); if (y > 1.2 && y < t.len + .4 && a < w + (t.pale ? .7 : .3)) hit = k + 1; } if (hit) T.push([t, t === want ? 9 : hit]); }
    T.sort((a, b) => b[1] - a[1]); const keep = new Set(T.slice(0, 3).map(q => q[0])); for (const q of this.pale) if (q.t && !keep.has(q.t)) this._solid(q.t); for (const t of keep) this._pale(t);
  }
  _pose(t) { _q.setFromAxisAngle(_a.set(t.dz, 0, -t.dx), t.a); _q.multiply(_q2.setFromAxisAngle(UP, t.yaw)); (t.M ||= new THREE.Matrix4()).compose(_a.set(t.x, t.y, t.z), _q, _one); const I = this.inst[t.kind]; this._set(I.body, t.ids, t.x, t.y, t.z, _q, t.s); if (t.pale) t.pale.m.matrix.copy(t.M); else this._set(I.crown, t.idc, t.x, t.y, t.z, _q, t.s); }
  _rock(x, z, mound) { const I = mound ? this.moundI : this.rockI, y = height(x, z), yaw = this.g.engine.rng.range(6.28), r = mound ? .85 : .7, o = { type: mound ? 'mound' : 'rock', x, z, y, yaw, r, hp: mound ? 2 : 4, k: 0, ids: this._put(I, x, z, yaw, 1, y), live: true }; o.solid = this.g.physics.cyl({ x, z, r: r * .85, h: .9, owner: o }); this.g.flow.terrain(x, z, 1, 1, Infinity); this.rocks.push(o); return o; }
  // 帥旗上的字＝玩家名字的字
  setFlag(ch) { this.W.setText(this.flag, this._text(zh.nozh() ? '★' : zh.show(ch), { bg: '#b23a28', color: '#f6e3bd', border: '#f0c66a', w: 256, h: 224 }), { transparent: true }); this.cloth = []; this.flag.traverse(o => { if (o.isMesh && o.userData.text) this.cloth.push(o); }); }
  _text(s, o = {}) { const c = zh.drawText(s, { w: 256, h: o.h || 256, size: 190, color: '#1c120c', ...o }); if (o.raw) return c; const t = this.g.own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
  _camp() {
    const g = this.g, E = g.engine, W = this.W, S = new THREE.Group(), P = g.physics, put = (id, x, z, yaw = 0, s = 1, y = height(x, z)) => { const m = W.mesh(id); m.position.set(x, y, z); m.rotation.y = yaw; m.scale.setScalar(s); S.add(m); return m; };
    const flag = this.flag = W.mesh('daqi'); flag.position.set(.95, 0, 0); E.stage.add(flag); { const L = []; flag.traverse(o => { if (o.isMesh && o.userData.text) L.push(o); }); const v = this.pivot = new THREE.Group(); v.position.set(-.92, 5.05, 0); flag.add(v); for (const o of L) { o.position.set(.92, -5.05, 0); v.add(o); } } { const L = []; flag.traverse(o => { if (o.isMesh && !o.userData.text) L.push(o); }); const geo = L.length === 2 && L.every(o => o.material.vertexColors) && mergeGeometries(L.map(o => { o.updateMatrix(); const q = o.geometry.clone().applyMatrix4(o.matrix); for (const k of Object.keys(q.attributes)) if (!L.every(p => p.geometry.attributes[k])) q.deleteAttribute(k); return q; })); if (geo) { const a = L.find(o => kindOf(o) === 'wood') || L[0], m = new THREE.Mesh(g.own(geo), a.material); m.name = 'daqi_pole'; m.castShadow = L[0].castShadow; m.receiveShadow = L[0].receiveShadow; a.parent.add(m); for (const o of L) o.removeFromParent(); } } this.setFlag(g.flagChar); this.ck = this.ct = 0; P.cyl({ x: 0, z: 0, r: .4, h: 5 }); g.flow.terrain(0, 0, 1, 1, 1);
    this.fires = [CAMP, CAMP2].map(([x, z], i) => { put('yinghuo', x, z); const fire = E.art.fire(i ? .7 : 1); fire.position.set(x, .12, z); E.stage.add(fire); (g.torches ||= []).push(fire); P.cyl({ x, z, r: .7, h: .5, walk: false }); return { type: 'fire', x, z, r: .8, cd: 0 }; });
    for (const k in TORCH) for (const [x, z] of TORCH[k]) { put('huopen', x, z); P.cyl({ x, z, r: .35, h: 1.2, walk: false }); }
    // 牌子上的字全部放進同一張圖，合成一次畫完
    const cells = [], board = (m, c, w, h) => m.traverse(q => { if (q.isMesh && q.userData.text) cells.push([q, c, w, h]); });
    for (const [t, x, z] of SIGNS) { const m = put('gaoshi', x, z, x < 0 ? .25 : -.25, 1); board(m, this._text(zh.nozh() ? { 石橋: '▲', 竹林: '▶', 淺灘: '◀' }[t] : zh.show(t), { bg: '#c9a878', w: 256, h: 160, size: 104, raw: true }), 256, 160); P.cyl({ x, z, r: .5, h: 1.7, walk: false, see: false }); }
    { const c = this.chest = { type: 'chest', x: CHEST[0], z: CHEST[1], r: .7, on: true }, y = height(c.x, c.z); put('baoxiang', c.x, c.z, Math.PI, 1.15, y).traverse(o => { if (o.name === 'baoxiang_lid') { c.lid = o; } if (c.lid) o.userData.keep = true; }); P.box({ x: c.x, z: c.z, w: 1.1, d: .7, h: .75, walk: false }); }
    put('liangche', ...CART, -2.2); P.cyl({ x: CART[0], z: CART[1], r: 1.4, h: 1.6, walk: false }); this.tents = [[6.4, 6.2, -2.6], [-6.2, 6.4, 2.4]].map(([x, z, yaw]) => { const m = W.mesh('zhangpeng'), t = new THREE.Group(), pole = []; m.traverse(o => { if (o.isMesh && kindOf(o) === 'wood') pole.push(o); }); for (const o of pole) { o.removeFromParent(); const h = new THREE.Group(); h.position.set(x, height(x, z), z); h.rotation.y = yaw; h.scale.setScalar(.92); h.add(o); S.add(h); } for (const q of W.geos('zhangpeng', 'body', { transparent: true, opacity: .16, depthWrite: false }).filter(q => q.kind === 'cloth').slice(0, 1)) { q.material.forceSinglePass = true; t.add(new THREE.Mesh(q.geometry, q.material)); } for (const o of [m, t]) { o.position.set(x, height(x, z), z); o.rotation.y = yaw; o.scale.setScalar(.92); E.stage.add(o); } t.visible = false; P.cyl({ x, z, r: 1.9, h: 3, walk: false }); return { m, t, x, z }; });
    for (const [x, z, y] of [[3, -4.8, 0], [3.7, -5.3, 0], [3.3, -5, .8], [-3, 7.4, 0], [6.6, 6.6, 0]]) { put('muxiang', x, z, x * 2.1, 1, y); if (!y) P.box({ x, z, w: .8, d: .8, h: .8 }); }
    put('jing', ...WELL, .5); P.cyl({ x: WELL[0], z: WELL[1], r: .85, h: 1, walk: false });
    for (const [x, z] of [[-9.5, -9.5], [9.5, -9.5], [-9.5, 9.5], [9.5, 9.5]]) { put('muxiang', x, z, .2, 1.1); put('muxiang', x + .05, z, .9, .8, .86); P.box({ x, z, w: 1, d: 1, h: 1.7 }); g.flow.terrain(x, z, 1, 1, Infinity); }
    for (const [ch, x, z, how] of LEARN) { const m = how === 'scroll' ? null : put(how === 'board' ? 'gaoshi' : 'shibei', x, z, how === 'board' ? .5 : z > 10 ? Math.PI : -1.1); const o = { type: 'learn', ch, x, z, r: .7, how, on: true, live: true }; this.learn.push(o); if (m) { board(m, this._text(zh.nozh() ? '?' : zh.show(ch), how === 'board' ? { bg: '#c9a878', w: 256, h: 160, size: 130, raw: true } : { bg: '#8d8b84', w: 186, h: 256, size: 170, color: '#26221e', raw: true }), how === 'board' ? 256 : 186, how === 'board' ? 160 : 256); P.cyl({ x, z, r: .45, h: 1.7, walk: false, see: false }); } else o.scroll = this.scroll(ch, x, z, false); }
    { const rows = Math.ceil(cells.length / 4), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1024; c.height = 256 * rows; const t = this.g.own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; let mat = null;
      cells.forEach(([q, k, w, h], i) => { const X = i % 4, Y = i / 4 | 0; x.drawImage(k, X * 256, Y * 256, w, h); const g = q.geometry = q.geometry.clone(), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) { const u = q.userData.mirror ? 1 - uv.getX(j) : uv.getX(j); uv.setXY(j, (X + (.004 + u * .992) * w / 256) / 4, 1 - (Y + (1 - (.004 + uv.getY(j) * .992)) * h / 256) / rows); } if (!mat) { const mir = q.userData.mirror; q.userData.mirror = false; W.setText(q, t, {}); q.userData.mirror = mir; mat = q.material; } q.material = mat; }); this.signMat = mat; }
    mergeStatic(S); E.stage.add(S); S.traverse(o => { if (o.isMesh && (o.userData.text || o.material === this.signMat)) o.castShadow = false; });
  }
  _river() {
    const g = this.g, P = g.physics, B = BRIDGE, W = RIVER.half; g.flow.terrain(0, RIVER.z, 60, W * 2 + 1, Infinity); const m = this.W.mesh('duanqiao'); m.position.set(B.x, 0, B.z); g.engine.stage.add(m);
    for (const s of [-1, 1]) P.box({ x: B.x, z: B.z + s * 2.25, w: 1.2, d: 1.5, h: .13, y: 0 }); this.ways = [{ x: B.x, r: .6, shut: true }]; this._banks();
  }
  // 河擋人的地方：整條河，扣掉能走的橋
  _banks() {
    const P = this.g.physics, W = RIVER.half, z = RIVER.z; for (const b of this.banks || []) P.remove(b); this.banks = []; let x0 = -32; const wall = (a, b, d) => { if (b > a) this.banks.push(P.box({ x: (a + b) / 2, z, w: b - a, d, h: 3.4, y: -1.4, walk: false, see: false })); };
    for (const w of this.ways.sort((a, b) => a.x - b.x)) { wall(x0, w.x - w.r, W * 2 - .2); if (w.shut) wall(w.x - w.r, w.x + w.r, 2.6); x0 = w.x + w.r; } wall(x0, 32, W * 2 - .2);
  }
  // 斷橋補上木板
  bridge() { const B = BRIDGE, w = this.ways.find(w => w.shut); if (!w) return; w.shut = false; this._banks(); this.g.physics.box({ x: B.x, z: B.z, w: 1.2, d: 3.4, h: .14, y: 0 }); this.crossed = 'plank'; }
  // 大樹倒過河＝獨木橋：玩家能走、敵人不走、不擋路
  _logBridge(x, z) { this.trunk9.forEach(m => m.add(x, -.42, z, 0, 1)); this.ways.push({ x, r: .75 }); this._banks(); this.g.physics.box({ x, z, w: 1.5, d: 9, h: .3, y: -.1 }); this.crossed = 'log'; const g = this.g; g.focus = { x, z: 22, k: .6, t: 2.4 }; g.fx.word(cry('橋！'), V(x, 1.8, z), { size: 1.2, color: 'gold', hold: 1 }); g.sfx.play('done', { level: 3 }); g.log('bridge', { by: 'log', x }); g.ui.say('獨木橋！對岸有箱子。', 'A log bridge! There is a chest across the river.', 4); g.emit('bridge', 'log'); }

  // ── 砍樹 ──
  chop(t, dx, dz, dmg) {
    const g = this.g, l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const p = V(t.x - dx * t.r, t.y + 1.05, t.z - dz * t.r), n = V(-dx, .25, -dz), good = dmg > 1; g.fx.hit(p, n, good ? 3 : 2, 'wood', { dir: V(dz, -.2, -dx), ink: false }); g.fx.debris(p, V(-dx * .7, .8, -dz * .7), good ? 16 : 8, good ? 5.2 : 3.8, 'wood', 1.9, .8); for (let i = 0; i < (good ? 10 : 5); i++) this.leaf(t.x + (Math.random() - .5) * 2.4, t.y + 4.2 + Math.random() * 1.6, t.z + (Math.random() - .5) * 2.4, 0, 0);
    if (t.type === 'trunk') return this._chopTrunk(t, dmg, p); t.hp -= dmg; t.dx = dx; t.dz = dz; t.v += 2.0; t.wait = .04; g.log('treeHit0', { hp: t.hp, good }); if (t.hp <= 0) this.fell(t, dx, dz);
  }
  // 真正會倒的方向（南岸的大樹朝河砍，會自動對準變成橋）
  spans(t, dz) { return t.kind === 'dashu' && dz > .72 && t.z < RIVER.z; }
  fallDir(t, dx, dz) { return this.spans(t, dz) ? [0, 1] : [dx, dz]; }
  inFall(t, dx, dz) { for (const c of this.g.foes.list) { if (c.data.hp <= 0) continue; const x = c.pos.x - t.x, z = c.pos.z - t.z, a = x * dx + z * dz; if (a > .4 && a < t.len + .6 && Math.abs(x * dz - z * dx) < 1.1) return true; } return false; }
  fell(t, dx, dz) {
    const g = this.g; if (t.state !== 'stand') return; if (this.spans(t, dz)) t.bridge = true; [dx, dz] = this.fallDir(t, dx, dz); this._solid(t); t.state = 'warn'; t.k = 0; t.a0 = t.a; t.dx = dx; t.dz = dz; t.born = g.engine.time.world.t; g.sfx.play('creak', { pos: V(t.x, 2, t.z), level: 3 }); g.log('telegraph', { kind: 'tree' }); g.physics.remove(t.solid); g.physics.remove(t.leaf);
    g.marks.add({ kind: 'fell', r: .95, x: t.x + dx * .7, z: t.z + dz * .7, yaw: Math.atan2(dx, dz), len: t.len - .3, hot: 1, a: 1, time: TUNE.warn + TUNE.fall });
  }
  _land(t) {
    const g = this.g, dx = t.dx, dz = t.dz, I = this.inst[t.kind], y = t.y; t.state = 'gone'; I.body.forEach((m, i) => m.remove(t.ids[i])); I.crown.forEach((m, i) => m.remove(t.idc[i])); g.flow.terrain(t.x, t.z, 1, 1, 1);
    const a = V(t.x, y + .2, t.z), hits = g.physics.capsule(t.x + dx * .8, y, t.z + dz * .8, t.x + dx * t.len, y, t.z + dz * t.len, .75, { mask: g.G.ENEMY }).filter(h => h.owner?.foe); t.sid = this._put(this.stumpI, t.x, t.z, t.yaw, t.r / .32 * .92); t.stump = true;
    for (let s = 1; s < t.len; s += 1.1) { const p = V(t.x + dx * s, y + .15, t.z + dz * s); g.fx.dust(p, { r: 1.1, n: 3, dir: V(s % 2 > 1 ? dz : -dz, 0, s % 2 > 1 ? -dx : dx) }); if (s > 2.4) for (let i = 0; i < 9; i++) this.leaf(p.x + (Math.random() - .5) * 2.2, y + .6 + Math.random() * 1.6, p.z + (Math.random() - .5) * 2.2, (Math.random() - .5) * 5, 3.5 * Math.random()); }
    const mid = V(t.x + dx * t.len * .6, y + .1, t.z + dz * t.len * .6); g.fx.dustRing(mid, 1.8); g.fx.crack(mid, { r: 1.5, level: 2, dir: V(dx, 0, dz) }); g.fx.debris(mid, UP, 16, 5, 'wood', 2, 1.2); g.sfx.play('treeFall', { pos: mid, level: 4 }); g.engine.art.pulse?.(mid.x, mid.z, 4, .5, .15);
    const ex = Math.abs(Math.abs(t.x) - 9.5) < .6 ? Math.abs(dx) : Math.abs(Math.abs(t.z) - 9.5) < .6 ? Math.abs(dz) : 0, off = ex > .35 ? Math.max(.5, 1 / ex) : .5;      // 長在柵圈線上的樹（開場那棵）：樹幹滑到線外，那一格才補得起來
    const L = t.len > 8 ? 9 : 6, tr = t.bridge ? this._logBridge(t.x, t.z + L / 2 + .5) : this._trunk(t.x + dx * (L / 2 + off), t.z + dz * (L / 2 + off), Math.atan2(dx, dz), L); g.give('木', t.wood, V(t.x + dx * 1.6, 1, t.z + dz * 1.6));
    g.log('treeHit', { count: hits.length, dt: +(g.engine.time.world.t - t.born).toFixed(3) }); const walls = new Set(); for (let s = 1; s < t.len; s += .5) { const o = g.build.grid.at(t.x + dx * s, t.z + dz * s); if (o && o.built >= 1 && !o.k.ground) walls.add(o); } for (const o of walls) g.build.hurt(o, TUNE.treeBuild, dx, dz);
    if (hits.length) { g.engine.time.stopAll(.12); g.engine.time.slow(.3, .25, { out: .12 }); g.log('slowmo', { why: 'tree' }); g.hero.quiet = 1.2; g.rig.shakePx(6, .28, { x: 0, y: 1, z: 0 }); g.rig.punch(3, .22); g.input.vibrate(45); g.fx.screen({ flash: .2, lines: .5, at: mid }); g.fx.word(cry('砰！'), V(mid.x + 2.7, 1.5, mid.z + 1.8), { size: 1.35, color: 'gold', hold: .55 }); g.sfx.play('bodyHit', { pos: mid, level: 4 }); }
    else { g.rig.shakePx(4, .2, { x: 0, y: 1, z: 0 }); g.input.vibrate(25); }
    for (const h of hits) { g.foes.hurt(h.owner, t.kind === 'dashu' ? 90 : TUNE.treeDmg, dx * .4 + h.nx * .2, dz * .4 + h.nz * .2, { power: 2, heavy: true, by: 'tree' }); } g.emit('tree', hits.length); return tr;
  }
  _trunk(x, z, yaw, len) {
    const g = this.g, y = height(x, z), o = { type: 'trunk', name: 'trunk', x, z, y, yaw, len, hp: TUNE.trunkHp, chops: 2, r: .45, live: true, cells: [], I: len > 8 ? this.trunk9 : this.trunkI }; o.ids = o.I.map(m => m.add(x, y, z, yaw, 1)); const sx = Math.sin(yaw), sz = Math.cos(yaw); o.sx = sx; o.sz = sz;
    for (let s = -len / 2 + .3; s < len / 2; s += .5) { const cx = Math.floor(x + sx * s) + .5, cz = Math.floor(z + sz * s) + .5, k = cx + ',' + cz; if (o.cells.some(c => c.k === k) || g.build.grid.at(cx, cz) || Math.hypot(cx, cz) < 2) continue; o.cells.push({ k, cx, cz }); g.flow.put(cx, cz, 1, 1, o); } o.solid = g.physics.box({ x, z, w: .7, d: len, h: .42, y, yaw, owner: o, see: false }); this.trunks.push(o); return o;
  }
  _chopTrunk(o, dmg, p) { const g = this.g; o.chops -= 1; o.shake = .2; if (o.chops > 0) return; this.dropTrunk(o); g.give('木', o.len > 8 ? 8 : 5, V(p.x, .8, p.z)); for (let s = -o.len / 2 + .6; s < o.len / 2; s += 1) { const q = V(o.x + o.sx * s, o.y + .4, o.z + o.sz * s); g.fx.debris(q, UP, 7, 4.6, 'wood', 2.6, 1); } g.fx.dustRing(V(o.x, 0, o.z), 1.6); g.sfx.play('hitWood', { level: 4, pos: p }); g.rig.shakePx(3, .14); }
  dropTrunk(o) { if (!o.live) return; o.live = false; this.trunks.splice(this.trunks.indexOf(o), 1); o.I.forEach((m, i) => m.remove(o.ids[i])); for (const c of o.cells) this.g.flow.put(c.cx, c.cz, 1, 1, null); this.g.physics.remove(o.solid); }
  hitTrunk(o, d) { o.hp -= d; o.shake = .2; if (o.hp <= 0) { this.g.fx.debris(V(o.x, .5, o.z), UP, 20, 4, 'wood', 2, 1.4); this.dropTrunk(o); } else this.g.flow.touch(); }
  // 在這幾格蓋東西時，把樹樁收起來
  clearStump(x, z, r = 1.3) { for (const t of this.trees) if (t.stump && Math.abs(t.x - x) < r && Math.abs(t.z - z) < r * .8) { t.stump = false; this.stumpI.forEach((m, i) => m.remove(t.sid[i])); } }
  leaf(x, y, z, vx, vy) { const f = this.g.fx, c = [[.30, .42, .10], [.42, .50, .14], [.20, .32, .10], [.55, .46, .13]][Math.random() * 4 | 0]; f.chunk(c, x, y, z, vx + (Math.random() - .5) * 1.6, vy + .4, (Math.random() - .5) * 2.4, .11, .012, .075, 1.5 + Math.random() * .6); }
  // ── 挖 ──
  dig(o, dx, dz) {
    const g = this.g, p = V(o.x - dx * .5, o.y + .55, o.z - dz * .5), mound = o.type === 'mound'; o.hp--; o.k = 1; g.fx.hit(p, V(-dx, .5, -dz), 2, mound ? 'blunt' : 'stone', { ink: false }); if (mound) g.fx.dust(p, { r: 1, n: 7 }); else g.fx.debris(p, V(-dx, 1, -dz), 7, 4, 'stone', 1.6, .8); if (o.hp > 0) return;
    o.live = false; (mound ? this.moundI : this.rockI).forEach((m, i) => m.remove(o.ids[i])); g.physics.remove(o.solid); g.flow.terrain(o.x, o.z, 1, 1, 1); g.fx.dustRing(V(o.x, 0, o.z), 1.3); if (mound) { g.fx.dust(p, { r: 1.6, n: 14 }); g.learn('土', V(o.x, 1, o.z)); } else { g.fx.debris(p, UP, 18, 5, 'stone', 2.4, 1.2); g.give('石', 3, V(o.x, .8, o.z)); g.sfx.play('hitStone', { level: 4, pos: p }); }
  }
  // 橋頭站 8 秒沒動作：大樹梢晃一下；再 8 秒簡雍提示
  _hint(dt) {
    const g = this.g, p = g.hero.h.pos; if (this.crossed || g.build.under.size && [...g.build.under].some(o => o.ch === '板') || Math.abs(p.x - BRIDGE.x) > 4.5 || p.z < 14 || p.z > RIVER.z || g.hero.job?.o?.type === 'tree' && g.hero.h.isPlaying('chop')) { this.stuck = 0; return; } const a = this.stuck || 0; this.stuck = a + dt;
    if (a < 8 && this.stuck >= 8 || a > 8 && Math.floor(a / 3) !== Math.floor(this.stuck / 3)) for (const t of this.trees) if (t.kind === 'dashu' && t.state === 'stand') { t.v += 1.1; t.dx = 0; t.dz = 1; for (let i = 0; i < 14; i++) this.leaf(t.x + (Math.random() - .5) * 4, 6 + Math.random() * 3, t.z + (Math.random() - .5) * 4, 0, 0); g.sfx.play('creak', { pos: V(t.x, 3, t.z), vol: .6 }); } if (a < 8 && this.stuck >= 8) g.log('bridgeHint', { n: 1 });
    if (a < 16 && this.stuck >= 16) { g.log('bridgeHint', { n: 2 }); g.ui.say('把大樹往對岸砍倒，就能當橋！', 'Chop the big tree so it falls across the river!', 5); }
  }
  // ── 帥旗倒下／立起來 ──
  dropFlag() { const f = this.flag; this.g.engine.tween(.75, k => { f.rotation.z = -k * k * 1.45; f.rotation.x = k * .2; }, { clock: this.g.engine.time.real }); }
  standFlag() { this.flag.rotation.set(0, 0, 0); }
  // ── 黃昏快照 ──
  snap() { return { trees: this.trees.map(t => [t.state === 'stand', t.hp, !!t.stump]), trunks: this.trunks.map(o => [o.x, o.z, o.yaw, o.len, o.hp, o.chops]), rocks: this.rocks.map(o => [o.live, o.hp]) }; }
  restore(s, found) {
    const g = this.g; for (const p of this.pale) if (p.t) this._solid(p.t); s.trees.forEach(([up, hp, stump], i) => { const t = this.trees[i], I = this.inst[t.kind]; if (!up) return; if (t.state === 'gone') { if (t.bridge) return; if (t.stump) { t.stump = false; this.stumpI.forEach((m, j) => m.remove(t.sid[j])); } t.ids = this._put(I.body, t.x, t.z, t.yaw, t.s, t.y); t.idc = this._put(I.crown, t.x, t.z, t.yaw, t.s, t.y); } if (t.state !== 'stand') this._stand(t); t.state = 'stand'; t.hp = hp; t.cuts = undefined; t.a = t.v = 0; t.M = null; this._pose(t); });
    for (const o of [...this.trunks]) this.dropTrunk(o); s.rocks.forEach(([live, hp], i) => { const o = this.rocks[i]; if (live && !o.live) { o.live = true; o.ids = this._put(o.type === 'mound' ? this.moundI : this.rockI, o.x, o.z, o.yaw, 1, o.y); o.solid = g.physics.cyl({ x: o.x, z: o.z, r: o.r * .85, h: .9, owner: o }); g.flow.terrain(o.x, o.z, 1, 1, Infinity); } o.hp = hp; });
    this._late = () => { for (const [x, z, yaw, len, hp, chops] of s.trunks) Object.assign(this._trunk(x, z, yaw, len), { hp, chops }); this._late = null; }; for (const o of this.learn) if (!o.on && !found.includes(o.ch) || o.how === 'scroll' && !found.includes(o.ch) && !this.drops.some(d => d.ch === o.ch)) { o.on = true; if (o.how === 'scroll') this.scroll(o.ch, o.x, o.z, false); }
  }
  // ── 掉在地上的竹簡（會自動吸過來） ──
  scroll(ch, x, z, fly = true, from = null) {
    const g = this.g, G = new THREE.Group(), n = 9, geo = new THREE.BoxGeometry(.075, .62, .03), mat = g.engine.mat('wood', { color: '#c9a45e' }), m = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(); for (let i = 0; i < n; i++) m.setMatrixAt(i, M.makeRotationY(-(i - 4) * .1).setPosition((i - 4) * .082, 0, -Math.abs(i - 4) * .018)); m.castShadow = true; G.add(m); const tie = new THREE.Mesh(new THREE.BoxGeometry(.72, .035, .045), g.engine.mat('cloth', { color: '#8e2f22' })); for (const y of [.17, -.17]) { const t = tie.clone(); t.position.y = y; G.add(t); }
    G.position.set(x, 1, z); g.engine.stage.add(G); const d = { ch, obj: G, x, z, t: 0, on: true, ring: g.rings.add({ x, z, r: .8, color: 0xffd98a, pulse: true }), tag: g.fx.tag(zh.nozh() ? '!' : zh.show(ch), () => _a.set(G.position.x, G.position.y + .85, G.position.z).clone(), { h: .62, color: 'gold' }), from, k: from ? 0 : 1 }; this.drops.push(d); return d;
  }
  // 主角面前最值得做的事（依設計 2.1 的順序：資源在敵人和墨影之後）
  target(h, reach, half) {
    const f = h.fwd, p = h.pos; let best = null, bs = 1e9; const see = (o, x, z, r) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), e = d - r; if (e > reach) return; const a = Math.acos(clamp((dx * f.x + dz * f.z) / (d || 1), -1, 1)); if (a > half && e > .35) return; const s = Math.max(0, e) + a * .7; if (s < bs) { bs = s; best = { o, x, z, r }; } };
    for (const t of this.trees) if (t.state === 'stand') see(t, t.x, t.z, t.r); for (const o of this.rocks) if (o.live) see(o, o.x, o.z, o.r);
    for (const o of this.trunks) { const s = clamp((p.x - o.x) * o.sx + (p.z - o.z) * o.sz, -o.len / 2 + .2, o.len / 2 - .2); see(o, o.x + o.sx * s, o.z + o.sz * s, .35); }
    if (best) return best; if (p.z > RIVER.z - RIVER.half - 2.4 && p.z < RIVER.z && f.z > .3) return { o: { type: 'water' }, x: p.x + f.x, z: RIVER.z - RIVER.half, r: .3 }; see({ type: 'water' }, WELL[0], WELL[1], .9); return best;
  }
  // 互動鍵：取火、拓字
  touch(h) { const p = h.pos; for (const o of this.learn) if (o.on && o.how !== 'scroll' && Math.hypot(o.x - p.x, o.z - p.z) < 2) return o; const c = this.chest; if (c.on && Math.hypot(c.x - p.x, c.z - p.z) < 2) return c; for (const f of this.fires) if (Math.hypot(f.x - p.x, f.z - p.z) < 2.1) return f; return null; }
  open(c) { const g = this.g; c.on = false; g.sfx.play('creak', { pos: V(c.x, 1, c.z), pitch: 5 }); g.engine.tween(.45, k => { if (c.lid) c.lid.rotation.x = -k * 1.9; }); g.fx.debris(V(c.x, .7, c.z), UP, 12, 4, 'wood', 1.4, 1); g.fx.levelUp(V(c.x, 0, c.z), { ch: zh.nozh() ? '+' : zh.show('斧') }); g.log('chest', {}); g.engine.after(.35, () => g.hero.ironAxe()); }
  // 帳篷離鏡頭太近就變透明，免得擋住畫面
  // 旗布蓋到人就縮小、變淡，旗桿和旗根一直在
  _cloth(dt) {
    const g = this.g, E = g.engine, h = g.hero.h; if ((this.cw = (this.cw || 0) - dt) <= 0) { this.cw = .1; const cam = E.camera, P = (x, y, z) => { _a.set(x, y, z).project(cam); return [_a.x, _a.y]; }, a = P(.05, 5.05, 0), b = P(2, 3.25, 0), c = P(.05, 3.25, 0), d = P(2, 5.05, 0), x0 = Math.min(a[0], b[0], c[0], d[0]) - .02, x1 = Math.max(a[0], b[0], c[0], d[0]) + .02, y0 = Math.min(a[1], b[1], c[1], d[1]) - .02, y1 = Math.max(a[1], b[1], c[1], d[1]) + .02, on = p => [.2, 1.6].some(y => { const q = P(p.x, p.y + y, p.z); return q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1; }); if (!g.over && (on(h.pos) || g.foes.list.some(c => c.data.hp > 0 && Math.abs(c.pos.x) < 14 && Math.abs(c.pos.z) < 14 && on(c.pos)))) this.ct = .7; }
    for (const o of this.cloth) { const e = o.matrixWorld.elements, c = g.engine.camera.position; o.visible = (o.userData.mirror ? -1 : 1) * (e[8] * (c.x - e[12]) + e[9] * (c.y - e[13]) + e[10] * (c.z - e[14])) > -.6; }      // 旗布兩面只畫朝鏡頭的那面
    this.ct -= dt; const w = this.ct > 0 && !g.over ? 1 : 0; if (this.ck === w) return; this.ck += (w - this.ck) * (1 - Math.exp(-9 * dt)); if (Math.abs(w - this.ck) < .01) this.ck = w; this.pivot.scale.setScalar(1 - .35 * this.ck); for (const o of this.cloth) o.material.opacity = 1 - .7 * this.ck;
  }
  // 鏡頭往下看時，畫面最上緣也照不到遠山和天空，就別畫
  _sky() { const E = this.g.engine, c = E.camera, m = c.matrixWorld.elements, a = Math.asin(Math.max(-1, Math.min(1, m[9]))) - c.fov * Math.PI / 360, reach = a > .05 ? (c.position.y + 3) / Math.tan(a) : 1e3, off = Math.hypot(c.position.x, c.position.z), d = E.art.dome; this.far.visible = reach > this.farR - off; if (d) d.visible = reach > 50 - off; }
  frame(dt) { this._sky(); this._cloth(dt); if ((this.hw = (this.hw || 0) - dt) <= 0) { this.hw = .12; this._hide(); } const h = this.g.hero.h; this.W.see(h.root.position, { r: 2.4 }); const c = this.g.engine.camera.position; for (const o of this.tents) { const near = o.z - c.z > -7.5 && o.z - c.z < 4 && Math.abs(o.x - c.x) < 8; if (o.t.visible !== near) { o.t.visible = near; o.m.visible = !near; } } }
  tick(dt) {
    this.t += dt; const g = this.g; for (const f of this.fires) if (f.cd > 0) f.cd -= dt; this._hint(dt);
    for (const t of this.trees) {
      if (t.state === 'stand') { if (!t.a && !t.v) continue; if (t.wait > 0) { t.wait -= dt; continue; } t.v += (-210 * t.a - 9 * t.v) * dt; t.a += t.v * dt; if (Math.abs(t.a) < .0015 && Math.abs(t.v) < .02) t.a = t.v = 0; this._pose(t); }
      else if (t.state === 'warn') { t.k += dt / TUNE.warn; t.a = lerp(t.a0, .14, smooth(t.k)) + Math.sin(t.k * 40) * .006; this._pose(t); if (t.k >= 1) { t.state = 'fall'; t.k = 0; } }
      else if (t.state === 'fall') { t.k = Math.min(1, t.k + dt / TUNE.fall); t.a = lerp(.14, 1.53, t.k ** 2.3); this._pose(t); if (t.k >= 1) this._land(t); }
    }
    for (const o of this.rocks) if (o.live && o.k > 0) { o.k = Math.max(0, o.k - dt * 5); const s = 1 + Math.sin(o.k * 9) * o.k * .08; (o.type === 'mound' ? this.moundI : this.rockI).forEach((m, i) => m.set(o.ids[i], o.x, o.y, o.z, o.yaw, _a.set(s, 2 - s, s))); }
    for (const o of this.trunks) if (o.shake > 0) { o.shake -= dt; const s = o.shake > 0 ? Math.sin(o.shake * 70) * o.shake * .25 : 0; o.I.forEach((m, i) => m.set(o.ids[i], o.x + o.sz * s, o.y + Math.abs(s), o.z - o.sx * s, o.yaw, 1)); }
    const hp = g.hero.h.pos; for (let i = this.drops.length; i--;) { const d = this.drops[i]; d.t += dt; let y = .95 + Math.sin(d.t * 2.6) * .1; if (d.k < 1) { d.k = Math.min(1, d.k + dt / .55); d.obj.position.set(lerp(d.from.x, d.x, d.k), lerp(d.from.y, y, d.k) + Math.sin(d.k * Math.PI) * 1.8, lerp(d.from.z, d.z, d.k)); d.obj.rotation.y += dt * 9; continue; }
      const dx = hp.x - d.x, dz = hp.z - d.z, r = Math.hypot(dx, dz); if (r < TUNE.magnet || d.pull) { d.pull = (d.pull || 3) + dt * 22; const m = Math.min(r, d.pull * dt); d.x += dx / (r || 1) * m; d.z += dz / (r || 1) * m; if (r < .5) { this.drops.splice(i, 1); d.obj.removeFromParent(); d.ring.remove(); d.tag.remove(); g.learn(d.ch, V(d.x, y, d.z)); continue; } } d.obj.position.set(d.x, y, d.z); d.obj.rotation.y += dt * 1.6; d.ring.x = d.x; d.ring.z = d.z; }
  }
}
