// 筆戰三國 v3 引擎：啟動、固定步長、分層時間、場景、載入、物件池、合批、陰影、測試掛勾。
// 用法看 core/README.md。所有數值單位：公尺、秒、弧度。
import './boot.js';
import * as THREE from 'three';
import { warmUI } from './warm-ui.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const STEP = 1 / 60;          // 邏輯固定每秒 60 次
const MAX_STEPS = 4;                 // 一格最多補 4 次邏輯（低於 15 張時寧可變慢，不要爆衝）
// 材質快取會把選項轉成字串；貼圖預設的 toJSON 會把整張圖編成 PNG（一張約 0.2 秒，第一次受擊閃白會頓 2 秒），改成只給編號
THREE.Texture.prototype.toJSON = function () { return { isTexture: true, uuid: this.uuid }; };
const PIXEL_BUDGET = 2.1e6, MAX_PR = 1.5;          // 每格最多畫幾個像素。所有人同一套算法，不做切換

// ───────────────────────── 小工具 ─────────────────────────
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, k) => a + (b - a) * k;
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));   // 跟張數無關的平滑
export const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
export const lerpAngle = (a, b, k) => a + wrapPi(b - a) * k;
export const dampAngle = (a, b, lambda, dt) => a + wrapPi(b - a) * (1 - Math.exp(-lambda * dt));
export const yawOf = (dx, dz) => Math.atan2(dx, dz);     // 臉朝 +Z 是 0
export const smooth = k => (k = clamp(k), k * k * (3 - 2 * k));
export const easeOut = k => 1 - (1 - k) ** 3;

export class Emitter {
  on(ev, fn) { ((this._ev ||= new Map()).get(ev) || this._ev.set(ev, new Set()).get(ev)).add(fn); return () => this.off(ev, fn); }
  once(ev, fn) { const off = this.on(ev, (...a) => { off(); fn(...a); }); return off; }
  off(ev, fn) { this._ev?.get(ev)?.delete(fn); }
  emit(ev, ...a) { const s = this._ev?.get(ev); if (s?.size) for (const f of [...s]) f(...a); }
}

// 整個遊戲共用、不會跟著場景換掉的東西（engine、input、鏡頭）：場景進行中（load、enter 之後）登記的監聽，換場景時自動解除；on(名稱, fn, { keep: true }) 例外
export class Shared extends Emitter {
  on(ev, fn, { keep = false } = {}) { const off = super.on(ev, fn), s = (this.engine || this)._scope; if (s && !keep) (s.offs ||= []).push(off); return off; }
}

