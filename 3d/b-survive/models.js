// 守糧寨自己要的小模型：連弩、木棍、門板盾、張飛暫用配件、箭、經驗珠、部件木牌。
// 角色和裝備的正式模型到了（chars/xxx.glb、chars/gear/xxx.glb）會自動換上，見 pick()。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HEAD = new Map();
/** 有正式模型就用正式的：pick('chars/',['bandit-lod.glb','bandit.glb']) → 第一個存在的檔名或 null */
export async function pick(list, base = new URL('../chars/', import.meta.url).href) {
  for (const f of list) { if (!HEAD.has(f)) HEAD.set(f, fetch(base + f, { method: 'HEAD' }).then(r => r.ok).catch(() => false)); if (await HEAD.get(f)) return f; } return null;
}
const mesh = (list, kind, color, name) => { const l = list.map(g => g.index ? g.toNonIndexed() : g), m = new THREE.Mesh(l.length > 1 ? mergeGeometries(l) : l[0], new THREE.MeshStandardMaterial({ color })); m.material.name = kind; m.name = name || kind; m.castShadow = true; return m; };
const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))).translate(x, y, z);
const cyl = (a, b, h, n, x = 0, y = 0, z = 0, rx = 0, rz = 0) => new THREE.CylinderGeometry(a, b, h, n).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz))).translate(x, y, z);

