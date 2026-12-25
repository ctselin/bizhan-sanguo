// 場景：穎川黃昏的麥田、土路、黃巾軍營門。中間可走的地方保持乾淨，東西都放在邊上。
import * as THREE from 'three';
import { Instances, mergeStatic } from '../core/engine.js';
import { FIELD } from './tune.js';
import { shadeStatic, joinFire } from './slim.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const N = (x, z) => Math.sin(x * .31 + z * .17) * .5 + Math.sin(x * .13 - z * .23 + 2) * .5 + Math.sin(x * .71 + 1.3) * Math.sin(z * .57) * .35;
// 場邊的糧車、草堆、木箱：[x, z, 佔地半徑]。放人的時候要避開，不然會生在車子後面走不出來
const BLOCKS = [[-10.3, 1.5, 2], [10.6, -22, 2], [11.2, 16, 1.3], [-11.6, -20, 1.3], [11, 2.7, 1.4], [-11.4, 7.6, .6], [11.4, 7.6, .6]];
export function clearSpot(p, z0, z1) { for (const [x, z, r] of BLOCKS) if (Math.abs(p.x - x) < r + .6 && Math.abs(p.z - z) < r + .7) { const lo = z - r - .8, hi = z + r + .8; p.z = lo > z0 + .8 ? lo : Math.min(hi, z1 - .8); p.x = Math.max(-10.9, Math.min(10.9, p.x)); } return p; }
export const MOUNDS = [{ x: -7.6, z: -8.6 }, { x: 7.4, z: -9.6 }], MR = 3.3, MH = 1.05;
// 地面高度：場內平的（只有兩個弓手土坡），場外慢慢起伏
export function ground(x, z) {
  let y = 0; for (const m of MOUNDS) { const d = Math.hypot(x - m.x, z - m.z); if (d < MR) y = Math.max(y, MH * sm(MR, MR * .28, d)); }
  const out = Math.max(Math.abs(x) - FIELD.x - 1, z - FIELD.start - 5, FIELD.end - 12 - z); if (out > 0) y += sm(0, 22, out) * (1.1 + N(x, z) * 1.2) * Math.min(1, out / 9); return y;
}
export async function buildStage(engine, W, physics, rng, { nozh }) {
  const S = engine.stage, X = FIELD.x, back = [];      // back：打敵將時已經遠在背後的東西，不畫
  // ── 地面：場內格子密、場外疏。頂點色 R＝草
  { const ax = [], az = []; for (let x = -90; x <= 90; x += Math.abs(x) < 15 ? 1.35 : Math.abs(x) < 30 ? 4 : 10) ax.push(x); for (let z = -90; z <= 90; z += z > -14 && z < -4 ? 1.1 : z > -36 && z < 32 ? 2.2 : 9) az.push(z);
    const P = [], C = [], U = [], I = [], w = ax.length; for (const z of az) for (const x of ax) { const road = Math.sin(z * .07) * 1.6, d = Math.abs(x - road), n = N(x * 1.7, z * 1.7); P.push(x, ground(x, z), z); U.push(x / 4, z / 4); const g = Math.min(1, sm(2.4, 6.5, d + n * 1.3) * .62 + sm(X - 1.5, X + 1.5, Math.abs(x)) * .3); C.push(g, .15 + .1 * n, 0); }
    for (let j = 0; j < az.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, engine.mat('ground', { splat: true, vertexColors: true })); m.receiveShadow = true; m.name = 'ground'; S.add(m); }
  // ── 麥田：靠場邊兩排是真麥穗，後面用便宜的草叢放大撐滿
  const put = (id, list, { shadow = false, color = null, name = id, extra } = {}) => { if (!list.length) return []; return W.geos(id, 'body', extra).map(({ geometry, material }) => { const m = new Instances(geometry.clone(), material, list.length, { shadow, color: !!color }); for (const [x, y, z, r, s, c] of list) m.add(x, y, z, r, s, c); m.name = name; S.add(m); return m; }); };
  const R = (a, b) => a + rng.next() * (b - a);
  for (const side of [-1, 1]) for (let c = 0, near = [], far = []; c < 4; c++) { const z0 = FIELD.start + 6 - c * 17;      // 麥田：起點後面一塊、其餘一塊（鏡頭低，看得遠，切太碎會多很多次繪製）
     for (let k = 0; k < 7; k++) { const x = side * (X + 1 + (k % 2) * .75 + R(-.2, .2)), z = z0 - k * 2.42 + R(-.3, .3); near.push([x, ground(x, z), z, R(0, 6.28), R(1.15, 1.5)]); } for (let i = 0; i < 38; i++) { const x = side * (X + 2.4 + rng.next() ** 1.4 * 17), z = z0 - R(0, 17); far.push([x, ground(x, z) - .05, z, R(0, 6.28), R(2.1, 3.3)]); } if (c === 1 || c === 2) continue; const A2 = [put('mai', near, { name: 'wheat' }), put('cao', far, { name: 'wheatfar', extra: { color: '#e9bd55' } })]; if (c === 0) back.push(...A2.flat()); near = []; far = []; }
  // 場內的草和小石頭：只放邊邊，不蓋住腳
  const tuft = [], peb = []; for (let i = 0; i < 46; i++) { const s = rng.chance(.5) ? 1 : -1, x = s * (X - rng.next() ** 1.8 * 7), z = R(FIELD.end, FIELD.start + 3); tuft.push([x, ground(x, z), z, R(0, 6.28), R(.45, .8)]); } for (let i = 0; i < 14; i++) { const x = (rng.chance(.5) ? 1 : -1) * R(8.5, X), z = R(FIELD.end, FIELD.start); peb.push([x, ground(x, z) - .08, z, R(0, 6.28), R(.16, .34)]); } put('cao', tuft, { name: 'tuft' });
  // ── 固定物件：同材質併成一塊
  const G = new THREE.Group(), GF = new THREE.Group(), A = (id, x, z, ry = 0, s = 1, y = null, w) => { const m = W.mesh(id, w); m.position.set(x, y ?? ground(x, z), z); m.rotation.y = ry; m.scale.setScalar(s); (z < FIELD.end - 3 || Math.abs(x) > 13.5 || id === 'shi2' ? GF : G).add(m); return m; };
  for (const [x, y, z, r, s] of peb) A('shi2', x, z, r, s, y);
  // 營門和木柵（−z 那一頭），越過第三段場地
  const ZG = FIELD.end - 6; A('men', 0, ZG); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) A('zha', s * (3.7 + i * 2.05), ZG + Math.sin(i) * .15, R(-.05, .05), 1.35); A('wanglou', -8.5, ZG - 4, .2, 1.05); A('wanglou', 9.5, ZG - 5, -.2, 1.05); for (const [x, z, r] of [[-15, ZG - 9, .4], [-6, ZG - 13, .1], [8, ZG - 12, -.3], [-19, -14, 1.25], [19.5, -20, -1.3]]) A('zhangpeng', x, z, r, 1.15);
  A('liangche', -10.3, 1.5, .5); A('liangche', 10.6, -22, 2.4); A('caodui', 11.2, 16, 1, .8); A('caodui', -11.6, -20, 2, .8); A('muxiang', 10.6, 2.2, .3); A('muxiang', 11.5, 2.9, 1.1); A('liangdai', 10.2, 3.4, .5); for (const [x, z, s] of [[-13.6, 20, 1.1], [14, 9, 1.3], [-14.4, -4, 1.2], [14.6, -13, 1]]) A('shi1', x, z, x, s);
  for (const [x, z, r, w = 1.3, d = 1.3] of [[-10.3, 1.5, .5, 2.2, 3.4], [10.6, -22, 2.4, 2.2, 3.4], [11.2, 16, 1, 1.8, 1.8], [-11.6, -20, 2, 1.8, 1.8], [11, 2.7, .3, 2, 2]]) physics.box({ x, z, w, d, h: 1.6, yaw: r, see: false, walk: false });
  for (const [x, z, id, s] of [[-24, 24, 'shu', 1.5], [23, 20, 'shu2', 1.4], [-27, 2, 'shu2', 1.6], [26, -2, 'shu', 1.5], [-24, -26, 'shu', 1.4], [25, -30, 'shu2', 1.5], [18, 31, 'kushu', 1.2]]) A(id, x, z, x * z, s);
  const far = W.mesh('yuanshan', 'all', { shadow: false }); far.position.y = -2; S.add(far);
  // ── 黃巾旗：真的會飄
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const k = cv.getContext('2d'); k.fillStyle = '#e9a920'; k.fillRect(0, 0, 256, 256); k.globalAlpha = .12; for (let i = 0; i < 60; i++) { k.fillStyle = i % 2 ? '#7a4a10' : '#fff0b0'; k.fillRect(0, rng.next() * 256, 256, 1 + rng.next() * 3); } k.globalAlpha = 1; k.fillStyle = '#2a1408'; if (nozh) { k.beginPath(); k.arc(128, 128, 58, 0, 7); k.fill(); k.fillStyle = '#e9a920'; k.beginPath(); k.arc(128, 128, 34, 0, 7); k.fill(); } else { k.font = '900 176px "Noto Serif TC","PMingLiU",serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('黃', 128, 138); }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const FL = [[-12.4, 12, .5, .8], [12.6, 5.5, -.4, .8], [-6.2, ZG + 1.5, .2, 1], [6.8, ZG + 1.5, .2, 1], [-12.6, -10, .6, .85], [12.4, -16, -.5, .85]], one = W.mesh('daqi'); W.setText(one, tx); one.updateMatrixWorld(true); const faces = []; one.traverse(m => { if (m.isMesh && m.userData.text) faces.push(m); });
  const flags = []; for (const f of faces) { const m = new Instances(f.geometry.clone().applyMatrix4(f.matrixWorld), f.material, FL.length, { shadow: true }); for (const [x, z, r, s] of FL) m.add(x, ground(x, z), z, r, s); m.name = 'flag'; S.add(m); flags.push(m); } for (const [x, z, r, s] of FL) A('daqi', x, z, r, s, null, 'body');
  // ── 火盆
  const fires = []; for (const [x, z] of [[-11.4, 7.6], [11.4, 7.6], [-4.6, ZG + 2.6], [4.6, ZG + 2.6]]) { A('huopen', x, z, 0, 1, 0); const f = engine.art.fire?.(1.0); if (f) { f.position.set(x, 1.28, z); S.add(f); fires.push(f.children[0]); } physics.cyl({ x, z, r: .4, h: 1.2, see: false }); }
  { const f = joinFire(fires); if (f) S.add(f); }
  // 場內的東西和旗子合成一塊投影子；本體和場外的一起照材質合併
  { const cast = [...flags]; G.traverse(o => { if (o.isMesh) { o.castShadow = true; cast.push(o); } }); S.add(shadeStatic(engine, cast)); G.add(...GF.children); S.add(mergeStatic(G, { shadow: false })); }
  // ── 段與段之間的拒馬
  const gates = FIELD.gates.map(z => { const L = []; for (let i = 0; i < 6; i++) L.push([-10 + i * 4, 0, z, R(-.06, .06), 1]); const mesh = put('juma', L, { shadow: z > 0, name: 'gate' }), solids = [physics.box({ x: 0, z, w: X * 2 + 1, d: 1, h: 1.4, see: false, walk: false })]; return { z, mesh, L, solids, open: false }; });
  back.push(...gates[0].mesh); return { gates, tx, back, wind: engine.art };
}
// 拒馬被劈開：中間三座碎成木條往前飛，兩邊的留著
export function openGate(engine, physics, W, g, fx, sfx) {
  if (g.open) return; g.open = true; for (const s of g.solids) physics.remove(s); g.solids = [physics.box({ x: -9, z: g.z, w: 7.4, d: 1, h: 1.4, see: false, walk: false }), physics.box({ x: 9, z: g.z, w: 7.4, d: 1, h: 1.4, see: false, walk: false })];
  for (const m of g.mesh) { m.clearAll(); g.L.forEach(([x, y, z, r, s], i) => { if (i !== 2 && i !== 3) m.add(x + Math.sign(x) * (Math.abs(x) < 7 ? .7 : 0), y, z, r + (Math.abs(x) < 7 ? Math.sign(x) * .35 : 0), s); }); m.instanceMatrix.needsUpdate = true; }
  // 碎木頭：12 塊只用兩種形狀，兩次就畫完（劈門時關羽和一整波敵人都在畫面上，繪製次數最緊）
  const bits = [], all = W.shards('juma').sort((a, b) => b.mesh.geometry.attributes.position.count - a.mesh.geometry.attributes.position.count).slice(0, 6), sets = [0, 1].map(k => { const { mesh } = all[k], im = new Instances(mesh.geometry, mesh.material, 6, { dynamic: true }); im.frustumCulled = false; engine.stage.add(im); for (let i = k; i < 6; i += 2) for (const cx of [-2, 2]) { const a = Math.random(), p = all[i].home.clone(); p.x += cx; p.z += g.z; bits.push({ im, id: im.add(p.x, p.y, p.z), p, q: new THREE.Euler(0, i * 1.1, i * .7), s: 1, z: 1 - i * .09, v: new THREE.Vector3(p.x * 1.1 + (a - .5) * 4, 4 + Math.random() * 4.5, -6 - Math.random() * 7), w: new THREE.Vector3(Math.random() * 9 - 4, Math.random() * 9 - 4, Math.random() * 9 - 4) }); } return im; });
  let t = 0; const off = engine.onTick(dt => { t += dt; for (const b of bits) { b.v.y -= 20 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < .06) { b.p.y = .06; b.v.y = Math.abs(b.v.y) > 2 ? -b.v.y * .3 : 0; b.v.x *= .6; b.v.z *= .6; b.w.multiplyScalar(.5); } b.q.x += b.w.x * dt; b.q.y += b.w.y * dt; b.q.z += b.w.z * dt; if (t > 2.2) b.s = Math.max(.001, 1 - (t - 2.2) / .5); b.im.set(b.id, b.p.x, b.p.y, b.p.z, b.q, b.s * b.z); } if (t > 2.7) { off(); for (const im of sets) { im.removeFromParent(); im.dispose(); } } });
  for (const x of [-2, 0, 2]) { if (!x) fx.crack({ x, y: 0, z: g.z }, { r: 1.4, level: 2 }); fx.hit({ x, y: .9, z: g.z }, { x: 0, y: .3, z: 1 }, x ? 2 : 4, 'wood', { dir: { x: 0, y: .2, z: -1 }, ink: false }); } fx.dust({ x: 0, y: 0, z: g.z }, { r: 2.4, n: 14 }); sfx.hit('wood', 4, { x: 0, y: 1, z: g.z }); sfx.play('crack', { pos: { x: 0, y: 1, z: g.z }, level: 4 }); sfx.play('drum', { level: 3 });
}
// 重玩：拒馬放回去
export function closeGate(physics, g) {
  if (!g.open) return; g.open = false; for (const s of g.solids) physics.remove(s); g.solids = [physics.box({ x: 0, z: g.z, w: FIELD.x * 2 + 1, d: 1, h: 1.4, see: false, walk: false })]; for (const m of g.mesh) { m.clearAll(); for (const [x, y, z, r, s] of g.L) m.add(x, y, z, r, s); m.instanceMatrix.needsUpdate = true; }
}