// 固定亂數（mulberry32）。遊戲邏輯一律用 engine.rand()，測試才會每次一樣
export class Rng {
  constructor(seed = 1) { this.seed(seed); }
  seed(n) { this.s = n | 0; return this; }
  next() { let t = this.s = this.s + 0x6D2B79F5 | 0; t = Math.imul(t ^ t >>> 15, 1 | t); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a = 1, b) { return b === undefined ? this.next() * a : a + this.next() * (b - a); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
}

// ───────────────────────── 分層時間 ─────────────────────────
// real（永遠照實） → world（整個世界） → 每個角色自己的 Clock。
// 停格只凍指定的兩個人；慢動作可以下在 world 或單一角色。
export class Clock {
  constructor(name, parent) { this.name = name; this.parent = parent; this.scale = 1; this.frozen = 0; this.slows = []; this.rate = 1; this.dt = STEP; this.fdt = 0; this.t = 0; this._sc = 1; this._stop = false; }
  // 遊戲暫停時，世界和它底下的時鐘倍率都是 0（real、ui 照走），拿 rate 算畫面的地方就會一起停
  get held() { return !!this.hold || !!this.parent?.held; } get rate() { return this.held ? 0 : this._r; } set rate(v) { this._r = v; }
  freeze(sec) { this.frozen = Math.max(this.frozen, sec); return this; }
  // scale 倍速度、持續 sec 秒（真實時間），最後 out 秒慢慢恢復。回傳 handle，handle.cancel() 只取消自己這一個
  slow(scale, sec, { out = .18, except } = {}) { const w = { scale, left: sec, out: Math.max(1e-3, Math.min(out, sec)), k: scale, ex: except ? new Set([].concat(except).map(e => e.clock || e)) : null, cancel: () => { const i = this.slows.indexOf(w); if (i >= 0) this.slows.splice(i, 1); } }; this.slows.push(w); return w; }
  clear() { this.frozen = 0; this.slows.length = 0; }
  get isFrozen() { return this._stop || this.frozen > 0; }
  // 自己和上層所有慢動作裡最小的那個倍率：同時好幾個慢動作取最慢的，不相乘
  _slow(who) { let m = this.parent ? this.parent._slow(who) : 1; for (const w of this.slows) if (!w.ex?.has(who)) m = Math.min(m, w.k); return m; }
  _tick() {
    const P = this.parent; for (let i = this.slows.length; i--;) { const w = this.slows[i]; w.k = w.left < w.out ? lerp(1, w.scale, Math.max(0, w.left) / w.out) : w.scale; if ((w.left -= STEP) <= -1e-9) this.slows.splice(i, 1); }
    this._stop = this.frozen > 0 || !!P?._stop; if (this.frozen > 0 && (this.frozen -= STEP) < 1e-6) this.frozen = 0;
    this._sc = this.scale * (P ? P._sc : 1); this.rate = this._stop ? 0 : this._sc * this._slow(this); this.dt = STEP * this.rate; this.t += this.dt;
  }
}
export class Time {
  constructor() { this.real = new Clock('real', null); this.world = new Clock('world', this.real); this.ui = new Clock('ui', this.real); this.list = [this.real, this.world, this.ui]; }
  clock(name = '', parent = this.world) { const c = new Clock(name, parent); this.list.push(c); return c; }
  drop(c) { const i = this.list.indexOf(c); if (i > 2) this.list.splice(i, 1); }
  // 打擊停格：time.hitstop([攻擊者, 被打的人], .07)。項目可以是 Clock 或有 .clock 的東西
  hitstop(who, sec) { for (const w of Array.isArray(who) ? who : [who]) (w.clock || w).freeze(sec); }
  // 全部一起停。每秒累計有上限（預設 .12 秒），超過的丟掉，連射才不會卡成幻燈片。回傳實際停了多久
  stopAll(sec, cap = .12) { const now = this.real.t; this._stops = (this._stops || []).filter(s => now - s.t < 1); const used = this._stops.reduce((a, s) => a + s.sec, 0), give = Math.min(sec, cap - used); if (give < STEP * .5) return 0; this._stops.push({ t: now, sec: give }); this.world.freeze(give); return give; }
  // 慢動作（回傳的 h.cancel() 只取消自己）：time.slow(.3, .35, { except: hero })＝世界 0.3 倍 0.35 秒，主角照常；who 可以只慢某個人；out 是恢復要幾秒
  slow(scale, sec, { out = .18, who = this.world, except } = {}) { return (who.clock || who).slow(scale, sec, { out, except }); }
  reset() { for (const c of this.list) c.clear(); }
  _tick() { for (let i = 0; i < this.list.length; i++) this.list[i]._tick(); }
  _frame(dt) { for (let i = 0; i < this.list.length; i++) this.list[i].fdt = dt * this.list[i].rate; }
}

// ───────────────────────── 物件池 ─────────────────────────
export class Pool {
  constructor(make, { reset, size = 0, max = Infinity } = {}) { this.make = make; this.reset = reset; this.max = max; this.live = []; this.idle = []; for (let i = 0; i < size; i++) this.idle.push(make()); }
  // 滿了會回收最舊的那個（特效最適合這樣）
  get(...a) { let o = this.idle.pop(); if (!o) { if (this.live.length >= this.max) { o = this.live[0]; this.free(o); this.idle.pop(); } else o = this.make(); } o._pi = this.live.length; this.live.push(o); this.reset?.(o, ...a); return o; }
  free(o) { const i = o._pi; if (i === undefined || this.live[i] !== o) return; const last = this.live.pop(); if (last !== o) { this.live[i] = last; last._pi = i; } o._pi = undefined; this.idle.push(o); }
  each(fn) { for (let i = this.live.length; i--;) { const o = this.live[i]; if (o) fn(o); } }   // 迴圈中可以 free
  clear() { while (this.live.length) this.free(this.live[this.live.length - 1]); }
}

// ───────────────────────── InstancedMesh 協助 ─────────────────────────
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();
export class Instances extends THREE.InstancedMesh {
  constructor(geo, mat, max, { shadow = false, receive = true, dynamic = false, color = false } = {}) {
    super(geo, mat, max); this.count = 0; this.max = max; this.castShadow = shadow; this.receiveShadow = receive; this.ids = []; this.slot = new Map(); this._next = 1; this._dirty = false;
    if (dynamic) this.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (color) this.setColorAt(0, _c.set(0xffffff));
  }
  // rot 可以是 yaw 數字、Euler 或 Quaternion；scale 是數字或 Vector3。回傳編號，之後 set／remove 用
  add(x, y, z, rot = 0, scale = 1, color) { if (this.count >= this.max) return 0; const id = this._next++, i = this.count++; this.ids[i] = id; this.slot.set(id, i); this.set(id, x, y, z, rot, scale, color); return id; }
  set(id, x, y, z, rot = 0, scale = 1, color) {
    const i = this.slot.get(id); if (i === undefined) return; if (rot.isQuaternion) _q.copy(rot); else if (rot.isEuler) _q.setFromEuler(rot); else _q.setFromAxisAngle(UP, rot);
    if (scale.isVector3) _s.copy(scale); else _s.setScalar(scale); this.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s)); if (color !== undefined) { this.setColorAt(i, _c.set(color)); this.instanceColor.needsUpdate = true; } this.instanceMatrix.needsUpdate = true; this._dirty = true;
  }
  remove(id) { const i = this.slot.get(id); if (i === undefined) return; const l = --this.count; if (i !== l) { this.getMatrixAt(l, _m); this.setMatrixAt(i, _m); if (this.instanceColor) { this.getColorAt(l, _c); this.setColorAt(i, _c); this.instanceColor.needsUpdate = true; } this.ids[i] = this.ids[l]; this.slot.set(this.ids[i], i); } this.slot.delete(id); this.instanceMatrix.needsUpdate = true; this._dirty = true; }
  clearAll() { this.count = 0; this.slot.clear(); this._dirty = true; }
  onBeforeRender() { }
  updateMatrixWorld(f) { if (this._dirty) { this._dirty = false; if (this.count) { this.computeBoundingSphere(); this.visible = true; } else this.visible = false; } super.updateMatrixWorld(f); }
}

// 把一整群不會動的東西依材質併成幾個網格，draw call 直接少一大截
export function mergeStatic(root, { shadow = true, receive = true } = {}) {
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), by = new Map(), gone = [];
  root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.keep || !o.visible) return; let l = by.get(o.material); if (!l) by.set(o.material, l = []); let g = o.geometry.clone().applyMatrix4(_m.multiplyMatrices(inv, o.matrixWorld)); if (g.index) g = g.toNonIndexed(); g.morphAttributes = {}; l.push(g); gone.push(o); });
  for (const o of gone) o.removeFromParent();
  for (const [mat, list] of by) { const keep = Object.keys(list[0].attributes).filter(k => list.every(g => g.attributes[k])); for (const g of list) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = shadow; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.name = 'merged'; root.add(m); list.forEach(g => g.dispose()); }
  return root;
}

