// 主角：走、情境主鍵（打 敲 砍 挖 修 裝）、三連、重擊、閃避（會翻過柵欄）、射、放置連鋪、拆。
import { inkTool, joinInk, joinSkin } from './ink.js';
import { THREE, clamp, wrapPi } from '../core/engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
import { G as GL, CAP, cry } from './data/glyphs.js';
import { TUNE } from './data/level1.js';
import { height } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const VERB = { foe: ['打', 'Hit', 'sword'], ink: ['敲', 'Build', 'hammer'], tree: ['砍', 'Chop', 'axe'], trunk: ['砍', 'Chop', 'axe'], rock: ['挖', 'Dig', 'pickaxe'], mound: ['挖', 'Dig', 'pickaxe'], water: ['裝', 'Fill', 'bucket'], fix: ['修', 'Fix', 'repair'], tear: ['拆', 'Remove', 'cross'], gap: ['補', 'Plug', 'hammer'], none: ['打', 'Hit', 'sword'] };
const TOOL = { foe: 'sword', none: 'sword', ink: 'hammer', fix: 'hammer', tear: 'hammer', gap: 'hammer', tree: 'axe', trunk: 'axe', rock: 'pick', mound: 'pick', water: 'none' };
const costOf = o => o.name === '舊柵' ? { 木: 1 } : GL[o.name]?.cost;
const same = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-4);
const HAVE = new Set(['helm_iron', 'bracer_leather', 'cape_ink', 'chest_daqin', 'cape_daqin', 'bracer_lishi', 'shoulder_cheng', 'main_daqin', 'main_han', 'main_axe', 'off_woodshield',
  'helm_general', 'helm_ghost', 'chest_general', 'shoulder_general', 'bracer_wolf', 'cape_general', 'cape_red', 'main_twin', 'main_hammer', 'off_scatter', 'off_daqin']);
