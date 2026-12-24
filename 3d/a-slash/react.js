// 受擊的身體反應：刀從哪邊來，身體就往哪邊扭；頭和手慢半拍跟上（甩動）。疊在 char.js 播的動作上面，小兵和敵將都能用。
// 命中那一格就先歪一半（停格時看得到），停格結束再甩到底、彈回來。
import * as THREE from 'three';
import { clamp } from '../core/engine.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(), p = new THREE.Quaternion(), i = new THREE.Quaternion(), e = new THREE.Quaternion();
const OWN = ['neck', 'head', 'upperArmL', 'upperArmR', 'lowerArmL', 'lowerArmR', 'thighL', 'thighR', 'shinL', 'shinR'];
export class Jolt {
  static on(c) { const j = c.jolt ||= new Jolt(c); j.reset(); return j; }
  constructor(c) {
    this.c = c; this.b = c.bones; const P = Object.getPrototypeOf(c);
    if (c.type.crowd) c._sample = a => { P._sample.call(c, a); if (this.live) this.apply(); };
    else { this.raw = OWN.map(() => new THREE.Quaternion()); this.has = false; c._pose = a => { if (this.has) OWN.forEach((n, k) => this.b[n].quaternion.copy(this.raw[k])); P._pose.call(c, a); OWN.forEach((n, k) => this.raw[k].copy(this.b[n].quaternion)); this.has = true; if (this.live) this.apply(); }; }
  }
  reset() { for (const k of ['tw', 'pt', 'rl', 'hy', 'hp', 'hr', 'al', 'ar', 'sw', 'st']) this[k] = this['v' + k] = 0; this.live = false; this.side = 1; }
  // dx,dz：力往哪推（世界方向）。tw 扭身幾弧度、back 往後仰、arm 手甩開、step 往後踩一步、low 腰彎下去
  hit(dx, dz, { tw = .7, back = .25, arm = .8, step = 0, roll = .3, snap = .55 } = {}) {
    const c = this.c, s = Math.sin(c.yaw), k = Math.cos(c.yaw), l = Math.hypot(dx, dz) || 1, lx = (dx * k - dz * s) / l, lz = (dx * s + dz * k) / l, f = lz > .35 ? -1 : 1, sd = Math.abs(lx) > .25 ? Math.sign(lx) : this.side; this.side = sd; this.live = true;
    const T = lx * f * tw, B = lz * back, R = -lx * roll, go = (n, to, w) => { this[n] = this[n] * .35 + to * snap; this['v' + n] = to * w; };
    go('tw', T, 9); go('pt', B, 9); go('rl', R, 9); this.val += arm * 11 * (1 + sd * .35); this.var += arm * 11 * (1 - sd * .35); this.al += arm * .25; this.ar += arm * .25; this.vsw += (Math.abs(lz) > .5 ? 7 : 3) * arm * Math.sign(lz || -1); if (step) { this.st = 1; this.step = step; }
  }
  tick(dt) {
    if (!this.live || !dt) return; const S = (n, to, k, c) => { this['v' + n] += ((to - this[n]) * k - this['v' + n] * c) * dt; this[n] += this['v' + n] * dt; };
    S('tw', 0, 170, 15); S('pt', 0, 170, 15); S('rl', 0, 170, 15); S('hy', this.tw, 260, 12); S('hp', this.pt, 260, 12); S('hr', this.rl, 260, 12); S('al', 0, 120, 13); S('ar', 0, 120, 13); S('sw', 0, 120, 12); if (this.st > 0) this.st = Math.max(0, this.st - dt / .3);
    if (Math.abs(this.tw) + Math.abs(this.pt) + Math.abs(this.hy) + Math.abs(this.hp) + Math.abs(this.al) + Math.abs(this.ar) + Math.abs(this.vtw) * .05 + Math.abs(this.sw) + this.st < .02) this.live = false;
  }
  // 用角色自己的方向（不是骨頭的方向）轉一根骨頭
  turn(name, r) { const b = this.b[name]; p.identity(); for (let o = b.parent; o?.isBone; o = o.parent) p.premultiply(o.quaternion); i.copy(p).invert(); b.quaternion.premultiply(i.multiply(r).multiply(p)); }
  apply() {
    const m = (y, x, z) => q.setFromAxisAngle(Y, y).multiply(e.setFromAxisAngle(X, x)).multiply(e.setFromAxisAngle(Z, z)), C = clamp, tw = C(this.tw, -1.1, 1.1), pt = C(this.pt, -.75, .75), rl = C(this.rl, -.5, .5);
    this.turn('spine', m(tw * .4, pt * .45, rl * .5)); this.turn('chest', m(tw * .6, pt * .55, rl * .5));
    const hy = C(this.hy - tw, -.9, .9), hp = C(this.hp - pt, -.7, .7), hr = C(this.hr - rl, -.5, .5); this.turn('neck', m(hy * .45, hp * .45, hr * .5)); this.turn('head', m(hy * .55, hp * .55, hr * .5));
    const L = C(this.al, -.2, 1.5), R = C(this.ar, -.2, 1.5), s = C(this.sw, -1.2, 1.2); this.turn('upperArmL', m(0, s, L)); this.turn('upperArmR', m(0, s, -R)); this.turn('lowerArmL', m(0, -L * .35, 0)); this.turn('lowerArmR', m(0, -R * .35, 0));
    if (this.st > 0) { const k = 1 - this.st, a = Math.sin(Math.min(1, k / .7) * Math.PI) * this.step, b = Math.sin(C((k - .3) / .7) * Math.PI) * this.step; this.turn('thighR', m(0, a * .7, 0)); this.turn('shinR', m(0, a * .5, 0)); this.turn('thighL', m(0, -b * .45, 0)); this.turn('shinL', m(0, b * .6, 0)); }
  }
}