// ───────────────────────── 內建灰色美術（找不到 ?art= 模組時用） ─────────────────────────
const GREY = { skin: 0xb99a84, cloth: 0x7c8087, leather: 0x6a5a4c, metal: 0xa9adb3, wood: 0x857464, stone: 0x8f9194, ground: 0x7d7f7a, foliage: 0x7f8c78, water: 0x8199a8, fire: 0xffa04a, hair: 0x3c3a3a };
const TIMES = { dawn: [0xffd9b8, 2.2, 0xaebfd0, 0x6c6258, 22], day: [0xfff3e0, 2.8, 0xbfd0e0, 0x77736a, 52], dusk: [0xffbd85, 2.4, 0x9fa6c4, 0x5d534c, 16], night: [0x9db4e8, 1.2, 0x51628c, 0x2b2c36, 48] };
export function greyArt() {
  let E, sun, hemi; const cache = new Map();
  const A = {
    name: 'grey', palette: { ink: '#22252b', accent: '#e0703a', good: '#58b47a', bad: '#d84a4a', gold: '#e8b64c', fog: '#b9c2ca' },
    init(engine) { E = engine; sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.castShadow = true; hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.4); E.scene.add(sun, sun.target, hemi); E.useShadow(sun); A.light('day'); A.sky('day'); },
    material(kind, o = {}) { const key = kind + JSON.stringify(o); let m = cache.get(key); if (!m) { m = new THREE.MeshStandardMaterial({ color: o.color ?? GREY[kind] ?? 0x888888, roughness: kind === 'metal' ? .42 : .85, metalness: kind === 'metal' ? .55 : 0, vertexColors: !!o.vertexColors, map: o.map || null, side: o.side ?? THREE.FrontSide }); if (kind === 'fire') { m.emissive.set(0xff7a20); m.emissiveIntensity = 1.6; } if (kind === 'water') { m.transparent = true; m.opacity = .8; m.roughness = .15; } m.name = kind; cache.set(key, m); } return m; },
    applyCharacter(root) { root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return root; },
    sky(t) { const c = { dawn: 0xc9b8ae, day: 0xb9c2ca, dusk: 0xa88f86, night: 0x1d2433 }[t] ?? 0xb9c2ca; E.scene.background = new THREE.Color(c); E.scene.fog = new THREE.Fog(c, 28, 95); },
    light(t) { const p = TIMES[t] || TIMES.day, el = p[4] * Math.PI / 180; sun.color.set(p[0]); sun.intensity = p[1]; hemi.color.set(p[2]); hemi.groundColor.set(p[3]); E.shadow.dir.set(Math.cos(el) * .62, Math.sin(el), Math.cos(el) * .78).normalize(); },
    post() { return null; },
  };
  return A;
}
export async function loadArt(name, base = new URL('./art/', import.meta.url).href) {
  if (name && name !== 'grey' && /^[a-z0-9_-]+$/i.test(name)) try { const m = await import(base + name + '.js'); if (m.default) return m.default; console.info('[engine] art/' + name + '.js 沒有 default，改用灰色預設'); } catch (e) { console.info('[engine] 載不到美術「' + name + '」，改用灰色預設：' + e.message); }
  return greyArt();
}

// ───────────────────────── 載入 ─────────────────────────
export class Loader extends Emitter {
  constructor(renderer) { super(); this.cache = new Map(); this.gl = new GLTFLoader(); this.tl = new THREE.TextureLoader(); this.renderer = renderer; this.begin(); }
  begin() { this.items = []; this.progress = 0; }
  // 任何 promise 都能算進進度條；fn 會收到 (0~1) 的回報函式
  track(fn, weight = 1, label = '') { const it = { w: weight, k: 0, label }; this.items.push(it); const up = k => { it.k = clamp(k); this._up(label); }; const p = typeof fn === 'function' ? fn(up) : fn; return Promise.resolve(p).finally(() => up(1)); }
  _up(label) { let a = 0, b = 0; for (const i of this.items) { a += i.k * i.w; b += i.w; } this.progress = Math.max(this.progress, b ? a / b : 1); this.emit('progress', this.progress, label); }
  _once(key, make) { let p = this.cache.get(key); if (!p) { p = make(); this.cache.set(key, p); p.catch(() => this.cache.delete(key)); } return p; }
  gltf(url, weight = 3) { return this._once(url, () => this.track(up => this.gl.loadAsync(url, e => e.total && up(e.loaded / e.total * .95)), weight, url)); }
  json(url) { return this._once(url, () => this.track(fetch(url).then(r => { if (!r.ok) throw Error(r.status + ' ' + url); return r.json(); }), 1, url)); }
  buffer(url) { return this._once(url, () => this.track(fetch(url).then(r => { if (!r.ok) throw Error(r.status + ' ' + url); return r.arrayBuffer(); }), 1, url)); }
  texture(url, { srgb = true, repeat = false } = {}) { return this._once(url, () => this.track(this.tl.loadAsync(url).then(t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; return t; }), 1, url)); }
  // 沒有就回 null，不丟錯（素材還沒到時用）。關卡載入時模型是因為斷線沒到的，馬上跟 go() 說（lost），請他重試，不然會用灰色假人開打
  async try(kind, url, ...a) { try { return await this[kind](url, ...a); } catch (e) { if (e?.net && kind === 'gltf') this.lost?.(e); console.info('[loader] 沒有 ' + url); return null; } }
}

const CSS = `.eg-root{position:fixed;inset:0;overflow:hidden;background:#15171b;touch-action:none;overscroll-behavior:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.eg-root canvas.eg-c{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none}
.eg-load{position:absolute;inset:0;z-index:90;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#15171b;color:#f2ead8;transition:opacity .35s;font:600 20px/1.4 "Noto Serif TC","Songti TC",serif}.eg-load.off{opacity:0;pointer-events:none}
.eg-load b{font-size:34px;letter-spacing:.2em;margin-right:-.2em}.eg-bar{width:min(280px,60vw);height:6px;border-radius:3px;background:#ffffff22;overflow:hidden}.eg-bar i{display:block;height:100%;width:100%;background:#e0703a;transform-origin:0 50%;transform:scaleX(0);transition:transform .15s}.eg-load small{opacity:.6;font:13px system-ui}
.eg-lost{position:fixed;inset:0;z-index:99;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:100%;border:0;background:#15171bf2;color:#f2ead8;font:600 17px/1.4 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}.eg-lost b{font:900 30px/1.2 "Noto Serif TC","Songti TC",serif}
.eg-dbg{position:absolute;left:calc(env(safe-area-inset-left) + 6px);top:calc(env(safe-area-inset-top) + 6px);z-index:80;font:11px/1.35 ui-monospace,Consolas,monospace;color:#fff;background:#0009;padding:5px 7px;border-radius:5px;pointer-events:none;white-space:pre}`;

