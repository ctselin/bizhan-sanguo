// 主角：雙搖桿移動和瞄準、連弩（和進化的十矢連弩）、火箭弓、丟火油罐、完美裝填、翻滾、踢擊、受傷。
import { THREE, STEP, clamp, wrapPi } from '../core/engine.js';
import { G, lead } from '../core/physics.js';
import { T } from './tune.js';
import * as SAVE from '../core/save.js';
import { boltGeo, fitSteps, footGauge, footGeo, joinLever, mergeGear, mergeRigid, mergeSkinned, remakeGhost, scrap, settleGrip, slice, unjoin } from './models.js';

// 有模型的身上裝備（chars/gear/）
export const GLB = new Set(['helm_iron', 'helm_general', 'helm_ghost', 'chest_daqin', 'chest_general', 'cape_daqin', 'cape_ink', 'cape_general', 'cape_red', 'shoulder_cheng', 'shoulder_general', 'bracer_leather', 'bracer_lishi', 'bracer_wolf']);
// 帶的是散射弩嗎（兩格都帶弩的話，看第一格）。模型只要有一格帶著就先載入（carries）：結算換掉第一格再重玩，會輪到它
const carries = E => [E.offhand, E.offhand2].includes('off_scatter'), scattered = E => E.offhand === 'off_scatter' || E.offhand2 === 'off_scatter' && E.offhand !== 'off_repeater';
// 影子只留看得出輪廓的部位：每少一塊就少一次繪製
export const slim = (c, keep) => c.root.traverse(o => { if (o.isMesh) o.castShadow = keep.test(o.name); });
const D = Math.PI / 180, H = T.hero, W = T.repeater, B = T.bow, J = T.jar, mix = (a, k) => a[0] + (a[1] - a[0]) * k, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Hero {
  constructor(S) {
    this.S = S; this.cards = {}; this.leverR = 0; this.pos = v3(H.x, 0, H.z);
    S.input.on('cancel', () => this.unload()); addEventListener('pointercancel', e => { if (e.pointerId === S.input.sr?.id) this.unload(); }, true);          // 暫停、切走、手指被系統收走：拉到一半的弓放掉，不射
  }
  // 選卡停住的時候放開手指：也不算放箭
  letGo() { const i = this.S.input; if (this.draw > 0 && !(i.device === 'kb' ? i.isDown('shoot') : i.aimStick.active || i.sr?.id != null)) this.unload(); }
  unload() { if (this.draw > 0) this.c?.stopUpper(.1); this.draw = 0; this.tapLeft = 0; this.tapQ = null; this.jarAim = null; }
  async load() {
    const { chars, engine: E, physics } = this.S; await chars.define('hero', { url: 'hero.glb', scale: H.scale, dummy: { gear: 'hero', detail: 2, color: 0x9c3b2e } });
    chars.tune('dodge', { invuln: H.dodge.inv }); chars.tune('kick', { hit: [[H.kick.pre, H.kick.hitEnd]] });
    // 武器：手上的和背上的各一組，換武器只切換顯示
    const get = async f => (await chars._gear('gear/' + f)) || new THREE.Group(), hand = new THREE.Group(), back = new THREE.Group(), G1 = this.gun = { hand, back, std: await get('off_repeater.glb'), ten: await get('off_repeater10.glb'), bow: await get('off_firebow.glb'), sc: carries(SAVE.load().gear.equipped) ? await get('off_scatter.glb') : null };
    hand.add(G1.std, G1.ten); if (G1.sc) hand.add(G1.sc); G1.levers = []; const copy = (g, x, y, z, rx, ry, rz) => { const m = g.clone(); m.position.set(x, y, z); m.rotation.set(rx, ry, rz, 'ZYX'); back.add(m); return m; };          // 背上的掛點：+z 朝外、+y 朝上。先轉成平貼著背，再斜掛（ZYX），才不會一頭戳進身體、一頭戳出披風
    G1.backStd = copy(G1.std, 0, -.05, .05, 1.5, 0, -.6); G1.backTen = copy(G1.ten, 0, -.05, .05, 1.5, 0, -.6); if (G1.sc) G1.backSc = copy(G1.sc, 0, -.05, .05, 1.5, 0, -.6); G1.backBow = copy(G1.bow, 0, -.03, .035, 0, 1.57, -.62);
    // 飛行中的箭：一種 1 個 draw call。墨繪用深墨色拖尾，另外兩種用亮的
    const art = E.art.name, tint = art === 'paint' ? [1.1, .75, .45] : art === 'cel' ? [1.15, 1.05, .8] : [2.2, 1.9, 1.5], mat = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    for (const [k, c, t, w] of [['bolt', tint, 1.5, .04], ['fbolt', art === 'real' ? [5, 1.7, .5] : [1.7, .7, .2], 2.1, .07], ['farrow', art === 'real' ? [6, 2, .5] : [1.8, .75, .2], 3.4, .12]]) { const m = physics.view(k, boltGeo(t, w), mat(c), 120); m.userData.artSkip = true; m.renderOrder = 4; }
    // 地上的瞄準線：從腳邊往外淡，兩側是散布範圍
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { a: { value: 0 }, s: { value: .1 }, c: { value: new THREE.Color(1, .93, .75) }, t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=vec2(position.x*2.,position.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float a,s,t;uniform vec3 c;varying vec2 u;void main(){float z=u.y,x=abs(u.x)*.3,w=s*z+.007;float e=smoothstep(.0034,.0012,abs(x-w))*.6,d=smoothstep(.004,.0015,x)*step(.5,fract(z*12.-t))*.7;float k=(e+d)*smoothstep(.05,.11,z)*smoothstep(1.,.35,z);gl_FragColor=vec4(c,k*a);if(gl_FragColor.a<.01)discard;}' })); this.line.renderOrder = 3; this.line.userData.artSkip = true; this.line.frustumCulled = false; this.line.scale.set(9.6, 1, 16); E.stage.add(this.line);
    this.dot = new THREE.Mesh(new THREE.RingGeometry(.3, .42, 4, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: .9, depthWrite: false, depthTest: false, toneMapped: false })); this.dot.renderOrder = 6; this.foot = new THREE.Mesh(footGeo(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })); this.foot.renderOrder = 3;          // 腳下：青白細圈，缺口朝射擊方向。要比深度，腳和袍子才會蓋在圈上面
    this.gauge = footGauge(this.foot, B); this.foot.frustumCulled = false; this.foot.userData.artSkip = true; E.stage.add(this.foot); this.lamp = new THREE.Object3D(); E.stage.add(this.lamp); E.art.lamp?.(this.lamp, { size: .42, radius: 5.5 }); this.dot.userData.artSkip = true; this.dot.frustumCulled = false; E.stage.add(this.dot);
  }
  reset() {
    const { chars, input, rig } = this.S; if (!this.c) { const c = this.c = chars.spawn('hero', { x: H.x, z: H.z, yaw: Math.PI / 2 }); c.attach({ group: G.PLAYER, mass: 4, r: .36 }); slim(c, /tunic|body|boots|skirt|legs|^hero(?!_hair)/); settleGrip(c.root); mergeSkinned(c.root); input.bufferClock = c.clock; c.on('step', e => { if (this.speed > 1) this.S.fx.step(c.pos, { power: .8 }); this.S.sfx.play('stepDirt', { pos: c.pos, vol: .35 }); }); }
    const c = this.c; c.warp(H.x, 0, H.z, Math.PI / 2); c.body.vel.set(0, 0, 0); c.body.kb.set(0, 0, 0); c.body.noHit = c.body.noPush = false; c.clock.clear(); c.aimAt(null); c.stopUpper(0); c.moveScale = 1; c.play('idle', { fade: 0 }); this.pos = c.pos;
    if (!this.geared) { this.geared = true; Promise.all([c.equip('main', this.gun.hand), c.equip('offhand', this.gun.bow), c.equip('back', this.gun.back)]).then(() => { for (const g of [this.gun.back, this.gun.bow, this.gun.hand]) g.traverse(o => { if (o.isMesh) { o.castShadow = false; if (o.userData.artOutline && o.parent.name === 'lever') o.visible = false; } }); for (const g of [this.gun.std, this.gun.ten, this.gun.sc]) { if (!g) continue; let n = 0; g.traverse(o => { if (o.isMesh && !o.userData.artOutline && o.name !== 'lever' && !n++) o.castShadow = true; }); } for (const g of [this.gun.backStd, this.gun.backTen, this.gun.backSc]) { if (!g) continue; const l = []; g.traverse(o => { if (o.userData.artOutline && o.visible) l.push(o); }); mergeRigid(g); for (const o of l) { o.visible = true; g.attach(o); } } this.gun.levers = [this.gun.std, this.gun.ten].map(joinLever); for (const g of [this.gun.hand, this.gun.bow, this.gun.back]) g.userData.ownInk = true; this.trim(); }); }
    Object.assign(this, { hp: H.hp, dead: false, armed: false, w: 'rep', ten: false, hasBow: false, bracer: false, ghostT: 0, guard: 0, mags: { rep: W.mag, bow: B.mag }, perfs: { rep: false, bow: false }, jars: J.start, jarCd: 0, jarAim: null, thr: null, swapT: 0, draw: 0, inFire: 0, ko: 0, reload: null, tapQ: null, cd: 0, st: '', stT: 0, dodgeCd: 0, kickCd: 0, inv: 0, hot: 0, spread: W.spread, held: 0, tapLeft: 0, shots: 0, hits: 0, perfects: 0, buff: { fire: 0, wood: 0, rest: 0 }, cards: {}, rate: 0, aimYaw: Math.PI / 2, fireYaw: Math.PI / 2, aiming: false, lastAim: 9, speed: 0, hurtSum: 0, moveYaw: null, ring: 0, dodgeDir: { x: 1, z: 0 } });
    this.gearUp(); if (!c.root.userData.shade) this.trim(); this.show(); rig.look(c, true);
  }
  // 進關時穿著存檔裡的裝備。火箭弓：開場就有；火油罐：帶滿；力士護臂：踢擊加倍。別的兵器這一關用不到，借一把連弩
  gearUp() { const E = SAVE.load().gear.equipped; for (const s of ['helmet', 'chest', 'shoulder', 'bracer', 'cape']) this.wear(s, E[s]); this.bracer = E.bracer === 'bracer_lishi'; this.pickGun(); this.mags.rep = this.repMax; if (E.offhand === 'off_firebow' || E.offhand2 === 'off_firebow') this.hasBow = true; if (E.item === 'item_oiljar') this.jars = J.max; }
  // 手上是連弩還是散射弩：看存檔現在帶著什麼
  pickGun() { this.sc = !!this.gun.sc && scattered(SAVE.load().gear.equipped); }
  /** 穿上或脫下一件（id 給 null）。ask 是最後一次要的；worn 是真的掛在身上的；on 是那一件的零件和有沒有整理好（raw）。沒載到、或沒整理好的，再要一次會重做 */
  wear(slot, id) {
    if (!id || !GLB.has(id)) id = null; const q = (this.ask ||= {})[slot] ||= { no: 0, id: null, run: null }, on = (this.on ||= {})[slot]; if (q.run && q.id === id) return q.run; this.worn ||= {};
    if (!q.run && q.id === id && (this.worn[slot] ?? null) === id) { if (on?.raw) this.neat(slot); if (on?.raw || !this.tidy) this.trim(); return Promise.resolve(); }
    q.id = id; const no = ++q.no, run = q.run = this.change(slot, id).finally(() => { if (no !== q.no) return; q.run = null; this.trim(); }); return run;
  }
  // 還在等檔案的有幾格。被後來的蓋過去的那幾次不算，才不會拖住整理
  get putting() { let n = 0; for (const k in this.ask) if (this.ask[k].run) n++; return n; }
  async change(slot, id) { const c = this.c; try { if (id) await c.equip(slot, `gear/${id}.glb`); else c.unequip(slot); } catch (e) { console.warn('[hero] 裝備沒穿好', slot, id, e); } this.settle(slot, id); }
  // 對帳：身上那件跟記的不一樣，才是真的換了。換掉的舊件只在這裡收一次；被後來蓋過去的那次什麼都沒換，就什麼都不收
  settle(slot, id) {
    const c = this.c, was = this.on[slot], now = c.equipped[slot] || null; if ((was?.eq || null) === now) return; if (was) scrap(was.eq.parts); this.on[slot] = now && { eq: now, raw: true }; this.worn[slot] = now ? id : null; c.mats = null; if (now) this.neat(slot);
  }
  // 一件裝備自己的幾塊先合起來。合不起來就照原樣一塊一塊畫，下次再試
  neat(slot) { const o = this.on[slot]; if (!o?.raw) return; try { for (const p of o.eq.parts) { p.traverse(q => { if (q.isMesh) q.castShadow = false; }); mergeRigid(p); } mergeGear(o.eq.parts); o.raw = false; } catch (e) { console.warn('[hero] 裝備沒合好', slot, e); } this.c.mats = null; }
  /* 換了衣服（幾件一起換就等最後一件）：外框、影子、布料各合成一次畫完。停住的時候（選卡、戰吼、結算、剛開局）一口氣做完；打鬥中每格最多做 2.5 毫秒，全部算好才換上去，手機不會頓一下。
     穿披風時背上的兵器掛在披風外面（披風最厚的地方離背 .14） */
  trim() { const b = this.gun.back, on = this.caped; b.position.z = on ? .1 : 0; b.rotation.x = on ? -.12 : 0; this.tidy = false; if (this.putting) return; this.job = fitSteps(this.S.engine, this.c.root); if (this.calm) this.work(); }
  get calm() { const S = this.S; return S.held() || S.posing || S.over || S.engine.paused || !(S.director.t > .3); }
  work() {
    const root = this.c.root, calm = this.calm; if (!this.job) { if (this.shade0) this.reghost(); return; }
    try { if (!slice(this.job, calm ? 1e9 : 2.5)) return; this.tidy = true; } catch (e) { unjoin(root); console.warn('[hero] 合不起來，先一件一件畫', e); } this.job = null; this.c.mats = null; this.shade0 = true; if (calm) this.reghost();
  }
  // 殘影的輪廓：衣服、手上和背上的東西變了就重接一次（每件縮好的都記著，不到 1 毫秒）
  reghost() { this.shade0 = false; try { if (this.c) remakeGhost(this.S.fx, this.c.root); } catch (e) { console.warn('[hero] 殘影沒做好，用舊的', e); } }
  // 披風真的掛在身上了沒：背上的兵器、腰上的罐子都看這個
  get caped() { return !!this.c?.equipped.cape; }
  // 手上正拿著罐子（還沒脫手）：罐子、弩、弩的外框都看這個
  get jarUp() { return !!this.thr && !this.dead && !this.S.posing; }
  get clock() { return this.c.clock; }
  // 手上這把的彈匣、數字
  get mag() { return this.mags[this.w]; } set mag(v) { this.mags[this.w] = v; }
  get perfect() { return this.perfs[this.w]; } set perfect(v) { this.perfs[this.w] = v; }
  get magMax() { return this.w === 'bow' ? B.mag : this.repMax; }
  get use() { return this.w === 'rep' ? this.vol?.use || 1 : 1; }
  // 一次射一排的：十矢連弩、散射弩。都不是就是 null（連弩一支一支射）
  get vol() { return this.ten ? T.ten : this.sc ? T.scatter : null; }
  get repMax() { return this.vol?.mag || W.mag; }
  // 手上這把打得到多遠
  get reach() { return this.w === 'bow' ? B.range : this.vol?.range || W.range; }
  // 卡「玩火」：站在火裡加倍
  get power() { return (this.buff.fire > 0 ? 1 + T.parts.fire : 1) * (this.perfect ? 1 + T.perfect.bonus : 1) * (this.cards[11] && this.inFire > 0 ? 2 : 1); }
  show() { const g = this.gun, r = this.w === 'rep', a = this.armed; g.std.visible = a && r && !this.vol; g.ten.visible = a && r && this.ten; g.bow.visible = a && !r; g.backStd.visible = a && !r && !this.vol; g.backTen.visible = a && !r && this.ten; if (g.sc) { g.sc.visible = a && r && this.vol === T.scatter; g.backSc.visible = a && !r && this.vol === T.scatter; } { const l = r && this.vol?.range || W.range; this.line.scale.set(l * .6, 1, l); } g.backBow.visible = a && r && this.hasBow; this.shade0 = true; this.S.hud?.weapon(); }
  arm() { this.armed = true; this.show(); this.S.sfx.play('equip'); }
  getBow() { if (this.hasBow) return; this.hasBow = true; this.mags.bow = B.mag; this.show(); window.__t.log('getBow', {}); }
  swap() { if (!this.hasBow || this.swapT > 0 || !this.armed) return; this.w = this.w === 'rep' ? 'bow' : 'rep'; this.swapT = B.swap; this.reload = null; this.draw = 0; this.tapLeft = 0; this.tapQ = null; this.rate = 0; this.c.stopUpper(.08); this.show(); this.S.sfx.play('equip', { pitch: this.w === 'bow' ? 2 : 0 }); this.S.hud.pop('swap', 'gold'); window.__t.log('swap', { to: this.w }); if (this.mag < this.use) this.startReload(true); }
  addJar(n = 1) { this.jars = Math.min(J.max, this.jars + n); this.S.hud.jars(); }
  // 卡「彈無虛發」：退回射出這支箭的那把。lot 是那一次扳機扣掉幾支，同一次齊射合起來不會退超過這個數
  refund(lot, p) { if (!lot || lot.left <= 0) return; const max = lot.w === 'bow' ? B.mag : this.repMax; if (lot.mags[lot.w] >= max) return; lot.left--; lot.mags[lot.w]++; if (p) this.flyBack(p); }
  // 箭飛回來：一串藍點從敵人回到手上，裝填鈕亮一下
  flyBack(p) {
    const { fx, sfx, hud, engine: E } = this.S, h = this.pos, dx = h.x - p.x, dz = h.z - p.z; for (let i = 0; i < 8; i++) { const k = i / 8; fx.p?.(fx.K.mote, p.x + dx * k, 1.25 + Math.sin(k * 3.14) * .8, p.z + dz * k, dx * 1.2, .3, dz * 1.2, 1.9, .55, k * .22, BLUE, BLUE); } fx.number(1, v3(h.x + .5, 1.7, h.z), { key: 'ammo', color: '#7fe0ff' });
    const t = E.time.real.t; if (t - (this.rfT ?? -9) > .15) { this.rfT = t; sfx.play('pickup', { vol: .55, pitch: 7 }); hud.pop('reload', 'gold'); }
  }
  onCard(no) { if (no === 5) { this.ten = true; this.mags.rep = T.ten.mag; if (this.w === 'rep') this.reload = null; this.show(); window.__t.log('evolve', { id: 'ten' }); } }
  onKill() { if (this.cards[20] && ++this.ko % T.cards.feed[0] === 0) { this.heal(T.cards.feed[1]); this.S.fx.heal(v3(this.pos.x, 0, this.pos.z), { ch: this.S.zh.show('補') }); this.S.sfx.play('heal', { vol: .7 }); } }
  // 現在朝哪邊（聽懂判定用）：瞄準方向，沒在瞄就看移動方向
  heading() { return this.aiming ? this.aimYaw : this.moveYaw; }
  tick() {
    const { input, rig, foes, physics } = this.S, c = this.c, dt = c.clock.dt, b = c.body, touch = input.device !== 'kb'; if (this.S.posing) { this.thr = null; b.vel.x = b.vel.z = 0; return; }
    for (const k of ['cd', 'dodgeCd', 'kickCd', 'inv', 'jarCd', 'swapT', 'inFire', 'ghostT', 'guard']) this[k] = Math.max(0, this[k] - dt); if (this.cd < 1e-9) this.cd = 0;          /* 一格一格減會剩一點點零頭，害下一箭晚一格 */ this.stT += dt; for (const k in this.buff) if (this.buff[k] > 0) this.buff[k] -= dt; if (this.buff.rest > 0 && (this.restT = (this.restT ?? 1) - dt) <= 0) { this.restT = 1; this.heal(T.parts.restTick, false); }
    if (this.dead) { this.thr = null; b.vel.x = b.vel.z = 0; return; }
    this.aura(dt);
    // ── 方向 ──
    const m = rig.dir(input.move), ml = Math.min(1, input.move.len), moving = ml > .05; this.moveYaw = moving ? Math.atan2(m.x, m.z) : null; const A = input.aimStick; let firing = false, pull = false;
    if (!touch) { const p = rig.groundAt(input.pointer.x, input.pointer.y, 1.1); if (p) { this.aimYaw = Math.atan2(p.x - c.pos.x, p.z - c.pos.z); this.mouse = p; } this.aiming = true; pull = firing = input.isDown('shoot'); }
    else { const down = input.sr?.id !== null && input.sr?.id !== undefined; if (A.active) { const q = rig.dir({ x: A.x, y: A.y }); this.aimYaw = Math.atan2(q.x, q.z); } else if (down && !this.aiming) this.aimYaw = c.yaw; this.aiming = A.active || down; firing = A.firing && A.active; pull = this.aiming; if (this.aiming && !this.wasAim) window.__t.log('firstFrame', { id: 'aim' }); }
    this.wasAim = this.aiming; let tapped = false; if (input.take('shoot', { kind: 'tap' }) && !this.st) { tapped = true; this.tapQ = { w: this.w, t: .3 }; } if (this.tapQ && ((this.tapQ.t -= dt) < 0 || this.tapQ.w !== this.w || this.st)) this.tapQ = null; if (this.tapQ && this.ready) { this.tapQ = null; this.tapFire(); }          /* 短點跟按住一樣要等：換好武器、冷卻過了、沒在裝填。等 0.3 秒內輪不到就算了 */ if (this.w === 'bow') firing = false;
    // ── 輔助瞄準：±9° 內的敵人，實際射擊方向以每秒 240° 轉過去 ──
    let want = this.aimYaw, tgt = null; if (touch && this.aiming) { let bd = T.aim.assist * D; for (const f of foes.list) { const p = f.c.pos, dx = p.x - c.pos.x, dz = p.z - c.pos.z, d = Math.hypot(dx, dz); if (d > this.reach || d < .4) continue; const e = Math.abs(wrapPi(Math.atan2(dx, dz) - this.aimYaw)); if (e < bd && physics.sees(c.pos.x, 1.2, c.pos.z, p.x, 1.2, p.z)) { bd = e; tgt = f; } } }
    if (tgt) { const q = lead(c.pos, tgt.c.pos, tgt.c.body.vel, this.w === 'bow' ? mix(B.speed, clamp(this.draw / B.full)) : this.vol?.speed || W.speed); want = Math.atan2(q.x - c.pos.x, q.z - c.pos.z); } const lim = T.aim.turn * D * STEP, off = wrapPi(want - this.aimYaw), cur = wrapPi(this.fireYaw - this.aimYaw); this.fireYaw = Math.abs(cur) > T.aim.assist * D * 1.3 ? this.aimYaw : this.aimYaw + cur + clamp(wrapPi(off - cur), -lim, lim);
    if (this.aiming) { rig.aim.x = Math.sin(this.aimYaw); rig.aim.z = Math.cos(this.aimYaw); } else rig.aim.x = rig.aim.z = 0;
    // ── 指令：翻滾 > 踢 > 裝填 ──
    if (this.armed || this.S.director.t > .5) {
      if (this.st !== 'dodge' && this.dodgeCd <= 0 && (!this.st || this.stT > .2) && input.take('dodge', { within: .25 })) this.dodge(moving ? m : { x: Math.sin(c.yaw), z: Math.cos(c.yaw) });
      else if (!this.st && this.kickCd <= 0 && input.take('kick', { within: .2 })) this.kick(moving && !this.aiming ? m : null);
      if (input.take('reload', { within: .1 })) this.pressReload(); if (input.take('swap', { within: .2 })) this.swap();
    }
    this.jarInput(input, rig, touch);
    // ── 移動 ──
    let sp = 0; if (this.st === 'dodge') { const K = H.dodge; if (this.stT >= K.sec) { this.st = ''; b.vel.x = b.vel.z = 0; if (this.cards[19]) { this.ghostT = T.cards.ghost; this.cd = Math.min(this.cd, .03); this.S.sfx.play('charge', { vol: .6, pitch: 9 }); this.S.fx.dustRing(v3(c.pos.x, 0, c.pos.z), 1.2); } } else { const k = this.stT / K.sec, s = K.dist / K.sec * (1.45 - .9 * k); b.vel.x = this.dodgeDir.x * s; b.vel.z = this.dodgeDir.z * s; if ((this.gh = (this.gh || 0) - dt) <= 0) { this.gh = .07; this.S.fx.ghost(c.root); } } }
    else if (this.st === 'kick') { const K = H.kick; b.vel.x *= .86; b.vel.z *= .86; if (!this.kicked && this.stT >= K.pre) this.kickHit(); if (this.stT >= K.sec) { this.st = ''; } }
    if (!this.st) { sp = ((firing || this.draw > 0) && this.armed && !this.reload ? H.moveFire : H.move) * ml * (this.inFire > 0 && this.cards[10] ? T.cards.fireRun : 1); b.vel.x = m.x / (Math.hypot(m.x, m.z) || 1) * sp; b.vel.z = m.z / (Math.hypot(m.x, m.z) || 1) * sp; }
    this.speed = Math.hypot(b.vel.x, b.vel.z); const E = T.camp, lx = E.w / 2 - E.edge, lz = E.d / 2 - E.edge; if (Math.abs(c.pos.x) > lx) { c.pos.x = clamp(c.pos.x, -lx, lx); } if (Math.abs(c.pos.z) > lz) c.pos.z = clamp(c.pos.z, -lz, lz);
    // ── 射擊 ──
    if (this.w === 'bow') this.bowTick(dt, pull, tapped, touch);
    if (firing && this.armed && !this.st && !this.reload && this.swapT <= 0) { this.held += dt; if (this.mag < this.use) this.startReload(true); else if (this.cd <= 0) this.shoot(); } else if (!firing) { this.held = 0; this.rate = 0; } if (this.held > 0 && this.cards[2]) this.rate = Math.min(.9, this.rate + .15 * dt);
    if (this.tapLeft > 0 && this.ready) { if (this.mag >= this.use) { this.tapLeft--; this.shoot(this.tapYaw); } else { this.tapLeft = 0; this.startReload(true); } }
    this.spread = firing && this.held > 0 ? Math.min(W.spreadMax, W.spread + (W.spreadMax - W.spread) * clamp(this.held / W.spreadSec)) : Math.max(W.spread, this.spread - (W.spreadMax - W.spread) / W.spreadBack * dt);
    this.ticking(dt); this.pose(dt, firing); const lr = .1 + (this.leverR - .1) * Math.exp(-22 * dt); if (Math.abs(lr - this.leverR) > .001) { this.leverR = lr; for (const t of this.gun.levers) t(lr); }
  }
  // 卡片正在生效，一眼看得到：玩火、不怕火時腳下冒火（不怕火是金色），替身那一秒拖著影子
  aura(dt) {
    const K = this.cards, { fx, sfx } = this.S, p = this.pos, hot = this.inFire > 0 && (K[10] || K[11]); if (hot && !this.wasHot) { sfx.play('charge', { vol: .5, pitch: 4 }); fx.dustRing(v3(p.x, 0, p.z), 1.5); } this.wasHot = hot;
    if ((this.auT = (this.auT || 0) - dt) > 0) return; this.auT = .06; if (hot) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, r = .45 + Math.random() * .2; fx.p?.(K[11] ? fx.K.flame : fx.K.mote, p.x + Math.cos(a) * r, .2 + Math.random() * .5, p.z + Math.sin(a) * r, 0, 2.6, 0, K[11] ? .9 : 1.8, .7); if (K[10]) fx.p?.(fx.K.mote, p.x + Math.cos(a + 2) * r, .3, p.z + Math.sin(a + 2) * r, 0, 3, 0, 1.6, .6, 0, GOLD, GOLD); }
    if (this.guard > 0) for (let i = 0; i < 2; i++) { const a = this.guard * 11 + i * 3.14; fx.p?.(fx.K.mote, p.x + Math.cos(a) * .8, .3 + (i ? this.guard : 1 - this.guard) * 1.4, p.z + Math.sin(a) * .8, 0, .6, 0, 1.6, .4, 0, BLUE, BLUE); }          // 護身：兩點藍光繞著身體轉
    if (this.ghostT > 0 && this.st !== 'dodge') { if ((this.gh = (this.gh || 0) - .06) <= 0) { this.gh = .1; fx.ghost(this.c.root); } const a = Math.random() * 6.28; fx.p?.(fx.K.mote, p.x + Math.cos(a) * .5, .2, p.z + Math.sin(a) * .5, 0, 3.4, 0, 1.7, .5, 0, BLUE, BLUE); }
  }
  pose(dt, firing) {
    const c = this.c, b = c.body; if (this.st === 'dodge' || this.st === 'kick') { c.aimAt(null); return; } this.lastAim = this.aiming || this.tapLeft > 0 ? 0 : this.lastAim + dt; const aimUp = this.armed && this.lastAim < .35;
    const face = this.tapLeft > 0 ? this.tapYaw : this.fireYaw; if (aimUp) { if (this.speed > .3 || Math.abs(wrapPi(face - c.yaw)) > .5) c.face(Math.sin(face), Math.cos(face), 16); c.aimAt(face); if (!this.reload && this.w === 'rep' && !c.isPlaying('aim', 'shoot', 'throw')) c.play('aim', { part: 'upper', fade: .08 }); }
    else { c.aimAt(null); if (c.over && !['reload', 'pickup', 'throw', 'bowShoot'].includes(c.over.name)) c.stopUpper(.14); if (this.speed > .3) c.face(b.vel.x, b.vel.z, 14); }
    if (c.base.loop || c.canCancel) c.locomote(b.vel.x, b.vel.z);
  }
  // 這一刻射得出去嗎（按住和短點共用）
  get ready() { return this.armed && !this.st && !this.reload && this.swapT <= 0 && this.cd <= 0; }
  tapFire() { if (!this.armed) return; const { foes } = this.S, y = this.lastAim < 1 ? this.aimYaw : this.c.yaw, f = foes.nearest(this.pos.x, this.pos.z, Math.min(T.aim.tapRange, this.reach), y, T.aim.tapHalf, true); this.tapYaw = f ? Math.atan2(f.c.pos.x - this.pos.x, f.c.pos.z - this.pos.z) : y; if (this.w === 'bow') { this.draw = 0; if (this.mag > 0 && !this.reload) this.loose(this.tapYaw, 0); } else this.tapLeft = this.vol ? 1 : T.aim.tapBolts; window.__t.log('tapfire', {}); }
  shoot(yaw = this.fireYaw) {
    const { physics, engine: E, fx, sfx, rig, input } = this.S, c = this.c, K = this.cards, ten = this.ten, N = this.vol, sc = N && !ten; this.cd = 1 / ((N ? N.rate : W.rate) * (1 + this.rate) * (this.ghostT > 0 ? T.cards.ghostRate : 1)); this.mag -= this.use; this.shots++; const lot = { mags: this.mags, w: this.w, left: this.use }, touch = input.device !== 'kb', set = [], n1 = K[1] || 0, hot = !!K[11] && this.inFire > 0; let burst = false;
    if (ten) { const n = N.arrows + n1 * 2; for (let i = 0; i < n; i++) set.push(((i + .5) / n - .5) * N.fan); }
    else if (sc) { burst = !!n1 && this.shots % (n1 > 1 ? 3 : 5) === 0; const n = N.arrows + (burst ? 2 : 0) + (this.buff.wood > 0 ? 2 : 0); for (let i = 0; i < n; i++) set.push((i - (n - 1) / 2) * N.fan / 2 * (n > 3 ? .7 : 1)); }
    else { set.push(0); if (n1 && this.shots % (n1 > 1 ? 3 : 5) === 0) { set.push(-5, 5); burst = true; } } if (this.buff.wood > 0 && !sc) set.push(-T.parts.wood, T.parts.wood);
    const fireman = !!K[8], dmg = W.dmg * this.power * (N ? N.dmg : 1) * (fireman ? T.cards.fireDmg : 1), fire = this.buff.fire > 0 || fireman || hot, big = (this.perfect ? K[3] ? 1.6 : 1.25 : 1) * (burst ? 1.5 : 1) * (hot ? 1.6 : 1) * (this.ghostT > 0 ? 1.3 : 1);          // 箭變大變亮＝這一箭有加成
    const ox = c.pos.x, oz = c.pos.z, r = .08 + (touch ? T.aim.touchR : 0), far = sc ? N.range - r : Infinity;          // 散射弩：箭頭離你超過射程就不算打到（箭從前方 .75 公尺起飛，最後一步也不多給）
    for (const o of set) { const a = yaw + (E.rand(-1, 1) * (ten ? .5 : sc ? 1 : this.spread) + o) * D, x = Math.sin(a), z = Math.cos(a), v = (N?.speed || W.speed) * (N ? E.rand(.94, 1.04) : 1); physics.shoot({ x: c.pos.x + x * .75, y: 1.28, z: c.pos.z + z * .75, vx: x * v, vy: 0, vz: z * v, r, life: sc ? (far - .75) / v + STEP : (N?.range || W.range) / v, mask: G.ENEMY, kind: fire ? 'fbolt' : 'bolt', pierce: this.perfect && K[3] ? (ten ? N.pierce : sc ? 1 : 2) : 0, scale: big * (sc ? .8 : 1), data: { dmg, fire: fire && (this.buff.fire > 0 || fireman), hot, ten, lot, push: N?.knock }, onHit: (h, s) => h.body ? Math.hypot(h.x - ox, h.z - oz) > far + 1e-6 || this.S.foes.bolt(h.body.owner.data, s, h) : Math.hypot(s.pos.x - ox, s.pos.z - oz) <= far + 1e-6 && this.S.camp.shot(h.solid?.owner, h, s.dir) }); }
    // 後座：鏡頭往反方向頂、弩臂回彈、槍口亮一下
    const x = Math.sin(yaw), z = Math.cos(yaw), p = v3(c.pos.x + x * .95, 1.3, c.pos.z + z * .95); rig.shakePx(N ? N.recoil : W.recoil, N ? .11 : .07, { x: -x, z: -z }); c.flinch(-x, -z, N ? .8 : .28); if (!this.thr) c.play('shoot', { part: 'upper', fade: .02 }); this.leverR = .5; for (const t of this.gun.levers) t(.5); fx.p?.(fx.K.mote, p.x, p.y, p.z, x * 3, .4, z * 3, N ? 2 : 1.1, .6); if (N) { fx.dust(v3(c.pos.x, 0, c.pos.z), { r: .5, n: 2, dir: v3(-x, 0, -z) }); sfx.play('scatter', { pos: c.pos, vol: sc ? .55 : .7, pitch: sc ? 3 : 0 }); }
    if (burst) { fx.p?.(fx.K.cross, p.x, p.y, p.z, 0, 0, 0, 1.1, .8); sfx.play('scatter', { pos: c.pos, vol: .45, pitch: 4 }); } if (K[2] && this.rate > .2) for (let i = 0; i < 1 + this.rate * 3; i++) fx.p?.(fx.K.spark, p.x, p.y, p.z, x * 5 + (Math.random() - .5) * 5, 1 + Math.random() * 2, z * 5 + (Math.random() - .5) * 5, .9 + this.rate * .6, .8);          /* 越按越快：聲音越來越高、火星越來越多 */
    sfx.play('crossbow', { pos: c.pos, pitch: 1 + E.rand(-.04, .04) + this.rate * 7, vol: set.length > 1 ? 1 : .8 }); if (this.shots === 1 || N || this.mag % 6 === 0) window.__t.log('shoot', { mag: this.mag, n: set.length }); if (this.mag < this.use) this.startReload(true);
  }
  // ── 火箭弓 ── 按著拉、放開射；0.8～1.0 秒放開是完美放箭
  bowTick(dt, pull, tapped, touch) {
    const c = this.c, { sfx, fx } = this.S; for (const s of this.S.physics.shots.live) if (s.kind === 'farrow') fx.p?.(fx.K.flame, s.pos.x, s.pos.y, s.pos.z, 0, .5, 0, .8 + s.scale * .3, .5);
    if (!this.armed || this.st || this.reload || this.swapT > 0) { this.draw = 0; return; }
    if (pull && this.mag <= 0) return void this.startReload(true);
    if (pull && this.cd <= 0) {
      if (!this.draw) { c.play('bowDraw', { part: 'upper', fade: .06 }); sfx.play('charge', { vol: .35, pitch: 5 }); } const was = this.draw; this.draw = Math.max(1e-4, was + dt);
      if (was < B.good[0] && this.draw >= B.good[0]) { sfx.play('chargeReady', { vol: .7 });          /* 拉滿的閃光在腳下的圈（footGauge），不蓋住弓 */ this.S.input.vibrate(12); window.__t.log('full', {}); }
    } else if (this.draw > 0 && !pull) { const t = this.draw; this.draw = 0; if (!tapped) this.loose(this.fireYaw, t); }
  }
  loose(yaw, t) {
    const { physics, engine: E, sfx, rig, input, fx } = this.S, c = this.c, k = clamp((t - B.min) / (B.full - B.min)), good = t >= B.good[0] && t <= B.good[1] + 1e-6, touch = input.device !== 'kb'; if (t > B.shake) yaw += E.rand(-1, 1) * B.shakeDeg * D; this.mag--; this.shots++; this.cd = .18; this.lastAim = 0;
    const dmg = mix(B.dmg, k) * (good ? B.goodMul : 1) * this.power * (this.cards[8] ? T.cards.fireDmg : 1), v = mix(B.speed, k), x = Math.sin(yaw), z = Math.cos(yaw);
    for (const o of this.buff.wood > 0 ? [0, -T.parts.wood, T.parts.wood] : [0]) { const a = yaw + o * D, X = Math.sin(a), Z = Math.cos(a); physics.shoot({ x: c.pos.x + X * .8, y: 1.3, z: c.pos.z + Z * .8, vx: X * v, vy: 0, vz: Z * v, r: .12 + (touch ? T.aim.touchR : 0), life: B.range / v, mask: G.ENEMY, kind: 'farrow', pierce: Math.round(mix(B.pierce, k)) - 1, scale: (.9 + k * .7) * (this.cards[11] && this.inFire > 0 ? 1.4 : 1), data: { dmg, k, good, hot: !!this.cards[11] && this.inFire > 0, knock: mix(B.knock, k) }, onHit: (h, s) => h.body ? this.S.foes.farrow(h.body.owner.data, s, h) : this.S.camp.shot(h.solid?.owner, h, s.dir) }); }
    c.play('bowShoot', { part: 'upper', fade: .02 }); c.flinch(-x, -z, .3 + k * .6); rig.shakePx(2 + 2 * k, .1, { x, z }); sfx.play('bow', { pos: c.pos, pitch: k * -2 }); if (k > .4) sfx.play('rocket', { pos: c.pos, vol: .5 }); if (good) { sfx.play('perfect', { vol: .6 }); fx.dash(c.pos, { x: -x, z: -z }); } window.__t.log('shoot', { bow: +t.toFixed(2), good, dmg: Math.round(dmg) }); if (this.mag <= 0) this.lastArrow();
  }
  // 最後一支箭：放箭的動作先播完（弓弦才會彈），裝填照樣開始算；第一次用完會亮一下「換」鈕
  lastArrow() {
    this.startReload(true, .22); if (this.toldSwap) return; this.toldSwap = true; const b = this.S.input.button('swap'); b.set({ glow: true }); this.S.after(3, () => b.set({ glow: false }), this.S.engine.time.real); window.__t.log('empty', {});
  }
  // ── 火油罐 ── 點一下丟 6 公尺；按住拖看拋物線，放開才丟；電腦按右鍵丟到滑鼠
  jarInput(input, rig, touch) {
    const Q = this.S.jars, ok = this.armed && this.jars > 0 && this.jarCd <= 0 && !this.thr && this.st !== 'dodge', P = this.pos, A = input.aim('jar'), lim = (x, z) => Q.clampLand(P, x, z);
    if (A && ok) { const d = rig.dir({ x: A.x, y: A.y }), l = Math.hypot(d.x, d.z) || 1, r = J.min + (J.far - J.min) * clamp((A.len - .2) / .8); this.jarAim = lim(P.x + d.x / l * r, P.z + d.z / l * r); } else if (!A && !touch) this.jarAim = null;
    if (!touch && this.mouse) { if (ok && input.take('jar', { within: J.early })) { const x = this.mouse.x - P.x, z = this.mouse.z - P.z, l = Math.hypot(x, z) || 1, r = clamp(l, J.min, J.far); this.throwJar(lim(P.x + x / l * r, P.z + z / l * r)); } input.take('jar', { kind: 'up' }); return; }
    const e = ok ? input.take('jar', { kind: 'up', within: J.early }) : null; if (!e) { if (!A) this.jarAim = null; return; }          // 冷卻中先按的留著等，太早的自己過期
    if (e.aimed) { const d = rig.dir({ x: e.x, y: e.y }), l = Math.hypot(d.x, d.z) || 1, r = J.min + (J.far - J.min) * clamp((Math.hypot(e.x, e.y) - .2) / .8); this.throwJar(this.jarAim || lim(P.x + d.x / l * r, P.z + d.z / l * r)); } else if (!e.aimed) { let y = this.aiming || this.lastAim < 1 ? this.aimYaw : this.c.yaw, r = J.tap; const f = this.S.foes.nearest(P.x, P.z, J.far - 1, y, this.aiming ? 20 : 60); if (f) { const q = lead(P, f.c.pos, f.c.body.vel, r / J.sec), x = q.x - P.x, z = q.z - P.z; y = Math.atan2(x, z); r = clamp(Math.hypot(x, z), J.min, J.far); } this.throwJar(lim(P.x + Math.sin(y) * r, P.z + Math.cos(y) * r)); } this.jarAim = null;
  }
  throwJar(to) { const c = this.c; if (this.dead || this.jars <= 0 || this.jarCd > 0 || this.thr || this.st === 'dodge') return; this.jars--; this.jarCd = J.cd; this.thr = { t: .13, to }; this.draw = 0; this.tapLeft = 0; if (!this.reload) c.play('throw', { part: 'upper', fade: .05, speed: 2.2 }); if (this.speed < .4) c.face(to.x - c.pos.x, to.z - c.pos.z); this.S.sfx.play('swingMid', { pos: c.pos, vol: .7 }); this.S.hud.jars(); window.__t.log('firstFrame', { id: 'jar' }); window.__t.log('throw', { x: +to.x.toFixed(1), z: +to.z.toFixed(1), left: this.jars }); }
  // ── 裝填 ── 金色區固定是真實時間 200 毫秒
  // wait 秒以後才播裝填的動作（計時不等）
  startReload(auto = false, wait = 0) { if (this.reload || !this.armed || this.mag >= this.magMax) return false; const bow = this.w === 'bow', dur = (bow ? B.reload : W.reload) * (this.cards[3] ? .5 : 1); this.draw = 0; this.reload = { t: 0, dur, jam: 0, judged: false, gold: 0, auto, wait }; if (!this.thr && !wait) this.loadPose(); this.S.sfx.play('reload', { vol: .8, pitch: 1.3 / dur }); window.__t.log('reload', { auto }); return true; }
  // 裝填的動作。正在丟罐就等脫手再播，從那時候的進度接下去；裝填計時照走
  loadPose() { const R = this.reload, bow = this.w === 'bow', v = (bow ? .55 : 1.3) / R.dur; this.c.play(bow ? 'pickup' : 'reload', { part: 'upper', fade: .08, speed: v, from: R.t * v }); }
  pressReload() {
    const R = this.reload, { sfx, fx, input, zh } = this.S; window.__t.log('firstFrame', { id: 'reload' }); if (!R) return void this.startReload(); if (R.judged) return; R.judged = true; const head = v3(this.pos.x, 2.3, this.pos.z);
    if (R.gold > 0) { this.mag = this.magMax; this.reload = null; this.perfect = true; this.perfects++; this.c.stopUpper(.08); sfx.play('reloadPerfect'); fx.word(zh.show('妙') + '!', head, { size: .75, color: 'gold', minPx: 28 }); fx.p?.(fx.K.cross, this.pos.x, 1.3, this.pos.z, 0, 0, 0, 1.2, 1); input.vibrate(18); this.S.hud.pop('reload', 'gold'); window.__t.log('perfect', { ok: true }); }
    else { R.jam = T.perfect.jam; sfx.play('jam'); fx.word(zh.show('卡') + '!', head, { size: .7, color: 'red', minPx: 28 }); this.S.hud.pop('reload', 'bad'); window.__t.log('perfect', { ok: false }); }
  }
  ticking(dt) {
    if (this.thr && (this.thr.t -= dt) <= 0) { const p = this.thr.to; this.thr = null; if (this.reload && !(this.reload.wait > 0) && !this.c.isPlaying('reload', 'pickup')) this.loadPose(); const s = Math.sin(this.c.yaw), k = Math.cos(this.c.yaw); this.S.jars.throw(v3(this.pos.x + s * .3 - k * .28, 2, this.pos.z + k * .3 + s * .28), p); }
    const R = this.reload; if (!R) return; if (R.wait > 0 && (R.wait -= dt) <= 0 && !this.thr) this.loadPose(); if (this.st === 'dodge') return; const k0 = R.t / R.dur; if (R.jam > 0) { R.jam -= dt; return; } R.t += dt; const k = R.t / R.dur;
    if (k0 < T.perfect.at && k >= T.perfect.at) { R.gold = T.perfect.real; R.open = true; } else if (R.gold > 0) R.gold -= STEP;                 // 這一段走真實時間
    if (k >= 1) { this.mag = this.magMax; this.perfect = false; this.reload = null; this.c.stopUpper(.1); this.S.sfx.play('equip', { vol: .5, pitch: 1.3 }); if (this.cards[3]) this.quick(); }
  }
  // 裝填變快、翻滾就裝滿：裝好那一下腰邊噴一圈亮光
  quick() { const { fx, sfx, hud } = this.S, p = this.pos; fx.p?.(fx.K.cross, p.x, 1.2, p.z, 0, 0, 0, 1.1, .8); for (let i = 0; i < 10; i++) { const a = i * .628; fx.p?.(fx.K.spark, p.x, 1.1, p.z, Math.cos(a) * 5, 1.5, Math.sin(a) * 5, 1, .8); } sfx.play('reloadPerfect', { vol: .5, pitch: 3 }); hud.pop('reload', 'gold'); }
  // ── 翻滾 ──
  dodge(d) {
    const { sfx, fx } = this.S, c = this.c, K = H.dodge, l = Math.hypot(d.x, d.z) || 1; this.st = 'dodge'; this.stT = 0; this.dodgeCd = K.cd; this.dodgeDir = { x: d.x / l, z: d.z / l }; this.tapLeft = 0; this.draw = 0; this.gh = 0; c.face(d.x, d.z); c.aimAt(null); c.stopUpper(0); c.moveScale = 0; c.play('dodge', { fade: .05, speed: .46 / K.sec * .92 }); sfx.play('dodge', { pos: c.pos }); fx.dash(c.pos, d); window.__t.log('firstFrame', { id: 'dodge' });
    if (this.cards[18] && this.mag < this.magMax) { this.mag = this.magMax; this.reload = null; this.perfect = false; this.quick(); }
  }
  // ── 踢 ──
  kick(d) {
    const { foes, sfx } = this.S, c = this.c; let yaw = d ? Math.atan2(d.x, d.z) : this.aiming ? this.aimYaw : c.yaw; const f = foes.nearest(c.pos.x, c.pos.z, H.kick.range + .8, yaw, 75); if (f) yaw = Math.atan2(f.c.pos.x - c.pos.x, f.c.pos.z - c.pos.z);
    this.st = 'kick'; this.stT = 0; this.kicked = false; this.kickCd = this.cards[14] ? 0 : H.kick.cd; this.kickYaw = yaw; this.tapLeft = 0; this.draw = 0; c.yaw = yaw; c.aimAt(null); if (!this.reload) c.stopUpper(0); c.moveScale = 1; c.play('kick', { fade: .04, part: this.reload ? 'lower' : 'full' }); sfx.play('swingMid', { pos: c.pos, vol: .7, pitch: 1.1 }); window.__t.log('firstFrame', { id: 'kick' });
    const toe = v3(); this.S.fx.trail((a, b) => { c.boneWorld('toeR', b); c.boneWorld('shinR', toe); a.lerpVectors(toe, b, .55); }, this.cards[14] ? { power: 2.2, dur: .26, color: '#ff9a2a' } : { power: 1.2, dur: .2, color: '#ffffff' });
  }
  kickHit() {
    this.kicked = true; const { physics, foes, camp, director } = this.S, c = this.c, dx = Math.sin(this.kickYaw), dz = Math.cos(this.kickYaw), l = physics.fan(c.pos.x, 0, c.pos.z, dx, dz, H.kick.range, H.kick.arc / 2 * D); window.__t.log('kick', { n: l.length }); for (const h of l) { const f = h.owner.data; if (!f.gone && f.st !== 'die') { const ax = dx * .6 + h.nx * .4, az = dz * .6 + h.nz * .4, q = Math.hypot(ax, az); foes.kicked(f, { x: ax / q, z: az / q }); } } if (l.length) director?.onKick();
    for (const q of camp.boxes) if (q.alive && Math.hypot(q.x - c.pos.x, q.z - c.pos.z) < H.kick.range + .3 && Math.abs(wrapPi(Math.atan2(q.x - c.pos.x, q.z - c.pos.z) - this.kickYaw)) < 1) camp.smash(q, { x: dx, z: dz });
  }
  // ── 受傷 ── 回傳有沒有打到
  hurt(v, dir, by, push = 0) {
    if (this.guard > 0 && !this.dead && by === 'archer') this.S.foes.ping(v3(this.pos.x - dir.x * .5, 1.25, this.pos.z - dir.z * .5), -dir.x, -dir.z); if (this.dead || this.inv > 0 || this.S.won) return false; const K = H.dodge; if (this.st === 'dodge' && this.stT >= K.inv[0] && this.stT <= K.inv[1]) { window.__t.log('dodged', { by }); return false; } const { fx, sfx, input, rig, engine: E } = this.S, c = this.c, l = Math.hypot(dir.x, dir.z) || 1, x = dir.x / l, z = dir.z / l;
    v = this.lose(v, by); this.inv = H.hurtInv; c.flash(0xff5040, .1); c.flinch(x, z, 1.6); if (push) c.body.push(x, z, push); if (this.S.flash('hurt')) fx.edge('#d8261c', .22, .8); fx.hit(v3(c.pos.x - x * .3, 1.2, c.pos.z - z * .3), v3(-x, .2, -z), 1, 'blunt', { dir: v3(x, 0, z), color: ['#ffd0a0', '#c83020'] }); sfx.play('bodyHit', { pos: c.pos, pitch: .8 }); rig.shakePx(6, .16, { x, z }); input.vibrate(40); E.time.hitstop([c], .04); window.__t.log('hurt', { v, by, hp: this.hp }); if (this.hp <= 0) this.die(x, z); return true;
  }
  // 拼成字的護身：幾秒內打不痛，身邊一圈藍光
  shield(sec) { this.guard = sec; this.inv = Math.max(this.inv, sec); }
  // 所有扣血都走這裡。直式左右看得窄，同樣的玩家每分鐘多受四成傷，打折拉平；小數留著，顯示時才取整
  lose(v, by) { if (this.S.engine.size.portrait) v *= H.portrait; this.hp = Math.max(0, this.hp - v); this.hurtSum += v; this.by = by; this.S.hud.hurt(); return v; }
  singe(v, own) { if (this.dead || this.cards[10] || this.guard > 0 || this.S.won) return; if (!((this.singN = (this.singN || 0) + 1) % 2)) { this.S.sfx.play('ignite', { vol: .35 }); this.c.flash(0xff8030, .06); } this.lose(v, own ? 'fire' : 'flame'); if (this.hp <= 0) this.die(0, 1); }
  heal(v, show = true) { const a = Math.min(H.hp - this.hp, v); if (this.dead || a <= 0) return; const was = Math.ceil(this.hp); this.hp += a; this.S.hud.hurt(); const up = Math.ceil(this.hp) - was; if (show && up > 0) this.S.fx.number(up, v3(this.pos.x, 2, this.pos.z), { color: '#7dff9a' }); }
  die(x, z) { this.dead = true; this.thr = null; const c = this.c; c.aimAt(null); c.stopUpper(0); c.yaw = Math.atan2(-x, -z); c.moveScale = 1; c.play('knockdown', { fade: .05 }); c.body.vel.x = c.body.vel.z = 0; this.S.onLost('hero'); }
  frame(dt) {
    { const on = !this.jarUp, h = this.gun.hand; if (on !== h.visible) { h.visible = on; this.shade0 = true; } } this.work(); if (this.geared) { (this.pull ||= bowString(this.c, this.gun.bow))(dt); (this.nock ||= bowArrow(this))(dt); }          // 丟油罐的那隻手先放開弩，脫手就拿回來
    const c = this.c, r = c.root.position; this.foot.position.set(r.x, .05, r.z); this.foot.visible = !this.dead && !this.S.posing; this.gauge(dt, this.dead ? 0 : this.draw); { const Y = this.aiming || this.lastAim < .35 ? this.fireYaw : c.root.rotation.y, a = this.foot.rotation.y; this.foot.rotation.y = a + wrapPi(Y - a) * Math.min(1, dt * 16); } this.lamp.position.set(r.x, 1.5, r.z); const on = this.aiming && this.armed && !this.dead && this.st !== 'dodge', L = this.line, u = L.material.uniforms; u.a.value += ((on ? .5 : 0) - u.a.value) * Math.min(1, dt * 18); L.visible = u.a.value > .02; u.s.value = Math.tan((this.w === 'bow' ? 1.6 - 1.4 * clamp(this.draw / B.full) + (this.draw > B.shake ? 4 : 0) : this.vol ? this.vol.fan / 2 : this.spread) * D); u.t.value += dt * 2.2; L.position.set(r.x, .06, r.z); L.rotation.y = this.fireYaw;
    const kb = this.S.input.device === 'kb', p = this.mouse; this.dot.visible = on; if (on) { const far = kb && p ? 0 : Math.min(7.5, this.reach - 1), full = this.draw >= B.good[0] && this.draw <= B.good[1]; this.dot.material.color.set(full ? 0xffd040 : this.draw > 0 ? 0xffa060 : 0xfff0c8); this.dot.position.set(kb && p ? p.x : r.x + Math.sin(this.fireYaw) * far, .1, kb && p ? p.z : r.z + Math.cos(this.fireYaw) * far); this.dot.rotation.y = kb ? 0 : this.fireYaw; this.dot.scale.setScalar(this.w === 'bow' ? .9 : .72 + this.spread * .07); }
  }
}
const BLUE = [.45, 1.5, 2], GOLD = [2, 1.5, .5];

