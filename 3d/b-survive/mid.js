// 中場：關羽推補給車從北門進來，停在糧倉北邊。走到車旁的圈裡站 0.6 秒就拿到。
import { THREE } from '../core/engine.js';
import { T } from './tune.js';

const M = T.mid, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FROM = -20, SPEED = 3.6;

export class Mid {
  constructor(S) { this.S = S; }
  async load() {
    const { chars, engine: E, camp } = this.S; await chars.define('guanyu', { url: 'guanyu.glb', scale: 1.13, outline: false, dummy: { detail: 2, color: 0x2f6a3c } }); this.cart = new THREE.Group(); this.cart.add(camp.W.mesh('liangche')); this.cart.visible = false; E.stage.add(this.cart);
    // 車上飄著的火箭弓、地上的圈和填滿的進度
    this.prize = new THREE.Group(); const g = await chars._gear('gear/off_firebow.glb'); if (g) { E.art.applyCharacter?.(g, { outline: false }); g.traverse(o => { o.castShadow = false; }); const q = g.clone(); q.visible = true; q.scale.setScalar(3); q.rotation.set(-.95, 0, .7, 'XYZ'); q.traverse(o => { if (o.isMesh && !o.userData.artOutline) { o.material = o.material.clone(); o.material.emissive?.set('#8a4a10'); } }); this.prize.add(q); } this.prize.visible = false; E.stage.add(this.prize);
    const flat = (a, b, c, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.position.set(M.spot[0], .06, M.spot[1]); m.visible = false; m.renderOrder = 3; m.userData.artSkip = true; E.stage.add(m); return m; }; this.rim = flat(M.r - .16, M.r, 0xffd45e, .95); this.fill = flat(.05, M.r - .24, 0xffb52e, .6);
  }
  reset() {
    const { chars, physics, foes } = this.S; if (!this.c) { this.c = chars.spawn('guanyu', { x: 0, z: FROM, yaw: 0 }); this.c.equip('back', 'gear/gd_dao.glb').then(o => { if (o) { o.rotation.z = .6; o.position.set(0, -.2, -.16); } }); } if (this.box) { physics.remove(this.box); this.box = null; foes.flow?.terrain(M.cart[0], M.cart[1], 3, 4, 1); }
    this.on = false; this.taken = null; this.k = 0; this.t = 0; this.see(false); this.cart.visible = this.prize.visible = this.rim.visible = this.fill.visible = false;
  }
  see(v) { this.c.hidden = !v; this.c.root.visible = v; }
  start() { const c = this.c; this.on = true; this.t = 0; this.k = 0; this.taken = false; this.parked = false; this.leaving = 0; this.z = FROM; c.warp(0, 0, FROM - 2.3, 0); c.clock.clear(); c.play('carry', { fade: 0 }); this.cart.position.set(M.cart[0], 0, this.z); this.see(true); this.cart.visible = true; this.S.camp.alert('north', false); window.__t.log('mid', { ev: 'come' }); }
  // 第三波清完，車推走
  leave() { if (!this.on) return; const { physics, foes, fx } = this.S; fx.poof(v3(M.cart[0], 0, M.cart[1]), { r: 1.8 }); if (this.box) { physics.remove(this.box); this.box = null; foes.flow.terrain(M.cart[0], M.cart[1], 3, 4, 1); } this.on = false; this.cart.visible = this.prize.visible = this.rim.visible = this.fill.visible = false; this.see(false); }
  tick(dt) {
    if (!this.on || !dt) return; const S = this.S, c = this.c, h = S.hero.pos; this.t += dt;
    if (!this.parked) {
      this.z = Math.min(M.cart[1], this.z + SPEED * dt); this.cart.position.z = this.z; this.cart.rotation.x = Math.sin(this.t * 11) * .012; c.warp(M.cart[0], 0, this.z - 2.4, 0); if (this.t * 4 % 1 < dt * 4) S.fx.step(v3(0, 0, this.z - 1), { power: 1.4 });
      if (this.z >= M.cart[1]) { this.parked = true; const [x, z] = M.cart; this.box = S.physics.box({ x, z, w: 2.2, d: 3.4, h: 1.5, walk: false, owner: { kind: 'cart', alive: true } }); S.foes.flow.terrain(x, z, 3, 4, Infinity); c.play('cheer', { fade: .15 }); S.fx.dustRing(v3(x, 0, z), 1.6); S.sfx.play('land', { pos: { x, y: 0, z } }); S.director.say(S.zh.dialog('{name}，拿弓！', { en: '{name}, take the bow!', ink: false }), 3, { sec: 2 }); S.sfx.play('shout', { vol: .9 }); S.ally.shout(); this.prize.visible = this.rim.visible = true; window.__t.log('mid', { ev: 'park' }); }
      if (Math.abs(h.x) < 1.5 && Math.abs(h.z - this.z) < 2.2) h.x = Math.sign(h.x || 1) * 1.6; return;
    }
    if (c.root.visible) { const T1 = this.t; if (T1 > 6.2 && !this.leaving) { this.leaving = 1; c.play('run', { fade: .15 }); } if (this.leaving) { c.warp(1.9, 0, c.pos.z - 5 * dt, Math.PI); if (c.pos.z < -21) this.see(false); } else { c.warp(this.t > 3.8 ? Math.min(1.9, c.pos.x + dt * 2) : c.pos.x, 0, c.pos.z, 0); } }
    if (this.taken) return; const d = Math.hypot(h.x - M.spot[0], h.z - M.spot[1]); this.k = d < M.r && !S.hero.dead ? this.k + dt : Math.max(0, this.k - dt * 2); if (this.k >= M.stand) this.take();
  }
  take() {
    const { hero, fx, sfx, cards, zh, input, engine: E } = this.S; this.taken = true; this.prize.visible = this.rim.visible = this.fill.visible = false; hero.getBow(); hero.heal(M.bun); this.S.hud.hurt(); sfx.play('newMove'); sfx.play('equip'); fx.dustRing(v3(hero.pos.x, 0, hero.pos.z), 1.8); if (this.S.flash('bow')) E.art.pulse?.(hero.pos.x, hero.pos.z, 5, 1.8, .3); zh.use('火箭弓'); cards.cry(zh.show('火箭弓'), v3(hero.pos.x, 1.2, hero.pos.z)); window.__t.log('mid', { ev: 'take' });
    const b = input.button('swap'); b.set({ glow: true }); this.S.after(4, () => b.set({ glow: false }), E.time.real);
  }
  frame() { if (!this.on) return; const t = this.S.engine.time.real.t; if (this.prize.visible) { this.prize.position.set(M.cart[0], 2.7 + Math.sin(t * 2.4) * .12, M.cart[1] + .6); this.prize.rotation.y = Math.sin(t * 1.8) * .35; if (t - (this.sp || 0) > .09) { this.sp = t; const { fx } = this.S, a = t * 7; fx.p?.(fx.K.mote, M.cart[0] + Math.cos(a) * .9, 2.6, M.cart[1] + .6 + Math.sin(a) * .9, 0, 1.6, 0, 1.7, .8); } this.rim.scale.setScalar(1 + Math.sin(t * 5) * .03); } const k = Math.min(1, this.k / M.stand); this.fill.visible = k > .02 && !this.taken; if (this.fill.visible) this.fill.scale.setScalar(k); }
}