/** 連弩：手骨 weaponR 的 +Z 是箭飛的方向、+Y 是上面（照 aim 動作）。長木匣在弩身上方，旁邊的搖桿每射一次前後動一下。wide＝十矢連弩的寬匣 */
export function repeater(wide = false) {
  const top = new THREE.Group(), g = new THREE.Group(), w = wide ? .24 : .075; g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))); g.position.set(0, .05, .08); top.add(g);   // 裡面先照「+Y 往前、+Z 往上」做
  g.add(mesh([box(.055, .74, .06, 0, .12, 0), box(.05, .2, .1, 0, -.27, -.02, .25), box(.03, .12, .03, 0, -.08, -.07, .5)], 'wood', 0x7a5a38));              // 弩身、托、扳機
  g.add(mesh([box(w, .26, .13, 0, .2, .1), box(w + .02, .03, .15, 0, .335, .1), box(w + .02, .03, .15, 0, .07, .1)], 'wood', 0x9c6b35, 'magazine'));         // 箭匣
  g.add(mesh([box(.012, .2, .02, w / 2 + .004, .2, .1), box(w + .03, .012, .02, 0, .355, .16), box(.07, .05, .075, 0, .46, .01)], 'metal', 0xb58a3c));           // 匣縫、匣口包銅、弩機
  const bow = []; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = i * .17, x = .035 + i * .072; bow.push(box(.08, .034 - i * .005, .03, s * x, .45 - i * i * .012, .01, 0, 0, -s * a)); } g.add(mesh(bow, 'wood', 0x3a2a20));
  g.add(mesh([box(.27, .005, .005, -.13, .30, .02, 0, 0, .37), box(.27, .005, .005, .13, .30, .02, 0, 0, -.37)], 'cloth', 0xe8dcc0));                             // 弓弦
  const lever = new THREE.Group(); lever.name = 'lever'; lever.position.set(-(w / 2 + .025), .1, .06); lever.add(mesh([box(.022, .03, .3, 0, 0, .1), cyl(.02, .02, .1, 6, -.03, 0, .25, 0, Math.PI / 2)], 'wood', 0x5a3f28)); g.add(lever);
  top.userData.lever = lever; return top;
}
/** 步兵的木棍（黃巾軍多半拿農具）：+Y 是棍頭。只用一種材質，整群少一次繪製 */
export function club() { const g = new THREE.Group(); g.add(mesh([cyl(.034, .02, 1.05, 5, 0, .36), cyl(.055, .042, .34, 6, 0, .82)], 'wood', 0x9a6e40)); return g; }
/** 盾兵的門板大盾：正面 +Z、中心在原點，掛胸口（永遠在身體正前方，跟擋箭的 120° 對得上） */
export function doorShield() {
  const g = new THREE.Group(), p = []; for (let i = 0; i < 4; i++) p.push(box(.2, 1.3 + (i % 2) * .06, .05, -.315 + i * .21, -.2 + (i % 2) * .02, .5));
  p.push(box(.88, .12, .04, 0, .16, .545), box(.88, .12, .04, 0, -.56, .545), box(.11, 1.16, .04, 0, -.2, .56)); g.add(mesh(p, 'wood', 0xa67a48)); return g;
}
/** 張飛暫用：頭巾、大鬍子、肩甲、丈八蛇矛（zhangfei.glb 到了就不用） */
export function zhangfei() {
  const h = new THREE.Group(), blob = (r, x, y, z, a = 1, b = 1, c = 1) => new THREE.IcosahedronGeometry(r, 1).scale(a, b, c).translate(x, y, z);
  h.add(mesh([blob(.105, 0, .035, .06, .95, .8, .75), blob(.07, .06, .05, .05, .8, 1.2, .8), blob(.07, -.06, .05, .05, .8, 1.2, .8), blob(.075, 0, -.035, .085, .8, 1.1, .6), blob(.03, .035, .092, .112, 1.5, .5, .6), blob(.03, -.035, .092, .112, 1.5, .5, .6), box(.05, .014, .02, .035, .165, .1, 0, 0, .3), box(.05, .014, .02, -.035, .165, .1, 0, 0, -.3)], 'hair', 0x14100e));
  h.add(mesh([new THREE.SphereGeometry(.112, 12, 6, 0, Math.PI * 2, 0, 1.45).scale(1, .95, 1.1).translate(0, .14, -.008), blob(.05, 0, .27, -.04), box(.07, .2, .012, .03, .06, -.125, .2), box(.06, .16, .012, -.03, .08, -.125, .3)], 'cloth', 0x2b2f4a));
  const c = new THREE.Group(); c.add(mesh([cyl(.2, .185, .34, 12, 0, .02, 0)], 'leather', 0x2a2220), mesh([blob(.095, .19, .16, 0, 1.1, .7, 1.1), blob(.095, -.19, .16, 0, 1.1, .7, 1.1), box(.12, .12, .02, 0, .06, .19)], 'metal', 0x4a4d56)); c.children[0].geometry.scale(1, 1, .74);
  const s = new THREE.Group(), W = []; for (let i = 0; i < 6; i++) W.push(box(.05 - i * .005, .09, .014, Math.sin(i * 1.7) * .022, 1.62 + i * .08, 0, 0, 0, Math.cos(i * 1.7) * .4)); s.add(mesh([cyl(.018, .02, 2.3, 7, 0, .45)], 'wood', 0x4a2a20), mesh([...W, cyl(.034, .028, .1, 8, 0, 1.56)], 'metal', 0xd6dbe2));
  return { helmet: h, chest: c, main: s };
}
/** 張飛的正式模型還沒到：借主角的身體染成黑藍色 */
export function darken(chars, id, art) { chars.types.get(id).root.traverse(o => { if (!o.isMesh) return; const u = o.material.userData, k = u.kind, c = { cloth: '#39405c', leather: '#4a4440' }[k]; if (c && art.material) o.material = art.material(k, { ...u.opts, color: c }); }); }
/** 飛行中的箭：箭身＋拖光（頂點透明度）。朝 +Z */
export function boltGeo(tail = 1.5, w = .035) {
  const P = [], C = [], quad = (a, b, z0, z1, w0, w1, c0, c1) => { const v = [[-w0, 0, z0, c0], [w0, 0, z0, c0], [w1, 0, z1, c1], [-w1, 0, z1, c1]], t = i => { const [x, , z, c] = v[i]; P.push(x * a, x * b, z); C.push(...c); }; for (const i of [0, 1, 2, 0, 2, 3]) t(i); };
  for (const [a, b] of [[1, 0], [0, 1]]) { quad(a, b, -tail, 0, 0, w, [1, .55, .2, 0], [1, .8, .5, .85]); quad(a, b, 0, .34, w * .7, w * .55, [1.2, 1, .75, 1], [1.7, 1.5, 1.2, 1]); quad(a, b, .34, .46, w * 1.6, 0, [2.2, 2, 1.7, 1], [2.6, 2.4, 2, 1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); return g;
}
/** 插在身上的箭：箭頭在原點、箭尾在 −Z，尾羽白 */
export function stuckGeo() { const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.toNonIndexed(); }; return mergeGeometries([paint(cyl(.011, .011, .46, 5, 0, 0, -.2, Math.PI / 2), 0x9a7040), paint(box(.075, .004, .12, 0, 0, -.38), 0xf4ead4), paint(box(.004, .075, .12, 0, 0, -.38), 0xf4ead4)]); }
/** 經驗珠：六角玉珠 */
export const orbGeo = () => new THREE.OctahedronGeometry(.13, 0).scale(1, 1.25, 1);

// 同一副骨架、同一種材質的蒙皮合成一塊：外觀不變，少很多次繪製。賽璐璐的描邊是子物件，跟著一起合
export function mergeSkinned(root) {
  const line = o => o.userData.artOutline, by = new Map(), join = l => { for (const g of l) if (!Object.keys(g.morphAttributes).length) g.morphTargetsRelative = false; return mergeGeometries(l); };
  root.traverse(o => { if (!o.isSkinnedMesh || line(o) || Array.isArray(o.material) || o.children.some(c => !line(c)) || !o.visible) return; const k = [o.material.uuid, o.children.length, !!o.geometry.morphAttributes.position, Object.keys(o.geometry.attributes).sort(), !!o.geometry.index, o.skeleton.bones.map(b => b.uuid), o.skeleton.boneInverses.map(m => m.elements.map(v => v.toFixed(3))), o.bindMatrix.elements.map(v => v.toFixed(3))].join('|'); (by.get(k) || by.set(k, []).get(k)).push(o); });
  for (const l of by.values()) {
    if (l.length < 2) continue; const m = l[0], g = join(l.map(o => o.geometry)); if (!g) continue; m.children.forEach((c, i) => { c.geometry = c.geometry === m.geometry ? g : join(l.map(o => o.children[i].geometry)) || c.geometry; c.boundingSphere = c.boundingBox = null; c.frustumCulled = false; });
    m.geometry = g; m.boundingSphere = m.boundingBox = null; m.castShadow = l.some(o => o.castShadow); m.frustumCulled = false; for (const o of l.slice(1)) o.removeFromParent();
  }
}

/** 把看不到的實例排除掉再畫：一個 InstancedMesh 沒辦法自己剔除，圍牆和草有七成在畫面外。grab() 記下全部的位置（內容改變後再叫一次） */
export class Cull {
  constructor(mesh, r) { this.m = mesh; this.r = r; this.sum = -1; this.fr = new THREE.Frustum(); this.grab(); }
  grab() { const m = this.m; this.n = m.count; this.all = m.instanceMatrix.array.slice(0, this.n * 16); this.sum = -1; }
  update(cam) {
    const m = this.m, A = this.all, S = _sph; S.radius = this.r; this.fr.setFromProjectionMatrix(_mx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); let n = 0, sum = 1; const see = _see; see.length = 0;
    for (let i = 0; i < this.n; i++) { S.center.set(A[i * 16 + 12], A[i * 16 + 13] + 1, A[i * 16 + 14]); if (this.fr.intersectsSphere(S)) { see.push(i); sum = (sum * 31 + i + 7) % 1000000007; } } n = see.length; if (sum === this.sum && m.count === n) return; this.sum = sum; const B = m.instanceMatrix.array; for (let k = 0; k < n; k++) { const i = see[k] * 16; for (let j = 0; j < 16; j++) B[k * 16 + j] = A[i + j]; } m.count = n; m.visible = n > 0; m._dirty = false; m.instanceMatrix.needsUpdate = true;
  }
}
const _sph = new THREE.Sphere(), _mx = new THREE.Matrix4(), _see = [];
/** 特效的碎塊原本一顆 86 個三角形（三種形狀都算一次），連射時常態 240 顆＝兩萬面。換成同樣三種形狀、共 34 個三角形 */
export function lightChunks(fx) {
  const g = fx.deb?.geo; if (!g?.attributes.sh) return; const P = [], N = [], H = [], add = (q, id, b = () => 1) => { q = q.index ? q.toNonIndexed() : q; q.computeVertexNormals(); const p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); H.push(id, b(i)); } };
  const s = new THREE.OctahedronGeometry(1.05, 0).applyMatrix4(new THREE.Matrix4().makeShear(.2, .1, -.15, .1, .12, -.1)); add(s, 0); const bx = new THREE.BoxGeometry(2, 2, 2), q = bx.attributes.position; for (let i = 0; i < q.count; i++) if (q.getZ(i) > 0) q.setXYZ(i, q.getX(i) * .7, q.getY(i) * (q.getX(i) > 0 ? .2 : 1), q.getZ(i) * (q.getX(i) > 0 ? .8 : 1.1)); add(bx, 1);
  const hd = new THREE.CircleGeometry(1.03, 7, 0, Math.PI), bk = hd.clone().rotateY(Math.PI); add(hd.translate(0, 0, .05), 2, i => (i / 3 | 0) % 2 ? .9 : 1.08); add(bk.translate(0, 0, -.05), 2, () => .7); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('sh', new THREE.Float32BufferAttribute(H, 2));
}
/** 把靠得很近的頂點併在一起，拿掉變成一條線的三角形。只換索引，蒙皮照用。給殘影這種看剪影的東西 */
export function slimGeo(g, cell = .055) {
  const p = g.attributes.position, at = new Map(), rep = new Uint32Array(p.count), ix = g.index, n = ix ? ix.count : p.count, out = []; for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) / cell) + ',' + Math.round(p.getY(i) / cell) + ',' + Math.round(p.getZ(i) / cell); if (!at.has(k)) at.set(k, i); rep[i] = at.get(k); }
  const seen = new Set(); for (let i = 0; i < n; i += 3) { const [a, b, c] = [0, 1, 2].map(j => rep[ix ? ix.getX(i + j) : i + j]); if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); out.push(a, b, c); }
  const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(out); q.boundingSphere = g.boundingSphere; return q;
}