// 弓弦：拉弓時中點黏著右手，放箭彈回去抖兩下，取消就鬆回去（原稿 chars/src/comic/bow_string.js；弓的 GLB 要有變形 draw）
const _bs = new THREE.Vector3(), _bi = new THREE.Matrix4();
function bowString(c, g) {
  const M = []; let z0 = -.122, len = .4, k = 0, a = 0, t = 0, on = false, shot = false;
  g.traverse(o => { if (o.userData.string) [z0, len] = o.userData.string; if (o.morphTargetDictionary?.draw !== undefined && !o.userData.artOutline) M.push(o); });
  return dt => {
    const m = M[0], n = c.over?.name; if (!m || !g.visible) return; let v = 0;
    if (n === 'bowDraw') { c.boneWorld('weaponR', _bs); m.updateWorldMatrix(true, false); _bs.applyMatrix4(_bi.copy(m.matrixWorld).invert()); v = clamp((z0 - _bs.z) / len) * clamp((.16 - Math.hypot(_bs.x, _bs.y)) / .08); on = true; }          // 手還沒搭到弦上（離中線 16 公分外）就不拉
    else { if (on) { on = false; a = k; t = 0; shot = n === 'bowShoot'; } if (a) { t += dt; const q = t - .02; v = !shot ? a * Math.exp(-25 * t) : q < 0 ? a * -q / .02 : -.16 * a * Math.exp(-12 * q) * Math.sin(88 * q); if (t > .45) a = v = 0; } }
    if (v !== k) { k = v; for (const o of M) o.morphTargetInfluences[o.morphTargetDictionary.draw] = v; }
  };
}

