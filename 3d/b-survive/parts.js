// 拼字：敵人掉下發光的木牌，撿一個拿在手上，走到能配的另一個上面就拼成字。
import { THREE } from '../core/engine.js';
import { T } from './tune.js';
import { pathLen, route } from './models.js';

// 拼成以後會怎樣：牌上寫短的，喊話附英文；最後一個是不看中文時牌上寫的。林是「多兩支」，不是三倍（十矢 10 支 → 12 支）
const GIVE = { 炎: ['+50%', 'orange', 'Fire arrows!', '+50%'], 林: ['+2箭', 'green', '2 extra arrows per shot!', '+2'], 休: ['+40', 'cyan', '+40 health!', '+40'] };
const P = T.parts, RECIPE = { 火火: '炎', 木木: '林', 人木: '休', 木人: '休' }, v3 = (x, y, z) => new THREE.Vector3(x, y, z);

export class Parts {
  constructor(S) { this.S = S; this.list = []; this.mat = {}; }
  load() {
    const { engine: E, zh } = this.S; this.geo = new THREE.BoxGeometry(.78, .86, .1); for (const [ch, bg, fg] of [['火', '#b8341c', '#ffe7a8'], ['木', '#4c7a34', '#f4f0c8'], ['人', '#355f96', '#fdf3d8']]) { const cv = zh.drawText(ch, { size: 180, w: 192, h: 212, bg, color: fg, weight: 900, pad: .06 }), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; this.mat[ch] = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color().setScalar(E.art.name === 'real' ? 1.35 : 1.05) }); }
    const ring = this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(.55, .72, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: .85, depthWrite: false, toneMapped: false }), 8); ring.count = 0; ring.frustumCulled = false; ring.userData.artSkip = true; E.stage.add(ring); this.heldM = this.mesh('火', .6); this.heldM.visible = false; this.dim = {}; for (const ch in this.mat) { const m = this.dim[ch] = this.mat[ch].clone(); m.color.multiplyScalar(.34); }          // 跟手上那塊配不起來的，暗下去
  }
  mesh(ch, s = 1) { const m = new THREE.Mesh(this.geo, this.mat[ch]); m.scale.setScalar(s); m.castShadow = false; m.userData.artSkip = true; this.S.engine.stage.add(m); return m; }
  reset() { this.hints = 0; this.goal = null; this.tagT = null; for (const p of this.list) p.m.removeFromParent(); this.list.length = 0; this.held = null; this.heldM.visible = false; this.fused = []; this.onWay = 0; this.left = null; this.S.hud.part(null); this.S.input.button('drop')?.set({ disabled: true, text: '' }); }
  pool() { return this.S.director.wave === 0 ? ['火', '木'] : ['火', '木', '人']; }
  // 沒指定字：手上有部件時多半掉配得起來的
  drop(x, z, ch = null, sure = false) {
    const { engine: E, physics, hero } = this.S, rng = E.rng; if (!ch) { const l = this.pool(), fit = this.held && l.filter(c => RECIPE[this.held + c]); ch = fit?.length && rng.next() < P.fit ? rng.pick(fit) : rng.pick(l); }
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
    const { hero, sfx, zh } = this.S, h = hero.pos; if (hero.dead) return; this.follow(dt);
    for (let i = this.list.length; i--;) { const p = this.list[i]; p.t += dt; p.life -= dt; if (p.no > 0) p.no -= dt; if (p.life <= 0) { p.m.removeFromParent(); this.list.splice(i, 1); continue; } const d = Math.hypot(p.x - h.x, p.z - h.z); p.fit = !!(this.held && RECIPE[this.held + p.ch]) || !this.held && this.list.some(q => q !== p && RECIPE[p.ch + q.ch]); p.near = d < P.near; const mate = this.held && RECIPE[this.held + p.ch]; if (mate && p.t >= .3 && (p.go || d < P.grab)) { p.go = true; const k = Math.min(1, P.pull * dt / (d || 1)); p.x += (h.x - p.x) * k; p.z += (h.z - p.z) * k; } else p.go = false; if (d > 1 || p.t < .3) continue;          // 配得起來的，走近就自己飛過來
      if (!this.held) { this.held = p.ch; p.m.removeFromParent(); this.list.splice(i, 1); this.show(); sfx.play('pickup', { vol: .8 }); zh.use(p.ch); window.__t.log('pickPart', { ch: p.ch }); }
      else if (RECIPE[this.held + p.ch]) { const a = this.held; p.m.removeFromParent(); this.list.splice(i, 1); this.held = null; this.show(); this.fuse(a, p.ch, RECIPE[a + p.ch]); } else if (p.no <= 0) { p.no = 1.2; this.S.fx.word(`${zh.show(this.held)}+${zh.show(this.held === '人' ? '木' : this.held)}`, v3(p.x, 1.9, p.z), { size: .5, color: 'white', minPx: 28, hold: .7 });          /* 踩到配不起來的：告訴你手上這個要配哪個 */ sfx.play('uiTap', { vol: .5 }); } }
  }
  fuse(a, b, out) {
    const { fx, sfx, hero, zh, hud } = this.S, c = hero.c; this.fused.push(out); sfx.play('fuse'); this.shock(); const R = zh.recipe(out); fx.fuse((R.shape || R.parts).map(q => zh.show(q)), zh.show(out), () => _f.set(c.pos.x, 0, c.pos.z), { size: 2, lay: R.lay }); zh.use(out); hud.fused(...R.parts, out, GIVE[out][2]);          /* 先撿哪個都行，演出一律照字的長相：休是左亻右木，炎是上下兩個火 */ window.__t.log('fuse', { out });
    this.S.after(.35, () => { fx.dustRing(v3(c.pos.x, 0, c.pos.z), 2.4); this.S.rig.shakePx(4, .15); if (this.S.flash('fuse')) this.S.engine.art.pulse?.(c.pos.x, c.pos.z, 6, 2, .3); const twice = hero.cards[24] ? 2 : 1; if (twice > 1) { fx.word('x2', v3(c.pos.x + 1.1, 2.5, c.pos.z), { size: .7, color: 'gold', minPx: 32, hold: .8 }); sfx.play('levelup', { vol: .5 }); } if (out === '炎') hero.buff.fire = P.buff * twice; if (out === '林') hero.buff.wood = P.buff * twice; if (out === '休') { hero.heal(P.rest); fx.heal(v3(c.pos.x, 0, c.pos.z), { ch: zh.show('休') }); hero.buff.rest = P.restSec * twice; hero.restT = 1; } });
  }
  // 拼成的那一下：身邊飛來的箭全部震飛，一秒內打不痛
  shock() {
    const { fx, sfx, hero, physics } = this.S, h = hero.pos, L = physics.shots; let n = 0; hero.shield(P.guard); fx.plane?.(0, h.x, .06, h.z, 0, 1, 0, .6, P.shock, .4, CYAN, CYAN);
    for (const s of [...L.live]) if (s.kind === 'earrow') { const dx = s.pos.x - h.x, dz = s.pos.z - h.z, d = Math.hypot(dx, dz) || 1; if (d > P.shock) continue; n++; this.S.foes.ping(s.pos, dx / d, dz / d); L.free(s); } const m = this.S.foes.startle(h, P.shock, P.scare); if (n) sfx.play('block', { vol: .6, pitch: 5 }); window.__t.log('shock', { n, aim: m });
  }
  // 手上這塊要去找哪一塊：最近的那個。牌上寫拼成什麼、會怎樣
  aim() {
    const h = this.S.hero.pos; let g = null, bd = 1e9; if (this.held && !this.S.hero.dead && !this.S.won) for (const p of this.list) if (RECIPE[this.held + p.ch]) { const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < bd) { bd = d; g = p; } } const out = g && RECIPE[this.held + g.ch];
    if (this.tagT && this.tagT.out !== out) { this.tagT.remove(); this.tagT = null; } if (out && !this.tagT) { const { zh, fx } = this.S, [t, color, , nz] = GIVE[out]; this.tagT = fx.tag(zh.nozh() ? nz : zh.show(out) + zh.show(t), () => _g.set(this.goal?.x ?? 0, 1.75, this.goal?.z ?? 0), { h: .42, color }); this.tagT.out = out; } this.goal = g;
  }
  // 正照著藍線走過去拼字嗎：有在推搖桿，而且到那塊牌的路連著 0.1 秒越來越短就算，推多慢都算（停半秒內還算）
  follow(dt) {
    if (!(dt > 0)) return; const g = this.goal, was = this.left, { hero } = this.S; this.onWay = Math.max(0, (this.onWay || 0) - dt); this.left = null; if (!g || !this.held || hero.moveYaw === null) return; const p = route(hero.pos, g, this.S.walls()); if (!p) return; const l = pathLen(p), on = was?.g === g && was.l - l > .1 * dt;          // 每秒不到 0.1 公尺是抖動
    this.left = { g, l, t: on ? was.t + dt : 0 }; if (this.left.t + 1e-9 >= .1) this.onWay = .5;
  }
  // 地上一條往那塊牌流過去的虛線。put(x, z, 朝向)
  guide(put, t) {
    const g = this.goal; if (!g) return; const L = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), path = route(this.S.hero.c.root.position, g, this.S.walls()); if (!path) return;          // 走不到就只亮牌子
    let off = .9 + (t * 4 % 1) * 1.1, n = 0; for (let i = 0; i + 1 < path.length; i++) { const a = path[i], b = path[i + 1], l = L(a, b), x = (b.x - a.x) / (l || 1), z = (b.z - a.z) / (l || 1), end = i + 2 === path.length ? l - .9 : l; for (; off < end && n < 18; off += 1.1, n++) put(a.x + x * off, a.z + z * off, Math.atan2(x, z)); off -= l; }
  }
  frame() {
    this.aim(); const t = this.S.engine.time.real.t, r = this.ring; let n = 0; for (const p of this.list) { const no = this.held && !RECIPE[this.held + p.ch], want = no ? this.dim[p.ch] : this.mat[p.ch]; if (p.m.material !== want) p.m.material = want; const m = p.m, pop = Math.min(1, p.t * 5), glow = p === this.goal || p.fit && p.near; m.visible = !(p.life < P.blink && Math.floor(t * 8) & 1); m.position.set(p.x + (p.no > .9 ? Math.sin(t * 60) * .06 : 0), .62 + Math.sin(t * 3 + p.x) * .07 + (1 - pop) * 1, p.z); m.rotation.set(-.55, Math.sin(t * 1.4 + p.z) * .35, 0); m.scale.setScalar(pop * (glow ? 1.22 + Math.sin(t * 9) * .08 : no ? .72 : 1)); if (n < 8) { _o.position.set(p.x, .05, p.z); _o.scale.setScalar(glow ? 1.25 + Math.sin(t * 9) * .12 : .8); _o.updateMatrix(); r.setMatrixAt(n++, _o.matrix); } } r.count = n; r.visible = n > 0; r.instanceMatrix.needsUpdate = true;
    if (this.held) { const q = this.S.hero.c.root.position; this.heldM.position.set(q.x, 2.55 + Math.sin(t * 3) * .05, q.z); this.heldM.rotation.set(-.6, 0, 0); this.heldM.scale.setScalar(.55); }
  }
}
const CYAN = [.45, 1.5, 2], _o = new THREE.Object3D(), _f = new THREE.Vector3(), _g = new THREE.Vector3();
