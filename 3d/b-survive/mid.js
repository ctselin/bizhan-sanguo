// 中場：關羽推補給車從北門進來，停在糧倉北邊。走到車旁的圈裡站 0.6 秒就拿到。第一次是火箭弓，第二次是力士護臂加兩罐火油。
import { THREE } from '../core/engine.js';
import { T } from './tune.js';
import { shadeBody } from './models.js';

const M = T.mid, N = T.mid2, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FROM = -20, log = (e, o) => window.__t.log(e, o);

export class Mid {
  constructor(S) { this.S = S; }
  async load() {
    const { chars, engine: E, camp } = this.S; await chars.define('guanyu', { url: 'guanyu.glb', scale: T.hero.scale * 1.08, outline: false, dummy: { detail: 2, color: 0x2f6a3c } }); this.cart = new THREE.Group(); this.cart.add(camp.W.mesh('liangche')); this.cart.visible = false; E.stage.add(this.cart);
    // 車上飄著的獎品：放大、自己發光
    const show = async (f, s, rot, glow) => { const G = new THREE.Group(), g = await chars._gear(`gear/${f}.glb`); if (g) { E.art.applyCharacter?.(g, { outline: false }); g.traverse(o => { o.castShadow = false; }); const q = g.clone(); q.visible = true; q.scale.setScalar(s); q.rotation.set(...rot); q.traverse(o => { if (o.isMesh && !o.userData.artOutline) { o.material = o.material.clone(); o.material.emissive?.set(glow); } }); const c = new THREE.Box3().setFromObject(q).getCenter(v3()); q.position.sub(c); G.add(q); } G.visible = false; E.stage.add(G); return G; };
    this.prizes = { 1: await show('off_firebow', 3, [-.95, 0, .7], '#8a4a10'), 2: await show('bracer_lishi', 3.6, [-.35, .5, .1], '#7a5210') };
    // 地上的圈和填滿的進度
    const flat = (a, b, c, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.position.set(M.spot[0], .06, M.spot[1]); m.visible = false; m.renderOrder = 3; m.userData.artSkip = true; E.stage.add(m); return m; }; this.rim = flat(M.r - .16, M.r, 0xffd45e, .95); this.fill = flat(.05, M.r - .24, 0xffb52e, .6);
  }
  get prize() { return this.prizes[this.no || 1]; }
  bare() { for (const k in this.prizes) this.prizes[k].visible = false; this.rim.visible = this.fill.visible = false; }
  unbox() { const { physics, foes } = this.S; if (this.box) { physics.remove(this.box); this.box = null; foes.flow?.terrain(M.cart[0], M.cart[1], 3, 4, 1); } }
  reset() {
    const { chars } = this.S; if (!this.c) { this.c = chars.spawn('guanyu', { x: 0, z: FROM, yaw: 0 }); this.c.equip('back', 'gear/gd_dao.glb').then(o => { if (o) { o.rotation.z = .6; o.position.set(0, -.2, -.16); } const R = this.c.root; R.userData.shadeAll = true; shadeBody(this.S.engine, R); R.traverse(m => { if (m.userData.artOutline && m.name !== 'shade') m.castShadow = false; }); }); }
    this.unbox(); this.on = false; this.taken = null; this.k = 0; this.t = 0; this.no = 1; this.guest = 0; this.see(false); this.bare(); this.cart.visible = false;
  }
  see(v) { this.c.hidden = !v; this.c.root.visible = v; }
  start(no = 1) { const c = this.c; this.unbox(); this.bare(); this.no = no; this.on = true; this.t = 0; this.k = 0; this.taken = false; this.parked = false; this.leaving = 0; this.z = FROM; c.warp(0, 0, FROM - 2.3, 0); c.clock.clear(); c.play('carry', { fade: 0 }); this.cart.position.set(M.cart[0], 0, this.z); this.see(true); this.cart.visible = true; this.S.camp.alert('north', false); log('mid', { ev: 'come', no }); }
  // 第三波清完，車推走
  leave() { if (!this.on) return; this.S.fx.poof(v3(M.cart[0], 0, M.cart[1]), { r: 1.8 }); this.unbox(); this.on = false; this.cart.visible = false; this.bare(); this.see(false); }
  tick(dt) {
    if (this.guest && dt) return this.visit(dt); if (!this.on || !dt) return; const S = this.S, c = this.c, h = S.hero.pos, two = this.no === 2; this.t += dt;
    if (!this.parked) {
      this.z = Math.min(M.cart[1], this.z + (two ? N.speed : 3.6) * dt); this.cart.position.z = this.z; this.cart.rotation.x = Math.sin(this.t * 11) * .012; c.warp(M.cart[0], 0, this.z - 2.4, 0); if (this.t * 4 % 1 < dt * 4) S.fx.step(v3(0, 0, this.z - 1), { power: 1.4 });
      if (this.z >= M.cart[1]) { this.parked = true; this.pt = this.t; const [x, z] = M.cart; this.box = S.physics.box({ x, z, w: 2.2, d: 3.4, h: 1.5, walk: false, owner: { kind: 'cart', alive: true } }); S.foes.flow.terrain(x, z, 3, 4, Infinity); c.play('cheer', { fade: .15 }); S.fx.dustRing(v3(x, 0, z), 1.6); S.sfx.play('land', { pos: { x, y: 0, z } }); S.director.say(two ? S.director.call.say({ type: 'wear' }) : S.director.call.say({ type: 'takeBow' }), 3, { sec: 2, who: 'guan' }); S.sfx.play('shout', { vol: .9 }); this.prize.visible = this.rim.visible = true; log('mid', { ev: 'park', no: this.no }); }
      if (Math.abs(h.x) < 1.5 && Math.abs(h.z - this.z) < 2.2) h.x = Math.sign(h.x || 1) * 1.6; return;
    }
    if (c.root.visible) { const q = this.t - this.pt; if (q > 3.1 && !this.leaving) { this.leaving = 1; c.play('run', { fade: .15 }); } if (this.leaving) { c.warp(1.9, 0, c.pos.z - 5 * dt, Math.PI); if (c.pos.z < -21) this.see(false); } else c.warp(q > .7 ? Math.min(1.9, c.pos.x + dt * 2) : c.pos.x, 0, c.pos.z, 0); }
    if (this.taken) return; const d = Math.hypot(h.x - M.spot[0], h.z - M.spot[1]); this.k = d < M.r && !S.hero.dead ? this.k + dt : Math.max(0, this.k - dt * 2); if (this.k >= M.stand) this.take();
  }
  take() {
    const { hero, fx, sfx, director, zh, input, engine: E, hud } = this.S, two = this.no === 2, p = hero.pos; this.taken = true; this.bare(); hero.heal(two ? N.heal : M.bun); hud.hurt(); sfx.play('newMove'); sfx.play('equip'); fx.dustRing(v3(p.x, 0, p.z), 1.8); if (this.S.flash('prize')) E.art.pulse?.(p.x, p.z, 5, 1.8, .3); log('mid', { ev: 'take', no: this.no });
    if (two) { hero.wear('bracer', 'bracer_lishi'); hero.bracer = true; hero.addJar(N.jars); zh.use('力士護臂'); } else { hero.getBow(); zh.use('火箭弓'); }
    director.lane(two ? '力士護臂：踢得更痛、更遠！' : '火箭弓：拉滿再放，射穿一排！', two ? "Strongman's Bracers: kicks hit harder and farther!" : 'Fire bow: draw it full to shoot through a whole line!', 2.2);
    const b = input.button(two ? 'kick' : 'swap'); b.set({ glow: true }); this.S.after(4, () => b.set({ glow: false }), E.time.real);
  }
  // 打贏以後，關羽從北門跑進來
  welcome() { const c = this.c; this.guest = 1; c.warp(1.9, 0, -19, 0); c.clock.clear(); c.stopUpper(0); c.play('run', { fade: 0 }); this.see(true); }
  visit(dt) { const c = this.c, h = this.S.hero.pos, tx = h.x - 2.2, tz = h.z - 1.4, X = Math.abs(c.pos.x) < 4.2 && c.pos.z < 3 && tz > c.pos.z ? 4.4 * Math.sign(tx || 1) : tx, dx = X - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz) || 1; if (d > .5 && this.guest === 1) { const s = Math.min(6.4 * dt, d); let a = dx / d, b = dz / d; c.warp(c.pos.x + a * s, 0, c.pos.z + b * s, Math.atan2(a, b)); } else if (this.guest === 1) { this.guest = 2; c.play('cheer', { fade: .2 }); } if (this.guest === 2) c.faceTo?.(h, 6); }
  frame() { if (!this.on) return; const t = this.S.engine.time.real.t, P = this.prize; if (P.visible) { P.position.set(M.cart[0], 2.7 + Math.sin(t * 2.4) * .12, M.cart[1] + .6); P.rotation.y = Math.sin(t * 1.8) * .35; if (t - (this.sp || 0) > .09) { this.sp = t; const { fx } = this.S, a = t * 7; fx.p?.(fx.K.mote, M.cart[0] + Math.cos(a) * .9, 2.6, M.cart[1] + .6 + Math.sin(a) * .9, 0, 1.6, 0, 1.7, .8); } this.rim.scale.setScalar(1 + Math.sin(t * 5) * .03); } const k = Math.min(1, this.k / M.stand); this.fill.visible = k > .02 && !this.taken; if (this.fill.visible) this.fill.scale.setScalar(k); }
}
