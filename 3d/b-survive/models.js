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

/** 掛在同一根骨頭上的幾塊鐵件、皮件合成一塊：顏色烤進頂點，用其中最大那塊的材質。少 2～3 次繪製 */
export function mergeRigid(root) {
  const L = [], line = o => o.userData.artOutline; root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(); root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !line(o) && o.visible && !Array.isArray(o.material)) L.push(o); }); if (L.length < 2) return;
  const big = L.slice().sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0], gs = [];
  for (const o of L) {
    let g = o.geometry.clone(); if (g.index) g = g.toNonIndexed(); g.applyMatrix4(inv.clone().multiply(o.matrixWorld)); const n = g.attributes.position.count, c = o.material.color || { r: 1, g: 1, b: 1 }, old = o.material.vertexColors && g.attributes.color, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r * (old ? old.getX(i) : 1); a[i * 3 + 1] = c.g * (old ? old.getY(i) : 1); a[i * 3 + 2] = c.b * (old ? old.getZ(i) : 1); } for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); if (!g.attributes.normal) g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); gs.push(g);
  }
  const g = mergeGeometries(gs); if (!g) return; const cast = L.some(o => o.castShadow), take = L.some(o => o.receiveShadow), m = big.material.clone(); m.onBeforeCompile = big.material.onBeforeCompile; m.customProgramCacheKey = big.material.customProgramCacheKey; m.userData = big.material.userData; m.vertexColors = true; m.color?.setRGB(1, 1, 1); const q = new THREE.Mesh(g, m); q.name = big.name; q.frustumCulled = big.frustumCulled; q.castShadow = cast; q.receiveShadow = take; for (const o of L) { o.visible = false; for (const c of o.children) if (line(c)) c.visible = false; } root.add(q);
}
/** 同一件蒙皮裝備的布、鐵、皮共用一張貼圖時合成一塊（顏色不變，光澤用最大那塊的）。描邊跟著合。parts 會就地改短 */
const GEAR = new Map();
export function mergeGear(parts) {
  const line = o => o.userData.artOutline, map = o => o.material.map?.source.uuid, sig = o => [map(o), o.skeleton.uuid, o.bindMatrix.elements.map(v => v.toFixed(3)), Object.keys(o.geometry.attributes).sort(), !!o.geometry.index, !!o.geometry.morphAttributes.position].join('|'), L = parts.filter(o => o.isSkinnedMesh && !line(o) && !Array.isArray(o.material) && map(o));
  if (L.length < 2 || L.some(o => sig(o) !== sig(L[0]))) return; const key = L.map(o => o.geometry.uuid).join(); let g = GEAR.get(key); if (!g) { g = mergeGeometries(L.map(o => o.geometry)); if (!g) return; GEAR.set(key, g); }
  const big = L.slice().sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0], own = o => parts.find(q => line(q) && q.geometry === o.geometry), keep = own(big); for (const o of L) if (o !== big) for (const q of [o, own(o)]) if (q) { q.removeFromParent(); parts.splice(parts.indexOf(q), 1); }
  for (const q of [big, keep]) if (q) { q.geometry = g; q.boundingSphere = q.boundingBox = null; q.frustumCulled = false; }
}
// ── 省繪製次數（畫面不變）──
const line = o => o.userData.artOutline, near = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-4), sameRig = (o, a) => o.isSkinnedMesh && near(o.bindMatrix, a.bindMatrix) && o.skeleton.bones.length === a.skeleton.bones.length && o.skeleton.bones.every((b, i) => b === a.skeleton.bones[i] && near(o.skeleton.boneInverses[i], a.skeleton.boneInverses[i]));
// 把幾塊的頂點抄成一塊（只抄位置、外框方向、骨頭），臉和手的變形照現在的樣子定住。a 有給＝人身上的，掛在骨頭上的兵器也換算進來；twin＝雙面的布再抄一份反面
function pack(M, a, smooth, twin) {
  let n = 0, t = 0; const cnt = o => (o.geometry.index || o.geometry.attributes.position).count, dbl = o => twin && o.material.side === THREE.DoubleSide; for (const o of M) { n += o.geometry.attributes.position.count * (o.isInstancedMesh ? o.count : 1); t += cnt(o) * (dbl(o) ? 2 : 1) * (o.isInstancedMesh ? o.count : 1); }
  const P = new Float32Array(n * 3), N = smooth && new Float32Array(n * 3), J = a && new Uint16Array(n * 4), W = a && new Float32Array(n * 4), I = new Uint32Array(t), v = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Matrix4(), nm = new THREE.Matrix3(); let b = 0, k = 0;
  for (const o of M) for (let r = 0; r < (o.isInstancedMesh ? o.count : 1); r++) {
    const g = o.geometry, A = g.attributes, c = A.position.count, mp = g.morphAttributes.position, S = A.aSmooth || A.normal; let bone = -1; m.identity();
    if (a && !o.isSkinnedMesh) { let z = o; while (z && !z.isBone) z = z.parent; bone = a.skeleton.bones.indexOf(z); o.updateWorldMatrix(true, false); m.copy(a.bindMatrix).invert().multiply(q.copy(a.skeleton.boneInverses[bone]).invert()).multiply(q.copy(z.matrixWorld).invert()).multiply(o.matrixWorld); } else if (!a) { m.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(r, q); m.multiply(q); } } nm.getNormalMatrix(m);
    for (let i = 0; i < c; i++) {
      v.fromBufferAttribute(A.position, i); if (mp) for (let j = 0; j < mp.length; j++) { const f = o.morphTargetInfluences[j]; if (f) { const d = mp[j], u = g.morphTargetsRelative ? 0 : 1; v.x += f * (d.getX(i) - u * A.position.getX(i)); v.y += f * (d.getY(i) - u * A.position.getY(i)); v.z += f * (d.getZ(i) - u * A.position.getZ(i)); } } v.applyMatrix4(m).toArray(P, (b + i) * 3);
      if (N) v.fromBufferAttribute(S, i).applyMatrix3(nm).normalize().toArray(N, (b + i) * 3); if (a) for (let j = 0; j < 4; j++) { J[(b + i) * 4 + j] = bone < 0 ? A.skinIndex.getComponent(i, j) : j ? 0 : bone; W[(b + i) * 4 + j] = bone < 0 ? A.skinWeight.getComponent(i, j) : j ? 0 : 1; }
    }
    const e = cnt(o), at = i => b + (g.index ? g.index.getX(i) : i); for (let i = 0; i < e; i++) I[k++] = at(i); if (dbl(o)) for (let i = 0; i < e; i += 3) { I[k++] = at(i); I[k++] = at(i + 2); I[k++] = at(i + 1); } b += c;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (N) g.setAttribute('aSmooth', new THREE.BufferAttribute(N, 3)); if (a) { g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); } g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
