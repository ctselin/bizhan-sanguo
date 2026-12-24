// 筆戰三國 v3 鏡頭：follow 第三人稱（避障、鎖定）／top 俯角（方向固定或 45 度吸附）／free 自由環視。
// 全部用真實時間，所以慢動作和停格都不會讓鏡頭變鈍。角度一律用「度」給，內部才換弧度。
import * as THREE from 'three';
import { Emitter, clamp, lerp, damp, dampAngle, wrapPi, smooth } from './engine.js';

const D = Math.PI / 180;
export const MODES = {
  follow: { dist: 6.5, pitch: 22, fov: 55, look: 1.2, ahead: 1, lead: 0, aimLead: 0, lag: .12, leadLag: .25, minPitch: 5, maxPitch: 45, zoomMin: 4, zoomMax: 10, rotate: true, autoYaw: 40, collide: true, snap: 0, portrait: { dist: 8.5, fov: 72 } },
  top: { dist: 16, pitch: 55, fov: 40, look: .8, ahead: 0, lead: 1, aimLead: 2.5, lag: .12, leadLag: .25, minPitch: 30, maxPitch: 85, zoomMin: 9, zoomMax: 24, rotate: false, autoYaw: 0, collide: false, snap: 0, portrait: { dist: 20, fov: 46 } },
  free: { dist: 12, pitch: 35, fov: 50, look: 0, ahead: 0, lead: 0, aimLead: 0, lag: .08, leadLag: .2, minPitch: 4, maxPitch: 88, zoomMin: 2, zoomMax: 60, rotate: true, autoYaw: 0, collide: false, snap: 0, portrait: { fov: 65 } },
};
const NUM = ['dist', 'pitch', 'fov', 'look', 'ahead', 'lead', 'aimLead'];
export const SHAKE = { s: [.05, .12, 0], m: [.12, .18, 0], l: [.25, .3, 3] };      // 公尺、秒、視角猛推幾度

