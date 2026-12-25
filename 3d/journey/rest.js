// 放鬆站著：手自然垂下、兵器放低。用動作組的「talk」第一格當底，再加一點呼吸；動作組的 try_on 到了會自動拿來當換裝動作。
import { THREE } from '../core/engine.js';
const _q = new THREE.Quaternion(), _a = new THREE.Vector3();
// 刀尖朝哪裡（對著手掌的骨頭：x 負＝他的右外側、y＝上、z＝前）
export const LOW = { main_axe: [-.2, .9, -.5], main_hammer: [-.3, .9, -.45], _: [-.7, -.6, .3] }, LEFT = { main_twin: [.7, -.6, .3] };      // 斧頭、鐵瓜錘太長，靠在肩上。LEFT：左手也有一把的
export class Rest {
  constructor(c) {
    this.c = c; this.k = 0; this.t = 0; this.id = '_'; this.raw = {}; const pose = c._pose, B = { R: c.bones.weaponR, L: c.bones.weaponL }, tilt = (b, l) => { const n = Math.hypot(...l); b.quaternion.multiply(_q.setFromAxisAngle(_a.set(l[2], 0, -l[0]).normalize(), Math.acos(l[1] / n) * this.k)); };
    c._pose = a => { for (const k in this.raw) B[k].quaternion.copy(this.raw[k]); pose.call(c, a); for (const k in B) (this.raw[k] ||= new THREE.Quaternion()).copy(B[k].quaternion); if (this.k > .003) { tilt(B.R, LOW[this.id] || LOW._); if (LEFT[this.id]) tilt(B.L, LEFT[this.id]); } };
  }
  get clip() { const o = this.c.equipped.offhand; return o?.shield && o.parts[0]?.visible ? 'idleShield' : this.bow ? 'idleBow' : 'talk'; }
  /** 站好。fade：幾秒淡入 */
  stand(fade = .25) { const n = this.clip, talk = n === 'talk'; this.c.play(n, { fade, speed: talk ? 0 : 1, loop: true, from: 0 }); this.c.mood = { smile: .35 }; }
  tick(dt) {
    const c = this.c, b = c.base, on = b?.name === 'talk' && !c.over; this.t += dt; if (b?.name === 'talk') b.t = .07 + .07 * Math.sin(this.t * 1.9); this.k += ((on ? 1 : 0) - this.k) * (1 - Math.exp(-11 * dt)); if (b?.name === 'idle' || (b?.loop && /^(talk|idleShield|idleBow)$/.test(b.name) && b.name !== this.clip)) this.stand();
    if (!/^(talk|idleShield|idleBow)$/.test(b?.name) || c.over) c.mood = null; else c.mood ||= { smile: .35 };
  }
}