const skinned = (g, mat, a, name) => { const m = new THREE.SkinnedMesh(g, mat); m.name = name; m.userData.artOutline = m.userData.artSkip = true; m.frustumCulled = m.receiveShadow = m.castShadow = false; m.position.copy(a.position); m.quaternion.copy(a.quaternion); m.scale.copy(a.scale); a.parent.add(m); m.bind(a.skeleton, a.bindMatrix); return m; };
// 只投影子的東西：材質平常關著，只有畫影子那一趟才打開，所以主畫面一次都不畫
let SHADE = null;
export function shadeMat(E) { if (SHADE) return SHADE; const m = SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), sm = E.renderer.shadowMap, was = sm.render; m.name = 'shade'; m.visible = false; sm.render = (...a) => { m.visible = true; try { was.apply(sm, a); } finally { m.visible = false; } }; return m; }
/** 不會動的東西合成一塊專門投影子，本體就不用再各投一次 */
export function shadeStatic(E, list) {
  const M = list.filter(o => o.isMesh && o.castShadow); if (!M.length) return null; for (const o of M) o.updateWorldMatrix(true, false); const m = new THREE.Mesh(pack(M, null, false, true), shadeMat(E)); m.name = 'shade'; m.castShadow = true; m.receiveShadow = m.frustumCulled = false; m.userData.artSkip = true; for (const o of M) o.castShadow = false; return m;
}
/** 一個人（連身上不會拿掉的兵器）合成一塊投影子，輪廓一樣。換了衣服再叫一次就重做 */
export function shadeBody(E, root) {
  const old = root.userData.shade; if (old) { old.m.removeFromParent(); old.m.geometry.dispose(); for (const o of old.from) o.castShadow = true; root.userData.shade = null; } let a = null; const M = []; root.updateMatrixWorld(true); root.traverse(o => { if (o.isMesh && o.castShadow && o.visible && !line(o) && o.isSkinnedMesh) { a ||= o; if (sameRig(o, a)) M.push(o); } });
  if (root.userData.shadeAll && a) root.traverse(o => { if (!o.isMesh || !o.castShadow || !o.visible || o.isSkinnedMesh || line(o)) return; let z = o; while (z && !z.isBone) z = z.parent; if (a.skeleton.bones.includes(z)) M.push(o); }); if (M.length < 2) return; const m = skinned(pack(M, a, false, true), shadeMat(E), a, 'shade'); m.castShadow = true; for (const o of M) o.castShadow = false; root.userData.shade = { m, from: M };
}
/** 身上每件衣服的外框合成一條（會變形的手、會換來換去的弩照舊自己畫）。換了衣服再叫一次就重做 */
export function joinInk(root) {
  const old = root.userData.ink; if (old) { old.m.removeFromParent(); old.m.geometry.dispose(); for (const o of old.from) o.layers.mask = 1; root.userData.ink = null; } let a = null; const M = [];
  root.traverse(o => { if (!o.isSkinnedMesh || !line(o) || o.name === 'shade' || o.morphTargetInfluences?.length || !o.geometry.attributes.aSmooth) return; for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return; a ||= o; if (sameRig(o, a) && o.material.uniforms?.uPx?.value === a.material.uniforms?.uPx?.value) M.push(o); }); if (M.length < 2) return;
  const host = line(a) && a.parent.isMesh ? a.parent : a, m = skinned(pack(M, a, true), a.material, host, 'ink'); for (const o of M) o.layers.mask = 0; root.userData.ink = { m, from: M };
}
/** 兵器和布穗：本體材質不同（鐵、布）照舊分開畫，兩條外框合成一條 */
export function joinPole(root) {
  const L = [], n = o => o.geometry.attributes.position.count; root.updateMatrixWorld(true); root.traverse(o => { const c = o.isMesh && !o.isSkinnedMesh && !line(o) && o.visible && o.children.find(line); if (c) L.push(c); }); const a = L.sort((x, y) => n(y) - n(x))[0], M = L.filter(o => near(o.matrixWorld, a.matrixWorld) && o.geometry.attributes.aSmooth && !!o.geometry.index === !!a.geometry.index); if (M.length < 2) return;
  const g = mergeGeometries(M.map(o => { const q = o.geometry.clone(); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'aSmooth'].includes(k)) q.deleteAttribute(k); return q; })); if (!g) return; a.geometry = g; for (const o of M) if (o !== a) o.removeFromParent();
}
/** 手一直握著兵器，握拳的樣子不會變：直接定住，就能跟手臂合成一塊（外框也是） */
export function settleGrip(root) {
  root.traverse(o => { const D = o.morphTargetDictionary, A = o.geometry?.morphAttributes; if (!o.isSkinnedMesh || line(o) || D?.grip === undefined || Object.keys(D).length > 1 || !o.geometry.morphTargetsRelative) return; const g = o.geometry.clone(); for (const k of ['position', 'normal']) { const d = A[k]?.[D.grip], p = g.attributes[k]; if (d) for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + d.getX(i), p.getY(i) + d.getY(i), p.getZ(i) + d.getZ(i)); } g.morphAttributes = {}; for (const q of [o, ...o.children.filter(line)]) { q.geometry = g; q.morphTargetInfluences = q.morphTargetDictionary = undefined; } });
}
/** 幾處一樣的火焰一次畫完。火焰的著色器只認物件自己的位置，換成每一份的位置；對不上的畫風回傳 null，照舊一處一處畫 */
export function joinFire(list) {
  const a = list[0], s = a?.material.vertexShader; if (!s?.includes('modelMatrix') || list.some(o => o.material !== a.material || o.geometry !== a.geometry)) return null; const mat = a.material.clone(); mat.uniforms = a.material.uniforms; mat.vertexShader = s.replace(/void\s+main\s*\(\s*\)\s*\{/, x => x + 'mat4 artM=modelMatrix*instanceMatrix;').replace(/\bmodelMatrix\b(?!\*instanceMatrix)/g, 'artM');
  const m = new THREE.InstancedMesh(a.geometry, mat, list.length); m.name = 'fires'; m.renderOrder = a.renderOrder; m.frustumCulled = m.castShadow = m.receiveShadow = false; m.userData.kind = 'fire'; m.userData.artSkip = true; const at = list.map(o => { o.updateWorldMatrix(true, false); const w = o.matrixWorld.clone(), p = new THREE.Vector3().setFromMatrixPosition(w); o.removeFromParent(); return { w, p }; }).sort((x, y) => x.p.z - y.p.z);
  return { m, see(fr, sp) { let n = 0; for (const o of at) { sp.center.copy(o.p); sp.radius = 1.1; if (fr.intersectsSphere(sp)) m.setMatrixAt(n++, o.w); } m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } };
}
/** 打碎的木片、陶片：最多 8 塊，頂點直接算好放進同一個網格，一次繪製。每塊是 { k 第幾種, m 位置和角度 } */
export class Bits {
  constructor(list, cap = 8) {
    this.src = list.map(({ mesh, home }) => { const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, a = g.attributes; return { p: a.position, n: a.normal, c: a.color, home }; }); const max = Math.max(...this.src.map(s => s.p.count)) * cap, cs = this.src[0].c?.itemSize || 0, g = new THREE.BufferGeometry(), at = (k, n) => { const a = new THREE.BufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.P = at('position', 3); this.N = at('normal', 3); this.C = cs ? at('color', cs) : null; this.mesh = new THREE.Mesh(g, list[0].mesh.material); this.mesh.name = 'bits'; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  draw(live) {
    this.mesh.visible = live.length > 0; if (!live.length) return; let j = 0; const { P, N, C } = this;
    for (const b of live) { const s = this.src[b.k]; b.m.updateMatrix(); _n.getNormalMatrix(b.m.matrix); for (let i = 0; i < s.p.count; i++, j++) { _a.fromBufferAttribute(s.p, i).applyMatrix4(b.m.matrix); P.setXYZ(j, _a.x, _a.y, _a.z); _a.fromBufferAttribute(s.n, i).applyMatrix3(_n).normalize(); N.setXYZ(j, _a.x, _a.y, _a.z); if (C) { C.setX(j, s.c.getX(i)); C.setY(j, s.c.getY(i)); C.setZ(j, s.c.getZ(i)); if (C.itemSize > 3) C.setW(j, s.c.getW(i)); } } }
    this.mesh.geometry.setDrawRange(0, j); P.needsUpdate = N.needsUpdate = true; if (C) C.needsUpdate = true;
  }
}
const _a = new THREE.Vector3(), _n = new THREE.Matrix3();
/** 主角腳下：只有一條青白細圈（外緣包深藍邊，在橘色地面上才看得到），中間全透明。環在正前方（z+）開一個缺口，缺口外有一個小尖角指出去。一次繪製 */
export function footGeo() {
  const P = [], C = [], I = [], add = (pts, col) => { const b = P.length / 3; for (const [x, z] of pts) { P.push(x, 0, z); C.push(...col); } return b; }, dk = [.018, .046, .068], hi = [.42, 1, .88, 1], seg = 40, gap = .52;
  for (const [r0, r1, col] of [[.575, .735, [...dk, .8]], [.6, .69, hi]]) { const b = P.length / 3; for (let i = 0; i <= seg; i++) { const a = gap + (6.2832 - gap * 2) * i / seg; add([[Math.sin(a) * r0, Math.cos(a) * r0], [Math.sin(a) * r1, Math.cos(a) * r1]], col); } for (let i = 0; i < seg; i++) { const k = b + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  { const b = add([[-.17, .74], [.17, .74], [0, 1.02]], hi); I.push(b, b + 2, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); return g;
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
