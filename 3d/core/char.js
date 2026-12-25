// 筆戰三國 v3 角色：載入人物與動作、交叉淡入、上下半身分層、命中／可取消事件、換裝、受擊方向、群體合批。
// 兩種角色，用法一樣：單人（主角、敵將，可換裝備）；群體 crowd:true（小兵，同一種全部只花 1～3 個 draw call）。
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STEP, Emitter, Instances, clamp, lerp, lerpAngle, wrapPi, dampAngle } from './engine.js';
import { RIG, BONES, makeBones, makeDummy, makeDummyClips } from './dummy.js';

export { BONES };
const CEN = { run: 0, runB: Math.PI, runL: Math.PI / 2, runR: -Math.PI / 2 };
const NB = BONES.length, BI = Object.fromEntries(BONES.map((b, i) => [b, i])), PAR = RIG.map(b => b[1] ? BI[b[1]] : -1);
const LOWER = new Set(['hips', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR', 'hip']);
// 裝備部位 → 掛哪根骨頭（成對的部位，GLB 裡用節點名稱標骨頭名就會各掛各的）
export const SLOTS = { helmet: 'head', chest: 'chest', shoulder: ['upperArmL', 'upperArmR'], bracer: ['lowerArmL', 'lowerArmR'], greaves: ['shinL', 'shinR'], cape: 'back', main: 'weaponR', offhand: 'weaponL', back: 'back', hip: 'hip' };

// ── 讓「有骨架的網格」可以大量複製：骨頭貼圖一列放一個人，用 gl_InstanceID 取列 ──
const SK = THREE.ShaderChunk, _sk = SK.skinning_pars_vertex; if (!_sk.includes('gl_InstanceID')) {
  SK.skinning_pars_vertex = _sk.replace(/int size = textureSize\( boneTexture, 0 \)\.x;\s*int j = int\( i \) \* 4;\s*int x = j % size;\s*int y = j \/ size;/, `
#ifdef USE_INSTANCING
	int x = int( i ) * 4; int y = gl_InstanceID;
#else
	int size = textureSize( boneTexture, 0 ).x; int j = int( i ) * 4; int x = j % size; int y = j / size;
#endif`);
  if (!SK.skinning_pars_vertex.includes('gl_InstanceID')) console.error('[char] three 版本不同，群體合批補丁沒套上');
  // 群體受擊閃白：強度藏在骨頭貼圖第一根骨頭的 w，不多一個屬性
  SK.skinning_pars_vertex += '\n#ifdef CHAR_CROWD\nvarying float vCF;\n#endif'; SK.skinning_vertex += '\n#ifdef CHAR_CROWD\nvCF = texelFetch( boneTexture, ivec2( 0, gl_InstanceID ), 0 ).w;\n#endif';
  SK.color_pars_fragment += '\n#ifdef CHAR_CROWD\nvarying float vCF;\n#endif'; SK.color_fragment += '\n#ifdef CHAR_CROWD\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 2.4 ), vCF );\n#endif';
}
// 複製材質但保留 onBeforeCompile 和共用 uniform（美術模組靠這個改著色器）
function cloneMat(src) { const u = src.userData; src.userData = {}; const m = src.clone(); src.userData = u; m.userData = { ...u }; m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; if (src.isShaderMaterial) m.uniforms = src.uniforms; m.name = src.name; return m; }

// ───────────────────────── 動作資料 ─────────────────────────
// anim.json 每個動作：{ dur, loop, hit:[[開始,結束],..], cancel:可取消時間, move:位移(公尺) 或 root:[[t,x,z],..], speed:原地跑對應的速度, events:[{t,name}] }，秒為單位
function normMeta(name, m = {}, dur) {
  const num = x => typeof x === 'number' ? x : x?.t ?? x?.at ?? x?.from ?? x?.start, h = m.hit ?? m.hits ?? m.hitTime, hits = h === undefined || h === null ? [] : (Array.isArray(h) ? (h.length === 2 && typeof h[0] === 'number' && h[1] > h[0] && h[1] - h[0] < .2 ? [h] : h) : [h]).map(x => Array.isArray(x) ? [x[0], x[1] ?? x[0]] : typeof x === 'number' ? [x, x + .08] : [num(x), x.end ?? x.to ?? num(x) + .08]);
  const cancel = num(Array.isArray(m.cancel) ? m.cancel[0] : m.cancel ?? m.cancelAt) ?? dur, ev = hits.flatMap(([a, b], i) => [{ t: a, name: 'hit', i, n: hits.length, end: b }, { t: b, name: 'hitEnd', i, n: hits.length }]); if (cancel < dur) ev.push({ t: cancel, name: 'cancel' });
  for (const e of m.events || []) { const n = e.name || e.type || e.ev; if (n && !['hit', 'hitEnd', 'cancel'].includes(n)) ev.push({ ...e, t: num(e), name: n }); } if (m.steps) for (const t of m.steps) ev.push({ t: num(t), name: 'step' }); ev.sort((a, b) => a.t - b.t);
  // 位移曲線 [[t, 往左, 往前], ...]
  let mv = m.root || m.rootMotion || m.move || m.disp || 0, curve = null; if (typeof mv === 'number') { if (mv) { const a = hits[0] ? Math.max(0, hits[0][0] - .1) : 0, b = hits[0] ? hits[hits.length - 1][1] : dur * .8; curve = [[a, 0, 0], [b, 0, mv]]; } } else if (Array.isArray(mv) && mv.length) { if (typeof mv[0] === 'number') curve = mv.length <= 3 ? [[0, 0, 0], [dur * .7, mv.length === 1 ? 0 : mv[0], mv[mv.length - 1]]] : mv.map((z, i) => [i / (mv.length - 1) * dur, 0, z]); else curve = mv.map((k, i) => k.length === 2 ? (m.rootFps ? [i / m.rootFps, k[0], k[1]] : [k[0], 0, k[1]]) : k); } else if (mv?.t) curve = mv.t.map((t, i) => [t, mv.x?.[i] || 0, mv.z?.[i] || 0]); if (curve && !curve.some(k => Math.abs(k[1]) + Math.abs(k[2]) > 1e-3)) curve = null;
  ev.forEach(e => { if (e.name === 'hit' && m.dir) e.dir = m.dir[Math.min(e.i, m.dir.length - 1)]; });
  return { name, dur, loop: !!m.loop, hold: m.hold ?? /^(knockdown|death|jump)$/.test(name), hits, cancel, ev, curve, speed: m.speed ?? m.runSpeed ?? null, raw: m };
}
// anim.json 還沒到時：把測試動作的時間表照長度等比例借來用
function borrow(m, dur) { if (!m) return { dur }; const k = dur / m.dur; return { ...m, dur, hit: m.hit?.map(h => h.map(t => t * k)), cancel: m.cancel && m.cancel * k }; }
const curveAt = (c, t, i) => { if (t <= c[0][0]) return c[0][i]; for (let k = 1; k < c.length; k++) if (t <= c[k][0]) { const a = c[k - 1], b = c[k]; return lerp(a[i], b[i], (t - a[0]) / (b[0] - a[0] || 1)); } return c[c.length - 1][i]; };
// 只留骨頭旋轉和 hips 位置，跟靜止姿勢一樣的軌道丟掉（省一半計算），再切成上下半身
const REST = Object.fromEntries(RIG.map(b => [b[0], b]));
function prepClip(clip, name) {
  const tr = []; for (const t of clip.tracks) { const [, bone, prop] = t.name.match(/([^.\/|]+)\.(\w+)$/) || []; if (!(bone in BI) || prop === 'scale' || (prop === 'position' && bone !== 'hips') || prop === 'morphTargetInfluences') continue; const r = REST[bone], v = t.values; let same = true; if (prop === 'quaternion') { const l = Math.hypot(...r[3]); for (let i = 0; i < v.length && same; i += 4) if (Math.abs((v[i] * r[3][0] + v[i + 1] * r[3][1] + v[i + 2] * r[3][2] + v[i + 3] * r[3][3]) / l) < .99999) same = false; } else for (let i = 0; i < v.length && same; i++) if (Math.abs(v[i] - r[2][i % 3]) > 1e-4) same = false; if (same) continue; const n = t.clone(); n.name = bone + '.' + prop; n.optimize(); tr.push(n); }
  const lo = tr.filter(t => LOWER.has(t.name.split('.')[0])), up = tr.filter(t => !LOWER.has(t.name.split('.')[0])), d = clip.duration, mk = (n, l) => [new THREE.AnimationClip(n + '#a', d, l), new THREE.AnimationClip(n + '#b', d, l)]; return { dur: d, lower: mk(name + '.lower', lo), upper: mk(name + '.upper', up) };
}

// 群體用：動作先取樣成每秒 60 格的陣列，播放時直接查表混合，比 AnimationMixer 省好幾倍
const BFPS = 60, RQ = new Float32Array(NB * 4), RP = [0, .98, 0]; RIG.forEach((b, i) => { const q = b[3], l = Math.hypot(...q); for (let j = 0; j < 4; j++) RQ[i * 4 + j] = q[j] / l; }); RP.splice(0, 3, ...RIG[0][2]);
function bakeClip(c) {
  if (c.bake) return c.bake; const n = Math.max(2, Math.round(c.dur * BFPS) + 1), Q = new Float32Array(n * NB * 4), P = new Float32Array(n * 3); for (let f = 0; f < n; f++) { Q.set(RQ, f * NB * 4); P.set(RP, f * 3); }
  for (const t of [...c.lower[0].tracks, ...c.upper[0].tracks]) { const [b, p] = t.name.split('.'), it = t.createInterpolant(), i = BI[b]; for (let f = 0; f < n; f++) { const v = it.evaluate(Math.min(f / (n - 1) * c.dur, c.dur)); if (p === 'position') P.set(v.subarray ? v.subarray(0, 3) : v.slice(0, 3), f * 3); else for (let j = 0; j < 4; j++) Q[(f * NB + i) * 4 + j] = v[j]; } }
  return c.bake = { n, Q, P };
}
const LOW = BONES.map(b => LOWER.has(b)), AQ = new Float32Array(NB * 4), AP = new Float32Array(3);

// ───────────────────────── 角色庫 ─────────────────────────
export class CharLib {
  // base：chars 資料夾網址；physics：給了就會自動貼地面、把動作前衝交給 body
  constructor(engine, { base = new URL('../chars/', import.meta.url).href, physics = null, shadows = 8, blob = true } = {}) {
    this.engine = engine; this.base = base; this.physics = physics; this.clips = {}; this.meta = {}; this.types = new Map(); this.chars = []; this.maxShadows = shadows; this._late = new Set(); this.dummyAnim = true; this._id = 0; this._fr = new THREE.Frustum(); this._mx = new THREE.Matrix4(); this.stat = { posed: 0, drawn: 0 };
    engine.onTick(() => { for (let i = 0; i < this.chars.length; i++) this.chars[i]._tickA(); }, -1000, { keep: true }); engine.onTick(() => { for (const c of this.chars.slice()) c._tick(); if (this._late.size && !(engine.tickNo % 30)) this._sweep(); }, 10, { keep: true }); engine.onFrame((dt, a) => this._frame(dt, a), 0, { keep: true }); engine.on('exit', () => this.clear()); this.useBlob = blob;
  }
  // 載入動作。dummy:true 直接用測試動作；檔案還沒到也會自動退回測試動作
  async init({ dummy = false, anim = 'anim' } = {}) {
    let clips, meta, L = this.engine.load; if (!dummy) { const [g, j] = await Promise.all([L.try('gltf', this.base + anim + '.glb'), L.try('json', this.base + anim + '.json')]); if (g?.animations?.length) { clips = g.animations; meta = j?.clips || j?.anims || j || {}; this.dummyAnim = false; } }
    const D = makeDummyClips(); this.info = meta && !Array.isArray(meta) ? meta : {}; for (const c of D.clips) this._addClip(c.name, c, D.meta[c.name], true); if (clips) for (const c of clips) { const n = c.name.split('|').filter(s => !/^(rig|armature|layer.*|baselayer)$/i.test(s))[0] || c.name; const m = Array.isArray(meta) ? meta.find(m => m.name === n) : meta[n]; this._addClip(n.replace(/\.\d+$/, ''), c, m || borrow(D.meta[n], c.duration)); if (!m) (this.noMeta ||= []).push(n); } if (this.noMeta) console.info('[char] anim.json 還沒有這些動作的時間，先用估的：' + this.noMeta.length + ' 個'); return this;
  }
  _addClip(n, clip, m, dummy = false) { this.clips[n] = prepClip(clip, n); this.meta[n] = normMeta(n, m, m?.dur ?? clip.duration); this.meta[n].dummy = dummy; this.meta[n].dur = Math.min(this.meta[n].dur, clip.duration) || clip.duration; }
  // 調手感：覆寫某個動作的時間表。lib.tune('atk1', { cancel:.23, move:.6, hit:[[.12,.2]] })
  tune(n, o) { const m = this.meta[n]; this.meta[n] = normMeta(n, { ...m.raw, loop: m.loop, hold: m.hold, ...o }, m.dur); return this.meta[n]; }
  // 定義一種人物。url 省略＝測試人偶。gear：{ main:'gear/x.glb', helmet:… }（群體的裝備在這裡一次烘進去，之後不能換）
  // crowd:true 群體合批；max 最多同時幾個；scale 體型；dummy：給 makeDummy 的參數
  async define(id, { url = null, gear = {}, crowd = false, max = 40, scale = SIZE[String(url).split('/').pop()] ?? 1, dummy = {}, prealloc = 0, outline } = {}) {
    let root = null; const E = this.engine; if (url) { const g = await E.load.try('gltf', /^(https?:|\/|\.\.?\/|blob:)/.test(url) ? url : this.base + url); if (g) { root = fixNames(skClone(g.scene)); if (!crowd) mergeSkins(root); } } if (!root) root = makeDummy(url && crowd ? { gear: 'soldier', oneMaterial: true, ...dummy } : dummy);
    root.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); const T = { id, root, crowd: null, scale, gear: {}, free: [], opts: { crowd, max } }; await Promise.all(Object.entries(gear).map(async ([s, g]) => { const o = typeof g === 'string' ? await this._gear(g) : g; if (!o) return; attach(root, s, o); if (s === 'offhand' && gearTag(o, g).shield) T.guard = true; }));
    if (E.art.applyCharacter) E.art.applyCharacter(root, { crowd, ...(outline !== undefined ? { outline } : {}) }); if (crowd) { for (const n in this.clips) bakeClip(this.clips[n]); T.crowd = new Crowd(this, root, max); } this.types.set(id, T); for (let i = 0; i < prealloc; i++) { const c = new Char(this, T); T.free.push(c); } return T;
  }
  async _gear(url) { const g = await this.engine.load.try('gltf', /^(https?:|\/|\.\.?\/)/.test(url) ? url : this.base + url); return g ? fixNames(skClone(g.scene), true) : null; }
  has(id) { return this.types.has(id); }
  spawn(id, { x = 0, y, z = 0, yaw = 0, clock, tint = 0xffffff, scale, anim = 'idle' } = {}) {
    const T = this.types.get(id); if (!T) throw Error('還沒 define：' + id); const c = T.free.pop() || new Char(this, T); c._reset(clock || this.engine.time.clock(id)); c.ownClock = !clock; c.scale = scale ?? T.scale; c.setTint(tint); y ??= this.physics ? this.physics.floorAt(x, z) : 0; c.warp(x, y, z, yaw); c.play(anim, { fade: 0, from: this.engine.rng.next() * (this.meta[anim]?.dur || 0) * (this.meta[anim]?.loop ? 1 : 0) }); this.chars.push(c); if (T.crowd) T.crowd.add(c); else this.engine.stage.add(c.root); c.alive = true; return c;
  }
  remove(c) { const i = this.chars.indexOf(c); if (i < 0) return; this.chars.splice(i, 1); c.alive = false; c.emit('remove'); c._ev?.clear(); if (c.ownClock) this.engine.time.drop(c.clock); if (c.body && this.physics) this.physics.remove(c.body); c.body = null; if (c.type.crowd) { c.type.crowd.remove(c); c.type.free.push(c); } else { c.root.removeFromParent(); c._free(); this._sweep(); } }
  // 等著放掉的骨架（脫下來的裝備、退場的人）：場上還有網格在用（合併出來的輪廓、影子，或借給了別人）就先留著，每半秒再看一次
  _sweep() { const L = this._late; if (!L.size) return; const U = new Set(), f = o => { if (o.isSkinnedMesh) U.add(o.skeleton); }; this.engine.stage.traverse(f); for (const c of this.chars) c.rig?.traverse(f); for (const s of L) if (!U.has(s)) { s.dispose(); L.delete(s); } }
  clear() { for (const c of this.chars.slice()) this.remove(c); for (const T of this.types.values()) { T.crowd?.dispose(); } this.types.clear(); const b = this.blobs; if (b) { b.removeFromParent(); b.geometry.dispose(); b.material.map?.dispose(); b.material.dispose(); b.dispose?.(); this.blobs = null; } }
  _frame(dt, alpha) {
    const E = this.engine, cam = E.camera, f = E.focus, n = this.chars.length; this._fr.setFromProjectionMatrix(this._mx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.stat.posed = 0; const near = n > 20;
    for (let i = 0; i < n; i++) {
      const c = this.chars[i]; c._place(dt, alpha); const p = c.root.position; _sp.center.set(p.x, p.y + c.scale, p.z); _sp.radius = 1.7 * c.scale; c.visible = !c.hidden && this._fr.intersectsSphere(_sp); c.camD = Math.hypot(p.x - cam.position.x, p.y + .9 * c.scale - cam.position.y, p.z - cam.position.z); if (c.type.crowd && c.camD < 1.7) c.visible = false;      // 貼到鏡頭前的小兵不畫，才不會擋住主角
      const dx = p.x - f.x, dz = p.z - f.z, d2 = dx * dx + dz * dz;
      // 畫面外不更新骨架；超過 20 人時，離主角 14 公尺外的每 2 格更新一次（奇偶錯開）
      if (!c.visible) { c._stale = true; continue; } if (near && d2 > 196 && !c._stale && !c._now && (E.frameNo + c.uid) % 2) continue; c._stale = c._now = false; c._pose(alpha); if (!c.type.crowd) c._mood(dt); this.stat.posed++;
    }
    for (const T of this.types.values()) T.crowd?.update(E); if (this.useBlob) this._blobs();
  }
  // 沒有真影子的人腳下放一塊淡影（全部 1 個 draw call）
  _blobs() { let m = this.blobs; if (!m) { if (![...this.types.values()].some(T => T.crowd)) return; const S = 64, d = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { const r = Math.hypot(i % S - 31.5, (i / S | 0) - 31.5) / 31.5; d[i * 4 + 3] = 150 * clamp(1 - r) ** 1.4; } const t = new THREE.DataTexture(d, S, S); t.magFilter = THREE.LinearFilter; t.needsUpdate = true; const g = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2); m = this.blobs = new Instances(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }), 80, { dynamic: true, receive: false }); m.frustumCulled = false; m.userData.artSkip = true; m.renderOrder = 1; this.engine.stage.add(m); } let n = 0; for (const c of this.chars) if (c.visible && c.noShadow && n < 80 && !c.sink) { const p = c.root.position, y = c.body ? Math.max(c.body.floor, -50) : 0, k = clamp(1 - (p.y - y) * .3, .3, 1) * c.scale; m.setMatrixAt(n++, _m.makeScale(k, 1, k).setPosition(p.x, y + .025, p.z)); } m.count = n; m.visible = n > 0; m._dirty = false; m.instanceMatrix.needsUpdate = true; }
}