// ───────────────────────── 引擎 ─────────────────────────
export class Engine extends Shared {
  constructor(o) {
    super(); this.opts = o; this.q = new URLSearchParams(location.search);
    const css = document.createElement('style'); css.textContent = CSS; document.head.append(css);
    this.root = document.createElement('div'); this.root.className = 'eg-root'; (o.parent || document.body).append(this.root);
    this.canvas = document.createElement('canvas'); this.canvas.className = 'eg-c'; this.root.append(this.canvas);
    this.ui = this.root;                                   // 介面都掛在這裡（input 的按鈕層 z=20，自己的選單請用 z≥30）
    this.time = new Time(); this.rng = new Rng(+(this.q.get('seed') || (Math.random() * 1e9))); this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, 1, .1, 300); this.stage = new THREE.Group(); this.stage.name = 'stage'; this.scene.add(this.stage); this.scene.userData.worldClock = this.time.world;   // 特效的預警用這個算時間
    this.focus = new THREE.Vector3(); this.size = { w: 1, h: 1, aspect: 1, portrait: false, pr: 1 };
    this.shadow = { dir: new THREE.Vector3(.5, .8, .6).normalize(), half: o.shadowHalf || 14, map: o.shadowMap || 1024, sun: null };
    this._ticks = []; this._frames = []; this._timers = []; this._interp = new Set(); this._scenes = new Map(); this._scope = null; this.current = null;
    this.tickNo = 0; this.frameNo = 0; this.alpha = 1; Object.defineProperty(this.time.world, 'hold', { get: () => this.paused }); this._acc = 0; this._last = 0; this.speed = 1; this.paused = false; this._hidden = false; this._manual = false; this._running = false; this._drop = 0; this.tickTime = 0; this._fb = []; this.nozh = this.q.get('nozh') === '1';
    this.perf = { n: 0, i: 0, logic: new Float32Array(240), prep: new Float32Array(240), render: new Float32Array(240), gap: new Float32Array(240), calls: 0, tris: 0, maxCalls: 0, maxTris: 0, shCalls: 0, shTris: 0 };
  }
  // ── 啟動 ──
  async _boot() {
    const o = this.opts; this.artName = this.q.get('art') || o.art || 'grey'; this._loadUI(); this.art = await loadArt(this.artName, o.artBase);
    let r; try { r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.art.post || this.art.name === 'grey', powerPreference: 'high-performance', stencil: false }); } catch (e) { this.loading.fail('打不開 3D 畫面。請把瀏覽器整個關掉再打開 · No 3D graphics (WebGL). Please close the browser and open it again.'); throw e; }
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.info.autoReset = false; const sm = r.shadowMap, sr = sm.render; sm.render = (...a) => { const i = r.info.render, c = i.calls, t = i.triangles; sr.apply(sm, a); this.perf.shCalls += i.calls - c; this.perf.shTris += i.triangles - t; }; this.load = new Loader(r); this.load.on('progress', (k, l) => this.loading.set(k, l));
    this._resize(); const rs = () => this._resize(); addEventListener('resize', rs); addEventListener('orientationchange', () => setTimeout(rs, 120)); window.visualViewport?.addEventListener('resize', rs); if (globalThis.ResizeObserver) new ResizeObserver(rs).observe(this.root);   // iPhone 轉方向時，resize 有時比版面早到：版面真的變了再量一次
    const hide = h => { if (this._hidden === h) return; this._hidden = h; this._last = 0; this.emit(h ? 'hide' : 'show'); if (!h) this._kick(); };
    document.addEventListener('visibilitychange', () => hide(document.hidden)); addEventListener('pagehide', () => hide(true)); addEventListener('pageshow', () => hide(document.hidden));
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this._lost = true; this.emit('hide'); this._lostUI(); }); this.canvas.addEventListener('webglcontextrestored', () => { this._lost = false; this._last = 0; this._lostEl?.remove(); this._lostEl = null; this.emit('show'); this._kick(); });
    const g = () => { for (const t of ['pointerup', 'touchend', 'keydown']) removeEventListener(t, g, true); const f = () => { this.gestured = true; this.emit('gesture'); }, B = globalThis.__bzBoot; if (!B?.done && (B?.card || B?.gate)) B.open.then(f); else f(); /* 有人請我們等、或從旅程地圖來的（卡片可能還沒出現）：開打前碰螢幕都先記著，不然關卡的音樂會先響。解鎖聲音不受影響（sfx.js 自己聽） */ }; for (const t of ['pointerup', 'touchend', 'keydown']) addEventListener(t, g, true);   // 手機要碰過螢幕才能出聲
    await this.art.init?.(this); this._scopeLamps(); this.setTimeOfDay(this.q.get('time') || o.time || 'day'); const p = this.art.post?.(r, this.scene, this.camera); this.post = p && typeof p.render === 'function' ? p : null; this.post?.setSize?.(this.size.w, this.size.h, this.size.pr);
    if (this.q.has('debug')) { this._dbg = document.createElement('div'); this._dbg.className = 'eg-dbg'; this.root.append(this._dbg); }
    this._test(); this._running = true; this._loop = this._loop.bind(this); this._kick(); return this;
  }
  // 手機記憶體不夠時會把 3D 畫面收走（iPhone 切出去再回來最常見）。通常一秒內會還；看得到畫面超過 1.5 秒還沒還，就請他點一下重開，不要讓他對著黑畫面
  _lostUI() {
    let t = 0; const step = () => { if (!this._lost || this._lostEl) return; if (document.hidden) t = 0; else if (++t >= 6) { const e = this._lostEl = document.createElement('button'); e.type = 'button'; e.className = 'eg-lost'; e.innerHTML = `<b>${this.nozh ? '↻' : '點一下，重新開始'}</b><span>The picture was lost. Tap to reload.</span>`; e.onclick = () => location.reload(); for (const k of ['pointerdown', 'touchstart', 'touchmove']) e.addEventListener(k, x => x.stopPropagation(), { passive: true }); document.body.append(e) /* 掛在 body：旅程的小知識卡也在 body，掛在引擎裡會被它蓋住 */; return; } setTimeout(step, 250); }; setTimeout(step, 250);
  }
  _kick() { cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(this._loop); }
  _resize() {
    const w = Math.max(1, this.root.clientWidth), h = Math.max(1, this.root.clientHeight), pr = clamp(Math.min(devicePixelRatio || 1, MAX_PR, Math.sqrt(PIXEL_BUDGET / (w * h))), .6, MAX_PR);
    const s = this.size; if (s.w === w && s.h === h && s.pr === pr && this._sized) return; this._sized = true; Object.assign(s, { w, h, aspect: w / h, portrait: h > w, pr }); this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.post?.setSize?.(w, h, pr); this.emit('resize', s);
  }
  // ── 美術 ──
  mat(kind, opts) { return this.art.material(kind, opts); }
  // 時段：'dawn' 'day' 'dusk' 'night'；給 (a, b, k) 是兩個時段之間的混合，k 0~1
  setTimeOfDay(a, b, k) { this.timeOfDay = b && k >= .5 ? b : a; const put = x => { for (const o of Array.isArray(x) ? x : [x]) if (o?.isObject3D && !o.parent) this.scene.add(o); }; put(this.art.sky?.(a, b, k)); put(this.art.light?.(a, b, k)); }
  // 一天的時間 0~1 連續變化：0 清晨 → .15 白天 → .55 開始變黃昏 → .75 黃昏 → .9 之後是夜晚
  setTime(x) { x = clamp(x); this.dayTime = x; const K = [[0, 'dawn'], [.15, 'day'], [.55, 'day'], [.75, 'dusk'], [.9, 'night'], [1, 'night']]; let i = 0; while (i < K.length - 2 && x >= K[i + 1][0]) i++; const [t0, a] = K[i], [t1, b] = K[i + 1]; if (a === b) this.setTimeOfDay(a); else this.setTimeOfDay(a, b, Math.round((x - t0) / (t1 - t0) * 200) / 200); }
  // 陰影：一張 1024 貼圖，範圍跟著 engine.focus 走並對齊格點，走路時影子邊緣不會抖
  useShadow(sun) { const S = this.shadow, c = sun.shadow.camera; S.sun = sun; sun.shadow.mapSize.set(S.map, S.map); c.left = c.bottom = -S.half; c.right = c.top = S.half; c.near = 1; c.far = 80; c.updateProjectionMatrix(); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; }
  _shadow() {
    const S = this.shadow; if (!S.sun) return; const d = S.dir, r = _p.set(0, 1, 0).cross(d).normalize(), u = _s.crossVectors(d, r), px = S.half * 2 / S.map, f = this.focus, a = Math.round(f.dot(r) / px) * px, b = Math.round(f.dot(u) / px) * px, c = f.dot(d);
    S.sun.target.position.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(d, c); S.sun.position.copy(S.sun.target.position).addScaledVector(d, 40);
  }
  // ── 系統登記。場景進行中登記的，換場景時自動移除；{keep:true} 例外 ──
  _reg(list, fn, order, keep) { const it = { fn, order, scope: keep ? null : this._scope }; let i = list.length; while (i && list[i - 1].order > order) i--; list.splice(i, 0, it); return () => { const k = list.indexOf(it); if (k >= 0) list.splice(k, 1); it.dead = true; }; }
  onTick(fn, order = 0, { keep = false } = {}) { return this._reg(this._ticks, fn, order, keep); }     // fn(dt世界時間)
  onFrame(fn, order = 0, { keep = false } = {}) { return this._reg(this._frames, fn, order, keep); }   // fn(dt真實時間, alpha)
  after(sec, fn, clock = this.time.world) { const t = { left: sec, fn, clock: clock.clock || clock, scope: this._scope }; this._timers.push(t); return () => { t.dead = true; }; }
  tween(sec, fn, { clock = this.time.world, ease = smooth, done } = {}) { let t = 0; const c = clock.clock || clock, off = this.onTick(() => { t += c.dt; const k = Math.min(1, t / sec); fn(ease(k)); if (k >= 1) { off(); done?.(); } }, 5); return off; }
  wait(sec, clock) { return new Promise(r => this.after(sec, r, clock)); }
  rand(a, b) { return this.rng.range(a, b); }
  // 讓一個 Object3D 在兩次邏輯之間平滑移動（角色和攝影機已經自己處理，不用登記）
  interpolate(o) { o._ip = { a: o.position.clone(), b: o.position.clone(), qa: o.quaternion.clone(), qb: o.quaternion.clone() }; this._interp.add(o); return () => { this._interp.delete(o); }; }
  snap(o) { const i = o._ip; if (i) { i.a.copy(i.b.copy(o.position)); i.qa.copy(i.qb.copy(o.quaternion)); } }
  // ── 一次邏輯 ──
  _tick() {
    for (const o of this._interp) { const i = o._ip; o.position.copy(i.b); o.quaternion.copy(i.qb); i.a.copy(i.b); i.qa.copy(i.qb); }
    this.time._tick(); const dt = this.time.world.dt; this.tickNo++;
    for (let i = 0; i < this._timers.length; i++) { const t = this._timers[i]; if (!t.dead && (t.left -= t.clock.dt) <= 1e-9) { t.dead = true; t.fn(); } } if (this._timers.some(t => t.dead)) this._timers = this._timers.filter(t => !t.dead);
    for (const s of this._ticks.slice()) if (!s.dead) s.fn(dt);
    for (const o of this._interp) { const i = o._ip; i.b.copy(o.position); i.qb.copy(o.quaternion); }
  }
  _adv() { this.tickTime = Math.max(this.tickTime + STEP * 1000, this._manual ? 0 : performance.now()); }
  _frame(dt, alpha) {
    this.alpha = alpha; this.time._frame(dt); this.frameNo++;
    for (const o of this._interp) { const i = o._ip; o.position.lerpVectors(i.a, i.b, alpha); o.quaternion.slerpQuaternions(i.qa, i.qb, alpha); }
    for (const s of this._frames.slice()) if (!s.dead) s.fn(dt, alpha);
    if (this.art.update) this.art.update(dt, this.camera, this.focus); this._shadow();
  }
  render(dt = 0) { if (this._busy && !this._warming) return void this._compile(); const inf = this.renderer.info; inf.reset(); this.perf.shCalls = this.perf.shTris = 0; if (this.post) this.post.render(dt); else this.renderer.render(this.scene, this.camera); const p = this.perf; p.calls = inf.render.calls; p.tris = inf.render.triangles; p.maxCalls = Math.max(p.maxCalls, p.calls); p.maxTris = Math.max(p.maxTris, p.tris); }
  // 載入畫面蓋著（_busy）時不畫：一畫就會把所有著色器排隊逐一編譯，卡好幾秒；留給 warm() 平行編
  _loop(now) {
    if (!this._running || this._hidden || this._lost) return; this._raf = requestAnimationFrame(this._loop);
    if (!this._last) { this._last = now; return; } if (this.holding) { this._last = now; return; }      /* 等他按「好了」：畫面用的時間（特效、介面）也停 */ const gap = now - this._last;
    // 120Hz 螢幕隔張畫（固定規則，省電省熱）；60／90Hz 每張都畫
    if (gap < 9.4 && !this._drop) { this._drop = 1; return; } this._drop = 0; this._last = now;
    const real = Math.min(gap / 1000, .1), P = this.perf, t0 = performance.now(); let n = 0;
    if (!this.paused && !this._manual) { const max = MAX_STEPS * this.speed; this._acc += real * this.speed; if (Math.abs(this._acc - STEP) < .0015) this._acc = STEP; while (this._acc >= STEP - 1e-6 && n < max) { this.tickTime = now - (this._acc - STEP) * 1000 / this.speed; this._tick(); this._acc -= STEP; n++; } if (n >= max) this._acc = Math.min(this._acc, STEP); if (this._acc < 0) this._acc = 0; }
    const t1 = performance.now(); this._frame(this._manual ? 0 : real, this.paused || this._manual ? 1 : clamp(this._acc / STEP)); const t2 = performance.now(); if (!this._busy) this.render(real); const t3 = performance.now(); if (this._fb.length) { for (const e of this._fb) window.__t.log('firstFrame', { id: e.id, ms: +(t3 - e.rt).toFixed(1) }); this._fb.length = 0; }
    const i = P.i; P.logic[i] = t1 - t0; P.prep[i] = t2 - t1; P.render[i] = t3 - t2; P.gap[i] = gap; P.i = (i + 1) % 240; P.n = Math.min(240, P.n + 1);
    if (this._dbg && this.frameNo % 20 === 0) { const s = this.stats(); this._dbg.textContent = `${s.fps.toFixed(0)} fps  CPU ${s.cpu.mid}/${s.cpu.p95}ms (邏輯${s.logic.mid} 動作${s.prep.mid} 送圖${s.render.mid})\ndraw ${s.main.calls}+${s.shadow.calls}  tri ${(s.main.tris / 1000).toFixed(0)}k+${(s.shadow.tris / 1000).toFixed(0)}k  px ${s.px}`; }
  }
  stats() { const P = this.perf, n = P.n, q = f => { const a = []; for (let i = 0; i < n; i++) a.push(f(i)); a.sort((x, y) => x - y); const r = v => +(v || 0).toFixed(2); return { mid: r(a[n >> 1]), p95: r(a[Math.min(n - 1, Math.floor(n * .95))]), max: r(a[n - 1]) }; }, gap = q(i => P.gap[i]); return { fps: +(1000 / (gap.mid || 1)).toFixed(1), gap, cpu: q(i => P.logic[i] + P.prep[i] + P.render[i]), logic: q(i => P.logic[i]), prep: q(i => P.prep[i]), render: q(i => P.render[i]), calls: P.calls, tris: P.tris, maxCalls: P.maxCalls, maxTris: P.maxTris, main: { calls: P.calls - P.shCalls, tris: P.tris - P.shTris }, shadow: { calls: P.shCalls, tris: P.shTris }, frames: n, px: +this.size.pr.toFixed(2) }; }
  // 量測報中位數、95%、最差一格（毫秒）。main 是主畫面，shadow 是陰影
  resetStats() { const P = this.perf; P.n = P.i = P.maxCalls = P.maxTris = 0; }
  pause() { if (!this.paused) { this.paused = true; this.emit('pause'); } }
  resume() { if (this.paused) { this.paused = false; this._last = 0; this.emit('resume'); } }
  // ── 場景 ──
  // def: { load(engine, params), enter(params), tick(dt), frame(dt, alpha), exit() }，this.stage 放東西，離開時自動清掉
  define(name, def) { this._scenes.set(name, def); return this; }
  async go(name, params = {}) {
    const def = this._scenes.get(name); if (!def) throw Error('沒有場景：' + name); this.loading.show(); this._busy = true; const lm = this.loadMs = { go: Math.round(performance.now()) }, mark = k => { lm[k] = Math.round(performance.now()); };   // loadMs：各階段在開頁後第幾毫秒完成
    if (this.current) { this.current.exit?.(); this.emit('exit', this.currentName); } const old = this._scope; this._endScope(old); this._scope = {}; this.time.reset(); this.time.world.scale = 1; if (old) this._clearStage(); this.load.begin(); this.current = null; const wasPaused = this.paused; this.paused = true; const ui0 = this._ui0 ||= warmUI(this.root, { early: true }).catch(() => { });   // 介面樣式先畫一輪，趁還在下載
    const quiet = on => { for (const x of globalThis.__bzWait || []) if (on) x.play = () => null; else delete x.play; };
    // 載入畫面已經說失敗了（B.stop）、或 load 時有模型斷線沒到：這一次就到此為止，不管走到哪一步，都從 catch 出去
    const B = globalThis.__bzBoot; let off; const halt = new Promise((_, no) => { off = B?.onStop?.(() => no(Error('載入已經停了'))); this.load.lost = no; }), or = p => Promise.race([halt, p]); halt.catch(() => { });
    try {
    await or(def.load?.(this, params)); this.load.lost = null; mark('load'); this.current = def; this.currentName = name; if (def.tick) this.onTick(def.tick.bind(def), 0); if (def.frame) this.onFrame(def.frame.bind(def), 0); const gate = !old && B?.gate; if (B) B.late = true; if (gate) quiet(true); await or(def.enter?.(params)); this.paused = true;   // 射擊關的開局會叫 resume()，不再停一次的話，遊戲會在載入畫面後面先跑
    this.loading.warm(.1); await or(B?.baked?.()); mark('bake');
    // 三件同時做：聲音算完（最多等 2 秒；重開一局不等，以前重開都白等 2 秒）、場景真的畫一次、介面的每種樣式真的畫一次
    const w0 = performance.now(), ms = {}, end = k => { ms[k] = Math.round(performance.now() - w0); this.loading.warm(.1 + .3 * Object.keys(ms).length); }, wait = [...(globalThis.__bzWait || [])];
    const sound = Promise.race([Promise.all(wait.map(x => x.ready)), new Promise(f => setTimeout(f, old ? 0 : 2000))]).then(() => { for (const x of wait) x.calm?.(); end('sound'); });
    await or(Promise.all([sound, this.warm().then(() => end('scene')), ui0.then(() => warmUI(this.root, { sync: () => this.finish() })).then(r => { end('ui'); ms.ui = r; })])); end('all'); this.warmMs = ms; mark('ready'); if (gate) { this.holding = true; gate.up(); await or(gate.open); this.holding = false; B.gate = null; quiet(false); }   // 有人請我們等（boot.js 的 hold）：全部停在這裡，等他按了才開打
    } catch (e) {      // 資料、進場、預熱，哪一步壞掉都從這裡出去：這一局登記的全部拆掉，不留半個遊戲在後面跑，也不發 scene
      quiet(false); this.holding = false; this._endScope(this._scope); this.current = null; this.paused = true; this._busy = false; this.loading.fail(e?.net ? '網路斷了，點一下再試一次。 · Connection problem. Tap to try again.' : '載入失敗，點一下再試一次。 · Could not load. Tap to try again.'); throw e;
    } finally { off?.(); this.load.lost = null; }
    this.paused = false; if (wasPaused && !old) this._last = 0; this._acc = 0; this._busy = false; this.resetStats(); this.loading.hide(); this.emit('scene', name); return def;
  }
  // 一局結束：這一局登記的每格工作、監聽、燈火、計時全部拆掉
  _endScope(s) { if (!s) return; for (const l of [this._ticks, this._frames]) for (let i = l.length; i--;) if (l[i].scope === s) { l[i].dead = true; l.splice(i, 1); } for (const f of s.offs || []) f(); for (const l of s.lamps || []) this.art.untrackFire?.(l); this._timers = this._timers.filter(t => t.scope !== s); }
  // 先把著色器和貼圖準備好，開打第一秒才不會頓
  // 等顯示卡把前面的工作真的做完（gl.finish 在瀏覽器裡不保證會等，讀一個像素才會）
  finish() { const gl = this.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this._px ||= new Uint8Array(4)); }
  // 登記「之後才會出現」的東西：engine.prewarm(() => 物件或陣列)。載入時會放進場景真的畫一次再拿走（不會清掉它的模型和材質）。每次 go 重新登記
  prewarm(make) { (this._scope.prewarm ||= []).push(make); return this; }
  // 把現在看不到的（visible=false、0 個、還沒有頂點的特效、視野外）都拿出來，回傳「放回去」的函式
  _unhide() {
    const undo = [], lit = [], set = (o, k, v) => { const old = o[k]; if (old === v) return; undo.push(() => { o[k] = old; }); o[k] = v; };
    this.scene.traverse(o => { if (o.isLight) { let v = true; for (let p = o; p; p = p.parent) v &&= p.visible; if (!v) lit.push(o); } });      // 藏著的燈不能亮：燈的數量一變，所有材質都要重編
    for (const l of lit) set(l, 'visible', false);
    this.scene.traverse(o => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.geometry?.attributes?.position) return; for (let p = o; p && p !== this.scene; p = p.parent) if (!p.isLight) set(p, 'visible', true); set(o, 'frustumCulled', false); const g = o.geometry;
      if (o.isInstancedMesh && !o.count) set(o, 'count', 1); if (o.userData.crowd) { set(o, 'onBeforeShadow', () => { }); set(o, 'onAfterShadow', () => { }); }   // 群體畫完影子會把數量改回 0，正式畫面就沒畫到
      if (g.isInstancedBufferGeometry && g.instanceCount === 0) set(g, 'instanceCount', 1); if (g.drawRange.count === 0) set(g.drawRange, 'count', 3);
    });
    return () => { while (undo.length) undo.pop()(); };
  }
  // 開打後才會出現的東西，載入時全部用正式的影子和後製流程真的畫一次，等顯示卡做完才算好
  async warm() {
    const add = (this._scope?.prewarm || []).flatMap(f => f() || []).filter(o => !o.parent); for (const o of add) this.stage.add(o); this._frame(0, 1); let job, back = this._unhide();
    try { job = this._compile(); this._dry(); } finally { back(); } await job; await this._linked(); this._frame(0, 1); back = this._unhide(); this._warming = true;
    try { this.render(0); } finally { this._warming = false; back(); for (const o of add) o.removeFromParent(); } await this._drawn();
  }
  // 走一遍完整的畫圖流程，但一筆都不畫，只把每一筆會用到的著色器送去平行編譯。compileAsync 只管材質本身，影子和後製的著色器要這樣才輪得到（以前是正式畫的時候一個一個編，主程式停在那裡等）
  _dry() {
    const r = this.renderer, real = r.renderBufferDirect, cam = this.camera, lights = []; this.scene.traverseVisible(o => { if (o.isLight) lights.push(o); });
    const see = l => f => l.forEach(f), main = Object.create(this.scene, { traverseVisible: { value: see(lights) } }), bare = l => ({ isScene: true, fog: null, environment: null, background: null, traverseVisible: see(l) }), shadow = bare(lights), quad = bare([]);
    r.renderBufferDirect = (c, scene, g, material, object) => { const o = Object.create(object, { material: { value: material }, geometry: { value: g } }); r.compile({ traverse: f => f(o), traverseVisible() { } }, cam, scene === null ? shadow : scene.isScene ? main : quad); };
    this._warming = true; try { this.render(0); } finally { this._warming = false; r.renderBufferDirect = real; }
  }
  // 等全部編好，再把每個著色器的參數表一次要齊；邊畫邊要的話，每要一次主程式就得停下來等前面的畫完
  async _linked() { const l = () => this.renderer.info.programs, t0 = performance.now(); while (l().some(p => !p.isReady()) && performance.now() - t0 < 30000 && !this._lost) await new Promise(f => setTimeout(f, 8)); for (const p of l()) p.getUniforms(); }
  // 等顯示卡畫完，等的時候主程式可以做別的事
  async _drawn() { const gl = this.renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t0 = performance.now(); gl.flush(); if (f) { while (gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost() && performance.now() - t0 < 15000) await new Promise(f => setTimeout(f, 8)); gl.deleteSync(f); } this.finish(); }
  // 把場景裡的著色器一起送去平行編譯（不等）。有後製時是畫到畫布、不是直接上螢幕，兩種著色器不一樣；用同一種先編，正式畫的時候才不會再編一次
  // 載入中關卡自己叫 render() 也會走這裡：真的畫會逐一編譯，B 關曾經因此卡 8.6 秒
  _compile() { const r = this.renderer; try { r.setRenderTarget(this.post ? this._warmRT ||= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }) : null); return r.compileAsync?.(this.scene, this.camera); } finally { r.setRenderTarget(null); } }
  // 場景進行中點的燈火（art.fire／lamp／trackFire）記在這一局，換場景時一起取消追蹤
  _scopeLamps() { const A = this.art; if (A._scoped || !A.untrackFire) return; A._scoped = true; for (const k of ['fire', 'lamp', 'trackFire']) { const f = A[k]; if (f) A[k] = (...a) => { const r = f.apply(A, a); if (this._scope) (this._scope.lamps ||= new Set()).add(r || a[0]); return r; }; } const u = A.untrackFire; A.untrackFire = g => { this._scope?.lamps?.delete(g); return u.call(A, g); }; }
  _clearStage() { const s = this.stage; s.traverse(o => { if (o === s) return; if (o._ip) this._interp.delete(o); if (o.isMesh || o.isPoints || o.isLine) { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose?.(); if (o.isSkinnedMesh) o.skeleton?.dispose(); } }); s.clear(); }
  _loadUI() {
    const B = globalThis.__bzBoot, mine = !!B?.el; let d = B?.el; if (mine) B.adopt(this.root); else { d = document.createElement('div'); d.className = 'eg-load'; d.innerHTML = '<b></b><div class="eg-bar"><i></i></div><small>Loading…</small>'; this.root.append(d); } d.querySelector('b').textContent = this.opts.title || '筆戰三國'; const bar = d.querySelector('i'), sm = d.querySelector(':scope>small');
    // 進度：第一次 下載 55%、關卡準備 30%、預熱 15%；之後重開沒有下載。warm 由 go() 回報
    let first = mine, k = 0, w = 0; const paint = () => first ? B.show(.55 * B.k + .3 * k + .15 * w) : bar.style.transform = `scaleX(${.8 * k + .2 * w})`; if (mine) B.engine = paint;
    this.loading = { el: d, show() { k = w = 0; paint(); d.classList.remove('off'); }, set(x) { k = x; paint(); }, warm(x) { k = 1; w = x; paint(); }, hide() { k = w = 1; if (first) { B.k = 1; paint(); first = false; B.engine = null; B.end?.(); setTimeout(() => { sm.textContent = ''; d.querySelector('.eg-load-tips')?.remove(); }, 400); } paint(); d.classList.add('off'); }, fail(t) { first = false; if (mine) { B.engine = () => { }; const [a, b = ''] = t.split(' · '); return B.stop(a, b, true); } sm.textContent = t; sm.style.opacity = 1; d.classList.remove('off'); } };
  }
  // ── 測試掛勾 window.__t ──
  _test() {
    const E = this, st = new Map(), jumps = new Map(), orig = Math.random;
    this.test = { state: (name, fn) => st.set(name, fn), section: (name, fn) => jumps.set(name, fn) };
    Object.defineProperties(window.__t ||= {}, Object.getOwnPropertyDescriptors({
      engine: E, get ready() { return !!E.current && !E._busy; },
      state() { const o = { scene: E.currentName || null, tick: E.tickNo, t: +E.time.world.t.toFixed(3), paused: E.paused, hidden: E._hidden, art: E.art.name || E.artName }; for (const [k, f] of st) o[k] = f(); return o; },
      hold() { E._manual = true; E._acc = 0; return true; }, run() { E._manual = false; E._last = 0; return true; },   // hold：畫面照畫、邏輯停住，之後用 step／ff 推
      step(n = 1) { for (let i = 0; i < n; i++) { E._adv(); E._tick(); } E._frame(n * STEP, 1); return E.tickNo; },
      ff(sec = 1, frames = true) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { E._adv(); E._tick(); if (frames && i % 3 === 2) E._frame(STEP * 3, 1); } E._frame(STEP, 1); E.render(0); return this.state(); },
      speed(x = 1) { return E.speed = clamp(Math.round(x), 1, 8); },
      seed(n = 1, all = true) { E.rng.seed(n); const r = new Rng(n ^ 0x5bd1e995); Math.random = all ? () => r.next() : orig; return n; },
      get sections() { return [...jumps.keys()]; }, async jump(name, ...a) { if (jumps.has(name)) return await jumps.get(name)(...a) ?? true; if (E._scenes.has(name)) { await E.go(name, ...a); return true; } throw Error('沒有這一段：' + name + '，有：' + [...jumps.keys(), ...E._scenes.keys()].join(' ')); },
      goto(n, ...a) { return this.jump(n, ...a); }, skipTo(n, ...a) { return this.jump(n, ...a); },
      events: [], log(ev, data) { if (ev === undefined) return this.events; this.events.push({ t: +E.time.world.t.toFixed(3), rt: Math.round(E._manual ? E.tickTime : performance.now()), type: ev, ev, ...data }); if (this.events.length > 800) this.events.shift(); },
      pause() { E.pause(); }, resume() { E.resume(); }, stats() { return E.stats(); }, resetStats() { E.resetStats(); },
    }));
    if (this.q.has('seed')) window.__t.seed(+this.q.get('seed'));
  }
}
// opts：{ title, art:'real', time:'dusk', parent, shadowHalf }。網址 ?art= ?time= ?seed= ?debug 會蓋過
export async function createEngine(opts = {}) { return new Engine(opts)._boot(); }
export { THREE };