const BOW = 'off_repeater', GUN = 'off_scatter';                                                       // 左手那一格的弩：換掉工具組裡的弩，不拿在左手
const BIG = new Set(['main_twin', 'main_hammer']);                               // 不能舉盾的兵器（core/gear.json 的 canGuard: false）
const EDGE = { main_twin: [.1, .5], main_hammer: [.5, .9] }, LONG = [.25, .95];      // 刀光從哪到哪（握把起算，公尺）
export class Player {
  constructor(g) { this.g = g; this.hp = TUNE.hero.hp; this.ink = 40; this.mode = 'act'; this.combo = 0; this.reload = 0; this.dodgeCd = 0; this.lastHit = -9; this.down = 0; this.regen = 0; this.quiet = 0; this.fine = false; }
  async load() {
    const g = this.g, E = SAVE.load().gear.equipped, id = E.offhand === GUN || E.offhand2 === GUN ? GUN : BOW; await Promise.all([g.chars.define('hero', { url: 'hero.glb', dummy: { gear: 'hero', detail: 2, color: 0x9c3b2e } }), this._gun(id)]); this.gun0 = id;
  }
  // 弩的模型：機身和拉桿同一張貼圖，合成一塊只畫一次（這關拉桿不會動）
  async _gun(id) {
    const g = this.g, o = await g.chars._gear(`gear/${id}.glb`), M = []; if (!o) return null; o.updateMatrixWorld(true); o.traverse(m => { if (m.isMesh) M.push(m); }); let q = o;
    if (M.length > 1 && M.every(m => m.material === M[0].material)) { const geo = mergeGeometries(M.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld))); if (geo) { q = new THREE.Mesh(g.own(geo), M[0].material); q.name = id; } }
    g.engine.art.applyCharacter?.(q); return (this.guns ||= {})[id] = q;
  }
  spawn(x, z) {
    const g = this.g, h = this.h = g.chars.spawn('hero', { x, z, yaw: Math.PI }); h.attach({ group: g.G.PLAYER, mass: 4 }); g.input.bufferClock = h.clock; h.equip('main', this._tools()); h.blade = LONG; if (this.guns?.[this.gun0]) { this._look('bow', this.gun0, this.guns[this.gun0]); this.gunId = this.gun0 === GUN ? GUN : null; }      /* 預載好的弩現在就掛上：跟著主角一起預熱，第一箭不會頓。不能另外登記預熱，預熱完會把它從手上拿走 */ this.tool('axe'); g.shade.off(h.root); h.on('equip', () => g.shade.off(h.root));
    h.on('hit', e => this._hit(e)); this.foot = g.marks.add({ kind: 'hero', follow: h, r: .66 }); h.on('step', () => { if (g.engine.time.world.rate < .3) return; g.sfx.step(Math.abs(h.pos.z - 20.5) < 3 ? 'wood' : 'dirt', h.pos, .7); g.fx.step(h.pos, { ground: 'dirt', power: 1, dir: h.fwd }); }); return h;
  }
  _tools() {
    const E = this.g.engine, wood = E.mat('wood'), steel = E.mat('metal'), dark = E.mat('metal', { color: '#59616b' }), G = new THREE.Group(), Q = Math.PI / 2, add = (n, ...m) => { const q = new THREE.Group(); q.name = 'tool_' + n; for (const [geo, mat] of m) { const o = new THREE.Mesh(this.g.own(geo), mat); o.castShadow = true; q.add(o); } G.add(q); return q; }, stick = (l, r = .02) => new THREE.CylinderGeometry(r, r * 1.15, l, 7).translate(0, l / 2 - .16, 0);
    const s = new THREE.Shape(); s.moveTo(0, .07); s.lineTo(.16, .13); s.quadraticCurveTo(.235, 0, .16, -.15); s.lineTo(0, -.06); const head = new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: true, bevelSize: .008, bevelThickness: .012, bevelSegments: 1 }).translate(.02, .68, -.015).rotateY(-Q);
    this.parts = {
      axe: add('axe', [stick(.95), wood], [head, steel], [new THREE.BoxGeometry(.07, .12, .1).translate(0, .67, -.02), dark]),
      hammer: add('hammer', [stick(.8), wood], [new THREE.CylinderGeometry(.085, .085, .3, 10).rotateX(Q).translate(0, .6, 0), wood], [new THREE.TorusGeometry(.086, .012, 5, 12).translate(0, .6, .11), dark], [new THREE.TorusGeometry(.086, .012, 5, 12).translate(0, .6, -.11), dark]),
      pick: add('pick', [stick(.95), wood], [new THREE.TorusGeometry(.34, .028, 5, 12, 1.7).rotateZ(Q - .85).rotateY(Q).translate(0, .42, 0), steel]),
      sword: add('sword', [new THREE.BoxGeometry(.014, .72, .05).translate(0, .5, 0), steel], [new THREE.ConeGeometry(.026, .1, 4).rotateY(Q / 2).scale(.4, 1, 1).translate(0, .91, 0), steel], [new THREE.BoxGeometry(.04, .035, .16).translate(0, .12, 0), dark], [new THREE.CylinderGeometry(.017, .019, .2, 7), E.mat('leather')]),
      bow: add('bow', [new THREE.BoxGeometry(.05, .5, .06).translate(0, .2, 0), wood], [new THREE.TorusGeometry(.3, .018, 5, 12, 2.2).rotateZ(Q - 1.1).translate(0, .14, 0), wood]),
    }; return G;
  }
  // 進場：存檔裡穿的一格一格各自載、各自掛，跟點牌走同一條路。一件卡住只有那一格晚點出現，別格照穿、結算照換。沒有模型的就保持原樣
  async wear() {
    const E = SAVE.load().gear.equipped; this.mainId = E.main; await Promise.all(['main', 'offhand', 'chest', 'shoulder', 'bracer', 'helmet', 'cape'].filter(s => /main|off/.test(s) || HAVE.has(E[s])).map(s => this.put(s, E[s], true))); if (this.h.alive) this._dressed();      // 外框等這一批到齊（或等滿 8 秒）合一次；更晚到的自己再合
  }
  // 手上該拿哪一樣給人看：穿著鐵斧就拿斧頭。結算進場、點牌、收弩都問這裡
  mainTool() { return this.mainId === 'main_axe' ? 'axe' : 'sword'; }
  _get(part, id) { return part === 'bow' && this.guns?.[id] || (part === 'bow' ? this._gun(id) : this.g.chars._gear(`gear/${id}.glb`)); }
  // 盾一次備兩份：手上一份、背上一份。沒有盾回傳 undefined，沒載到回傳 null
  async _kit(id) { if (!HAVE.has(id) || id === GUN) return; const L = await Promise.all([0, 1].map(() => this.g.chars._gear(`gear/${id}.glb`))); if (!L[0] || !L[1]) return null; L[1].position.set(0, -.12, .12); return { id, hand: L[0], back: L[1] }; }
  // 斧頭有自己的一格；沒有模型的兵器借短劍
  _sword(id) { return HAVE.has(id) && id !== 'main_axe' ? id : 'main_daqin'; }
  // 劍、弩那兩格換一個外觀，數值不變；模型要先載好才進來，沒有模型就留著原本的樣子。雙刀一個檔帶左右兩把，左手那把跟著劍一起出現、一起收
  _look(part, id, o) {
    const g = this.g, G = this.parts[part], gun = part === 'bow'; if (!o) return; G.userData.id = id;
    G.clear(); if (gun) { G.add(o); return void g.shade.off(o); } if (part === 'sword') { this.left?.removeFromParent(); this.left = null; this.h.blade = EDGE[id] || LONG; this._left(); }
    g.engine.art.applyCharacter?.(o); g.shade.off(o); const l = o.getObjectByName('weaponL'), r = l && o.getObjectByName('weaponR'); if (!r) return void G.add(o);
    for (const m of [l, r]) { m.position.set(0, 0, 0); m.quaternion.identity(); m.traverse(q => { q.frustumCulled = false; }); } l.rotation.x = .6;      // 左手那把往外倒一點，跑步時刀尖才不會對著自己的臉
    l.name = 'twin_l'; r.name = 'twin_r'; G.add(r); this.h.bones.weaponL.add(l); this.left = l; this._left();
  }
  _left() { const h = this.h, k = this.left ? 1 : null; if (this.left) this.left.visible = this.cur === 'sword'; const E = h.equipped, two = E.offhand && E.back, bow = this.cur === 'bow'; for (const [a, on] of [[E.offhand, !two || !bow], [E.back, !two || bow]]) if (a) for (const p of a.parts) p.visible = on;      /* 同一份模型會一直重用，上次藏起來的要打開 */ if (h.gripL !== k) { h.gripL = k; h._grip(); } }
  // 盾拿在左手；拿雙刀（兩手都滿了）或瓜錘（錘頭太大，會跟舉起來的盾卡在一起）的時候，盾背到背後。端弩要兩隻手：盾在手上和背上各掛一份，拿弩時換成背上那份（同時只畫一份）
  _shield() { const h = this.h, K = this.kit; if (K) h.equip('back', K.back); else h.unequip('back'); if (K && !BIG.has(this.swordId)) h.equip('offhand', K.hand); else h.unequip('offhand'); this._left(); }      // 給的是載好的模型，equip 當場就掛上
  // 穿脫一件（id 給 null＝脫掉）。三步：要用的模型全部載好 → 確定還是這一格最新的一次 → 一口氣換上，中間沒有半套的樣子
  // 回傳 true 換好了｜false 沒載到，身上原封不動｜null 過期了，後面又點了同一格的別件
  // first＝進場那一批：超過 8 秒才到的照樣穿上，除非這一格已經換成別件
  async put(slot, id, first = false) {
    const h = this.h, N = this.putN ||= {}, F = this.first ||= {}, n = N[slot] = this.putK = (this.putK || 0) + 1; let late = !first;
    const fit = got => {
      const f = F[slot]; if (!h.alive) return null; if (n !== N[slot]) { if (first && f) { f.got = got; late = true; } return null; }
      if (!first && got.includes(null)) { if (f) { N[slot] = f.n; if (f.got) f.fit(f.got); } return false; }      // 沒換成＝保留原裝：進場那一件要是還沒到，這一格還給它
      delete F[slot]; this._dress(slot, id, got, first); if (late) this._dressed(); return true;
    };
    if (first) F[slot] = { n, fit }; const all = this._need(slot, id, first), got = await Promise.race([all, new Promise(f => setTimeout(f, 8000, null))]); if (got) return fit(got);      // 網路卡住最多等 8 秒，再點一次會接著載
    if (!first) return fit([null]); late = true; all.then(fit); return false;
  }
  // 這一格要用的模型；沒載到的那一項是 null
  _need(slot, id, first) { return Promise.all(slot === 'main' ? [this._get('sword', this._sword(id)), id === 'main_axe' && this._axe()] : slot === 'offhand' ? [this._get('bow', this._bow(id, first)), this._kit(id)] : [id ? this._get(slot, id) : 0]); }
  _bow(id, first) { return id === GUN || first && SAVE.load().gear.equipped.offhand2 === GUN ? GUN : BOW; }
  // 進場不換手上的工具（先拿著斧頭）；晚到、已經在結算了才換給他看
  _dress(slot, id, [a, b], first) {
    const h = this.h; if (slot === 'main') { this.mainId = id; this.swordId = this._sword(id); this._look('sword', this.swordId, a); if (id === 'main_axe') this._setAxe(b); this._shield(); if (!first || this.g.over) this.tool(this.mainTool()); }
    else if (slot === 'offhand') { const k = this._bow(id, first); this.gunId = k === GUN ? GUN : null; this._look('bow', k, a); this.kit = b || null; this._shield(); } else { if (slot === 'cape') this.capeId = id; if (id) h.equip(slot, a); else h.unequip(slot); }
  }
  _dressed() { this._soak(); this.g.shade.off(this.h.root); }
  // 身體同材質的部位合成一件（少畫 3 次）。C 關能穿的裝備都不會單獨藏這幾塊；材質或骨架對不上就不合
  _join() {
    if (this.joined) return; this.joined = true; const R = this.h.root, g = this.g; joinSkin(R, ['body', 'arms', 'legs'], g); joinSkin(R, ['breeches', 'skirt', 'boots'], g, true); joinSkin(R, ['gear_chest_cloth', 'gear_chest_leather'], g, true);
  }
  // 小到俯視看不出來的東西（披風扣、手的外框）平常不畫，開場和結算的近鏡頭才畫
  detail(on) { if (on !== this.fine) { this.fine = on; if (this.h.root.userData.ink) this._ink(); } this.h.root.traverse(o => { if (o.name === 'gear_cape_metal' || o.userData.artOutline && /^hand/.test(o.parent?.name || '')) o.layers.mask = on ? 1 : 0; }); }
  // 外框合成一件：身上穿的、背上或左手的盾、手上輪流拿的工具（none＝取水，手空著，盾還在）。近鏡頭（開場、結算）臉和手的外框自己畫，表情才對得上
  _ink() {
    const h = this.h, E = h.equipped, P = this.parts, hand = E.offhand?.parts || [], back = E.back?.parts || []; joinInk(h.root, this.g, hand.length ? [] : back, { far: !this.fine, tools: { none: hand, ...Object.fromEntries(Object.keys(P).map(k => [k, [P[k], k === 'sword' && this.left || null, ...(!hand.length ? [] : k === 'bow' ? back : hand)]])) } }); inkTool(h.root, this.cur);
  }
  // 墨染披風：墨氣越多，墨色從下襬往肩膀爬越高（_SWAY 0＝肩、1＝下緣）。改在布的著色器裡，不多畫東西
  _soak() {
    this._join(); this._ink(); this.detail(!!this.fine); this.soak = null; this.h.equipped.cape?.parts.forEach(p => p.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes._sway || !/^gear_cape$/.test(o.name) || this.capeId !== 'cape_ink') return; const m = o.material; if (!m.userData.inkCape) { const u = m.userData.inkCape = { value: .4 }, old = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms.uSoak = u; s.vertexShader = 'attribute float _sway; varying float vSoak;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoak=_sway;'); s.fragmentShader = 'uniform float uSoak; varying float vSoak;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{ float w=sin(vMapUv.x*31.)*.035+sin(vMapUv.x*73.+1.7)*.02, h=1.-vSoak+w, a=1.-smoothstep(uSoak-.05,uSoak+.03,h), b=1.-smoothstep(uSoak-.3,uSoak-.24,h+w); float lum=dot(diffuseColor.rgb,vec3(.33)); vec3 dry=mix(diffuseColor.rgb,vec3(.78,.74,.64),.6); diffuseColor.rgb=mix(mix(dry,vec3(.13,.17,.2)*(.7+lum),a*.86),vec3(.035,.045,.06),b*.8); }`); }; m.customProgramCacheKey = () => key.call(m) + 'soak'; m.needsUpdate = true; } this.soak = m.userData.inkCape;
    }));
  }
  // 南岸寶箱：鐵斧，當場換到手上，砍樹快四成，也存進裝備
  async _axe() { return this.axeGlb ||= await this.g.chars._gear('gear/main_axe.glb'); }
  _setAxe(o) { const g = this.g, G = this.parts.axe; this.iron = true; if (!o) return; g.engine.art.applyCharacter?.(o); G.clear(); G.add(o); g.shade.off(o); if (this.h.root.userData.ink) this._ink(); }
  async ironAxe() { const g = this.g; this._setAxe(await this._axe()); SAVE.addGear('main_axe'); this.tool('axe'); this.h.play('cheer', { fade: .1, loop: false }); g.ui.say('鐵斧！砍樹快很多。', 'An iron axe! You chop much faster now.', 4); g.sfx.play('equip', { level: 4 }); g.log('ironAxe', {}); }
  tool(n) { if (this.cur === n) return; this.cur = n; for (const k in this.parts) this.parts[k].visible = k === n; this._left(); inkTool(this.h.root, n); }
  // 收弩：倒地、打贏、打輸、從黃昏再來都走這裡。身體轉正、瞄準圈關掉、弩換下來（盾和外框跟著 tool 一起換回手上）
  stow() { const h = this.h; if (h.over?.data === 'aim' || h.over?.name === 'shoot') h.stopUpper(.12); h.aimAt(null); if (this.aimR) this.aimR.on = false; if (this.cur === 'bow') this.tool(this.mainTool()); }
  // ── 每次邏輯 ──
  tick(dt) {
    if (this.aimR) this.aimR.on = false; if (this.soak) this.soak.value += (.1 + Math.min(1, this.ink / 100) * .92 - this.soak.value) * Math.min(1, dt * 5);
    const g = this.g, h = this.h, I = g.input, m = g.rig.dir(I.move), l = I.move.len; if (this.reload > 0) this.reload -= dt; if (this.dodgeCd > 0) this.dodgeCd -= dt; if (this.quiet > 0) this.quiet -= dt; if (h.data.ink > 0) h.data.ink -= dt;
    if (this.down > 0) { h.body.vel.x = h.body.vel.z = 0; if ((this.down -= dt) <= 0) this._rise(); return; }
    if (this.vault && (this.vault.t -= dt) <= 0) { h.body.ghost = false; h.body.gravity = 1; this.vault = null; }
    if (h.over?.data === 'aim' && (this.mode === 'place' || !I.isDown('shoot'))) h.stopUpper(.12); if (h.aiming && !/^(aim|shoot)$/.test(h.over?.name)) h.aimAt(null); if (this.mode !== 'place') this._target();
    if (this.dodgeCd <= 0 && !h.isPlaying('dodge') && (h.base.loop || h.time > .1) && I.take('dodge', { within: .25 })) return this._dodge(m, l);       // 閃避最優先
    if (this.mode === 'place') this._place(dt);
    else {
      if (h.canCancel && !h.isPlaying('dodge') && !h.clock.isFrozen) { const e = I.take('main', { within: .28 }); if (e) this._act(e); else if (I.held('main') > .5 && this.want?.type === 'foe' && !this.heavied) { this.heavied = true; h.faceTo(this.want.o.pos); this.tool('sword'); h.play('heavy', { fade: .06 }); g.sfx.swing(3, h.pos); } }
      if (!I.isDown('main')) this.heavied = false; this._shoot(); if (I.take('act')) this._touch();
    }
    const free = h.base.loop, slow = (h.data.ink > 0 ? .5 : 1) * g.build.slowAt(h.pos.x, h.pos.z), sp = free ? l * TUNE.run * slow : 0; h.body.vel.x = l ? m.x / l * sp : 0; h.body.vel.z = l ? m.z / l * sp : 0; if (free && sp > .1) h.face(m.x, m.z, 14); if (free) h.locomote(h.body.vel.x, h.body.vel.z, { dirs: false });
    if (this.hp < TUNE.hero.hp && (this.regen += dt) > 5) this.hp = Math.min(TUNE.hero.hp, this.hp + dt * 4);
  }
  // 在前方 120 度、邊緣 2.2 公尺內就回傳分數（越小越優先），否則 −1
  _near(x, z, r) { const h = this.h, dx = x - h.pos.x, dz = z - h.pos.z, d = Math.hypot(dx, dz) - r; if (d > TUNE.reach) return -1; const a = Math.abs(wrapPi(Math.atan2(dx, dz) - h.yaw)); return a > TUNE.front && d > .3 ? -1 : Math.max(0, d) + a * .6; }
  _target() {
    const g = this.g, h = this.h, items = g.build.grid.items; if (!h.base.loop && !h.canCancel && this.want) return; let b = null, bs = 1e9; const see = (type, o, x, z, edge, r) => { const s = this._near(x, z, edge); if (s >= 0 && s < bs) { bs = s; b = { type, o, x, z, r }; } };
    if (g.tearing) { for (const o of items.values()) see('tear', o, o.x, o.z, Math.min(o.k.w, o.k.d) / 2 + .2, 1.2); }
    else {
      for (const c of g.foes.list) if (c.data.hp > 0) see('foe', c, c.pos.x, c.pos.z, .6, .7);
      if (!b) for (const o of g.build.under) if (!o.autoH) see('ink', o, o.x, o.z, o.plank ? 1.8 : o.k.w > 1 ? .8 : .5, 1.2);
      const gp = !b && g.res.木 >= GL.柵.cost.木 && g.gap.at, gs = gp ? this._near(gp[0], gp[1], .9) : -1;      // 缺口就在手邊：主鍵變「補」
      if (gs >= 0) b = { type: 'gap', o: gp, x: gp[0], z: gp[1], r: 1.15 };
      if (!b) { const t = g.world.target(h, TUNE.reach, TUNE.front); if (t) b = { type: t.o.type, o: t.o, x: t.x, z: t.z, r: Math.max(.9, t.r + .35) }; }
      if (!b || b.type === 'water') { const w = b; b = null; bs = 1e9; for (const o of items.values()) if (o.built >= 1 && o.hp < o.max && !o.k.ground && costOf(o)) see('fix', o, o.x, o.z, .8, 1.2); b ||= w; }
    }
    this.want = b; this._fell(b); const k = b?.type || 'none'; if (k !== this.face) { this.face = k; g.ui.main(VERB[k]); } if (h.base.loop && !g.input.isDown('shoot') && h.over?.name !== 'shoot') this.tool(TOOL[k]); const R = this.ring ||= g.rings.add({ r: 1, color: 0xffffff, pulse: true }); R.on = !!b && k !== 'foe' && this.quiet <= 0; if (b) { R.x = b.x; R.z = b.z; R.r = b.r; }
  }
  // 砍下去樹會倒向哪裡：淡黃斜紋帶，長寬照命中範圍；裡面有敵人就變亮
  _fell(b) {
    const g = this.g, M = this.band ||= g.marks.add({ kind: 'fell', r: .95, len: 6, on: false }), t = b?.type === 'tree' && this.mode === 'act' && this.down <= 0 ? b.o : null; M.on = !!t; if (!t) return; const l = Math.hypot(b.x - this.h.pos.x, b.z - this.h.pos.z) || 1, [dx, dz] = g.world.fallDir(t, (b.x - this.h.pos.x) / l, (b.z - this.h.pos.z) / l); M.x = t.x + dx * .7; M.z = t.z + dz * .7; M.yaw = Math.atan2(dx, dz); M.len = t.len - .3; M.hot = g.world.inFall(t, dx, dz) ? 1 : 0;
  }
  _act(e) {
    const g = this.g, h = this.h, w = this.want, k = w?.type || 'none';
    if (k === 'gap') { const [x, z, rot] = w.o; h.faceTo(w); if (!g.pay(GL.柵.cost)) return; h.play('hammer', { fade: .08, loop: false }); this.job = null; if (!g.build.place('柵', { x, z, rot })) { g.give('木', GL.柵.cost.木); return; } g.input.vibrate(18); g.log('plug', { x, z }); g.gap.w = 0; return; } if (w) h.faceTo(w); this.tool(TOOL[k]); this.job = w; this.good = false;
    if (k === 'foe' || k === 'none') { this.combo = h.isPlaying('atk1', 'atk2') ? this.combo % 3 + 1 : 1; h.play('atk' + this.combo, { fade: .05 }); g.sfx.swing(this.combo, h.pos); g.fx.trail((a, b) => h.weaponLine(a, b), { power: this.combo, dur: .22 }); return; }
    if (k === 'tree') { const gap = e.bt - this.lastHit; this.good = this.lastO === w.o && gap >= TUNE.rhythm[0] - .02 && gap <= TUNE.rhythm[1] + .02; }
    const clip = { tree: 'chop', trunk: 'chop', ink: 'hammer', fix: 'hammer', tear: 'hammer', rock: 'pick', mound: 'pick', water: 'scoop' }[k]; h.play(clip, { fade: .08, loop: false, speed: clip === 'chop' && this.iron ? 1.4 : 1 }); if (clip !== 'scoop') g.sfx.swing(1, h.pos);
  }
  _hit(e) {
    const g = this.g, h = this.h, f = h.fwd, c = e.clip, w = this.job;
    if (/^atk|^heavy/.test(c)) {
      const n = +c[3] || 4, big = n >= 3, L = g.physics.fan(h.pos.x, h.pos.y, h.pos.z, f.x, f.z, n === 4 ? 2.8 : 2.35, 1.1).filter(t => t.owner?.foe); if (!L.length) return; const dmg = n === 4 ? TUNE.hero.heavy : TUNE.hero.atk[n - 1]; g.engine.time.hitstop([h, ...L.map(t => t.owner)], n === 4 ? .1 : .05); g.rig.hit(big ? 'm' : 's', f); g.input.vibrate(big ? 25 : 12);
      for (const t of L) { const p = V(t.x, t.y, t.z); g.fx.hit(p, V(-t.nx, .1, -t.nz), Math.min(4, n + (big ? 0 : 1)), 'flesh', { dir: e.dir ? V(e.dir.x, e.dir.y, e.dir.z) : null, floor: big }); g.sfx.hit('flesh', n, p); g.foes.hurt(t.owner, dmg, t.nx, t.nz, { power: big ? 2 : 1, push: n === 4 ? 14 : big ? 9 : 2.5, by: 'hero' }); } g.log('hit', { move: c, targets: L.length }); return;
    }
    if (!w) return; const o = w.o, l = Math.hypot(w.x - h.pos.x, w.z - h.pos.z) || 1, dx = (w.x - h.pos.x) / l, dz = (w.z - h.pos.z) / l, at = (y = 1) => V(w.x, y, w.z);
    if (c === 'chop') {
      if (o.type === 'tree' ? o.state !== 'stand' : !o.live) return; const good = this.good; g.engine.time.hitstop(h, TUNE.chopStop); this.lastHit = g.input.bt; this.lastO = o; this.streak = good ? (this.streak || 0) + 1 : 0; g.log('chop', { good }); g.sfx.play('chop', { pos: at(), level: good ? 4 : 2, pitch: Math.min(2, o.cuts = (o.cuts ?? -1) + 1) * 2 + (good ? 2 : 0) }); g.rig.shakePx(good ? 3.5 : 2, .11, { x: dx, y: 0, z: dz }); g.input.vibrate(good ? 22 : 12);
      if (good) { g.fx.word(cry('準！'), at(2.5), { size: .6, color: 'gold' }); g.sfx.play('perfect', { vol: .5, pitch: this.streak }); } g.world.chop(o, dx, dz, good ? 2 : 1); if (o.type === 'tree' && o.state === 'stand') g.ui.beat(TUNE.rhythm);
    } else if (c === 'pick') { if (!o.live) return; g.engine.time.hitstop(h, .05); g.sfx.play(o.type === 'mound' ? 'land' : 'hitStone', { pos: at(.5), level: 3 }); g.rig.shakePx(3, .12, { x: 0, y: 1, z: 0 }); g.input.vibrate(18); g.world.dig(o, dx, dz); }
    else if (c === 'hammer') {
      if (!g.build.alive(o)) return; g.input.vibrate(18); g.engine.time.hitstop(h, .04); if (w.type === 'tear') g.build.demolish(o); else if (w.type === 'ink') g.build.tap(o);
      else { if (!g.pay({ [Object.keys(costOf(o))[0]]: 1 })) return; o.hp = Math.min(o.max, o.hp + 25); o.shake = .15; g.build.grid._mv.add(o); g.flow.touch(); g.sfx.play('hammer', { pos: at(), level: 2 }); g.fx.number(25, at(2), { color: 'green' }); }
    } else if (c === 'scoop') { g.give('水', 2, at(.6)); g.fx.debris(at(.4), UP, 5, 3, 'shield', .8, 1); g.sfx.play('ink', { pos: h.pos, level: 1, pitch: 8 }); }
  }
  // ── 閃避：往柵欄閃就會翻過去 ──
  _dodge(m, l) {
    const g = this.g, h = this.h; if (this.mode === 'place') g.endPlace(); if (l) h.face(m.x, m.z); const f = h.fwd; h.body.vel.x = h.body.vel.z = 0; h.play('dodge', { fade: .05 }); this.dodgeCd = .6; g.sfx.play('dodge', { pos: h.pos }); g.fx.dash(V(h.pos.x, .6, h.pos.z), V(f.x, 0, f.z)); g.log('dodge', {});
    for (let s = .5; s <= 1.9; s += .35) { const o = g.build.grid.at(h.pos.x + f.x * s, h.pos.z + f.z * s); if (o && o.built >= 1 && o.k.h > 0) { h.body.ghost = true; h.body.gravity = 0; this.vault = { t: .36 }; h.body.push(f.x, f.z, 5); g.log('vault', {}); break; } }
    g.later(.05, () => { h.body.noHit = true; }, h.clock); g.later(.30, () => { h.body.noHit = false; }, h.clock);
  }
  // ── 射：按住瞄、放開射；自動對準前方最近的敵人 ──
  _aimAt() { const g = this.g, h = this.h, m = g.rig.dir(g.input.move), yaw = g.input.move.len ? Math.atan2(m.x, m.z) : h.yaw; let b = null, bs = 1e9; for (const c of g.foes.list) { if (c.data.hp <= 0) continue; const dx = c.pos.x - h.pos.x, dz = c.pos.z - h.pos.z, d = Math.hypot(dx, dz), a = Math.abs(wrapPi(Math.atan2(dx, dz) - yaw)); if (d > TUNE.hero.range || a > 1.4) continue; const s = d + a * 6; if (s < bs) { bs = s; b = c; } } return b; }
  _shoot() {
    const g = this.g, h = this.h, I = g.input, A = this.aimR ||= g.rings.add({ r: .7, color: 0xffb050, on: false, pulse: true }); if (I.isDown('shoot') && h.base.loop) { this.tool('bow'); const t = this._aimAt(); if (t) { A.on = true; A.x = t.pos.x; A.z = t.pos.z; } if (!h.over || h.over.data === 'guard') { const l = h.loco; h.play('aim', { part: 'upper', fade: .08, loop: true, data: 'aim' }); h.loco = l; } h.aimAt((t ? Math.atan2(t.pos.x - h.pos.x, t.pos.z - h.pos.z) : h.yaw) + (h.loco ? -.36 : .1)); }      // 端起來瞄：弩身朝著敵人（沒有就朝前）、弓臂水平，不擋臉。最後的數字是量出來的：跑步時腰會帶偏 21 度，站著偏 6 度，扳回來
    if (!h.base.loop || this.reload > 0 || !I.take('shoot', { kind: 'up', within: .2 })) return; const t = this._aimAt(); if (t) h.faceTo(t.pos); const f = h.fwd; let dx = f.x, dz = f.z; this.tool('bow'); if (t) { const T = h.distTo(t.pos) / 30; dx = t.pos.x + t.body.vel.x * T - h.pos.x; dz = t.pos.z + t.body.vel.z * T - h.pos.z; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n; }
    h.play('shoot', { fade: .04, part: 'upper' }); this.reload = TUNE.hero.reload; g.sfx.play('crossbow', { pos: h.pos }); g.rig.kick(-dx, -dz, .05); g.log('shoot', {}); const y = h.pos.y + 1.25, hot = [...g.build.lights.keys()].some(o => { const s = clamp((o.x - h.pos.x) * dx + (o.z - h.pos.z) * dz, 0, 14); return Math.hypot(h.pos.x + dx * s - o.x, h.pos.z + dz * s - o.z) < 1.5; });
    g.physics.shoot({ x: h.pos.x + dx * .7, y, z: h.pos.z + dz * .7, vx: dx * 30, vy: -.4, vz: dz * 30, r: .14, life: TUNE.hero.range / 30, mask: g.G.ENEMY, owner: h, kind: 'arrow', onHit: q => {
      const p = V(q.x, q.y, q.z); g.sfx.play('arrowHit', { pos: p }); if (q.owner?.foe) { g.fx.hit(p, V(-dx, .1, -dz), 2, 'flesh', { dir: V(dx, 0, dz) }); g.foes.hurt(q.owner, TUNE.hero.shot + (hot ? 4 : 0), dx, dz, { push: 3, by: 'shot' }); } else g.fx.debris(p, V(-dx, .5, -dz), 4, 2, 'wood', 1, .8);
      if (hot && g.build.oils.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 1.8)) g.build.burn(q.x, q.z, 1, 1);
    } });
  }
  // ── 互動鍵：取火、拓字、踢火盆、推滾石 ──
  touchable() { const g = this.g, o = g.build.touch(this.h); if (o) return o.ch === '炎' ? ['踢', 'Kick', o] : ['推', 'Push', o]; const w = g.world.touch(this.h); return w ? w.type === 'fire' ? ['取', w.cd > 0 ? Math.ceil(w.cd) + 's' : 'Take', w] : w.type === 'chest' ? ['開', 'Open', w] : ['拓', 'Copy', w] : null; }
  _touch() {
    const g = this.g, h = this.h, t = this.touchable(); if (!t || !h.canCancel) return; const [v, , o] = t, has = () => g.build.grid.items.has(o.id); if (v === '取' && (o.cd > 0 || g.res.火 >= CAP.火)) return g.sfx.play('uiWrong', { vol: .5 }); h.faceTo(o); const f = h.fwd; g.log('touch', { v });
    if (v === '取') { o.cd = 6; h.play('pickup', { fade: .08 }); g.later(.2, () => { g.give('火', 1, V(o.x, .8, o.z)); g.fx.debris(V(o.x, .5, o.z), UP, 6, 3, 'wood', 1, .7); g.sfx.play('ignite', { pos: V(o.x, 0, o.z), vol: .6 }); }, h.clock); }
    else if (v === '開') { h.play('pickup', { fade: .08 }); g.later(.2, () => o.on && g.world.open(o), h.clock); }
    else if (v === '拓') { o.on = false; h.play('pickup', { fade: .08 }); g.later(.2, () => g.learn(o.ch, V(o.x, 1.4, o.z)), h.clock); }
    else if (v === '踢') { h.play('kick', { fade: .06 }); g.later(.1, () => has() && g.build.kick(o, f.x, f.z), h.clock); }
    else { h.play('push', { fade: .06 }); const q = Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z)]; g.later(.2, () => has() && g.build.push(o, q[0], q[1]), h.clock); }
  }
  // ── 放置：前方 2.5 公尺的墨影；按住「放」跑就一段接一段 ──
  startPlace(name) { this.mode = 'place'; this.P = { name, rot: this._rot0(), turned: false, lay: false, last: null, at: null, off: { x: 0, z: 0 }, n: 0 }; if (this.ring) this.ring.on = false; }
  _rot0() { const f = this.h.fwd; return Math.abs(f.x) > Math.abs(f.z) ? 1 : 0; }
  _place() {
    const g = this.g, h = this.h, P = this.P, I = g.input, d = GL[P.name], f = h.fwd; if (I.take('shoot')) { P.rot = (P.rot + 1) % 4; P.turned = true; g.sfx.play('uiTap'); } if (I.take('act')) return g.endPlace();
    if (!P.lay) { if (d.run && !P.turned && !P.at) P.rot = this._rot0(); P.off = { x: f.x * 2.5, z: f.z * 2.5 }; const X = h.pos.x + P.off.x, Z = h.pos.z + P.off.z, s = !P.at && !P.turned && d.join && !g.build.slot(P.name, X, Z) && g.build.slot(P.name, h.pos.x, h.pos.z, 3.2); if (s && (g.step === 'lay' || (s.x - h.pos.x) * f.x + (s.z - h.pos.z) * f.z > .8)) P.off = { x: s.x - h.pos.x, z: s.z - h.pos.z }; } let x = h.pos.x + P.off.x, z = h.pos.z + P.off.z; if (P.at) { if (Math.hypot(P.at.x - h.pos.x, P.at.z - h.pos.z) > 7) P.at = null; else { x = P.at.x; z = P.at.z; } }
    const q = g.build.preview(P.name, x, z, P.rot); this.pq = q; if (I.take('main', { within: .3 })) { if (!q.ok) return g.no(q.why, q); P.lay = true; if (!this._put(q) || !d.run) g.endPlace(); return; }
    if (!P.lay) return; if (!I.isDown('main') || !P.last) return g.endPlace();
    const s = g.build.slot(P.name, x, z); if (s && Math.hypot(s.x - P.last.x, s.z - P.last.z) > 1.5) { if (!this._put(s)) g.endPlace(); return; }
    if (Math.hypot(x - P.last.x, z - P.last.z) < 1.95) return; for (const s of g.build.grid.trail(P.name, P.last.x, P.last.z, x, z)) { if (!g.build.grid.can(P.name, s.x, s.z, s.rot).ok) P.last = { x: s.x, z: s.z }; else if (!this._put(s)) return g.endPlace(); }
  }
  // 放一段。回傳 false＝料用完了，該離開放置模式
  _put(q) { const g = this.g, P = this.P, c = GL[P.name].cost; if (!g.pay(c)) return false; if (!g.build.place(P.name, q)) { for (const k in c) g.res[k] += c[k]; g.ui.res(); return true; } P.last = { x: q.x, z: q.z }; P.n++; P.at = null; g.input.vibrate(15); return g.can(c); }
  // ── 受傷 ──
  hurt(d, dx, dz, push = 3) {
    const g = this.g, h = this.h; if (this.down > 0 || h.body.noHit) return false; this.hp -= d; this.regen = 0; h.react(dx, dz, { power: push > 5 ? 2 : 1, anim: h.base.loop || push > 5 }); h.body.push(dx, dz, push); h.flash(0xff5040); g.rig.hit('m', { x: dx, z: dz }); g.input.vibrate(35); if (g.t - (this.edgeT ?? -9) > .4) { this.edgeT = g.t; g.ui.hurt(); } g.sfx.play('bodyHit', { pos: h.pos, level: 3 }); g.log('hurt', { hp: Math.round(this.hp) });
    if (this.hp <= 0) { this.hp = 0; this.down = 8; if (this.mode === 'place') g.endPlace(); g.downs = (g.downs || 0) + 1; h.body.noHit = true; this.stow(); h.play('knockdown', { fade: .05, next: null }); g.ui.say('先躺一下，等一下就起來！', 'Stay down a moment. You will get back up!'); g.log('down', {}); } return true;
  }
  _rise() { const h = this.h; h.body.warp(1.6, height(1.6, -1.6), -1.6); this.hp = 60; h.body.noHit = false; h.play('getup', { fade: .05 }); this.g.fx.poof(V(1.6, .2, -1.6)); }
  heal(n) { this.hp = Math.min(TUNE.hero.hp, this.hp + n); this.g.fx.heal(this.h.pos, { ch: cry('癒') }); this.g.sfx.play('heal', { pos: this.h.pos }); this.g.fx.number(n, V(this.h.pos.x, 2.1, this.h.pos.z), { color: 'green' }); }
}
