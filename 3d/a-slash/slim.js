// 少畫幾次、畫面不變：同材質的衣服合成一塊、外框合成一條、影子合成一塊；場景的影子、火把、碎片也合起來。
// 零件名字不限：舊主角 10 塊（arms、belt、body…）、新主角 5 塊（hero、hero_head、hero_wrap、hero_cloth、hero_hair，wrap 可以沒有）、關羽他們的 xxx_cloth 都吃，少哪一塊就跳過。
// 會動的臉和手（表情、握拳）合進外框之後照樣會動。身上的裝備（胸甲、護臂、頭盔、肩甲）跟身體同骨架，也一起合進去。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const line = o => o.userData.artOutline, dyed = o => !!o.geometry.morphAttributes.position, near = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-4);
/** 兩塊蒙皮的骨頭順序、位置都一樣 */
export const sameRig = (o, a) => near(o.bindMatrix, a.bindMatrix) && o.skeleton.bones.length === a.skeleton.bones.length && o.skeleton.bones.every((b, i) => b === a.skeleton.bones[i] && near(o.skeleton.boneInverses[i], a.skeleton.boneInverses[i]));
const group = (L, same) => { const out = []; for (const o of L) { const g = out.find(g => same(o, g[0])); if (g) g.push(o); else out.push([o]); } return out; };
const count = g => (g.index || g.attributes.position).count;

// 只投影子的東西：材質平常關著，只有畫影子那一趟才打開，所以主畫面一次都不畫。單面、雙面（薄布、葉子）各一種，投出來的影子和原本一模一樣
let SHADE = null; const thin = o => o.material.side === THREE.DoubleSide;
function shadeMat(E, two) {
  if (!SHADE) { SHADE = [THREE.FrontSide, THREE.DoubleSide].map(side => Object.assign(new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false }), { name: 'shade', visible: false })); const sm = E.renderer.shadowMap, was = sm.render, on = v => { for (const m of SHADE) m.visible = v; }; sm.render = (...a) => { on(true); try { was.apply(sm, a); } finally { on(false); } }; } return SHADE[+two];
}

// 幾塊同骨架的蒙皮抄成一塊。ink＝外框（多抄外框方向，臉和手的變形也一起帶著，名字不同的變形併成一份清單）；不是 ink＝影子，只抄位置
function pack(M, ink) {
  let n = 0, t = 0; for (const o of M) { n += o.geometry.attributes.position.count; t += count(o.geometry); }
  const g = new THREE.BufferGeometry(), at = (k, s, A = Float32Array) => { const a = new THREE.BufferAttribute(new A(n * s), s); g.setAttribute(k, a); return a; }, D = { position: at('position', 3), skinIndex: at('skinIndex', 4, Uint16Array), skinWeight: at('skinWeight', 4) }, I = new Uint32Array(t); if (ink) D.aSmooth = at('aSmooth', 3);
  const names = ink ? [...new Set(M.flatMap(o => dyed(o) ? Object.keys(o.morphTargetDictionary) : []))] : [], kinds = ['position', 'normal'].filter(k => names.length && M.some(o => o.geometry.morphAttributes[k])), F = {}; for (const k of kinds) F[k] = names.map(m => { const a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); a.name = m; return a; });
  let b = 0, k = 0; for (const o of M) {
    const q = o.geometry, c = q.attributes.position.count, e = count(q), ix = i => b + (q.index ? q.index.getX(i) : i); for (const s in D) { const a = q.attributes[s], d = D[s]; for (let i = 0; i < c; i++) for (let j = 0; j < d.itemSize; j++) d.setComponent(b + i, j, a.getComponent(i, j)); }
    for (const s of kinds) names.forEach((m, r) => { const a = dyed(o) && q.morphAttributes[s]?.[o.morphTargetDictionary[m]]; if (a) for (let i = 0; i < c; i++) F[s][r].setXYZ(b + i, a.getX(i), a.getY(i), a.getZ(i)); });
    for (let i = 0; i < e; i++) I[k++] = ix(i); b += c;
  }
  if (names.length) { Object.assign(g.morphAttributes, F); g.morphTargetsRelative = true; } g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}

