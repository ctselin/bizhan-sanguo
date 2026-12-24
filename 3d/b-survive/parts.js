// 拼字：敵人掉下發光的木牌，撿一個拿在手上，走到能配的另一個上面就拼成字。
import { THREE } from '../core/engine.js';
import { T } from './tune.js';

const P = T.parts, RECIPE = { 火火: '炎', 木木: '林', 人木: '休', 木人: '休' }, v3 = (x, y, z) => new THREE.Vector3(x, y, z);

export class Parts {
  constructor(S) { this.S = S; this.list = []; this.mat = {}; }
  load() {
    const { engine: E, zh } = this.S; this.geo = new THREE.BoxGeometry(.78, .86, .1); for (const [ch, bg, fg] of [['火', '#b8341c', '#ffe7a8'], ['木', '#4c7a34', '#f4f0c8'], ['人', '#355f96', '#fdf3d8']]) { const cv = zh.drawText(ch, { size: 180, w: 192, h: 212, bg, color: fg, weight: 900, pad: .06 }), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; this.mat[ch] = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color().setScalar(E.art.name === 'real' ? 1.35 : 1.05) }); }
    const ring = this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(.55, .72, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: .85, depthWrite: false, toneMapped: false }), 8); ring.count = 0; ring.frustumCulled = false; ring.userData.artSkip = true; E.stage.add(ring); this.heldM = this.mesh('火', .6); this.heldM.visible = false;
  }
  mesh(ch, s = 1) { const m = new THREE.Mesh(this.geo, this.mat[ch]); m.scale.setScalar(s); m.castShadow = false; m.userData.artSkip = true; this.S.engine.stage.add(m); return m; }
  reset() { for (const p of this.list) p.m.removeFromParent(); this.list.length = 0; this.held = null; this.heldM.visible = false; this.fused = []; this.S.hud.part(null); this.S.input.button('drop')?.set({ disabled: true, text: '' }); }
  pool() { return this.S.director.wave === 0 ? ['火', '木'] : ['火', '木', '人']; }
  // 沒指定字：手上有部件時一半機率掉配得起來的
  drop(x, z, ch = null, sure = false) {
    const { engine: E, physics, hero } = this.S, rng = E.rng; if (!ch) { const l = this.pool(), fit = this.held && l.filter(c => RECIPE[this.held + c]); ch = fit?.length && rng.next() < .5 ? rng.pick(fit) : rng.pick(l); }
    if (sure === 'near') { let a = rng.next() * 6.28, r = 2.6; for (let i = 0; i < 16; i++, a += 2.4) { r = 2 + rng.next() * 1.8; const X = hero.pos.x + Math.cos(a) * r, Z = hero.pos.z + Math.sin(a) * r; if (Math.abs(X) < 18 && Math.abs(Z) < 12.4 && physics.free(X, Z, .5)) { x = X; z = Z; break; } } }
    x = Math.max(-18.4, Math.min(18.4, x)); z = Math.max(-12.6, Math.min(12.6, z)); if (this.list.length >= P.max) { const i = this.list.findIndex(p => p.life < 1e8); if (i < 0) return; this.list[i].m.removeFromParent(); this.list.splice(i, 1); }
    this.list.push({ ch, x, z, m: this.mesh(ch), life: sure === 'near' ? 1e9 : P.life, t: 0, no: 0 }); this.S.sfx.play('uiCard', { vol: .4, pitch: 5 }); window.__t.log('part', { ch, x: +x.toFixed(1), z: +z.toFixed(1) });
  }
  vacuum() { this.S.cards.vacuum(); }
  // 手上有部件、地上有能配的，超過 4 秒沒去撿 → [手上的, 地上的, 拼成什麼]
  hinted(dt) { const q = this.held && this.list.find(p => RECIPE[this.held + p.ch]); if (!q) { this.wait = 0; return null; } if ((this.wait = (this.wait || 0) + dt) < P.hint) return null; this.wait = 0; return [this.held, q.ch, RECIPE[this.held + q.ch]]; }
  discard() { if (!this.held) return; this.held = null; this.show(); this.S.sfx.play('uiTap'); }
  show() { const h = this.held; this.S.hud.part(h); this.heldM.visible = !!h; if (h) this.heldM.material = this.mat[h]; }
  tick(dt) {
    const { hero, sfx, zh } = this.S, h = hero.pos; if (hero.dead) return;
    for (let i = this.list.length; i--;) { const p = this.list[i]; p.t += dt; p.life -= dt; if (p.no > 0) p.no -= dt; if (p.life <= 0) { p.m.removeFromParent(); this.list.splice(i, 1); continue; } const d = Math.hypot(p.x - h.x, p.z - h.z); p.fit = !!(this.held && RECIPE[this.held + p.ch]) || !this.held && this.list.some(q => q !== p && RECIPE[p.ch + q.ch]); p.near = d < P.near; if (d > 1 || p.t < .3) continue;
      if (!this.held) { this.held = p.ch; p.m.removeFromParent(); this.list.splice(i, 1); this.show(); sfx.play('pickup', { vol: .8 }); zh.use(p.ch); window.__t.log('pickPart', { ch: p.ch }); }
      else if (RECIPE[this.held + p.ch]) { const a = this.held; p.m.removeFromParent(); this.list.splice(i, 1); this.held = null; this.show(); this.fuse(a, p.ch, RECIPE[a + p.ch]); } else if (p.no <= 0) { p.no = 1.2; this.S.fx.word('?', v3(p.x, 1.6, p.z), { size: .5, color: 'white', minPx: 28 }); sfx.play('uiTap', { vol: .5 }); } }
  }
  fuse(a, b, out) {
    const { fx, sfx, hero, zh, hud, cards } = this.S, c = hero.c; this.fused.push(out); sfx.play('fuse'); const R = zh.recipe(out); fx.fuse((R.shape || R.parts).map(q => zh.show(q)), zh.show(out), () => _f.set(c.pos.x, 0, c.pos.z), { size: 2, lay: R.lay }); zh.use(out); hud.fused(...R.parts, out);          /* 先撿哪個都行，演出一律照字的長相：休是左亻右木，炎是上下兩個火 */ window.__t.log('fuse', { out });
    this.S.after(.35, () => { fx.dustRing(v3(c.pos.x, 0, c.pos.z), 2.4); this.S.rig.shakePx(4, .15); if (this.S.flash('fuse')) this.S.engine.art.pulse?.(c.pos.x, c.pos.z, 6, 2, .3); const twice = hero.cards[24] ? 2 : 1; if (out === '炎') hero.buff.fire = P.buff * twice; if (out === '林') hero.buff.wood = P.buff * twice; if (out === '休') { hero.heal(P.rest); fx.heal(v3(c.pos.x, 0, c.pos.z), { ch: zh.show('休') }); hero.buff.rest = P.restSec * twice; hero.restT = 1; } });
  }
  frame() {
    const t = this.S.engine.time.real.t, r = this.ring; let n = 0; for (const p of this.list) { const m = p.m, pop = Math.min(1, p.t * 5), glow = p.fit && p.near; m.visible = !(p.life < P.blink && Math.floor(t * 8) & 1); m.position.set(p.x + (p.no > .9 ? Math.sin(t * 60) * .06 : 0), .62 + Math.sin(t * 3 + p.x) * .07 + (1 - pop) * 1, p.z); m.rotation.set(-.55, Math.sin(t * 1.4 + p.z) * .35, 0); m.scale.setScalar(pop * (glow ? 1.12 + Math.sin(t * 9) * .06 : 1)); if (n < 8) { _o.position.set(p.x, .05, p.z); _o.scale.setScalar(glow ? 1.25 + Math.sin(t * 9) * .12 : .8); _o.updateMatrix(); r.setMatrixAt(n++, _o.matrix); } } r.count = n; r.visible = n > 0; r.instanceMatrix.needsUpdate = true;
    if (this.held) { const q = this.S.hero.c.root.position; this.heldM.position.set(q.x, 2.55 + Math.sin(t * 3) * .05, q.z); this.heldM.rotation.set(-.6, 0, 0); this.heldM.scale.setScalar(.55); }
  }
}
const _o = new THREE.Object3D(), _f = new THREE.Vector3();