// 搭在弦上的火箭：拉弓時長出來、跟著弦往後，箭尖冒火花，放手就收掉（原稿 chars/src/comic/bow_arrow.js；箭做在弓的 GLB 裡）。要在弓弦之後叫
const _ba = new THREE.Vector3();
function bowArrow(h) {
  const g = h.gun.bow, M = []; let tip = null, on = 0, t = 0;
  g.traverse(o => { if (o.userData.arrow) tip = o.userData.arrow; if (o.morphTargetDictionary?.arrow !== undefined && !o.userData.artOutline) M.push(o); });
  return dt => {
    const m = M[0]; if (!m) return; const d = m.morphTargetDictionary, show = g.visible && h.draw > 0 && !h.dead && h.c.over?.name === 'bowDraw', v = show ? Math.min(1, on + dt / .06) : 0, k = Math.max(0, m.morphTargetInfluences[d.draw]);
    if (v || on) for (const o of M) { o.morphTargetInfluences[d.arrow] = v; o.morphTargetInfluences[d.nock] = v * k; } on = v;
    if (v === 1 && tip && (t += dt) > .033) { t = 0; const { fx } = h.S, [a, b] = tip; m.updateWorldMatrix(true, false); _ba.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k - .06).applyMatrix4(m.matrixWorld); fx.p?.(fx.K.flame, _ba.x, _ba.y, _ba.z, 0, .4, 0, .5, .3); }
  };
}
