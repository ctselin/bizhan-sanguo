// 有外擴外框的美術（美漫、賽璐璐）：一個人身上每個部位、每件裝備都各畫一次外框。這裡把同一副骨架的外框合成一件，一次畫完。
// 換裝以後再叫一次就會重做。骨架對不上的、會變形的（手）照舊自己畫。
import { THREE } from '../core/engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const same = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-4), ATT = [['position', 3, Float32Array], ['aSmooth', 3, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]];
// rigid＝手上的兵器也併進來（給一串物件就只併那幾個）。far＝遠鏡頭用：會變形的（手、臉、頭髮）照現在的樣子併進來，近鏡頭不要開
// tools＝{ 名字: [物件…] }：同一隻手輪流拿的東西全部先併好，inkTool(root, 名字) 只換尾巴那一段，不用重做；沒拿到的不畫。同一件可以列在好幾個名字底下（盾：拿劍、拿斧都在手上）
export function joinInk(root, g, rigid = false, { far = false, tools = null } = {}) {
  if (g && root.userData.inkBy !== g) { root.userData.inkBy = g; root.userData.inkOwn = g.own({ dispose: () => dropInk(root) }); }
  const old = root.userData.ink; if (old) { old.m.removeFromParent(); old.m.geometry.dispose(); for (const o of old.from) o.layers.mask = 1; root.userData.ink = null; }
  const L = []; root.traverse(o => { if (o.isSkinnedMesh && o.userData.artOutline && (far || !o.morphTargetInfluences?.length) && o.geometry.attributes.aSmooth) { let p = o.parent, on = true; while (p && p !== root) { on &&= p.visible; p = p.parent; } if (on) L.push(o); } });
  const a = L[0]; if (!a) return 0; const M = L.filter(o => o.skeleton.bones.length === a.skeleton.bones.length && o.skeleton.bones.every((b, i) => b === a.skeleton.bones[i] && same(o.skeleton.boneInverses[i], a.skeleton.boneInverses[i])) && same(o.bindMatrix, a.bindMatrix)), X = []; if (rigid) for (const t of Array.isArray(rigid) ? rigid : [root]) t.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.userData.artOutline) { const q = skinRigid(o, a.skeleton, a.bindMatrix); if (q) { X.push(q); M.push(o); } } });
  const T = {}, n0 = M.length; for (const k in tools || {}) { const I = T[k] = []; for (const t of tools[k]) t?.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || !o.userData.artOutline) return; const i = M.indexOf(o); if (i >= 0) { if (i >= n0) I.push(i); return; } const q = skinRigid(o, a.skeleton, a.bindMatrix); if (q) { I.push(M.length); X.push(q); M.push(o); } }); } if (M.length < 2) return 0;
  const cnt = M.map(o => (o.geometry.index || o.geometry.attributes.position).count);
  const geo = mergeGeometries(M.map(o => { if (!o.isSkinnedMesh) return X.shift(); const s = o.geometry, g = new THREE.BufferGeometry(); for (const [k, n, T] of ATT) { const q = s.attributes[k], v = new T(q.count * n), D = k === 'position' && o.morphTargetInfluences?.length ? s.morphAttributes.position : null; for (let i = 0; i < q.count; i++) for (let j = 0; j < n; j++) { let x = q.getComponent(i, j); if (D) for (let d = 0; d < D.length; d++) { const w = o.morphTargetInfluences[d]; if (w) x += (D[d].getComponent(i, j) - (s.morphTargetsRelative ? 0 : q.getComponent(i, j))) * w; } v[i * n + j] = x; } g.setAttribute(k, new THREE.BufferAttribute(v, n)); } g.setIndex(s.index ? [...s.index.array] : [...Array(s.attributes.position.count).keys()]); return g; }));
  if (!geo) return 0; let pick = null;
  if (tools) { const all = geo.index.array, sum = [0]; for (const c of cnt) sum.push(sum.at(-1) + c); const base = sum[n0], seg = {}; let big = 0; for (const k in T) { seg[k] = T[k].flatMap(i => [...all.subarray(sum[i], sum[i + 1])]); big = Math.max(big, seg[k].length); } const ix = new all.constructor(base + big); ix.set(all.subarray(0, base)); const at = new THREE.BufferAttribute(ix, 1); at.setUsage(THREE.DynamicDrawUsage); geo.setIndex(at); pick = k => { const q = seg[k]; if (q?.length) { ix.set(q, base); at.clearUpdateRanges(); at.addUpdateRange(base, q.length); at.needsUpdate = true; } geo.setDrawRange(0, base + (q?.length || 0)); }; }
  const m = new THREE.SkinnedMesh(geo, a.material), p = a.parent; m.name = 'ink'; m.userData.artOutline = true; m.castShadow = m.receiveShadow = false; m.frustumCulled = false; m.position.copy(p.position); m.quaternion.copy(p.quaternion); m.scale.copy(p.scale); p.parent.add(m); m.bind(a.skeleton, a.bindMatrix); for (const o of M) o.layers.mask = 0; root.userData.ink = { m, from: M, pick }; return M.length;
}
export const inkTool = (root, k) => root?.userData.ink?.pick?.(k);
export const dropInk = root => { const q = root?.userData.ink; if (q) { q.m.removeFromParent(); q.m.geometry.dispose(); root.userData.ink = null; } };

