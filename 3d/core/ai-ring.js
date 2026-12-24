// 筆戰三國 v3 戰圈管理：誰可以出手、每個人站哪裡。A 關群戰、C 關夜戰共用（規則見 design/a-slash.md 5.4）。
// 每個敵人拿到一個 seat，AI 每次邏輯只要看三樣：
//   seat.goal{x,z}  現在該走到哪       seat.token  輪到他出手了（可以踏進去打）      seat.zone  'in'|'mid'|'out'
// 開始預備動作時呼叫 seat.begin()，收招結束（或被打斷）呼叫 seat.end()。
import { Emitter, clamp, wrapPi } from './engine.js';

export class Ring extends Emitter {
  // center：主角（有 pos 就行）；camera：CameraRig，用來判斷在不在畫面內（沒給就當都看得到）
  constructor(engine, { center = null, camera = null, radii = [2.2, 4, 6.5], slots = 8, melee = 2, ranged = 1, gap = .45, breath = .7, drift = 20, feint = [6, 10], order = -20 } = {}) {
    super(); Object.assign(this, { engine, center, camera, radii, slots, melee, ranged, gap, breath, drift: drift * Math.PI / 180, feint }); this.seats = []; this.t = 0; this.last = -9; this.freeze = 0; this.slot = new Array(slots).fill(null); this._sort = 0; this._off = engine.onTick(dt => this.tick(dt), order);
  }
  // role 'melee'|'ranged'、cool [最短,最長] 冷卻秒數、reach 出手距離、keep [近,遠] 遠程要保持的距離、free 不佔名額（敵將）
  add(e, { role = 'melee', cool = [2.5, 4], reach = 1.8, keep = [9, 14], free = false } = {}) {
    const R = this, r = this.engine.rng, s = { e, role, cool, reach, keep, free, goal: { x: e.pos.x, z: e.pos.z }, token: false, busy: false, zone: 'out', slot: -1, stack: 0, ready: true, onScreen: true, dist: 9, ang: 0, cd: r.range(.3, cool[1] * .6), wait: 0, off: 0, offT: r.range(2, 3), offGoal: 0, ft: r.range(...R.feint), tokT: 0,
      begin() { if (!s.token && !s.free) return false; s.busy = true; if (!s.free) R.last = R.t; return true; },       // 開始預備動作（任兩人隔 0.45 秒，從這裡算）
      end(cd) { s.token = s.busy = false; s.wait = s.tokT = 0; s.cd = cd ?? r.range(...s.cool); } };
    e.seat = s; this.seats.push(s); return s;
  }
  remove(e) { const i = this.seats.findIndex(s => s.e === e); if (i < 0) return; const s = this.seats[i]; if (s.slot >= 0) this.slot[s.slot] = null; this.seats.splice(i, 1); s.token = s.busy = false; }
  clear() { this.seats.length = 0; this.slot.fill(null); this.freeze = 0; }
  dispose() { this._off(); this.clear(); }
  hurt(sec = this.breath) { this.hold(sec); }                         // 主角被打中：全體喘息 0.7 秒
  hold(sec) { this.freeze = Math.max(this.freeze, sec); }              // 主角倒地、演出中：這段時間沒人開始出招
  used(role) { let n = 0; for (const s of this.seats) if (s.token && !s.free && s.role === role) n++; return n; }
  near(r = 6) { let n = 0; for (const s of this.seats) if (s.dist < r) n++; return n; }                                  // 幾公尺內有幾個人（寡不敵眾、鏡頭拉遠用）
  tick(dt) {
    if (!dt || !this.center) return; this.t += dt; if (this.freeze > 0) this.freeze -= dt; const c = this.center.pos, [, r1, r2] = this.radii, rng = this.engine.rng, step = Math.PI * 2 / this.slots;
    for (const s of this.seats) {
      const p = s.e.pos, dx = p.x - c.x, dz = p.z - c.z; s.dist = Math.hypot(dx, dz); s.ang = Math.atan2(dx, dz); s.onScreen = this.camera ? this.camera.sees(p) : true; if (!s.token) { s.cd -= dt; if (s.cd <= 0) s.wait += dt; }
      if ((s.offT -= dt) <= 0) { s.offT = rng.range(2, 3); s.offGoal = rng.range(-this.drift, this.drift); } s.off += clamp(s.offGoal - s.off, -.5 * dt, .5 * dt);
      if (s.token && !s.busy && (s.tokT += dt) > 3) { s.token = false; s.tokT = 0; s.cd = rng.range(.5, 1.2); s.wait = 0; }            // 3 秒走不到就讓給別人
      if (s.zone === 'mid' && !s.token && s.ready && (s.ft -= dt) <= 0) { s.ft = rng.range(...this.feint); this.emit('feint', s.e, s); }      // 虛晃：遊戲播 cheer 或往前踏一步
    }
    if ((this._sort -= dt) <= 0) { this._sort = .25; this._assign(step); } this._grant();
    for (const s of this.seats) {
      const g = s.goal; if (s.role === 'ranged') { const [a, b] = s.keep, d = s.dist < a ? a + 1.5 : s.dist > b ? b - 1.5 : s.dist, q = s.ang + (s.token ? 0 : s.off * .3); g.x = c.x + Math.sin(q) * d; g.z = c.z + Math.cos(q) * d; s.zone = 'out'; continue; }
      if (s.token || s.free) { const d = Math.max(.9, s.reach * .85); g.x = c.x + Math.sin(s.ang) * d; g.z = c.z + Math.cos(s.ang) * d; s.zone = 'in'; continue; }
      const a = s.slot >= 0 ? s.slot * step + s.off : s.ang + s.off * .5, d = s.slot >= 0 ? r1 : r2 + s.stack * .9; s.zone = s.slot >= 0 ? 'mid' : 'out';
      const diff = wrapPi(a - s.ang), aa = Math.abs(diff) > .7 && s.dist < d + 2 ? s.ang + Math.sign(diff) * .7 : a; g.x = c.x + Math.sin(aa) * d; g.z = c.z + Math.cos(aa) * d;      // 位子在主角另一邊時沿著圈走，不穿過主角
    }
  }
  _assign(step) {
    const m = this.seats.filter(s => s.role === 'melee' && !s.free).sort((a, b) => a.dist - b.dist), c = this.center.pos; let out = 0;
    for (const s of m) {
      if (s.slot >= 0 && Math.abs(wrapPi(s.slot * step - s.ang)) > 1.75) { this.slot[s.slot] = null; s.slot = -1; } if (s.slot >= 0) continue;              // 位子離自己超過 100 度就換
      let best = -1, bd = 9; for (let i = 0; i < this.slots; i++) { if (this.slot[i]) continue; let d = Math.abs(wrapPi(i * step - s.ang)); if (!s.onScreen && s.cd <= 0 && this.camera) { _p.x = c.x + Math.sin(i * step) * this.radii[1]; _p.y = c.y; _p.z = c.z + Math.cos(i * step) * this.radii[1]; if (this.camera.sees(_p)) d -= 1.2; } if (d < bd) { bd = d; best = i; } }      // 想出手但不在畫面內的，優先給畫面內的位子
      if (best >= 0) { this.slot[best] = s; s.slot = best; } else s.stack = Math.floor(out++ / 8);
    }
    const o = m.find(s => s.slot < 0), f = m.slice().reverse().find(s => s.slot >= 0 && !s.token); if (o && f && o.dist < f.dist - 2) { o.slot = f.slot; this.slot[f.slot] = o; f.slot = -1; }       // 外圈的人反而比較近，就頂替
  }
  _grant() {
    if (this.freeze > 0 || this.t - this.last < this.gap || this.t - (this._gt ?? -9) < this.gap) return;
    for (const role of ['melee', 'ranged']) { if (this.used(role) >= this[role]) continue; let best = null, bs = -1e9; for (const s of this.seats) { if (s.role !== role || s.free || s.token || !s.ready || s.cd > 0) continue; if (role === 'melee' && (!s.onScreen || s.dist > this.radii[2] + 2)) continue; const v = s.wait * 1.5 - s.dist; if (v > bs) { bs = v; best = s; } } if (best) { best.token = true; best.tokT = 0; this._gt = this.t; this.emit('token', best.e, best); return; } }
  }
}
const _p = { x: 0, y: 0, z: 0 };