// GLTFLoader 遇到重名會自動加 _1（例如網格也叫 head），骨頭名字要改回來；身體網格撞到骨頭名的改掉
function fixNames(root, gear = false) { root.traverse(o => { if (o.isBone) { const n = o.userData.name || o.name.replace(/[._]\d+$/, ''); if (n in BI) o.name = n; } }); root.traverse(o => { if (!o.isBone && o.name in BI && (!gear || o.isSkinnedMesh)) o.name = 'm_' + o.name; }); if (!gear) root.traverse(fixHead); return root; }
// 保險：頭部頂點若誤綁到手臂（手一放下臉就被拉寬），改綁到頭
function fixHead(o) { if (!o.isSkinnedMesh || o.geometry._fh) return; o.geometry._fh = true; const P = o.geometry.attributes.position, S = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight, N = o.skeleton.bones.map(b => b.name), h = N.indexOf('head'); let n = 0; if (h < 0) return; for (let i = 0; i < P.count; i++) if (P.getY(i) > 1.58 && Math.abs(P.getX(i)) < .13) for (let j = 0; j < 4; j++) if (/Arm|shoulder|hand/.test(N[S.getComponent(i, j)]) && W.getComponent(i, j) > .01) { S.setComponent(i, j, h); n++; } if (n) console.warn(`[char] ${o.name} 有 ${n} 個頭部頂點綁到手臂，已自動改綁到頭（請修模型權重）`); }
// 同一副骨架、同材質的網格併成一塊（主角 9 塊 → 4 塊，draw call 少一半）。頭髮材質獨立，戴頭盔才藏得掉
function mergeSkins(root) {
  const by = new Map(); root.traverse(o => { if (!o.isSkinnedMesh || Array.isArray(o.material) || o.children.length || o.morphTargetInfluences?.length) return; const k = o.material.uuid + Object.keys(o.geometry.attributes).sort() + !!o.geometry.index + o.skeleton.bones.map(b => b.name) + o.bindMatrix.elements.map(v => v.toFixed(4)); (by.get(k) || by.set(k, []).get(k)).push(o); });
  for (const L of by.values()) { if (L.length < 2 || L.some(o => o.skeleton.boneInverses.some((m, i) => m.elements.some((v, j) => Math.abs(v - L[0].skeleton.boneInverses[i].elements[j]) > 1e-4)))) continue; const g = mergeGeometries(L.map(o => o.geometry)); if (!g) continue; const a = L[0], m = new THREE.SkinnedMesh(g, a.material); m.name = a.material.name || a.name; m.position.copy(a.position); m.quaternion.copy(a.quaternion); m.scale.copy(a.scale); m.bindMode = a.bindMode; m.userData.parts = L.map(o => o.name); a.parent.add(m); m.bind(a.skeleton, a.bindMatrix); for (const o of L) o.removeFromParent(); }
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
}
// 把裝備掛上人物。三種 GLB 都吃：①跟身體同骨架的 SkinnedMesh ②節點名稱＝骨頭名（各掛各的）③整顆掛在部位的骨頭上（原點＝骨頭原點）
// host 只認身體本體的網格：借到別件裝備的骨架，那件一脫就跟著沒了
function attach(root, slot, obj) {
  const bones = {}; let host = null; root.traverse(o => { if (o.isBone && !(o.name in bones)) bones[o.name] = o; if (o.isSkinnedMesh && !host && !o.userData.worn && !o.userData.artSkip && !o.userData.artOutline) host = o; }); const parts = [], sk = []; obj.updateMatrixWorld(true); const skinned = []; obj.traverse(o => { if (o.isSkinnedMesh) skinned.push(o); });
  if (skinned.length) { for (const m of skinned) { const s = m.skeleton, bs = s.bones.map(b => bones[b.name] || bones.hips), same = host && host.skeleton.bones.length === bs.length && bs.every((b, i) => host.skeleton.bones[i] === b); m.removeFromParent(); m.frustumCulled = false; m.userData.worn = true; (host?.parent || root).add(m); let k = host?.skeleton; if (!same) sk.push(k = new THREE.Skeleton(bs, s.boneInverses.map(b => b.clone()))); m.bind(k, m.bindMatrix.clone()); parts.push(m); } return { parts, obj, sk }; }          // sk：替這件裝備另建的骨架，脫掉時要釋放（跟身體共用的不算）
  const named = []; obj.traverse(o => { if (o !== obj && o.name.replace(/[._]\d+$/, '') in BI && !o.isBone) named.push(o); }); if (named.length) for (const o of named) { const b = bones[o.name.replace(/[._]\d+$/, '')]; o.position.set(0, 0, 0); o.quaternion.identity(); b.add(o); parts.push(o); } else { const t = [].concat(SLOTS[slot] || slot); t.forEach((bn, i) => { const o = i ? obj.clone() : obj; if (i) o.scale.x *= -1; bones[bn]?.add(o); parts.push(o); }); }
  for (const p of parts) p.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; } }); return { parts, obj };
}

