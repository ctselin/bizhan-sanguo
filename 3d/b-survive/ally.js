// 張飛：同伴，近戰、不會倒、永遠能喊話。跟在主角附近，專打靠近自己的敵人。
import { THREE, wrapPi } from '../core/engine.js';
import { G } from '../core/physics.js';
import { T } from './tune.js';
import { pick, zhangfei, darken, joinCloth, joinPole, mergeSkinned, shadeBody } from './models.js';
import { slim } from './hero.js';

export class Ally {
  constructor(S) { this.S = S; }
  async load() { const { chars, engine: E } = this.S; this.real = await pick(['zhangfei.glb']); await chars.define('zhangfei', { url: this.real || 'hero.glb', scale: T.hero.scale * 1.1, outline: false, dummy: { detail: 2, color: 0x2a2c3a } }); if (!this.real) { darken(chars, 'zhangfei', E.art); this.gear = zhangfei(); } }
  reset() {
    const { chars } = this.S; if (!this.c) { const c = this.c = chars.spawn('zhangfei', { x: 3.4, z: 3.4, yaw: 1.6 }); c.attach({ group: G.ALLY, mass: 6, r: .42 }); if (this.gear) for (const k in this.gear) c.equip(k, this.gear[k]); if (!this.real) { slim(c, /tunic|boots|_cloth/); mergeSkinned(c.root); if (this.gear) this.gear.helmet?.traverse(o => { if (o.isMesh) o.castShadow = o.material.userData?.kind === 'hair'; }); } else c.equip('main', 'gear/zf_mao.glb').then(o => { if (o) joinPole(o); c.root.traverse(o => { if (o.isMesh) o.castShadow = o.isSkinnedMesh && !/hair/.test(o.name + o.material.name); }); shadeBody(this.S.engine, c.root); c.root.userData.garbAll = true; joinCloth(this.S.engine, c.root); }); c.on('hit', () => this.land()); }
    const c = this.c; c.warp(3.6, 0, 3.2, 1.2); c.body.vel.set(0, 0, 0); c.clock.clear(); c.stopUpper(0); c.play('idle', { fade: 0 }); this.cd = 1; this.step = 0; this.target = null;
  }
  shout() { const c = this.c; if (c.base.loop) c.play('cheer', { part: 'upper', fade: .1, loop: false }); this.S.after(.7, () => c.stopUpper(.2)); }
  toss() { const c = this.c, h = this.S.hero.pos; c.face(h.x - c.pos.x, h.z - c.pos.z); c.play('throw', { fade: .08 }); }
  tick() { if (this.S.posing) return;
    const { foes, hero } = this.S, c = this.c, dt = c.clock.dt, b = c.body, K = T.ally, h = hero.pos; if (!dt) return; this.cd -= dt; if (!c.base.loop) { b.vel.x = b.vel.z = 0; return; }
    let t = foes.nearest(c.pos.x, c.pos.z, K.see); if (t && Math.hypot(t.c.pos.x - h.x, t.c.pos.z - h.z) > 11 && Math.hypot(c.pos.x - h.x, c.pos.z - h.z) > 6) t = null;
    let gx, gz; if (t) { gx = t.c.pos.x; gz = t.c.pos.z; } else { const back = hero.c.yaw + 2.6; gx = h.x + Math.sin(back) * 2.8; gz = h.z + Math.cos(back) * 2.8; }
    const dx = gx - c.pos.x, dz = gz - c.pos.z, d = Math.hypot(dx, dz) || .01, stop = t ? 1.7 : 1.1;
    if (t && d < K.reach && this.cd <= 0) { this.cd = K.cd; c.face(dx, dz); c.stopUpper(0); c.moveScale = 1; c.play('poleAtk' + (this.step++ % 2 + 1), { fade: .08 }); this.S.sfx.play('swingMid', { pos: c.pos, vol: .7, pitch: .9 }); this.S.fx.trail((r, q) => { c.boneWorld('weaponR', r, _a.set(0, 1, 0)); c.boneWorld('weaponR', q, _a.set(0, 1.95, 0)); }, { power: 1.3, dur: .26 }); return; }
    const far = d - stop, s = far > .2 ? Math.min(K.speed, far * 4) : 0; let x = dx / d, z = dz / d; if (Math.abs(c.pos.x + x * 1.2) < 3.2 && Math.abs(c.pos.z + z * 1.2) < 2.7) { const side = Math.sign(c.pos.z || 1); if (Math.abs(c.pos.x) < 3.2) { x = Math.sign(gx - c.pos.x || 1); z = side * .15; } else { x = Math.sign(c.pos.x) * .15; z = side; } } b.vel.x = x * s; b.vel.z = z * s; if (s) c.face(x, z, 9); else if (t) c.face(dx, dz, 9); c.locomote(b.vel.x, b.vel.z);
  }
  land() { const { physics, foes, fx, sfx } = this.S, c = this.c, f = c.fwd, l = physics.fan(c.pos.x, 0, c.pos.z, f.x, f.z, T.ally.reach + .4, 1.1); for (const h of l.slice(0, 3)) { const e = h.owner.data, d = { x: h.nx, z: h.nz }; if (e.gone || e.st === 'die') continue; fx.hit(_a.set(h.x, 1.2, h.z).clone(), _b.set(-h.nx, .2, -h.nz).clone(), 2, 'flesh', { dir: _b.clone().negate(), ink: false }); foes.damage(e, T.ally.dmg, d, { src: 'zhangfei', stop: .05, push: .7, power: 1.4 }); } if (l.length) sfx.play('bodyHit', { pos: c.pos, vol: .7 }); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