// 人先離場、這一局還沒完（波才每次重試都重生一個）：替他合出來的網格現在就丟，別留到整局結束。模型、貼圖、材質是大家共用的，不動
export function dropJoined(root, g) { const u = root.userData, S = u.skins || {}; if (u.inkOwn) { g.disown(u.inkOwn); u.inkOwn = u.inkBy = null; } for (const k in S) { S[k].m.removeFromParent(); g.disown(S[k].m.geometry); delete S[k]; } }

// 同一副骨架、同一張貼圖的幾塊合成一件，一次畫完（用第一塊的材質）。loose＝材質種類可以不同（皮和布），貼圖還是要同一張
export function joinSkin(root, names, g, loose) {
  const S = root.userData.skins ||= {}, old = S[names[0]]; if (old) { old.m.removeFromParent(); old.m.geometry.dispose(); for (const o of old.from) o.layers.mask = 1; delete S[names[0]]; }      // 人偶會回收再用：先還原再合，不會疊兩層
  const by = {}; root.traverse(o => { if (o.isSkinnedMesh) by[o.name] ||= o; }); const M = names.map(n => by[n]).filter(o => o && o.visible), a = M[0], src = o => o.material.map?.source; if (M.length < 2) return null;
  if (M.some(o => (loose ? !src(o) || src(o) !== src(a) : o.material !== a.material) || o.skeleton.bones.length !== a.skeleton.bones.length || o.skeleton.bones.some((b, i) => b !== a.skeleton.bones[i] || !same(o.skeleton.boneInverses[i], a.skeleton.boneInverses[i])) || !same(o.bindMatrix, a.bindMatrix) || o.morphTargetInfluences?.length)) return null;
  const K = Object.keys(a.geometry.attributes).filter(k => M.every(o => o.geometry.attributes[k])), geo = mergeGeometries(M.map(o => { const q = o.geometry.index ? o.geometry.clone() : o.geometry.clone().setIndex([...Array(o.geometry.attributes.position.count).keys()]); for (const k of Object.keys(q.attributes)) if (!K.includes(k)) q.deleteAttribute(k); q.morphAttributes = {}; return q; })); if (!geo) return null;
  const m = new THREE.SkinnedMesh(g.own(geo), a.material); m.name = 'c_' + names[0]; m.castShadow = false; m.receiveShadow = a.receiveShadow; m.frustumCulled = false; m.position.copy(a.position); m.quaternion.copy(a.quaternion); m.scale.copy(a.scale); a.parent.add(m); m.bind(a.skeleton, a.bindMatrix); for (const o of M) o.layers.mask = 0; S[names[0]] = { m, from: M }; return m;
}
// 掛在手上的兵器（不是蒙皮）也把外框併進人的外框：把它的頂點換算到綁定姿勢，整塊跟著那根骨頭走
export function skinRigid(o, skel, bind) {
  let b = o; while (b && !b.isBone) b = b.parent; const i = skel.bones.indexOf(b); if (i < 0) return null; o.updateWorldMatrix(true, false); const m = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(o.matrixWorld).premultiply(new THREE.Matrix4().copy(skel.boneInverses[i]).invert()).premultiply(new THREE.Matrix4().copy(bind).invert()), s = o.geometry, n = s.attributes.position.count, q = new THREE.BufferGeometry(), N = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
  const P = new Float32Array(n * 3), A = new Float32Array(n * 3), I = new Uint16Array(n * 4), W = new Float32Array(n * 4), S = s.attributes.aSmooth || s.attributes.normal; for (let k = 0; k < n; k++) { v.fromBufferAttribute(s.attributes.position, k).applyMatrix4(m).toArray(P, k * 3); v.fromBufferAttribute(S, k).applyMatrix3(N).normalize().toArray(A, k * 3); I[k * 4] = i; W[k * 4] = 1; }
  q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('aSmooth', new THREE.BufferAttribute(A, 3)); q.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); q.setIndex(s.index ? [...s.index.array] : [...Array(n).keys()]); return q;
}