// 從裝備本身看出怎麼拿：extras 的 gear 名稱（沒有就看檔名），加上「握把下面還有沒有一大截」＝長兵器，要兩手
const SIZE = { 'chengyuanzhi.glb': 1.1 };       // 沒給 scale 時的體型
const AIMING = /^(aim|shoot|shootRun|reload)$/, CALM = /^(idle|walk|run[BLR]?)$/;
function gearTag(o, url) {
  let id = typeof url === 'string' ? url : '', lo = 0; o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(); o.traverse(x => { if (x.userData.gear) id += ' ' + x.userData.gear; if (x.isMesh && !x.isSkinnedMesh && !x.userData.artOutline) { x.geometry.computeBoundingBox(); lo = Math.min(lo, _bx.copy(x.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(inv, x.matrixWorld)).min.y); } });
  return { xbow: /repeater|crossbow|scatter/.test(id), shield: /shield/.test(id) && !/split|burnt/.test(id), long: lo < -.45 };
}

// ───────────────────────── 角色 ─────────────────────────
class Play { constructor(name, m, o) { this.name = name; this.m = m; this.t = this.pt = o.from || 0; this.speed = o.speed ?? 1; this.loop = o.loop ?? m.loop; this.next = o.next; this.ei = 0; this.cyc = 0; this.ended = false; this.stopAt = o.stopAt ?? Infinity; this.data = o.data; while (this.ei < m.ev.length && m.ev[this.ei].t < this.t - 1e-6) this.ei++; } }
export class Char extends Emitter {
  constructor(lib, T) {
    super(); this.lib = lib; this.type = T; this.engine = lib.engine; this.uid = lib._id++; this.root = new THREE.Group(); this.root.name = T.id; this.pos = new THREE.Vector3(); this._pp = new THREE.Vector3(); this.moved = { x: 0, z: 0 }; this.equipped = {}; this.fl = { x: 0, z: 0, vx: 0, vz: 0 }; this.color = new THREE.Color(1, 1, 1); this.mats = null;
    if (T.crowd) { const b = makeBones(); this.bones = b.by; this.list = b.list; this.rig = new THREE.Group(); this.rig.add(b.root); this.mat = new Float32Array(NB * 12); this.wm = BONES.map(() => new THREE.Matrix4()); }
    else { this.rig = cloneShared(T.root); this.root.add(this.rig); this.bones = {}; this.rig.traverse(o => { if (o.isBone && !(o.name in this.bones)) this.bones[o.name] = o; }); this.list = BONES.map(n => this.bones[n]); }
    this.mixer = new THREE.AnimationMixer(this.rig); this.acts = new Map(); this.raw = [this.bones.spine.quaternion.clone(), this.bones.chest.quaternion.clone(), this.bones.hips.quaternion.clone()];
  }
  _reset(clock) { this.clock = clock; for (const L of [this.lower, this.upper]) if (L) for (const f of L) f.act?.stop(); this.lower = []; this.upper = []; this.base = this.over = null; this.yaw = this._py = 0; this.body = null; this.hidden = false; this.sink = 0; this.noShadow = false; this.visible = true; this._stale = true; this._now = true; this.autoMove = true; this.flashT = 0; this.jit = 0; this.aimYaw = this.aimPitch = this._ay = this._ap = 0; this.aiming = false; this.legYaw = this._ly = 0; Object.assign(this.fl, { x: 0, z: 0, vx: 0, vz: 0 }); this.loco = null; this.data = {}; this.autoGuard = true; }
  // ── 位置 ──
  warp(x, y, z, yaw = this.yaw) { this.pos.set(x, y, z); this._pp.copy(this.pos); this.yaw = this._py = yaw; this.root.position.copy(this.pos); this.root.rotation.y = yaw; this._stale = true; return this; }
  // 接上物理膠囊：之後 pos 就是 body.pos。c.attach({ r:.35, mass:1, group:G.ENEMY })
  attach(o = {}) { const P = this.lib.physics; this.body = P.add({ x: this.pos.x, y: this.pos.y, z: this.pos.z, r: .35 * this.scale, h: 1.8 * this.scale, clock: this.clock, owner: this, ...o }); this.pos = this.body.pos; return this.body; }
  face(dx, dz, rate = Infinity) { const t = Math.atan2(dx, dz); if (rate === Infinity) this.yaw = t; else { const m = rate * this.clock.dt; this.yaw += clamp(wrapPi(t - this.yaw), -m, m); } return this; }       // rate：弧度/秒
  faceTo(p, rate) { return this.face(p.x - this.pos.x, p.z - this.pos.z, rate); }
  get fwd() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }
  distTo(p) { return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }
  // ── 播動作 ──
  // play('atk1', { fade:.06, speed:1, part:'full'|'upper'|'lower', next:'idle', from:0, stopAt:秒（停在這格等 release）, loop })
  play(name, o = {}) {
    let m = this.lib.meta[name]; if (!m) { console.warn('[char] 沒有動作 ' + name); m = this.lib.meta[name = 'idle']; } const sa = m.raw.startAfter; if (o.from === undefined && sa) { const f = typeof sa === 'number' ? sa : sa[this.base?.name]; if (f) o = { ...o, from: f }; } const p = new Play(name, m, o), fade = o.fade ?? .1, part = o.part || 'full'; if (part !== 'loco') this.loco = null; if (!p.loop && p.next === undefined && !m.hold && part !== 'upper') p.next = 'idle';
    if (part === 'upper') { this.over = p; this._to(this.upper, p, fade); } else { this.base = p; this._to(this.lower, p, fade); if (part === 'full') { this.over = null; this._to(this.upper, p, fade); } else if (!this.over) this._to(this.upper, p, fade); } this._now = true; return p;
  }
  stopUpper(fade = .15) { if (this.over) { this.over = null; this._to(this.upper, this.base, fade); } }
  // 拿盾時手一垂下盾就會橫著，所以站著、走路、跑步時上半身自動舉盾；出招和受擊照常。不要的話 c.autoGuard = false
  _guard() { const on = this.autoGuard && (this.type.guard || this.equipped.offhand?.shield), o = this.over; if (o?.data === 'guard') { if (!on) this.stopUpper(.12); } else if (on && !o && CALM.test(this.base?.name)) { const l = this.loco; this.play('block', { part: 'upper', fade: .14, data: 'guard' }); this.loco = l; } }
  _to(L, p, fade, w = 1) { for (const f of L) f.on = false; const same = L.find(f => f.p === p); if (same) { same.on = true; same.f = fade; return; } L.push({ p, w: fade > 0 && L.length ? 0 : 1, f: fade, on: true, act: null, k: 1 }); if (!(fade > 0) || L.length === 1) for (const f of L) if (!f.on) f.w = 0; }
  get playing() { return this.base?.name; }
  get time() { return this.base ? this.base.t : 0; }
  isPlaying(...n) { return n.includes(this.base?.name) || n.includes(this.over?.name); }
  // 現在能不能接下一招：循環動作隨時可以；一次性動作要過 cancel 時間
  get canCancel() { const p = this.over && !this.over.loop ? this.over : this.base; return !p || p.loop || p.ended || p.t >= p.m.cancel; }
  get busy() { return !this.canCancel; }
  hold(t) { if (this.base) this.base.stopAt = t; }           // 蓄力：停在第 t 秒的姿勢
  release() { if (this.base) this.base.stopAt = Infinity; if (this.over) this.over.stopAt = Infinity; }
  // 走跑。每次邏輯呼叫：c.locomote(vx, vz)，給世界速度；會自己選 idle／run，並依「移動方向相對面向」混合 run、runB、runL、runR
  // 正在播一次性動作（出招、受擊、倒地）時不會打斷它。邊跑邊防守／射擊：上半身用 play(...,{part:'upper'})，照樣呼叫 locomote
  locomote(vx, vz, { idle = 'idle', run = 'run', fade = .12, dirs = true } = {}) {
    const sp = Math.hypot(vx, vz), M = this.lib.meta, b = this.base; if (b && !b.loop) return; if (sp < .25) { this.legYaw = 0; this.loco = null; if (b?.name !== idle) this.play(idle, { fade: .16, part: 'loco' }); return; }
    const a = wrapPi(Math.atan2(vx, vz) - this.yaw); let n = run; if (dirs && run === 'run' && M.runB && M.runL && M.runR) { if (this.loco && CEN[this.loco] !== undefined && Math.abs(wrapPi(a - CEN[this.loco])) < 1.05) n = this.loco; else { let bd = 9; for (const k in CEN) { const d = Math.abs(wrapPi(a - CEN[k])); if (d < bd) { bd = d; n = k; } } } }      // 目前方向 60 度內不換，不會抖
    this.legYaw = clamp(wrapPi(a - (CEN[n] ?? 0)), -.95, .95); if (b?.name !== n) this.play(n, { fade, part: 'loco', from: this.loco && b?.loop ? b.t / b.m.dur % 1 * M[n].dur : 0 }); this.base.speed = clamp(sp / (M[n].speed || 5) / this.scale, .45, 1.9); this.loco = n;
  }
  // 上半身瞄準：世界方向 yaw（弧度）和俯仰。身體差太多時會自己轉身。c.aimAt(Math.atan2(dx,dz))；c.aimAt(null) 放下
  aimAt(yaw, pitch = 0) { if (yaw === null) { this.aiming = false; this.aimYaw = this.aimPitch = 0; return; } this.aiming = true; this.aimYaw = clamp(wrapPi(yaw - this.yaw), -1.5, 1.5); this.aimPitch = clamp(pitch, -.9, .9); }
  // ── 受擊 ──
  // dx,dz：力往哪推（攻擊者 → 自己）。自動挑 hitF／hitB，身體往受力方向歪，power 1＝輕、2＝重
  react(dx, dz, { power = 1, anim = true, fade = .04, speed = 1 } = {}) { const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const front = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) < 0; this.flinch(dx, dz, power); this.hitDir = { x: dx, z: dz }; if (anim) this.play(typeof anim === 'string' ? anim : front ? 'hitF' : 'hitB', { fade, speed }); return front ? 'front' : 'back'; }
  flinch(dx, dz, power = 1) { this.fl.vx += dx * power * 5.6; this.fl.vz += dz * power * 5.6; this.hitDir = { x: dx, z: dz }; this.jit = Math.max(this.jit, .05 + .015 * power); }       // power 1 ≈ 歪 8 度；停格時沿受力方向抖
  flash(color = 0xffffff, sec = .06) { this.flashT = sec; this.flashC = color; this._fl(1); }
  _fl(k) { if (this.type.crowd) return; const A = this.engine.art; if (A.flash) return A.flash(this.root, k, this.flashC); if (!this.mats) { this.mats = []; const map = new Map(); this.root.traverse(o => { if (!o.isMesh || !o.material.emissive) return; let m = map.get(o.material); if (!m) { m = cloneMat(o.material); m.userData.e = [m.emissive.getHex(), m.emissiveIntensity]; map.set(o.material, m); this.mats.push(m); } o.material = m; }); } for (const m of this.mats) { if (k > 0) { m.emissive.set(this.flashC); m.emissiveIntensity = k * 1.6; } else { m.emissive.setHex(m.userData.e[0]); m.emissiveIntensity = m.userData.e[1]; } } }
  setTint(c) { this.color.set(c); return this; }        // 只對群體有效：同一種兵換顏色
  // ── 裝備（單人角色才能隨時換）。glb：網址、Object3D、或 null 脫掉 ──
  // 裝備 GLB 的 extras 寫 hide:['hair']（或第三個參數）就會把身體那塊藏起來，脫掉再出現
  async equip(slot, glb, { hide, hands } = {}) {
    if (this.type.crowd) throw Error('群體角色的裝備在 define 時決定'); const no = this._eq = (this._eq || 0) + 1, tag = (this._eqs ||= {}); tag[slot] = no; const o = typeof glb === 'string' ? await this.lib._gear(glb) : glb; if (tag[slot] !== no) return null; this.unequip(slot); if (!o) return null;
    this.engine.art.applyCharacter?.(o); const off = [].concat(hide || []); o.traverse(x => { if (x.userData.hide) off.push(...[].concat(x.userData.hide)); });      /* 要在掛上去之前收集：掛的時候蒙皮的節點會搬離 o */ const a = this.equipped[slot] = attach(this.rig, slot, o); if (slot === 'main' || slot === 'offhand') { a.line = null; Object.assign(a, gearTag(o, glb)); a.two = hands ? hands > 1 : a.long || a.xbow; } a.hide = [...new Set(off)]; this._hide(); this._grip(); this.mats = null; this._stale = true; this.emit('equip', slot, o); return o;
  }
  unequip(slot) { (this._eqs ||= {})[slot] = 0; const a = this.equipped[slot]; if (!a) return; if (this._r) this._hold(false); for (const p of a.parts) p.removeFromParent(); if (a.sk?.length) { for (const s of a.sk) this.lib._late.add(s); this.lib._sweep(); } delete this.equipped[slot]; this._hide(); this._grip(); this.mats = null; }
  // 人不要了：放掉他自己的骨架貼圖（每人複製一份，裝備另建的也算）。模型、貼圖、材質是大家共用的，不動。還在下載的裝備也作廢。萬一又被畫出來，three.js 會自己重建
  // 只交出自己的（骨頭長在自己身上）；跟別人借的不動，那個人退場時會交
  _free() { for (const k in this._eqs) this._eqs[k] = 0; const mine = s => { for (let p = s.bones[0]; p; p = p.parent) if (p === this.rig) return true; }, put = s => { if (mine(s)) this.lib._late.add(s); }; this.rig.traverse(o => { if (o.isSkinnedMesh) put(o.skeleton); }); for (const a of Object.values(this.equipped)) a.sk?.forEach(put); }
  // 左手拿東西、或右手是要兩手拿的（長兵器、弩）：左手握起來；空手就張開。想自己控制：c.gripL = 0～1（null＝自動）
  _grip() { const E = this.equipped, k = this.gripL ?? (E.offhand || E.main?.two ? 1 : 0); this.rig.traverse(o => { const i = o.morphTargetDictionary?.grip; if (i !== undefined) o.morphTargetInfluences[i] = k; }); }
  // 連弩平常提在左手；瞄準、射擊、裝填的動作是右手扣扳機，那時移到右手（同時把右手原本的兵器收起來），不然弩會朝旁邊
  _hold(R = !!this.equipped.offhand?.xbow && AIMING.test((this.over || this.base)?.name)) { if (R === !!this._r) return; this._r = R; const { offhand: o, main: m } = this.equipped; if (o?.xbow) for (const p of o.parts) this.bones[R ? 'weaponR' : 'weaponL'].add(p); if (m && !m.xbow) for (const p of m.parts) p.visible = !R; }
  _hide() { const H = new Set(Object.values(this.equipped).flatMap(a => a.hide || [])); const own = new Set(Object.values(this.equipped).flatMap(a => a.parts)); this.rig.traverse(o => { if (o.isSkinnedMesh && !own.has(o) && !o.userData.artOutline) o.visible = !(H.has(o.name) || H.has(o.material.name)); }); }
  // 某根骨頭現在的世界位置（特效、箭從哪裡射出）。local 是骨頭座標裡的點
  boneWorld(name, out = new THREE.Vector3(), local = null) { if (local) out.copy(local); else out.set(0, 0, 0); if (this.type.crowd) return out.applyMatrix4(this.wm[BI[name]]).applyMatrix4(this.root.matrix.compose(this.root.position, this.root.quaternion, _v.setScalar(this.scale))); this.root.updateWorldMatrix(true, false); const b = this.bones[name]; b.updateWorldMatrix(true, false); return out.applyMatrix4(b.matrixWorld); }
  // 武器的根和尖（刀光用）。長度自動量，也可以 c.blade = [.1, .9] 指定
  weaponLine(a = new THREE.Vector3(), b = new THREE.Vector3(), slot = 'main') { let L = this.blade; const e = this.equipped[slot]; if (!L && e) { if (!e.line) { const bx = new THREE.Box3(), h = this.bones[SLOTS[slot]], inv = new THREE.Matrix4(); this.root.updateMatrixWorld(true); inv.copy(h.matrixWorld).invert(); for (const p of e.parts) p.traverse(o => { if (o.isMesh && !o.userData.artOutline) { o.geometry.computeBoundingBox(); bx.union(_bx.copy(o.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(inv, o.matrixWorld))); } }); e.line = [Math.max(.05, bx.max.y * .15), bx.max.y]; } L = e.line; } L ||= [.12, .92]; const bn = slot === 'offhand' && !this._r ? 'weaponL' : 'weaponR'; this.boneWorld(bn, a, _l.set(0, L[0], 0)); this.boneWorld(bn, b, _l.set(0, L[1], 0)); return [a, b]; }
  // ── 內部：邏輯 ──
  _tickA() { this._pp.copy(this.pos); this._py = this.yaw; if (this.base) this.base.pt = this.base.t; if (this.over) this.over.pt = this.over.t; for (const L of [this.lower, this.upper]) for (const f of L) f.p.pt = f.p.t; }
  _tick() {
    const dt = this.clock.dt, m = this.moved; m.x = m.z = 0; if (this.flashT > 0 && (this.flashT -= STEP) <= 0) { this.flashT = 0; this._fl(0); }
    if (dt > 0) { this._guard(); const b = this.base, o = this.over; if (b) { const c = b.m.curve, t0 = b.t; this._adv(b, dt); if (c && this.base === b) { const dx = curveAt(c, b.t, 1) - curveAt(c, t0, 1), dz = curveAt(c, b.t, 2) - curveAt(c, t0, 2), s = Math.sin(this.yaw), k = Math.cos(this.yaw), z = this.scale * (this.moveScale ?? 1); m.x = (s * dz + k * dx) * z; m.z = (k * dz - s * dx) * z; if (this.autoMove) { if (this.body) { this.body.shift.x += m.x; this.body.shift.z += m.z; } else { this.pos.x += m.x; this.pos.z += m.z; } } } } if (o && this.over === o) this._adv(o, dt, true); for (const L of [this.lower, this.upper]) this._fade(L, dt); for (const L of [this.lower, this.upper]) for (const f of L) if (f.p !== this.base && f.p !== this.over && !f.p._st) { f.p._st = 1; if (f.p.loop) f.p.t += dt * f.p.speed; } for (const L of [this.lower, this.upper]) for (const f of L) f.p._st = 0;
      const F = this.fl; F.vx += (-F.x * 420 - F.vx * 22) * dt; F.vz += (-F.z * 420 - F.vz * 22) * dt; F.x += F.vx * dt; F.z += F.vz * dt; this.jit *= Math.exp(-14 * dt); const k = 1 - Math.exp(-18 * dt); this._ay += (this.aimYaw - this._ay) * k; this._ap += (this.aimPitch - this._ap) * k; this._ly += ((this.base?.loop && this.loco ? this.legYaw : 0) - this._ly) * (1 - Math.exp(-12 * dt)); }
  }
  _adv(p, dt, over) {
    const M = p.m, d = M.dur; let t = p.t + dt * p.speed; if (t > p.stopAt) t = Math.max(p.t, p.stopAt); p.t = t; const E = M.ev, live = () => (over ? this.over : this.base) === p;
    while (E.length) { const e = E[p.ei]; if (!e || p.cyc * d + e.t > t + 1e-9) break; p.ei++; if (p.ei >= E.length && p.loop) { p.ei = 0; p.cyc++; } const ev = { ...e, clip: p.name, play: p, char: this }; if (e.dir) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), [x, y, z] = e.dir; ev.dir = { x: c * x + s * z, y, z: c * z - s * x }; } this.emit(e.name, ev); this.emit('*', ev); if (!live() || !this.alive) return; if (!p.loop && p.ei >= E.length) break; }
    if (!p.loop && !p.ended && t >= d - 1e-9) { p.ended = true; p.t = d; this.emit('end', { name: 'end', clip: p.name, play: p, char: this }); if (!live() || !this.alive) return; if (over) { if (!M.hold) this.stopUpper(.14); } else if (p.next) this.play(p.next, { fade: .16 }); }
  }
  _fade(L, dt) { const c = L.find(f => f.on); if (!c || L.length < 2) { if (c) c.w = 1; return; } const o = c.w; c.w = c.f > 0 ? Math.min(1, o + dt / c.f) : 1; const k = o < 1 ? (1 - c.w) / (1 - o) : 0; for (let i = L.length; i--;) { const f = L[i]; if (f === c) continue; f.w *= k; if (f.w < .004 || f.dead) { f.act?.stop(); L.splice(i, 1); } } let s = 0; for (const f of L) s += f.w; if (s > 0) for (const f of L) f.w /= s; }
  // ── 內部：畫面 ──
  _place(dt, a) { const r = this.root, p = r.position; p.lerpVectors(this._pp, this.pos, a); r.rotation.y = lerpAngle(this._py, this.yaw, a); r.scale.setScalar(this.scale); if (this.sink) p.y -= this.sink; if (this.jit > .004 && this.clock.isFrozen && this.hitDir) { const j = (this.engine.frameNo & 1 ? 1 : -.4) * this.jit; p.x += this.hitDir.x * j; p.z += this.hitDir.z * j; } }
  _act(part, f) { if (f.act) return f.act; const c = this.lib.clips[f.p.name][part]; let best = null; for (const cl of c) { const key = cl.uuid; let a = this.acts.get(key); if (!a) { a = this.mixer.clipAction(cl); a.setLoop(THREE.LoopRepeat, Infinity); this.acts.set(key, a); } if (!a._own || !this[part].includes(a._own)) { best = a; break; } } if (!best) { best = this.acts.get(c[0].uuid); if (best._own) { best._own.act = null; best._own.w = 0; best._own.dead = true; } } best._own = f; f.act = best; return best; }
  // 查表混合：每根骨頭把正在淡入淡出的幾個動作加權平均再正規化
  _sample(alpha) {
    AQ.fill(0); AP.fill(0); for (let u = 0; u < 2; u++) for (const f of u ? this.upper : this.lower) {
      if (f.w <= 0) continue; const c = this.lib.clips[f.p.name], { n, Q, P } = c.bake || bakeClip(c), d = c.dur; let t = lerp(f.p.pt, f.p.t, alpha); t = f.p.loop ? ((t % d) + d) % d : clamp(t, 0, d); const x = t / d * (n - 1), a = Math.min(n - 2, Math.floor(x)), k = x - a, w0 = (1 - k) * f.w, w1 = k * f.w;
      for (let i = 0; i < NB; i++) { if (LOW[i] === (u === 1)) continue; const o = i * 4, p = (a * NB + i) * 4, q = p + NB * 4, s0 = AQ[o] * Q[p] + AQ[o + 1] * Q[p + 1] + AQ[o + 2] * Q[p + 2] + AQ[o + 3] * Q[p + 3] < 0 ? -w0 : w0, s1 = Q[p] * Q[q] + Q[p + 1] * Q[q + 1] + Q[p + 2] * Q[q + 2] + Q[p + 3] * Q[q + 3] < 0 ? -1 : 1, z = Math.sign(s0) * s1 * w1; AQ[o] += Q[p] * s0 + Q[q] * z; AQ[o + 1] += Q[p + 1] * s0 + Q[q + 1] * z; AQ[o + 2] += Q[p + 2] * s0 + Q[q + 2] * z; AQ[o + 3] += Q[p + 3] * s0 + Q[q + 3] * z; }
      if (!u) for (let j = 0; j < 3; j++) AP[j] += P[a * 3 + j] * w0 + P[a * 3 + 3 + j] * w1;
    }
    const L = this.list; for (let i = 0; i < NB; i++) { const o = i * 4, x = AQ[o], y = AQ[o + 1], z = AQ[o + 2], w = AQ[o + 3], l = Math.sqrt(x * x + y * y + z * z + w * w) || 1; L[i].quaternion.set(x / l, y / l, z / l, w / l); } L[0].position.set(AP[0], AP[1], AP[2]);
  }
  // 表情：臉有變形的人（angry shout shock pain smile blink）照現在的動作自動換，平常會眨眼、說話會動嘴。
  // 要指定就 c.mood = 'shock'（或 { shock: .6 }），設回 null 交還自動
  _mood(dt) {
    const F = this._fm ||= (() => { const a = []; this.rig.traverse(o => { if (o.morphTargetDictionary?.blink !== undefined && o.morphTargetInfluences) a.push(o); }); return a; })(); if (!F.length || this.camD > 16) return;
    const M = this._md ||= { v: Object.fromEntries(MOODS.map(k => [k, 0])), t: 0, n: 1 + Math.random() * 3 }, p = this.over && this.over.data !== 'guard' ? this.over : this.base, a = p?.name || '', w = {}; M.t += dt;
    if (this.mood) { if (typeof this.mood === 'string') w[this.mood] = 1; else Object.assign(w, this.mood); } else if (a === 'talk') w.shout = Math.max(0, .22 + .22 * Math.sin(M.t * 17) * Math.sin(M.t * 6.1 + 1)); else for (const [re, k, x] of MOOD) if (re.test(a)) { w[k] = x; break; }
    if (a === 'death' && !this.mood) w.blink = 1; else if ((M.n -= dt) < .15) { w.blink = 1; if (M.n <= 0) M.n = 1.8 + Math.random() * 3.4; }
    for (const k of MOODS) { const to = w[k] || 0; M.v[k] += (to - M.v[k]) * Math.min(1, dt * (k === 'blink' ? 38 : a === 'talk' ? 24 : 14)); } for (const o of F) for (const k of MOODS) { const i = o.morphTargetDictionary[k]; if (i !== undefined) o.morphTargetInfluences[i] = M.v[k] < .004 ? 0 : M.v[k]; }
  }
  _pose(alpha) {
    if (!this.type.crowd) this._hold();
    const B = this.bones, R = this.raw, sp = B.spine, ch = B.chest, hp = B.hips; sp.quaternion.copy(R[0]); ch.quaternion.copy(R[1]); hp.quaternion.copy(R[2]);
    if (this.type.crowd) this._sample(alpha); else { for (const part of ['lower', 'upper']) for (const f of this[part]) { if (f.dead) continue; const a = this._act(part, f), d = f.p.m.dur; if (!a.isRunning()) a.play(); let t = lerp(f.p.pt, f.p.t, alpha); t = f.p.loop ? ((t % d) + d) % d : Math.min(t, d - 1e-4); a.enabled = true; a.paused = false; a.time = t; a.weight = f.w; } this.mixer.update(0); } R[0].copy(sp.quaternion); R[1].copy(ch.quaternion); R[2].copy(hp.quaternion);
    // 程式疊加：腿朝移動方向、上身瞄準、受力歪斜
    const F = this.fl, ly = this._ly, ay = this._ay - ly, ap = this._ap, tilt = Math.hypot(F.x, F.z); if (Math.abs(ly) > .01) { _q.setFromAxisAngle(Y, ly); hp.quaternion.premultiply(_q); }
    if (Math.abs(ay) > .01 || Math.abs(ap) > .01 || tilt > .004) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); _p0.copy(hp.quaternion); for (let i = 0; i < 2; i++) { const b = i ? ch : sp, k = i ? .55 : .45; _q.setFromAxisAngle(Y, ay * k); if (Math.abs(ap) > .01) _q.premultiply(_q2.setFromAxisAngle(_v.set(Math.cos(this._ay), 0, -Math.sin(this._ay)), -ap * k)); if (tilt > .004) { const lx = F.x * c - F.z * s, lz = F.x * s + F.z * c; _q.premultiply(_q2.setFromAxisAngle(_v.set(lz / tilt, 0, -lx / tilt), Math.min(.6, tilt * 1.05) * (i ? .6 : .4))); } _q2.copy(_p0).invert().multiply(_q).multiply(_p0); b.quaternion.premultiply(_q2); _p0.multiply(b.quaternion); } }
    if (this.type.crowd) { const L = this.list, W = this.wm, I = this.type.crowd.inv, o = this.mat; for (let i = 0; i < NB; i++) { const b = L[i]; _m.compose(b.position, b.quaternion, b.scale); if (PAR[i] >= 0) W[i].multiplyMatrices(W[PAR[i]], _m); else W[i].copy(_m); const a = _m.multiplyMatrices(W[i], I[i]).elements, k = i * 12; o[k] = a[0]; o[k + 1] = a[1]; o[k + 2] = a[2]; o[k + 3] = a[4]; o[k + 4] = a[5]; o[k + 5] = a[6]; o[k + 6] = a[8]; o[k + 7] = a[9]; o[k + 8] = a[10]; o[k + 9] = a[12]; o[k + 10] = a[13]; o[k + 11] = a[14]; } }
  }
  remove() { this.lib.remove(this); }
}
const MOODS = ['angry', 'shout', 'shock', 'pain', 'smile', 'blink'], MOOD = [[/^(bow_salute|beckon|try_on)/, 'smile', .8], [/^(hit|knockdown|death|blockHit)/, 'pain', 1], [/^(poleAtk4|poleHeavy|atk4|special|airSlam|hammer)/, 'shout', 1], [/^(cheer|laugh|pickup)/, 'smile', 1], [/^(fall|crawl)/, 'shock', .7], [/^(atk|poleAtk|airAtk|spin|heavy|block|parry|chop|kick|throw|push|aim|shoot|bow|boss)/, 'angry', .85]];
// SkeletonUtils.clone 會讓每個網格各有一副 Skeleton；同一副的併回來，骨頭貼圖只上傳一次
function cloneShared(src) { const c = skClone(src), A = [], B = [], map = new Map(); src.traverse(o => { if (o.isSkinnedMesh) A.push(o); }); c.traverse(o => { if (o.isSkinnedMesh) B.push(o); }); A.forEach((a, i) => { const b = B[i]; if (!b) return; const s = map.get(a.skeleton); if (s) b.skeleton = s; else map.set(a.skeleton, b.skeleton); b.castShadow = a.castShadow; b.receiveShadow = a.receiveShadow; b.frustumCulled = false; }); return c; }