// 能合成一條的外框：同骨架、同粗細、同顏色
const U = o => [o.material.uniforms.uPx.value, o.material.uniforms.uC?.value.getHex(), o.material.side, o.material.vertexShader.length].join('|'), inky = o => o.geometry.attributes.aSmooth && !o.material.vertexColors && o.material.uniforms?.uPx && (!dyed(o) || o.geometry.morphTargetsRelative), sameInk = (o, a) => U(o) === U(a) && sameRig(o, a);
// 同一種材質（被閃光換成自己一份的也算）
const matKey = m => { const { kind, opts } = m.userData; return !kind ? m.uuid : kind + JSON.stringify({ ...opts, unique: undefined }, function (k) { const v = this[k]; return v?.isTexture ? v.uuid : v?.isColor ? v.getHex() : v; }); };
const sig = o => [matKey(o.material), !!o.geometry.index, Object.keys(o.geometry.attributes).sort()].join('|');
const fuse = l => { for (const o of l) o.geometry.morphTargetsRelative = false; return mergeGeometries(l.map(o => o.geometry)); };
// 合好的形狀存起來：同一組零件只算一次，換裝、重生都不用再算
const DONE = new Map(), once = (k, l, fn) => { l.sort((a, b) => a.geometry.uuid < b.geometry.uuid ? -1 : 1); k += l.map(o => o.geometry.uuid).join(); let g = DONE.get(k); if (g === undefined) DONE.set(k, g = fn(l)); return g; };
/** 照「現在看得到的零件」把一個人整理一次：身體和身上的裝備一起，外框合一條、影子合一塊、同材質的布合一塊。被裝備蓋掉的零件（胸甲蓋短袍、頭盔蓋頭髮）不會合進去，所以不會留下看不見的頭髮的影子。披風的骨架不一樣，自己一塊；手上的兵器是硬的，也自己一塊 */
function tidy(c) {
  if (c.slimWait) return; c.slimDue = false; c.cloak?.fit(); for (const m of c.slims || []) m.removeFromParent(); c.slims = [];
  const gear = new Set(Object.values(c.equipped).flatMap(e => e.parts)), worn = o => { for (let p = o; p && p !== c.rig; p = p.parent) if (gear.has(p)) return true; return false; }, body = [], lines = [];
  c.rig.traverse(o => { if (!o.isMesh) return; if (line(o)) lines.push(o); else if (o.isSkinnedMesh && !Array.isArray(o.material)) { o.layers.mask = 1; o.castShadow = o.userData.cast ??= o.castShadow; if (o.visible) body.push(o); } }); if (!body.length) return;
  const plain = lines.every(worn), ink = []; for (const o of lines) { o.castShadow = false; o.layers.mask = 1; if (plain || /^(belt|handL)/.test(o.parent.name)) o.visible = false; else if (o.isSkinnedMesh && o.visible && (!o.parent.isMesh || o.parent.visible) && inky(o)) ink.push(o); }      // 沒有外框的人（關羽、張飛），兵器也不描；舊主角的腰帶、左手本來就不描邊
  const add = (l, k, fn, mat, name) => { const g = l.length > 1 && once(k, l, fn); if (!g) return null; const m = new THREE.SkinnedMesh(g, mat(l[0])); m.name = name; m.userData.artOutline = m.userData.artSkip = true; m.frustumCulled = m.receiveShadow = m.castShadow = false; body[0].parent.add(m); m.bind(l[0].skeleton, l[0].bindMatrix); c.slims.push(m); return m; };
  for (const l of group(ink, sameInk)) { const m = add(l, 'ink', l => pack(l, true), o => o.material, 'ink'); if (!m) continue; for (const o of l) o.layers.mask = 0; for (const k in m.morphTargetDictionary || {}) { const o = l.find(o => o.morphTargetDictionary?.[k] !== undefined); m.morphTargetInfluences[m.morphTargetDictionary[k]] = o.morphTargetInfluences[o.morphTargetDictionary[k]]; } }
  for (const l of group(body.filter(o => o.castShadow), (o, a) => thin(o) === thin(a) && sameRig(o, a))) { const m = add(l, 'shade', l => pack(l, false), o => shadeMat(c.engine, thin(o)), 'shade'); if (!m) continue; m.castShadow = true; for (const o of l) o.castShadow = false; }
  for (const l of group(body.filter(o => !dyed(o)), (o, a) => sig(o) === sig(a) && sameRig(o, a))) { const m = add(l, 'join', fuse, o => o.material, 'join'); if (!m) continue; m.userData.artOutline = false; m.receiveShadow = true; for (const o of l) o.layers.mask = 0; }
  c._fm = c.mats = null;      // 臉的清單、閃光的清單重新找一次
}
/** 生出來的人叫一次，以後穿上、脫掉裝備都會自動整理。一次穿很多件：先 c.slimWait = true，穿完改回 false 再 c.tidy() */
export function slim(c) { if (c.type.crowd) return c; const off = c.unequip; c.tidy = () => tidy(c); c.unequip = slot => { if (slot === 'cape') c.cloak?.release(); off.call(c, slot); c.slimDue = true; queueMicrotask(() => { if (c.slimDue) tidy(c); }); }; c.on('equip', c.tidy); tidy(c); return c; }

