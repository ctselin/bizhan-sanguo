// 糧寨場地：木牆、四門、大燈籠、糧倉、火盆、油罈、糧袋、木箱。零件來自 world/。
import { THREE, Instances, mergeStatic, clamp } from '../core/engine.js';
import { loadWorld } from '../world/world.js';
import { T } from './tune.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Cull, Bits, joinFire, mergeRigid, shadeStatic } from './models.js';

const D = Math.PI / 180, G4 = ['east', 'west', 'south', 'north'], v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const IDS = ['muqiang', 'qiangzhu', 'men', 'denglong', 'liangcang', 'huopen', 'youtong', 'liangdai', 'muxiang', 'zhangpeng', 'wanglou', 'daqi', 'caodui', 'yuanshu', 'yuanshu2', 'cao', 'lu', 'taoguan', 'juma', 'liangche'];

export class Camp {
  constructor(S) { this.S = S; this.gates = {}; this.oils = []; this.sacks = []; this.boxes = []; this.pools = []; this.bits = []; this.culls = []; this.far = []; this.hp = T.camp.granary.hp; }
  async load() {
    const { engine: E, zh } = this.S, W = this.W = await loadWorld(IDS, { art: E.art }), st = E.stage, art = E.art, hw = T.camp.w / 2, hd = T.camp.d / 2;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 96, 22, 20).rotateX(-Math.PI / 2), E.mat('ground', { world: true })); ground.receiveShadow = true; st.add(ground);
    const fixed = new THREE.Group(), outer = new THREE.Group(), put = (id, x, z, ry = 0, s = 1, w = 'all', sy = s, to = fixed) => { const m = W.mesh(id, w); m.position.set(x, 0, z); m.rotation.y = ry; m.scale.set(s, sy, s); to.add(m); return m; };
    // 木牆：橫木在裡面。南牆壓低一半，鏡頭從南邊看才不會擋住人
    const seg = []; for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) { const x = s * (2.8 + 4.3 * (i + .5)); seg.push([x, -hd, Math.PI, 1.075, 1], [x, hd, 0, 1.075, .52]); } for (let i = 0; i < 3; i++) { const z = s * (2.8 + 3.734 * (i + .5)); seg.push([hw, z, Math.PI / 2, .934, 1], [-hw, z, -Math.PI / 2, .934, 1]); } }
    for (const { geometry, material } of W.geos('muqiang')) { const m = new Instances(geometry, material, seg.length); for (const [x, z, ry, sx, sy] of seg) m.add(x, 0, z, ry, v3(sx, sy, 1)); m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; st.add(m); this.culls.push(new Cull(m, 3.4)); }
    const still = new Instances(new THREE.BoxGeometry(4, 3, .3).translate(0, 1.5, 0), new THREE.MeshBasicMaterial(), seg.length); for (const [x, z, ry, sx, sy] of seg) still.add(x, 0, z, ry, v3(sx, sy, 1)); still.castShadow = true;          // 牆的影子用簡單方塊投，省九千個三角形（方塊不進場景，下面跟別的影子合成一塊）
    for (const [x, z] of [[hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd]]) put('qiangzhu', x, z, 0, 1.2, 'all', z > 0 ? .75 : 1.2);
    // 門：門板打開
    for (const k of G4) {
      const g = T.gates[k], m = W.mesh('men', 'all'); m.position.set(g.x, 0, g.z); m.rotation.y = g.nx ? Math.PI / 2 : 0; if (k === 'south') m.scale.y = .8;
      m.traverse(q => { if (q.name === 'men_door_l') q.rotation.y = (g.nx + g.nz > 0 ? 1 : -1) * -1.75; if (q.name === 'men_door_r') q.rotation.y = (g.nx + g.nz > 0 ? 1 : -1) * 1.75; });
      if (k === 'south') { this.south = m; for (const c of [...m.children]) mergeRigid(c); this.fade(m); st.add(m); } else fixed.add(m);
      for (const s of [-1, 1]) { const px = g.x + (g.nz ? s * 2.45 : 0), pz = g.z + (g.nx ? s * 2.45 : 0); this.S.physics.box({ x: px, z: pz, w: g.nx ? 1.6 : .8, d: g.nx ? .8 : 1.6, h: 4 }); }
      // 燈籠掛在門裡面，字永遠看得到
      const L = new THREE.Group().add(W.mesh('denglong', 'denglong_text')), tex = this.signTex(g.ch, '#ffe9b8', '#3a1408'), hot = this.signTex(g.ch, '#ff3a1c', '#fff4dc'); L.position.set(g.x - g.nx * 1.1, k === 'south' ? 2.6 : 3.3, g.z - g.nz * 1.1); L.scale.setScalar(k === 'south' ? .7 : .95); W.setText(L, tex, { emissive: '#ffcf90', emissiveIntensity: .8, unique: true }); const face = []; L.traverse(q => { if (q.isMesh && q.userData.text) face.push(q.material); if (q.isMesh) { q.castShadow = false; this.far.push([q, L]); } }); art.lamp?.(L, { size: 1.1, radius: 7.5 }); st.add(L);
      this.gates[k] = { ...g, id: k, size0: L.scale.x, lamp: L, face, tex, hot, on: false, t: 0, pos: v3(g.x, 0, g.z) };
      // 門外的土路
      const r = W.mesh('lu'); r.position.set(g.x + g.nx * 4, .01, g.z + g.nz * 4); r.rotation.y = g.nx ? Math.PI / 2 : 0; outer.add(r);
    }
    const P = this.S.physics, wall = (x, z, w, d) => P.box({ x, z, w, d, h: 4, walk: false }); for (const s of [-1, 1]) { wall(s * 11.4, -hd, 17.2, .9); wall(s * 11.4, hd, 17.2, .9); wall(hw, s * 8.4, .9, 11.2); wall(-hw, s * 8.4, .9, 11.2); }
    // 糧倉
    const gr = this.granary = W.mesh('liangcang'); W.setText(gr, this.signTex('糧', '#e9d3a0', '#2a1208')); for (const c of [...gr.children]) if (!/text/.test(c.name)) mergeRigid(c); this.fade(gr); st.add(gr); P.box({ x: 0, z: 0, w: T.camp.granary.w, d: T.camp.granary.d, h: 4, walk: false, owner: { kind: 'granary' } });
    // 火盆
    const flames = []; for (const [x, z] of T.fireAt) { put('huopen', x, z, x * 3); const f = art.fire?.(.8, { radius: 6.2 }); if (f) { f.position.set(x, 1.28, z); st.add(f); flames.push(f); } P.cyl({ x, z, r: .3, h: 1.3, see: false }); }
    this.flames = joinFire(flames.map(f => f.children[0])); if (this.flames) st.add(this.flames.m); else for (const f of flames) f.traverse(q => { if (q.isMesh || q.isSprite || q.isPoints) this.far.push([q, f]); });
    // 不擋路的佈置：靠牆放，讓它像有人住
    for (const [x, z, r] of [[-15.6, -10.9, 40], [15.4, 11, -140]]) { put('zhangpeng', x, z, r * D, .95); P.cyl({ x, z, r: 1.75, h: 2.4 }); }
    for (const [x, z, r, s] of [[9.6, 12.2, 20, 1], [-9.8, -12.3, 80, 1.05], [18, -11.8, 10, .9]]) { put('caodui', x, z, r * D, s); P.cyl({ x, z, r: 1, h: 1.6 }); }
    for (const [x, z, s] of [[13, -12.7, 1.1], [13.7, -12.3, .9], [-18.4, 9.6, 1.1], [-18.2, 10.4, .85], [1.9, -2.9, 1], [2.5, -2.7, .8]]) put('taoguan', x, z, x, s);
    { const face = [], a = put('daqi', 8, -12.6), b = put('daqi', -7.6, -12.7); W.setText(a, this.signTex('劉', '#8f2018', '#f6e6c0', 1.15)); a.traverse(q => { if (q.isMesh && q.userData.text) face.push(q.material); }); b.traverse(q => { if (q.isMesh && q.userData.text) q.material = face.shift(); }); }          // 兩面旗同一張布
    // 牆外：瞭望塔、樹，讓黑暗裡有東西
    for (const [x, z] of [[-22.8, -16.8], [23, -16.8]]) put('wanglou', x, z, 0, .95, 'all', .95, outer);
    // 樹用遠景樹：整圈 2 個 draw call、不投影
    const tr = [[27, -7.6, 1], [28.5, 6.4, 1.1], [-27.6, 7, 1], [-28, -6, 1.1], [6.8, -20.6, 1.1], [-7.6, -20.4, 1], [15, -19.6, .9], [-14.6, -20, 1], [7.4, 21.4, .7], [-8, 21, .7], [25.5, -12, 1.1], [30, 0, 1.2], [26, 12.5, 1], [-25.6, -12.6, 1.1], [-30.5, .6, 1.2], [-26, 12.8, 1], [11, -23, 1.2], [-11.5, -23.4, 1.1], [2.6, -24, 1], [-3, -24.4, 1.1], [20, -21, 1], [-20.4, -21.6, 1.1], [16, 21.6, .8], [-16.6, 21.8, .8]]; st.add(W.treeline(tr));
    for (const [x, z, r] of [[24.6, -4.6, 70], [24.8, 4.8, 110], [-24.6, -4.6, 110], [-24.6, 4.8, 70], [-5, -18, 10], [5, -18, -10]]) { put('juma', x, z, r * D, .9, 'all', .9, outer); P.box({ x, z, w: 2.2, d: .8, yaw: r * D, h: 1.1 }); }
    mergeStatic(fixed); const cast = fixed.children.filter(o => o.isMesh && o.material.userData?.kind !== 'metal'); this.south.traverse(o => { if (o.isMesh && o.visible && !/^men_door/.test(o.parent.name)) cast.push(o); }); st.add(shadeStatic(E, [still, ...cast]));             // 不會動的影子一次投完；牆外的東西不投影
    { const all = new THREE.Group(); all.add(fixed, outer); st.add(mergeStatic(all, { shadow: false })); }             // 牆裡牆外同一種材質一起畫
    st.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && (o.material.userData?.kind === 'metal' || o.userData.text)) o.castShadow = false; });          // 鐵件太小，影子看不出來
    // 草：四周多、走道少
    const gs = W.geos('cao'), rnd = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })(); for (const { geometry, material } of gs) { const m = new Instances(geometry, material, 170); for (let i = 0; i < 170; i++) { let x, z; do { x = (rnd() * 2 - 1) * 29; z = (rnd() * 2 - 1) * 22; } while (Math.abs(x) < 19.4 && Math.abs(z) < 13.2 && (Math.abs(x) < 15.5 && Math.abs(z) < 9.5 || Math.abs(z) < 3 || Math.abs(x) < 3) || Math.abs(z) < 2.6 || Math.abs(x) < 2.6); const k = .7 + rnd() * .8; m.add(x, 0, z, rnd() * 6.3, v3(k, k * (.7 + rnd() * .6), k)); } m.castShadow = false; m.frustumCulled = false; st.add(m); this.culls.push(new Cull(m, 1)); }
    // 可以打壞的東西：每種一個 InstancedMesh
    this.broken = {}; for (const id of ['youtong', 'muxiang', 'liangdai']) { const l = W.shards(id); if (l.length) st.add((this.broken[id] = new Bits(l)).mesh); }
    this.lampI = this.inst('denglong', 4); for (const m of this.lampI) m.castShadow = false; this.drawLamps(); this.oilI = this.inst('youtong', 8); this.sackI = this.inst('liangdai', 8); this.boxI = this.inst('muxiang', 14); this.sackC = this.sackI.map(m => new Cull(m, 3)); this.culls.push(...this.sackC);
    this.glow = Array.from({ length: 6 }, () => { const L = new THREE.Object3D(); L.position.y = .5; L.visible = false; art.lamp?.(L, { size: 1.1, radius: 4.4 }); st.add(L); return L; }); this.hurtLamp = new THREE.Object3D(); this.hurtLamp.position.set(0, 3, 0); this.hurtLamp.visible = false; art.lamp?.(this.hurtLamp, { size: 1, radius: 9 }); st.add(this.hurtLamp); this.eaves(gr); this.roof = gr.getObjectByName('liangcang_roof'); this.roofY = this.roof?.position.y || 0;
    this.oilText = W.geos('youtong', 'youtong_text').map(({ geometry, pivot }) => { const m = new Instances(geometry, E.mat('cloth', { map: this.signTex('油', '#c8321e', '#fff2d2') }), 8); m.castShadow = false; m.frustumCulled = false; m.pv = pivot; st.add(m); return m; });
  }
  // 屋頂淡掉時留下來的簷線和屋脊：一次繪製
  eaves(gr) {
    const P = [], x = 2.79, z = 2.23, y = 2.9, line = (a, b, w = .07) => { const d = v3(...b).sub(v3(...a)), g = new THREE.BoxGeometry(w, w, d.length()); g.applyMatrix4(new THREE.Matrix4().compose(v3(...a).add(v3(...b)).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), d.normalize()), v3(1, 1, 1))); P.push(g); };
    line([-x, y, -z], [x, y, -z]); line([-x, y, z], [x, y, z]); line([-x, y, -z], [-x, y, z]); line([x, y, -z], [x, y, z]); const m = new THREE.Mesh(mergeGeometries(P), new THREE.MeshBasicMaterial({ color: this.S.engine.art.name === 'real' ? 0xc89a5a : 0xe0b878, toneMapped: false, transparent: true, opacity: .8, depthWrite: false })); m.userData.artSkip = true; m.visible = false; m.renderOrder = 2; gr.add(m); gr.userData.eave = m;
  }
  // 同一件東西的木、布、石都是頂點上色，合成一塊（材質用最大那塊的），一種只畫一次
  one(id) {
    const L = this.W.geos(id), n = g => (g.index || g.attributes.position).count; if (L.length < 2 || L.some(q => q.material.map || !q.material.vertexColors || !q.geometry.attributes.color)) return L;
    const keep = ['position', 'normal', 'color'], gs = L.map(({ geometry: g }) => { const c = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(c.attributes)) if (!keep.includes(k)) c.deleteAttribute(k); c.morphAttributes = {}; return c; }), geometry = mergeGeometries(gs); return geometry ? [{ ...L.slice().sort((a, b) => n(b.geometry) - n(a.geometry))[0], geometry }] : L;
  }
  inst(id, n) { return this.one(id).map(({ geometry, material }) => { const m = new Instances(geometry, material, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.S.engine.stage.add(m); return m; }); }
  // 四個燈籠的木框畫在一起
  drawLamps() { for (const m of this.lampI) { G4.forEach((k, i) => { const l = this.gates[k].lamp; l.updateMatrix(); m.setMatrixAt(i, l.matrix); }); m.count = 4; m._dirty = false; m.instanceMatrix.needsUpdate = true; } }
  signTex(ch, bg, fg, pad) { const cv = this.S.zh.drawText(ch, { size: 200, w: 256, h: 256, bg, color: fg, weight: 900, pad: pad ? .1 : .06 }), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
  /* 擋住主角時真的變透明（不用網點）：材質各拿一份自己的，不影響別人。
     shader 裡照高度淡：牆腳（離地 low 公尺以下）留著，簷線（一條亮邊）也留著，其他淡到幾乎看不見。u.k 是 1＝正常、0＝全淡 */
  fade(root, low = .7) { const own = new Map(); const u = { k: { value: 1 }, lo: { value: low } }; root.userData.fade = { k: 1, list: own, u, t: 9 }; root.traverse(o => { if (!o.isMesh) return; let m = own.get(o.material); if (!m) { m = o.material.clone(); const was = o.material.onBeforeCompile, key = o.material.customProgramCacheKey?.bind(o.material); m.onBeforeCompile = (s, r) => { was?.call(m, s, r); s.uniforms.uFk = u.k; s.uniforms.uFl = u.lo; s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vFw;\nvoid main() {').replace(/}\s*$/, 'vFw = (modelMatrix * vec4(transformed, 1.)).xyz;\n}'); s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uFk, uFl; varying vec3 vFw;\nvoid main() {').replace(/}\s*$/, 'gl_FragColor.a *= mix(max(.07, 1. - smoothstep(uFl, uFl + .55, vFw.y)), 1., uFk);\n}'); }; m.customProgramCacheKey = () => (key?.() || '') + '|fade'; own.set(o.material, m); } o.material = m; }); (this.faders ||= []).push(root); }
  // ── 重來 ──
  reset() {
    const P = this.S.physics; for (const l of [this.oils, this.sacks, this.boxes]) { for (const o of l) o.body && P.remove(o.body); l.length = 0; } for (const p of this.pools.splice(0)) this.end(p); for (const L of this.glow) L.visible = false; for (const f of this.burn || []) f.stop(); this.burn = []; this.hp = T.camp.granary.hp; this.shakeG = 0; this.hurtLamp.visible = false; if (this.roof) { this.roof.position.y = this.roofY; this.roof.rotation.set(0, 0, 0); } this.granary.position.set(0, 0, 0);
    T.oilAt.forEach(([x, z], i) => this.addOil(x, z, i)); for (const [x, z, r] of T.sacksAt) { const o = { kind: 'sack', x, z, yaw: r * D, hp: 3, alive: true, shake: 0 }; o.body = P.box({ x, z, w: 1.75, d: .85, h: 1.35, yaw: o.yaw, walk: false, owner: o }); this.sacks.push(o); }
    this.addBoxes(0);
    for (const k of G4) this.alert(k, false); this.draw();
  }
  // 每波 3 個木箱，位置寫死
  addBoxes(w) { const P = this.S.physics; this.boxes = this.boxes.filter(o => o.alive); for (const [x, z, r] of T.boxesAt[w] || []) { if (this.S.hero.pos && Math.hypot(this.S.hero.pos.x - x, this.S.hero.pos.z - z) < 1.2) continue; const o = { kind: 'box', x, z, yaw: r * D, alive: true, shake: 0 }; o.body = P.box({ x, z, w: .84, d: .84, h: 1.35, yaw: o.yaw, walk: false, owner: o }); this.boxes.push(o); if (w) this.S.fx.dustRing(v3(x, 0, z), .7); } }
  // 每波開始補回門邊的油桶
  refill(w) { this.addBoxes(w); T.oilAt.slice(0, 4).forEach(([x, z], i) => { if (!this.oils.some(o => o.alive && o.x === x && o.z === z) && Math.hypot(this.S.hero.pos.x - x, this.S.hero.pos.z - z) > 1.5) { this.addOil(x, z, i); this.S.fx.dustRing(v3(x, 0, z), .8); } }); this.oils = this.oils.filter(o => o.alive); this.draw(); }
  addOil(x, z, i) { const o = { kind: 'oil', x, z, yaw: Math.PI + (i % 3 - 1) * .3, alive: true, shake: 0 }; o.body = this.S.physics.cyl({ x, z, r: .4, h: 1.4, walk: false, owner: o }); this.oils.push(o); }
  draw() {
    const q = _o, fill = (meshes, list) => { for (const m of meshes) { let n = 0; for (const o of list) if (o.alive) { q.position.set(o.x, 0, o.z); q.rotation.set(o.shake * Math.sin(o.shake * 60) * .5, o.yaw, o.shake * Math.cos(o.shake * 47) * .5); q.scale.setScalar(1); q.updateMatrix(); if (m.pv) q.matrix.multiply(_m.makeTranslation(m.pv.x, m.pv.y, m.pv.z)); m.setMatrixAt(n++, q.matrix); } m.count = n; m.visible = n > 0; m._dirty = false; m.instanceMatrix.needsUpdate = true; } };
    fill(this.oilI, this.oils); fill(this.oilText, this.oils); fill(this.sackI, this.sacks); fill(this.boxI, this.boxes); for (const c of this.sackC) c.grab();
  }
  // ── 被打 ──
  // 回傳 true＝箭消失
  shot(o, hit, dir, foe = false) {
    const { fx, sfx } = this.S, p = v3(hit.x, hit.y, hit.z), n = v3(-dir.x, 0, -dir.z); if (!o || !o.alive && o.kind !== 'granary') { fx.debris(p, n, 3, 2.4, 'wood', .8); sfx.play('arrowHit', { pos: p, vol: .5, pitch: .8 }); return; }
    if (o.kind === 'oil') return this.boom(o); o.shake = .25; this.busy = true;
    if (o.kind === 'box') return this.smash(o, dir); fx.debris(p, n, 4, 2.6, 'wood', .7); fx.dust(p, { r: .3, n: 2 }); sfx.play('arrowHit', { pos: p, vol: .6, pitch: .72 });
    if (o.kind === 'sack' && foe && --o.hp <= 0) { o.alive = false; this.S.physics.remove(o.body); this.burst('liangdai', o, dir); fx.poof(v3(o.x, 0, o.z), { r: 1.2 }); this.S.foes?.pathChanged(); this.draw(); }
  }
  smash(o, dir) { const { fx, sfx } = this.S; if (!o.alive) return; o.alive = false; this.S.physics.remove(o.body); const p = v3(o.x, .5, o.z); this.burst('muxiang', o, dir); fx.debris(p, v3(dir.x, .6, dir.z), 9, 4.5, 'wood', 1.5, .9); fx.dustRing(v3(o.x, 0, o.z), .8); sfx.play('kill', { pos: p, vol: .6, pitch: 1.3 }); this.S.parts?.drop(o.x, o.z, null, true); const G = this.S.engine.rng; if (G.next() < T.loot.rate) { const a = G.next() * 6.28; this.S.jars.loot(G.next() < .5 && this.S.hero.jars < T.jar.max ? 'jar' : 'bun', o.x + Math.cos(a) * .9, o.z + Math.sin(a) * .9); } this.draw(); }
  boom(o, chain = false) {
    if (!o.alive) return; o.alive = false; this.S.physics.remove(o.body); this.draw(); const O = T.oil; if (!chain) this.burst('youtong', o, { x: 0, z: 0 }, 4); this.S.jars.blow({ x: o.x, z: o.z, r: O.r, dmg: O.dmg, hero: O.hero, pool: O.pool, poolR: 2.2, src: 'oil', by: 'oil', chain });
  }
  // 火池：最多 6 個，光也只有 6 盞，重複用
  pool(x, z, r, sec, src = 'oil', own = false) {
    const { fx } = this.S; if (this.pools.length >= 6) this.end(this.pools.shift()); const flame = fx.firePool(v3(x, 0, z), { r, life: sec }); const n = r > 2.4 ? 5 : 4, fires = []; for (let i = 0; i < n; i++) { const a = i * (6.283 / (n - 1)) + x, q = i ? r * .6 : 0; fires.push(fx.fire(v3(x + Math.cos(a) * q, .1, z + Math.sin(a) * q), { size: 1.25, life: sec - i * .2, smoke: i === 0 })); }
    const L = this.glow.find(l => !l.visible); if (L) { L.position.set(x, .5, z); L.visible = true; } this.pools.push({ x, z, r, t: sec, tick: 0, L, flame, fires, src, own });
  }
  end(p) { if (p.L) p.L.visible = false; p.flame.stop(); for (const f of p.fires) f.stop(); }
  // 糧倉挨炸：越傷越著火，歸零就輸
  hurtGranary(v) {
    if (this.hp <= 0 || this.S.hero.dead || this.S.over || this.S.won) return; const { fx, rig, sfx, engine: E } = this.S, G = T.camp.granary; this.hp = Math.max(0, this.hp - v); this.shakeG = .5; fx.debris(v3(0, 2.2, 0), v3(0, 1, 0), 10, 5, 'wood', 1.8, 1.2); rig.shakePx(8, .3); sfx.play('creak', { pos: v3() }); sfx.play('drum', { vol: .8 }); this.S.hud.granary(); window.__t.log('granary', { hp: this.hp });
    const want = this.hp <= 60 ? 4 : this.hp <= 140 ? 3 : this.hp <= 220 ? 1 : 0, at = [[-1.5, 3.5, .9], [1.4, 3.7, .6], [0, 4.4, -.2], [2.2, 1.4, 2]]; while (this.burn.length < want) { const [x, y, z] = at[this.burn.length]; this.burn.push(fx.fire(v3(x, y, z), { size: 1.5, smoke: true })); } this.hurtLamp.visible = want > 0; this.hurtLamp.userData.flame && (this.hurtLamp.userData.flame.size = .5 + want * .25);
    if (this.hp <= 0) { fx.explode(v3(0, 1.4, 0), { r: 4, wood: .9, edge: this.S.flash('granary'), life: 12 }); sfx.play('explosion', { pos: v3() }); if (this.roof) this.S.tween(.9, k => { this.roof.position.y = this.roofY - 1.5 * k * k; this.roof.rotation.set(.12 * k, 0, .2 * k); }); this.S.onLost('granary'); }
  }
  // 碎片：用零件自己的碎片模型，飛開後沉下去
  burst(id, o, dir, power = 3) { const l = Math.hypot(dir.x, dir.z) || 1; const B = this.broken[id]; if (!B) return; for (let k = 0; k < B.src.length; k++) { const home = B.src[k].home, mesh = new THREE.Object3D(); if (this.bits.length > 7) this.bits.shift(); const c = Math.cos(o.yaw), s = Math.sin(o.yaw); mesh.position.set(o.x + home.x * c + home.z * s, home.y, o.z - home.x * s + home.z * c); mesh.rotation.y = o.yaw; const a = Math.random() * 6.28; this.bits.push({ id, k, m: mesh, vx: dir.x / l * power * .7 + Math.cos(a) * power * .6, vy: 2.5 + Math.random() * 3, vz: dir.z / l * power * .7 + Math.sin(a) * power * .6, rx: (Math.random() - .5) * 14, rz: (Math.random() - .5) * 14, t: 0 }); } }
  // 鏡頭到主角（頭、胸、腳）的連線碰到糧倉或南門就淡掉：80 毫秒淡完，不擋了 150 毫秒後才回來。用真實時間算
  unveil() {
    const E = this.S.engine, now = performance.now(), dt = E._manual ? 1 / 60 : Math.min(.1, (now - (this.uv || now)) / 1000); this.uv = now; const cam = E.camera.position, p = this.S.hero.c?.root.position; if (!p) return;
    for (const r of this.faders) {
      const f = r.userData.fade, south = r !== this.granary, B = south ? _box.set(_r0.set(-3.2, 0, 13.2), _r1.set(3.2, 5.4, 14.8)) : _box.set(_r0.set(-3.05, 0, -2.5), _r1.set(3.05, 5.15, 2.5)); let hit = false;
      for (const y of [.1, 1, 2]) { _hit.set(p.x, y, p.z); const l = _hit.distanceTo(cam); _ray.set(cam, _dir.copy(_hit).sub(cam).divideScalar(l)); const q = _ray.intersectBox(B, _at); if (q && q.distanceTo(cam) < l - .15) { hit = true; break; } }
      if (hit) f.t = 0; else f.t += dt; const k = f.t < .15 ? 0 : 1; if (f.k === k) continue; f.k = k ? Math.min(1, f.k + dt / .16) : Math.max(0, f.k - dt / .08); f.u.k.value = f.k; const see = f.k < 1; for (const m of f.list.values()) if (m.transparent !== see) { m.transparent = see; m.depthWrite = !see; m.needsUpdate = true; } if (r.userData.eave) r.userData.eave.visible = see;
    }
  }
  // 開場時把淡掉的樣子也先編好，第一次走到屋簷下才不會頓一下
  veil(on) { for (const r of this.faders) { const f = r.userData.fade; f.u.k.value = on ? 0 : 1; for (const m of f.list.values()) { m.transparent = on; m.depthWrite = !on; m.needsUpdate = true; } if (r.userData.eave) r.userData.eave.visible = on; } }
  // 燈籠變紅
  alert(k, on) { const g = this.gates[k]; if (g.on === on && g.set) return; g.set = true; g.on = on; g.t = 0; for (const m of g.face) { m.map = on ? g.hot : g.tex; if (m.emissive) { if (!m.emissiveMap) m.needsUpdate = true; m.emissiveMap = m.map; m.emissive.set(on ? '#ffffff' : '#ffcf90'); m.emissiveIntensity = on ? 1.5 : .8; } } }
  tick(dt) {
    if (!dt) return; const { foes, hero, fx } = this.S;
    let hot = false, own = true; for (const p of this.pools) { p.t -= dt; const inn = Math.hypot(hero.pos.x - p.x, hero.pos.z - p.z) < p.r; if (inn) { hero.inFire = .25; hot = true; own &&= p.own; } if ((p.tick -= dt) <= 0) { p.tick = .25; foes.burnArea(p.x, p.z, p.r, T.oil.dps * .25); } } if (hot) { if ((this.sg = (this.sg ?? 0) - dt) <= 0) { this.sg = .25; hero.singe(T.jar.self * .25, own); } } else this.sg = .1;
    for (let i = this.pools.length; i--;) if (this.pools[i].t <= 0) { this.end(this.pools[i]); this.pools.splice(i, 1); }
    for (const b of this.bits) { b.t += dt; const m = b.m; if (m.position.y > .06 || b.vy > 0) { b.vy -= 20 * dt; m.position.x += b.vx * dt; m.position.y = Math.max(.05, m.position.y + b.vy * dt); m.position.z += b.vz * dt; m.rotation.x += b.rx * dt; m.rotation.z += b.rz * dt; if (m.position.y <= .05) { b.vy = b.vy < -3 ? -b.vy * .3 : 0; b.vx *= .5; b.vz *= .5; b.rx *= .4; b.rz *= .4; } } else if (b.t > 1.6) m.position.y -= dt * .6; } while (this.bits.length && this.bits[0].t > 2.6) this.bits.shift(); for (const k in this.broken) this.broken[k].draw(this.bits.filter(b => b.id === k));
  }
  frame(dt) {
    const cam = this.S.engine.camera; for (const c of this.culls) c.update(cam); { const s = this.sky?.parent ? this.sky : this.sky = this.S.engine.scene.getObjectByName('art-sky'); if (s) s.visible = Math.asin(clamp(-cam.matrixWorld.elements[9], -1, 1)) / D + cam.fov / 2 > -6; }          // 平常往下看，看不到天空就不畫
    _fr.setFromProjectionMatrix(_mx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const [q, o] of this.far) { _sp.center.setFromMatrixPosition(o.matrixWorld); _sp.radius = 1.1; q.visible = _fr.intersectsSphere(_sp); } this.flames?.see(_fr, _sp);          // 火焰和燈籠字：看不到就不畫（光照常）
    if (this.shakeG > 0) { this.shakeG = Math.max(0, this.shakeG - dt); const a = this.shakeG * .14; this.granary.position.set(Math.sin(this.shakeG * 70) * a, 0, Math.cos(this.shakeG * 57) * a); }
    let sway = false; for (const k of G4) if (this.gates[k].on) sway = true;
    for (const k of G4) { const g = this.gates[k]; if (g.on) { g.t += dt; const p = .5 + .5 * Math.sin(g.t * 11); for (const m of g.face) if (m.emissive) m.emissiveIntensity = 1.1 + p * .9; g.lamp.rotation.z = Math.sin(g.t * 13) * .1 * Math.max(0, 1 - g.t * .5); g.lamp.scale.setScalar(g.size0 + .16 * Math.max(0, 1 - g.t * 3)); } }
    if (sway) this.drawLamps();
    if (this.busy) { this.busy = false; for (const l of [this.sacks, this.boxes, this.oils]) for (const o of l) if (o.shake > 0) { o.shake = Math.max(0, o.shake - dt); this.busy = true; } this.draw(); }
    this.unveil();
  }
}
const _o = new THREE.Object3D(), _m = new THREE.Matrix4(), _r0 = v3(), _r1 = v3(), _box = new THREE.Box3(), _ray = new THREE.Ray(), _hit = v3();

const _dir = v3(), _at = v3(), _fr = new THREE.Frustum(), _mx = new THREE.Matrix4(), _sp = new THREE.Sphere();