// ───────────────────────── 群體合批 ─────────────────────────
class CrowdMesh extends THREE.SkinnedMesh { constructor(g, m, max) { super(g, m); this.isInstancedMesh = true; this.count = 0; this.morphTexture = null; const a = new Float32Array(max * 16); for (let i = 0; i < max; i++) { a[i * 16] = a[i * 16 + 5] = a[i * 16 + 10] = a[i * 16 + 15] = 1; } this.instanceMatrix = new THREE.InstancedBufferAttribute(a, 16); this.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); this.instanceColor.setUsage(THREE.DynamicDrawUsage); this.frustumCulled = false; this.bindMode = 'attached'; this.bindMatrix.identity(); this.bindMatrixInverse.identity(); } updateMatrixWorld(f) { THREE.Mesh.prototype.updateMatrixWorld.call(this, f); this.bindMatrixInverse.identity(); } raycast() { } copy() { return this; } }
class Crowd {
  constructor(lib, root, max) {
    this.lib = lib; this.max = max; this.list = []; const b = makeBones(); b.root.updateMatrixWorld(true); this.inv = b.list.map(x => x.matrixWorld.clone().invert()); this.data = new Float32Array(NB * 4 * max * 4); this.tex = new THREE.DataTexture(this.data, NB * 4, max, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; const sk = this.skel = { update() { }, dispose() { }, boneTexture: this.tex, bones: [], boneInverses: [], boneMatrices: this.data, frame: -1 };
    this.group = new THREE.Group(); this.group.name = 'crowd'; this.meshes = bake(root).map(({ geo, mat, shadow }) => { const m = cloneMat(mat); m.defines = { ...(m.defines || {}), CHAR_CROWD: '' }; const o = new CrowdMesh(geo, m, max); o.skeleton = sk; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 60); o.castShadow = shadow; o.receiveShadow = true; o.userData = { ...o.userData, crowd: true }; o.onBeforeShadow = () => { o.count = this.nShadow; }; o.onAfterShadow = () => { o.count = this.n; }; this.group.add(o); return o; }); this.n = this.nShadow = 0; lib.engine.stage.add(this.group); this.tris = this.meshes.reduce((a, m) => a + m.geometry.index.count / 3, 0);
  }
  add(c) { if (this.list.length >= this.max) console.warn('[char] 群體超過上限 ' + this.max + '，多的不會畫出來'); this.list.push(c); }
  remove(c) { const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); }
  // 只送看得見的人，近的排前面；真影子只給最近的幾個，其餘用腳下淡影
  update(E) {
    const L = _vis; L.length = 0; const f = E.focus; for (const c of this.list) { c.noShadow = false; if (!c.visible) continue; const p = c.root.position; c._fd = Math.hypot(p.x - f.x, p.z - f.z); L.push(c); } L.sort((a, b) => a._fd - b._fd); const n = Math.min(L.length, this.max), D = this.data; let sh = 0; const col = this.meshes[0]?.instanceColor.array;
    for (let r = 0; r < n; r++) { const c = L[r], o = c.mat, y = c.root.rotation.y, s = c.scale, co = Math.cos(y) * s, si = Math.sin(y) * s, p = c.root.position; let k = r * NB * 16; for (let i = 0; i < NB * 12; i += 3) { const x = o[i], yy = o[i + 1], z = o[i + 2], w = i % 12 === 9 ? 1 : 0; D[k] = co * x + si * z + (w ? p.x : 0); D[k + 1] = s * yy + (w ? p.y : 0); D[k + 2] = co * z - si * x + (w ? p.z : 0); D[k + 3] = w; k += 4; } if (c._fd < E.shadow.half + 2 && sh === r && sh < this.lib.maxShadows) sh++; else c.noShadow = true; D[r * NB * 16 + 3] = c.flashT > 0 ? .7 : 0; if (col) { col[r * 3] = c.color.r; col[r * 3 + 1] = c.color.g; col[r * 3 + 2] = c.color.b; } }
    this.n = n; this.nShadow = sh; for (const m of this.meshes) { m.count = n; m.visible = n > 0; if (col !== m.instanceColor.array) m.instanceColor.array.set(col); m.instanceColor.needsUpdate = true; } if (n) this.tex.needsUpdate = true;
  }
  dispose() { this.group.removeFromParent(); this.tex.dispose(); for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); m.dispatchEvent({ type: 'dispose' }); } }
}
// 把一個人物（身體＋裝備）依材質烘成幾塊網格，頂點換到靜止姿勢的角色座標，骨頭編號統一
function bake(root) {
  root.updateMatrixWorld(true); const by = new Map(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), rest = makeBones(); rest.root.updateMatrixWorld(true); const v = new THREE.Vector3(), near = o => { while (o && !(o.isBone && o.name in BI)) o = o.parent; return o ? BI[o.name] : -1; };
  root.traverse(o => {
    if (!o.isMesh || !o.visible) return; const list = Array.isArray(o.material) ? o.geometry.groups.map(g => [o.material[g.materialIndex], g.start, g.count]) : [[o.material, 0, Infinity]];
    for (const [mat, st, ct] of list) {
      let g = o.geometry.clone(); g.morphAttributes = {}; const idx = g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i); g.setIndex(idx.slice(st, Math.min(idx.length, st + ct))); g.clearGroups(); const n = g.attributes.position.count, P = g.attributes.position, S = new Uint16Array(n * 4), W = new Float32Array(n * 4), dirs = Object.keys(g.attributes).filter(k => k === 'normal' || (/norm|smooth/i.test(k) && g.attributes[k].itemSize === 3)); let M = null;
      if (o.isSkinnedMesh) { const sk = o.skeleton, map = sk.bones.map(b => Math.max(0, near(b))), sm = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).multiply(sk.boneInverses[i]).multiply(o.bindMatrix)), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, acc = new Float32Array(16); M = i => { acc.fill(0); let t = 0; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); t += w; S[i * 4 + j] = map[si.getComponent(i, j)]; W[i * 4 + j] = w; const e = sm[si.getComponent(i, j)].elements; for (let q = 0; q < 16; q++) acc[q] += e[q] * w; } if (t > 0) { for (let q = 0; q < 16; q++) acc[q] /= t; for (let j = 0; j < 4; j++) W[i * 4 + j] /= t; } return _m2.fromArray(acc); }; }
      else { const b = near(o), mm = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); if (mm.determinant() < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } } M = i => { S[i * 4] = Math.max(0, b); W[i * 4] = 1; return mm; }; }
      const NA = dirs.map(k => { const a = g.attributes[k], c = new THREE.BufferAttribute(new Float32Array(n * 3), 3); return [k, a, c]; }), NP = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const m = M(i); v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(NP, i * 3); for (const [, a, c] of NA) { v.fromBufferAttribute(a, i).transformDirection(m); c.setXYZ(i, v.x, v.y, v.z); } }
      g.setAttribute('position', new THREE.BufferAttribute(NP, 3)); for (const [k, , c] of NA) g.setAttribute(k, c); g.setAttribute('skinIndex', new THREE.BufferAttribute(S, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.deleteAttribute('tangent'); for (const k of Object.keys(g.attributes)) { const a = g.attributes[k]; if (['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) continue; const c = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) c[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(c, a.itemSize)); }
      let e = by.get(mat); if (!e) by.set(mat, e = { mat, list: [], shadow: false }); e.list.push(g); e.shadow ||= o.castShadow;
    }
  });
  return [...by.values()].map(({ mat, list, shadow }) => { const keys = new Set(list.flatMap(g => Object.keys(g.attributes))); for (const g of list) { const n = g.attributes.position.count; for (const k of keys) if (!g.attributes[k]) { const sz = list.find(h => h.attributes[k]).attributes[k].itemSize; g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * sz).fill(k === 'color' ? 1 : 0), sz)); } if (!g.index) g.setIndex([...Array(n).keys()]); } const geo = list.length > 1 ? mergeGeometries(list) : list[0]; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3); return { geo, mat, shadow }; });
}
const _vis = [], _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p0 = new THREE.Quaternion(), _v = new THREE.Vector3(), _l = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _sp = new THREE.Sphere(), _bx = new THREE.Box3();