/** 不會動的東西合成一塊專門投影子（薄的另外一塊），本體就不用再各投一次。list 可以有 InstancedMesh */
export function shadeStatic(E, list) {
  const G = new THREE.Group(), m = new THREE.Matrix4(), q = new THREE.Matrix4(), v = new THREE.Vector3();
  for (const M of group(list.filter(o => o.isMesh && o.castShadow), (o, a) => thin(o) === thin(a))) {
    const P = [], two = thin(M[0]); for (const o of M) { o.updateWorldMatrix(true, false); const a = o.geometry.attributes.position, e = count(o.geometry), ix = o.geometry.index; for (let r = 0; r < (o.isInstancedMesh ? o.count : 1); r++) { m.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(r, q); m.multiply(q); } for (let i = 0; i < e; i++) { v.fromBufferAttribute(a, ix ? ix.getX(i) : i).applyMatrix4(m); P.push(v.x, v.y, v.z); } } o.castShadow = false; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const s = new THREE.Mesh(g, shadeMat(E, two)); s.name = 'shade'; s.castShadow = true; s.receiveShadow = s.frustumCulled = false; s.userData.artSkip = true; G.add(s);
  }
  return G;
}
/** 幾處一樣的火把一次畫完。火焰的著色器只認物件自己的位置，換成每一份的位置；對不上的畫風回傳 null，照舊一處一處畫 */
export function joinFire(list) {
  const a = list[0], s = a?.material.vertexShader; if (!s?.includes('modelMatrix') || list.some(o => o.material !== a.material || o.geometry !== a.geometry)) return null; const mat = a.material.clone(); mat.uniforms = a.material.uniforms; mat.vertexShader = s.replace(/void\s+main\s*\(\s*\)\s*\{/, x => x + 'mat4 artM=modelMatrix*instanceMatrix;').replace(/\bmodelMatrix\b(?!\*instanceMatrix)/g, 'artM');
  const m = new THREE.InstancedMesh(a.geometry, mat, list.length); m.name = 'fires'; m.renderOrder = a.renderOrder; m.frustumCulled = m.castShadow = m.receiveShadow = false; m.userData.kind = 'fire'; m.userData.artSkip = true; list.forEach((o, i) => { o.updateWorldMatrix(true, false); m.setMatrixAt(i, o.matrixWorld); o.removeFromParent(); }); return m;
}
/** 打碎的木板、麻袋、陶片：每一片當成一根「骨頭」，同材質的不管幾片都一次畫完。take() 拿一套出來飛，飛完 free(片) 還回來 */
export class Chips {
  constructor(E, list, sets) {
    this.sets = Array.from({ length: sets }, () => ({ on: 0, b: list.map(({ mesh, home }) => { const b = new THREE.Bone(); b.userData = { q: mesh.quaternion.clone(), s: mesh.scale.x, home }; b.scale.setScalar(0); b.updateMatrixWorld(true); return b; }) })); const bones = this.sets.flatMap(s => s.b), by = new Map(), m4 = new THREE.Matrix4();
    list.forEach(({ mesh }, k) => { mesh.updateMatrixWorld(true); m4.copy(mesh.matrixWorld).invert(); mesh.traverse(o => { if (!o.isMesh || line(o)) return; let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(m4, o.matrixWorld)); (by.get(o.material) || by.set(o.material, []).get(o.material)).push({ g, k }); }); }); const sk = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    this.mesh = [...by].map(([src, L]) => {
      const keep = Object.keys(L[0].g.attributes).filter(k => L.every(e => e.g.attributes[k])), all = []; for (let s = 0; s < sets; s++) for (const { g, k } of L) { const q = new THREE.BufferGeometry(), n = g.attributes.position.count, J = new Uint16Array(n * 4), W = new Float32Array(n * 4); for (const a of keep) q.setAttribute(a, g.attributes[a]); for (let i = 0; i < n; i++) { J[i * 4] = s * list.length + k; W[i * 4] = 1; } q.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); all.push(q); }
      const d = src.userData, mat = E.art.material && d.kind ? E.art.material(d.kind, { ...d.opts, unique: true }) : src, m = new THREE.SkinnedMesh(mergeGeometries(all), mat); m.name = 'chips'; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.bind(sk, new THREE.Matrix4()); m.userData.one = m.geometry.attributes.position.count / sets; E.stage.add(m); return m;      // 材質自己一份：同一個材質輪流畫有骨頭和沒骨頭的東西，每張畫面都要重選著色器
    });
  }
  take() { const s = this.sets.find(s => !s.on) || null; if (!s) return []; s.on = s.b.length; for (const b of s.b) { b.quaternion.copy(b.userData.q); b.scale.setScalar(b.userData.s); b.userData.free = () => { b.userData.free = null; b.scale.setScalar(0); b.updateMatrixWorld(true); s.on--; this.show(); }; } this.show(); return s.b; }
  // 只畫到「正在飛的最後一套」為止
  show() { let n = 0; this.sets.forEach((s, i) => { if (s.on) n = i + 1; }); for (const m of this.mesh) { m.visible = n > 0; m.geometry.setDrawRange(0, m.userData.one * n); } }
}