export class CameraRig extends Emitter {
  constructor(engine, { mode = 'follow', target = null, input = null, physics = null, yaw = 180, bounds = null, order = 50, ...over } = {}) {
    super(); this.engine = engine; this.cam = engine.camera; this.input = input; this.physics = physics; this.bounds = bounds; this.yaw = yaw * D; this.pivot = new THREE.Vector3(); this.lockOn = null; this.auto = true; this.aim = { x: 0, z: 0 }; this.zoom = 0;
    this.p = {}; this.cur = {}; this._tw = {}; this._tp = new THREE.Vector3(); this._lp = new THREE.Vector3(); this._mv = new THREE.Vector3(); this._ld = new THREE.Vector3(); this.kickP = new THREE.Vector3(); this.kickV = new THREE.Vector3(); this.shakes = []; this.punches = []; this._manual = 9; this._coll = 1; this._t = 0; this.occluders = []; this._occT = 0; this._first = true; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? .35 : 1;
    this.mode(mode, over, 0); this.target = target; engine.onFrame(dt => this.update(dt), order, { keep: true }); engine.on('exit', () => { this.target = this.lockOn = this._shot = this._bias = null; this.shakes.length = this.punches.length = 0; this.aim.x = this.aim.z = 0; this.occluders = []; this._first = true; });
  }
  // 換模式／改參數，sec 秒滑過去。例：rig.set({ dist: 15, pitch: 62 }, .3)
  mode(name, over = {}, sec = .4) { this.name = name; this.zoom = 0; const { portrait, ...rest } = over, m = MODES[name]; this.base = { ...m, ...rest, portrait: { ...m.portrait, ...rest, ...portrait } }; return this.set({}, sec); }
  set(o, sec = .3) { const { portrait, ...rest } = o; Object.assign(this.base, rest); Object.assign(this.base.portrait, rest, portrait); const g = this._goal(); for (const k of NUM) { if (this.cur[k] === undefined || sec <= 0) { this.cur[k] = g[k]; delete this._tw[k]; } else if ((this._tw[k]?.b ?? this.p[k]) !== g[k]) this._tw[k] = { a: this.cur[k], b: g[k], t: 0, d: sec }; } this.p = g; return this; }
  _goal() { const { portrait, ...b } = this.base; return this.engine.size.portrait ? { ...b, ...portrait } : b; }
  look(target, snap = false) { this.target = target; if (snap) this._first = true; return this; }        // 換主角；snap＝瞬間到位（換關、傳送）
  snap() { this._first = true; return this; }
  lock(t) { if (this.lockOn !== t) { this.lockOn = t; this.emit('lock', t); } return this; }                 // 鎖定目標（Char、{pos} 或 null）
  _pos(t, out) { const p = t?.root?.position || t?.pos || t; return p ? out.set(p.x, p.y || 0, p.z) : null; }
  // 搖桿方向 → 世界方向（長度保留）
  dir(m, out = { x: 0, z: 0 }) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); out.x = -c * m.x + s * m.y; out.z = s * m.x + c * m.y; return out; }
  // 滑鼠／手指在地面 y 上指到哪裡；NDC -1~1（input.pointer 就是 NDC）
  groundAt(nx, ny, y = 0, out = new THREE.Vector3()) { out.set(nx, ny, .5).unproject(this.cam).sub(this.cam.position); if (out.y >= -1e-4) return null; const k = (y - this.cam.position.y) / out.y; return out.multiplyScalar(k).add(this.cam.position); }
  // 世界點 → 螢幕像素。on=false 時 x,y 夾在畫面邊緣、angle 是箭頭方向（畫面外敵人提示用）
  toScreen(v, margin = 24) { const { w, h } = this.engine.size; _a.set(v.x, v.y, v.z).applyMatrix4(this.cam.matrixWorldInverse); const back = _a.z > 0; _a.applyMatrix4(this.cam.projectionMatrix); let x = _a.x, y = _a.y; const on = !back && Math.abs(x) <= 1 && Math.abs(y) <= 1; if (back) { x = -x; y = -y; } const angle = Math.atan2(-y * h, x * w); if (!on) { const k = 1 / Math.max(Math.abs(x), Math.abs(y), 1e-3); x *= k; y *= k; } return { x: clamp((x * .5 + .5) * w, margin, w - margin), y: clamp((.5 - y * .5) * h, margin, h - margin), on, angle }; }
  sees(v, pad = .06) { _a.set(v.x, (v.y || 0) + 1, v.z).applyMatrix4(this.cam.matrixWorldInverse); if (_a.z > 0) return false; _a.applyMatrix4(this.cam.projectionMatrix); return Math.abs(_a.x) < 1 - pad && Math.abs(_a.y) < 1 - pad; }
  get mPerPx() { return 2 * this.cur.dist * Math.tan(this.cur.fov * D / 2) / this.engine.size.h; }
  // ── 打擊感 ──
  // hit('s'|'m'|'l', {x,z})：三級震動，沿受力方向；大震同時視角猛推。多個震動取最大的，不相加
  hit(level = 's', dir = null) { const [a, d, f] = SHAKE[level]; this.shake(a, d, dir); if (f) this.punch(f, .2); }
  shake(amp, sec, dir = null) { this.shakes.push({ amp: amp * this.calm, d: sec, t: 0, x: dir?.x ?? dir?.nx ?? 0, y: dir?.y ?? 0, z: dir?.z ?? dir?.nz ?? 0, dir: !!dir, s: this._t * 7 % 99 }); if (this.shakes.length > 8) this.shakes.shift(); }
  shakePx(px, sec, dir) { this.shake(Math.min(px, 12) * this.mPerPx, sec, dir); }                             // 用像素想比較直覺，上限 12px
  punch(deg = 3, sec = .2) { this.punches.push({ deg: deg * this.calm, d: sec, t: 0 }); }                    // 視角猛推再回來
  kick(x, z, m = .15) { this.kickV.x += x * m * 40 * this.calm; this.kickV.z += z * m * 40 * this.calm; }           // 整台往某方向頂約 m 公尺再彈回
  bias(point, k = .4, sec = .5) { this._bias = { p: new THREE.Vector3(point.x, point.y || 0, point.z), k, d: sec, t: 0 }; }    // 視線往事件偏一下再回來
  // 演出鏡頭：{ target, dist, pitch, yaw 或 side（相對現在幾度）, orbit 繞幾度, fov, look, dur, in, out }，回傳 promise
  shot(o) { this._shot?.done?.(); const s = this._shot = { dist: 3.2, pitch: 10, fov: 42, look: 1.1, orbit: 0, dur: 1, in: .12, out: .35, ...o, t: 0 }; if (o.yaw === undefined) s.yaw = this.yaw / D + (o.side ?? 40); return new Promise(r => { s.done = r; }); }
  // 最後一擊特寫：繞半圈＋慢動作
  kill(target, { dur = .8, slow = .25, orbit = 160, dist = 3.6, except } = {}) { const s = this._clear(target, 50) ? 50 : -50; if (slow) this.engine.time.slow(slow, dur, { out: .2, except }); return this.shot({ target, dist, pitch: 9, fov: 44, side: s, orbit: s > 0 ? orbit : -orbit, dur, in: .1, out: .35 }); }
  _clear(t, side) { if (!this.physics) return true; const p = this._pos(t, _b); if (!p) return true; const y = this.yaw + side * D; return this.physics.sees(p.x, p.y + 1.2, p.z, p.x - Math.sin(y) * 3.6, p.y + 1.8, p.z - Math.cos(y) * 3.6); }
  cancelShot() { if (this._shot) this._shot.t = Math.max(this._shot.t, this._shot.dur); }
  // ── 每格 ──
  update(dt) {
    dt = Math.min(dt, .05); this._t += dt; const C = this.cur, I = this.input; if (this._pt !== this.engine.size.portrait) { this._pt = this.engine.size.portrait; this.set({}, this._first ? 0 : .25); } const P = this.p;
    for (const k in this._tw) { const w = this._tw[k]; w.t += dt; C[k] = lerp(w.a, w.b, smooth(w.t / w.d)); if (w.t >= w.d) delete this._tw[k]; }
    if (I) { const l = I.takeLook(), z = I.takeZoom(); if (P.rotate && !this._shot && (l.x || l.y)) { this.yaw -= l.x; if (!this._tw.pitch) C.pitch = clamp(C.pitch + l.y / D, P.minPitch, P.maxPitch); this._manual = 0; } if (z) this.zoom = clamp(this.zoom + z * .8, P.zoomMin - P.dist, P.zoomMax - P.dist); } this._manual += dt;
    const has = !!this._pos(this.target, this._tp); if (has) { this.engine.focus.copy(this._tp); if (this._first) this._lp.copy(this._tp); if (dt > 0) { const v = _a.copy(this._tp).sub(this._lp).divideScalar(dt); if (v.lengthSq() < 900) this._mv.lerp(v, 1 - Math.exp(-10 * dt)); } this._lp.copy(this._tp); }
    const sp = Math.hypot(this._mv.x, this._mv.z), lk = this.lockOn ? this._pos(this.lockOn, _b) : null; let dist = C.dist + this.zoom;
    if (lk && has && P.rotate) { const dx = lk.x - this._tp.x, dz = lk.z - this._tp.z, d = Math.hypot(dx, dz); if (d > .6) { const a = wrapPi(Math.atan2(dx, dz) - this.yaw), m = Math.PI * dt; this.yaw += clamp(a * (1 - Math.exp(-9 * dt)), -m, m); } dist = Math.min(Math.max(dist, 10), dist + Math.max(0, d - 8) * .7); }
    else if (P.autoYaw && this.auto && this._manual > 2 && sp > 1.2) { const a = wrapPi(Math.atan2(this._mv.x, this._mv.z) - this.yaw), m = P.autoYaw * D * dt; if (Math.abs(a) < 2.5) this.yaw += clamp(a * 2.2 * dt, -m, m); }
    if (P.snap && this._manual > .02 && !(I && [...I.ptr.values()].some(p => p.role === 'look'))) { const s = P.snap * D; this.yaw = dampAngle(this.yaw, Math.round(this.yaw / s) * s, 14, dt); } this.yaw = wrapPi(this.yaw);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), want = _c.copy(has ? this._tp : this.pivot); if (has) { want.y += C.look; want.x += fx * C.ahead; want.z += fz * C.ahead; }
    const al = Math.hypot(this.aim.x, this.aim.z), mv = sp > .3 ? C.lead * Math.min(1, sp / 4) / sp : 0, lx = this._mv.x * mv + (al > .01 ? this.aim.x * C.aimLead : 0), lz = this._mv.z * mv + (al > .01 ? this.aim.z * C.aimLead : 0); this._ld.x = damp(this._ld.x, lx, 1 / P.leadLag, dt); this._ld.z = damp(this._ld.z, lz, 1 / P.leadLag, dt);
    if (lk && has) { const k = P.rotate ? .3 : .5, d = Math.hypot(lk.x - this._tp.x, lk.z - this._tp.z), far = P.rotate || d <= 16 ? 1 : 0; want.x += clamp((lk.x - this._tp.x) * k * far, -8, 8); want.z += clamp((lk.z - this._tp.z) * k * far, -8, 8); want.y += clamp((lk.y - this._tp.y) * .3, -1, 1.5); }
    const bi = this._bias; if (bi) { bi.t += dt; const k = bi.k * Math.sin(Math.PI * clamp(bi.t / bi.d)); want.x += (bi.p.x - want.x) * k; want.z += (bi.p.z - want.z) * k; if (bi.t >= bi.d) this._bias = null; } const B = this.bounds; if (B) { want.x = clamp(want.x, B.x0, B.x1); want.z = clamp(want.z, B.z0, B.z1); }
    if (this._first) { this.pivot.copy(want); this._ld.set(0, 0, 0); this._mv.set(0, 0, 0); this._coll = 1; if (has) this._first = false; } else this.pivot.lerp(want, 1 - Math.exp(-dt / P.lag));
    // 演出鏡頭：跟平常的鏡頭混合進出
    let yaw = this.yaw, pitch = C.pitch * D, fov = C.fov; const piv = _d.copy(this.pivot).add(this._ld), S = this._shot; if (S) { S.t += dt; const k = smooth(S.t / S.in) * smooth((S.dur + S.out - S.t) / S.out), q = this._pos(S.target || this.target, _e); if (q) { q.y += S.look; piv.lerp(q, k); } const sy = (S.yaw + S.orbit * smooth(S.t / (S.dur + S.out))) * D; yaw = yaw + wrapPi(sy - yaw) * k; pitch = lerp(pitch, S.pitch * D, k); dist = lerp(dist, S.dist, k); fov = lerp(fov, S.fov, k); if (S.t >= S.dur + S.out) { this._shot = null; S.done?.(); } }
    const cp = Math.cos(pitch), back = _f.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    if ((P.collide || S) && this.physics) { const h = this.physics.ray(piv.x, piv.y, piv.z, back.x, back.y, back.z, dist, { mask: 0, r: .25, seeOnly: true }), k = h ? Math.max(.12, (h.dist - .1) / dist) : 1; this._coll = damp(this._coll, k, k < this._coll ? 30 : 5, dt); dist *= this._coll; } else this._coll = 1;
    const cam = this.cam; cam.position.copy(piv).addScaledVector(back, dist);
    // 震動和頂推：只用位移，不轉鏡頭（不會暈）
    this.kickV.addScaledVector(this.kickP, -420 * dt).multiplyScalar(Math.exp(-24 * dt)); this.kickP.addScaledVector(this.kickV, dt); const sh = this._shakeNow(dt), ox = this.kickP.x + sh.x, oy = sh.y, oz = this.kickP.z + sh.z; cam.position.x += ox; cam.position.y += oy; cam.position.z += oz; if (this.physics) { const y = this.physics.ground(cam.position.x, cam.position.z) + .25; if (cam.position.y < y) cam.position.y = y; } cam.up.set(0, 1, 0); cam.lookAt(piv.x + ox, piv.y + oy, piv.z + oz);
    for (let i = this.punches.length; i--;) { const u = this.punches[i]; u.t += dt; const k = u.t / u.d; if (k >= 1) this.punches.splice(i, 1); else fov += u.deg * Math.sin(Math.PI * Math.sqrt(k)); }
    if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); this._occ(dt);
  }
  _shakeNow(dt) { let best = null, bm = 0; for (let i = this.shakes.length; i--;) { const s = this.shakes[i]; s.t += dt; if (s.t >= s.d) { this.shakes.splice(i, 1); continue; } const m = s.amp * (1 - s.t / s.d) ** 2; if (m > bm) { bm = m; best = s; } } const o = _g; if (!best) return o.set(0, 0, 0); const t = best.t; if (best.dir) { const k = Math.cos(t * 62) * bm; return o.set(best.x * k, (best.y || .25) * k * .6, best.z * k); } return o.set(Math.sin(t * 71 + best.s) + Math.sin(t * 43 + best.s * 2), Math.sin(t * 83 + best.s * 3) + Math.sin(t * 51), Math.sin(t * 67 + best.s * 5) + Math.sin(t * 39)).multiplyScalar(bm * .5); }
  // 擋在主角和鏡頭之間的障礙物（physics 的 owner）。變動時發 'occlude'(進來的[], 離開的[])，遊戲把它們變半透明
  _occ(dt) { if (!this.physics || !this.target || !this._ev?.get('occlude')?.size) return; if ((this._occT -= dt) > 0) return; this._occT = .1; const c = this.cam.position, t = this._tp, dx = t.x - c.x, dy = t.y + 1 - c.y, dz = t.z - c.z, L = Math.hypot(dx, dy, dz), now = this.physics.rayAll(c.x, c.y, c.z, dx / L, dy / L, dz / L, L - .5, .3).filter(s => s.owner).map(s => s.owner), add = now.filter(o => !this.occluders.includes(o)), del = this.occluders.filter(o => !now.includes(o)); if (add.length || del.length) { this.occluders = now; this.emit('occlude', add, del); } }
}
const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _g = V();
