// 筆戰三國 A 關・動作砍殺：接線、波次、鏡頭、連擊與氣勢。主角在 hero.js、敵人在 foes.js、數字在 tune.js。
import { createEngine, THREE, STEP, clamp, wrapPi } from '../core/engine.js';
import { Input } from '../core/input.js';
import { CameraRig } from '../core/camera.js';
import { Physics } from '../core/physics.js';
import { CharLib } from '../core/char.js';
import { Ring } from '../core/ai-ring.js';
import { create as createFx } from '../core/fx.js';
import { createSfx } from '../core/sfx.js';
import * as zh from '../core/zh.js';
import { loadWorld } from '../world/world.js';
import { MODEL, RULE, RING, FIELD, HERO, CAM, BOSS } from './tune.js';
import { buildStage, ground } from './stage.js';
import { makeWaves } from './waves.js';
import { makeGladius, Arms, Cape, SHIELD } from './gear.js';
import { Hero } from './hero.js';
import { Foe } from './foes.js';
import { Hud, cacheGlyphs } from './hud.js';
import { hookTest } from './test.js';
import { wantsOpen, loadNames, defineFriends, heroFlag, playOpening } from './open.js';
import { writeLetter } from './letter.js';
import { G as IC, FX_FONT, ico, loadIcons } from './icon.js';

const engine = await createEngine({ title: '筆戰三國', art: 'real', time: 'dusk', shadowHalf: 13 }), nozh = engine.nozh;
await zh.load(); await loadIcons(); await loadNames(); const T = c => zh.show(c);
const physics = new Physics(engine, { gravity: RULE.gravity, ground, bounds: { x0: -FIELD.x, x1: FIELD.x, z0: FIELD.end, z1: FIELD.start + 1 } });
// 按鈕：閃和擋比設計稿多往外 14，才放得下兩顆攻擊鈕上方的招名預覽
const input = new Input(engine, { swipe: false, buttons: [
  { id: 'L', text: T('斬'), size: 92, x: 58 - 12, y: 58 - 12, key: 'KeyJ', mouse: 0, pad: 2, color: '#e0703a' },
  { id: 'H', text: T('劈'), size: 76, x: 152 - 12, y: 46 - 8, key: 'KeyK', mouse: 2, pad: 3, color: '#b8402e' },
  { id: 'D', text: T('閃'), size: 72, x: 46 - 8, y: 168 - 12, key: 'Space', pad: 0, color: '#3f7fc1' },
  { id: 'B', text: T('擋'), size: 72, x: 148 - 12, y: 152 - 12, key: ['KeyL', 'ShiftLeft', 'ShiftRight'], pad: [4, 5], color: '#4e9f6d' },
  { id: 'Z', text: T('字'), lookup: true, size: 56, x: 28, top: 28, color: '#2d6f96' },
  { id: 'M', text: '', icon: ico('pause', 26), size: 56, left: 28, top: 28, color: '#5a4636', pad: 9 },
] });
input.on('down', id => { if (id === 'M') engine.pause(); });
const rig = new CameraRig(engine, { mode: 'follow', input, physics, dist: CAM.dist, pitch: CAM.pitch, aimLead: CAM.mid, portrait: { dist: CAM.tall, fov: 72 } }); rig.auto = false;
const chars = new CharLib(engine, { physics, shadows: 6 }), sfx = createSfx({ rng: () => Math.random() });
engine.on('gesture', () => { sfx.music.start(.3); });

const g = window.__g = { THREE, engine, physics, input, rig, chars, sfx, zh, foes: [], arrows: new Set(), startZ: 23.5, zone: { z0: FIELD.gates[0], z1: FIELD.start }, opt: { num: (() => { try { return localStorage.getItem('bz3.a.num') !== '0'; } catch { return true; } })() }, shoutCd: 0, section: 'open', left: 0, crowdLit: false,
  after: (s, fn, c) => engine.after(s, fn, c?.clock || c),
  tag(ch, c, color) { return g.fx.tag(nozh ? zh.icon(ch) || ch : ch, o => o.set(c.root.position.x, c.root.position.y + 2.2 * c.scale, c.root.position.z), { h: ch === '破' ? .8 : .5, color }); },
  arrowFrom() { for (const a of g.arrows) return { pos: { x: a.pos.x - a.vel.x, z: a.pos.z - a.vel.z } }; return null; },
  shout(f, t) { if (g.waves.off) return; g.shoutCd = 2.2; g.hud.say(f, T(t)); sfx.play('shout', { pos: f.pos, vol: .7 }); },
  // 任兩下攻擊打到的時間至少差 0.45 秒：玩家擋得完一下再擋下一下
  due: [], clearTo(sec) { const t = engine.time.world.t; g.due = g.due.filter(d => d > t - .5); return !g.due.some(d => Math.abs(d - t - sec) < RING.gap); },
  camBack() { const B = g.boss ? CAM.boss : CAM; rig.set({ pitch: B.pitch, dist: B.dist, portrait: { dist: B.tall } }, .35); g.wide = false; },
  // 成詞：詞軌閃金、命中點炸出大字、鼓聲
  idiom(r, p, foe) {
    const w = r.done.zh, ic = [...w].map(c => nozh ? zh.icon(c) || c : c).join(''), first = r.first; g.fx.idiom(nozh ? ic : w, { x: p.x, y: Math.max(p.y, g.hero.pos.y + 1.3) + .95, z: p.z }, { size: r.idiom ? 1.05 : .8, hold: .45 }); g.wordAt = { it: g.fx.items[g.fx.items.length - 1], t: .9, dx: p.x - g.hero.pos.x, dz: p.z - g.hero.pos.z, up: r.move === '沖天' || r.move === '掄起' }; g.fx.nums = g.fx.nums.filter(n => n.crit); g.fx.items = g.fx.items.filter(i => i.st !== 'word' && !(i.st === 'pop' && !i.n)); g.hud.hush(); sfx.play('idiom'); sfx.play('drum', { level: 3 }); g.hud.gold(first); g.score.idiom(w, r.idiom); window.__t.log('word', { word: w, first }); g.hud.done(w); g.hud.hideShow({ 橫掃千軍: 'qian', 一刀兩斷: 'duan' }[w] || '-');
    if (first && r.idiom) { g.hud.newMove(T('新招！')); sfx.play('newMove'); } if (r.idiom) g.fx.screen({ lines: .5, dur: .22, at: p });
  },
  killed(f) { const p = { x: f.pos.x, y: f.pos.y + 1, z: f.pos.z }; g.fx.kill(p, f.last || { x: 0, y: 1, z: 0 }, { level: 2 }); sfx.play('kill', { pos: p }); g.score.kill(); window.__t.log('death', { id: f.id, type: f.type }); g.waves.dead(f); },
  spawn(kind, x, z, o = {}) { const f = new Foe(g, kind, x, z, o); g.foes.push(f); return f; },
  lose(by) { const w = g.waves, cp = w.cp; w.deaths[cp] = (w.deaths[cp] || 0) + 1; window.__t.log('lose', { cp, by: by?.kind, n: w.deaths[cp] }); engine.time.slow(.2, .6, {}); sfx.play('gong'); sfx.music.stinger('lose'); g.hud.uncall(); g.after(1.2, () => g.hero.st === 'dead' && g.hud.lose(true, by), engine.time.real); },
  retry() { g.hud.lose(false); g.fx.clear(); engine.time.reset(); g.chain.reset(); g.hud.railSet([]); g.hud.uncall(); g.score.reset(); g.waves.restart(); },
  finish(b, dir) { g.section = 'finish'; window.__t.log('section', { name: 'finish' }); b.c.face(-dir.x, -dir.z); b.c.play('death', { fade: .05 }); b.b.push(dir.x, dir.z, 8); rig.kill(b.c, { dur: 1.2 }); sfx.play('gong'); sfx.music.stinger('win'); for (const f of g.foes) if (f !== b && f.alive) f.kill(); g.after(2.4, () => { g.section = 'result'; window.__t.log('section', { name: 'result' }); g.hud.win(true); }, engine.time.real); },
  // 下戰書：世界停下來，拼完就登場
  letter() { g.letterOut = null; const h = g.hero, S = g.scene = { tick() { h.b.vel.x = h.b.vel.z = 0; h.c.locomote(0, 0); } }; h.stopCharge(); h.st = 'free'; h.mv = null; h.c.stopUpper(.1); input.show(false); writeLetter(g).then(v => { if (g.scene !== S) return; g.scene = null; input.show(true); g.letterOut = v; g.waves.start('bossIntro'); }); },
};

// ───────── 連擊與氣勢 ─────────
g.score = { combo: 0, t: 0, val: 0, idle: 0, best: 0, kills: 0, killT: 0, killN: 0, lastW: '', rep: 0, words: {},
  total: 0, add(v, why) { this.val = clamp(this.val + v, 0, 400); this.idle = 0; }, get rank() { return Math.min(4, Math.floor(this.val / 100)); },
  hit(m, key, n, o) { this.combo += n; this.best = Math.max(this.best, this.combo); this.t = RULE.combo; this.idle = 0; if (o.first) { this.val = clamp(this.val + (o.air ? RULE.rank.air : m.light ? RULE.rank.light : 6) + (o.weak ? RULE.rank.weak : 0), 0, 400); g.hero.ink = Math.min(100, g.hero.ink + 3 * [1, 1.1, 1.25, 1.4, 1.6][this.rank]); } this.total += o.dmg || 0; g.hud.combo(this.combo, this.total); if (key === 'L1' || key === 'L2') g.hud.done('L'); },
  idiom(w, full) { this.rep = w === this.lastW ? this.rep + 1 : 0; this.lastW = w; this.words[w] = (this.words[w] || 0) + 1; this.add(full ? RULE.rank.idiom[Math.min(2, this.rep)] : 10); g.hero.ink = Math.min(100, g.hero.ink + 6); },
  hurt() { this.combo = this.total = 0; this.t = 0; this.val = Math.max(0, this.val - 100); g.hud.combo(0); }, reset() { this.combo = this.total = this.val = 0; g.hud.combo(0); },
  kill() { this.kills++; this.killN = this.killT > 0 ? this.killN + 1 : 1; this.killT = .7; if (this.killN === 5) { const f = g.hero.nearest(12); if (f) g.shout(f, '他不是一個人嗎？！'); } },
  tick(dt) { if (this.killT > 0) this.killT -= dt; if (this.t > 0 && (this.t -= dt) <= 0) { this.combo = this.total = 0; g.hud.combo(0); } this.idle += dt; if (this.idle > 2) this.val = Math.max(0, this.val - RULE.rank.decay * dt); g.ring.melee = g.boss ? 1 : this.rank >= 3 ? 3 : RING.melee; const r = this.rank; g.hud.rank(r, r >= 4 ? 1 : this.val % 100 / 100, r > (this._r || 0)); if (r > (this._r || 0)) sfx.play('charge', { vol: .4 }); this._r = r; } };

g.waves = makeWaves(g);
g.count = () => { g.left = g.waves.alive + g.waves.queue.length; };

// ───────── 肉包：走過去就吃 ─────────
g.dropMeat = () => { if (g.meat) return; const h = g.hero.pos, m = g.meat = new THREE.Group(), c = engine.mat('cloth', { color: '#f3e4c8' }), b = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8, 0, 6.3, 0, 1.75), c), k = new THREE.Mesh(new THREE.ConeGeometry(.07, .08, 7), c); k.position.y = .2; m.add(b, k); b.castShadow = true; m.position.set(clamp(h.x + 3.5, -9, 9), .35, h.z - 5); engine.stage.add(m); m.userData.tag = g.fx.tag(nozh ? IC.bun : '包', o => o.set(m.position.x, .95, m.position.z), { h: .34, color: 'gold' }); };
g.tickMeat = dt => { const m = g.meat; if (!m) return; m.rotation.y += dt * 1.5; const h = g.hero; if (h.alive && Math.hypot(m.position.x - h.pos.x, m.position.z - h.pos.z) < 1.1 && h.hp < HERO.hp) { h.hp = Math.min(HERO.hp, h.hp + 300); g.fx.heal(h.pos, { ch: nozh ? IC.heart : '癒' }); sfx.play('heal', { pos: h.pos }); m.userData.tag.remove(); m.removeFromParent(); g.meat = null; } };

engine.define('fight', {
  async load() {
    await chars.init(); const W = g.W = await loadWorld(['mai', 'cao', 'juma', 'dun', 'daqi', 'zha', 'wanglou', 'men', 'zhangpeng', 'huopen', 'yuanshan', 'shu', 'shu2', 'kushu', 'shi1', 'shi2', 'liangche', 'liangdai', 'caodui', 'muxiang'], { art: engine.art }); await chars.define('hero', { url: MODEL.hero, dummy: { gear: 'none', detail: 2, color: 0x9c3b2e } }); await chars.define('boss', { url: MODEL.boss, dummy: { gear: 'soldier', detail: 2, color: 0x55502a } }); await defineFriends(g); for (const [id, url] of [['banditS', MODEL.shield], ['banditA', MODEL.archer]]) await chars.define(id, { url, crowd: true, max: 8, dummy: { gear: 'none', detail: 1.1, oneMaterial: true } }); await chars.define('bandit', { url: MODEL.foot, crowd: true, max: 16, dummy: { gear: 'none', detail: 1.1, oneMaterial: true } });
    g.fx = createFx(engine.scene, engine.camera, engine.art.name === 'grey' ? 'real' : engine.art, { ground, font: FX_FONT }); { const scr = g.fx.screen.bind(g.fx), big = g.flashes = []; g.bigFlash = () => { const now = engine.time.real.t; while (big.length && (now - big[0] > 1 || now < big[0])) big.shift(); if (big.length && now - big[big.length - 1] < .05) return true; if (big.length >= 3 || now - (big[big.length - 1] ?? -9) < .3) return false; big.push(now); return true; }; g.fx.screen = (o = {}) => { let f = (o.flash || 0) * .55; if (f > .04 && !g.bigFlash()) f = 0; scr({ ...o, flash: f, dur: f ? Math.min(o.dur ?? .2, .18) : o.dur }); }; }   // 光敏感安全：大面積閃光一秒最多三次
    g.fx.onPunch = (x, y, s) => engine.post?.punch?.(x, y, s); await g.fx.preload('勢如破竹一刀兩斷橫掃千軍一飛沖天從天而降以牙還牙反擊掄起閃擋包癒天破斷掃0123456789'); g.fx.prewarm(engine.renderer); g.stage = await buildStage(engine, W, physics, engine.rng, { nozh }); this.arms = new Arms(engine, W, 16); await this.warm();
  },
  enter() {
    g.ring = new Ring(engine, { center: null, camera: rig, ...RING }); g.chain = zh.Chain({ tree: 'a_slash', onBreak: () => g.hud?.break() }); const h = g.hero = new Hero(g); g.ring.center = h.c; input.bufferClock = h.clock; rig.look(h.c, true);
    h.c.blade = [.14, .9]; h.c.equip('main', MODEL.main).catch(() => h.c.equip('main', makeGladius())).then(() => { for (const p of h.c.equipped.main?.parts || []) if (p.geometry && p.scale.x === 1 && !p.isSkinnedMesh && g.big !== p) { g.big = p; p.scale.setScalar(MODEL.mainScale); } }); g.cape = new Cape(engine, h.c); this.arms.attach(g.foes); this.aimShield();
    // 腳下淡白環：現在會打誰。四人以上圍過來時，主角腳下的大圈＝「掃」
    const ringMesh = (a, b, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.userData.artSkip = true; m.renderOrder = 5; m.visible = false; engine.stage.add(m); return m; }; this.mark = ringMesh(.52, .6, .55); this.sweep = ringMesh(RULE.crowd - .14, RULE.crowd, .5); this.sweepTag = g.fx.tag(nozh ? zh.icon('掃') : '掃', o => o.set(h.root.position.x, h.root.position.y + 2.5, h.root.position.z), { h: .5, color: 'white' }); this.sweepTag.visible = false;
    g.hud ||= new Hud(g); zh.bindInput(input); engine.onTick(() => this.late(), 60); g.flag = heroFlag(g, -6.2, 18.4); hookTest(g); if (wantsOpen(engine.q)) { g.section = 'open'; playOpening(g).then(o => { this.begin(false); if (!o.quick) g.after(.2, () => g.hud.sub('', '我完全不知道剛才發生什麼事。不過，我好像有名字了。', 'I have no idea what just happened. But I think I have a name.', 3.6), engine.time.real); }); } else this.begin(true);
  },
  begin(cam) {
    const h = g.hero; g.waves.start('wave1');
    // 第一秒：鏡頭從側前方甩到背後，這段時間就能動、能砍
    if (cam && !engine.q.has('nocam')) rig.shot({ target: h.c, dist: 4.2, pitch: 9, side: 118, orbit: -88, fov: 48, dur: .55, in: .01, out: .8 }); g.after(.5, () => { const f = g.foes.find(f => f.kind === 'lead') || g.foes[0]; if (f) { g.shoutCd = 0; g.shout(f, '他一個人而已！'); } }); g.after(1.7, () => g.hud.hint('L', 'L', 2.4));
  },
  // 讀取畫面還蓋著的時候，把所有東西先畫過一次：第一刀才不會卡
  async warm() {
    const f = g.fx, p = new THREE.Vector3(0, 1, 18), n = { x: 0, y: .2, z: 1 }, cam = engine.camera; cam.position.set(0, 3, 24); cam.lookAt(p); cam.updateMatrixWorld(); const c = [chars.spawn('hero', { z: 18 }), chars.spawn('bandit', { x: 1, z: 18 }), chars.spawn('boss', { x: -1, z: 18 }), chars.spawn('guan', { x: -2, z: 18 }), chars.spawn('zhang', { x: 2, z: 18 }), chars.spawn('banditS', { x: 1.5, z: 18 }), chars.spawn('banditA', { x: -1.5, z: 18 })]; await c[3].equip('main', MODEL.guanBlade); await c[2].equip('main', MODEL.bossBlade); c[2].flash(0xffffff, .1); await c[0].equip('main', MODEL.main).catch(() => c[0].equip('main', makeGladius()));
    f.hit(p, n, 5, 'flesh', { dir: n, crit: true }); f.kill(p, n, { level: 2 }); f.block(p, n, 2); f.parry(p, n); f.shieldBreak(p, n); f.crack(p, { r: 2, level: 4 }); f.inkMark(p, { r: 2 }); f.dustRing(p, 2); f.launch(p); f.heal(p); f.tell(p); f.number(120, p, { crit: true }); f.idiom('勢如破竹', p); f.char('閃', p); f.edge(undefined, .5); f.screen({ flash: .3, lines: .5, dur: .3, at: p }); f.ghost(c[0].root); f.warn({ shape: 'line', pos: p, dir: n, time: 1 }); f.warn({ shape: 'fan', pos: p, dir: n, r: 2, time: 1 }); f.warn({ shape: 'circle', pos: p, r: 2, time: 1 }); f.tell(p, 'danger'); f.trail((a, b) => { a.set(Math.random(), 1, 18); b.set(Math.random(), 2, 18); }, { power: 4 }); f.arrow({ pos: p, vel: { x: 1, y: 0, z: 0 }, g: 0 }); c[0].flash(0xffffff, .1);
    for (const k of Object.values(this.arms.kinds)) for (const m of k.l) { m.count = 1; m.visible = true; m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1, 18)); }
    // 腳下的圈、肉包打到一半才出現：材質先編譯好（留著不 dispose，著色器才不會被丟掉）
    const pre = this.pre = new THREE.Group(), pm = (m, shadow) => { const o = new THREE.Mesh(new THREE.SphereGeometry(.2, 6, 4), m); o.position.copy(p); o.castShadow = shadow; o.userData.artSkip = !shadow; pre.add(o); }; pm(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false, toneMapped: false }), false); pm(engine.mat('cloth', { color: '#f3e4c8' }), true); pm(engine.mat('cloth', { color: '#f3e4c8' }), false); engine.stage.add(pre);
    for (let i = 0; i < 4; i++) { chars._frame(.016, 1); f.update(.016, .016); await engine.warm(); } await cacheGlyphs([...'勢如破竹一刀兩斷橫掃千軍一飛沖天從天而降以牙還牙反擊掄起衝鋒劈'].map(c => nozh ? zh.icon(c) || '□' : c).concat('□'), engine.art.name === 'grey' ? 'real' : engine.art.name);
    f.clear(); for (const x of c) x.remove(); pre.removeFromParent();
  },
  // 用防守姿勢反推盾該怎麼掛在前臂上，正面才會朝前
  aimShield() { const c = chars.spawn('bandit', { x: 0, z: -80 }); c.play('block', { fade: 0 }); c._stale = c._now = true; c._place(0, 1); c._pose(1); const i = c.lib && this.arms.kinds.shield.i, f = c.wm[i], p = new THREE.Vector3().setFromMatrixPosition(f), q = new THREE.Matrix4().compose(new THREE.Vector3(p.x * .55, p.y + .02, p.z + .24), new THREE.Quaternion().setFromEuler(new THREE.Euler(-.08, .12, 0)), new THREE.Vector3(1.04, 1.04, 1.04)); SHIELD.copy(f).invert().multiply(q); this.arms.kinds.shield.off.copy(SHIELD); c.remove(); },
  tick(dt) {
    const h = g.hero; if (g.scene) return g.scene.tick(dt); if (g.shoutCd > 0) g.shoutCd -= dt; h.tick(dt); for (const f of g.foes) f.tick(dt); for (let i = g.foes.length; i--;) if (g.foes[i].gone) { g.foes[i].remove(); g.foes.splice(i, 1); } g.waves.tick(dt); g.tickMeat(dt); g.score.tick(STEP);
    // 弱點字：寡不敵眾 → 掃；場上亮著的字會在按鈕預覽裡標色
    let near = 0, near6 = 0; const hot = new Set(); for (const f of g.foes) { if (!f.alive) continue; const d = f.dist; if (d < RULE.crowd && f !== g.boss) near++; if (d < 6) near6++; if (f.weak && d < 11) hot.add(f.weakCh); } g.crowdLit = near >= RULE.crowdN; if (g.crowdLit) hot.add('掃'); g.chain.setHot([...hot]); this.near6 = near6;
    // 鏡頭：出招時不自動轉；敵人全在畫面外時，慢慢幫忙轉過去
    if (!this.bossCam()) this.fightCam();
    const wide = near6 >= RULE.wideAt; if (h.st !== 'air' && !g.boss && wide !== g.wide) { g.wide = wide; rig.set(wide ? { dist: CAM.dist + RULE.wide[0], pitch: CAM.pitch + RULE.wide[1], portrait: { dist: CAM.tall + RULE.wide[0] } } : { dist: CAM.dist, pitch: CAM.pitch, portrait: { dist: CAM.tall } }, .5); }
    if (this.k = (this.k || 0) + 1, this.k % 30 === 0) sfx.music.intensity(clamp(.25 + g.score.rank * .14 + near * .05));
  },
  fightCam() {
    const h = g.hero, free = h.st === 'free' && h.t > .8; rig.auto = free; if (rig.lockOn) rig.lock(null); const alive = g.foes.filter(f => f.alive && f.st !== 'dead'); if (alive.length && !alive.some(f => f.seat.onScreen && f.dist < 14) && !rig._shot) { this.lost = (this.lost || 0) + STEP; if (this.lost > .7) { const f = h.nearest(30); if (f) { const a = wrapPi(Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z) - rig.yaw); rig.yaw += clamp(a * .06, -.028, .028); } } } else this.lost = 0;
    // 主角會擋住正前方的人：目標剛好在正前方時，鏡頭慢慢偏開一點，看得到刀砍在誰身上
    const L = h.target, near1 = L?.alive && !rig._shot && h.st !== 'dead' && L.dist < 4.5; if (!near1) { rig.aim.x = rig.aim.z = 0; return; }
    const dx = L.pos.x - h.pos.x, dz = L.pos.z - h.pos.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, d / 1.2) / d; rig.aim.x = dx * k; rig.aim.z = dz * k; const a = wrapPi(Math.atan2(dx, dz) - rig.yaw), w = CAM.side * Math.PI / 180 - Math.abs(a);
    if (h.st !== 'free' || input.move.len < .3) { if (w > .01) rig.yaw -= (a > .14 ? 1 : -1) * Math.min(.014, w * .07); else if (Math.abs(a) > 1.25) rig.yaw += Math.sign(a) * Math.min(.014, (Math.abs(a) - 1.25) * .06); }      // 太偏就慢慢轉回來
  },
  // 敵將戰：鏡頭在主角後方，兩個人都看得到；主角偏一邊，不會擋住敵將
  bossCam() {
    const b = g.boss, h = g.hero; if (!b?.alive || !g.section.startsWith('boss')) return false; rig.auto = false; rig.aim.x = rig.aim.z = 0; const dx = b.pos.x - h.pos.x, dz = b.pos.z - h.pos.z, d = Math.hypot(dx, dz) || .01, A = Math.atan2(dx, dz), a = wrapPi(A - rig.yaw); if (Math.abs(a) > .5 || !this.sgn) this.sgn = a >= 0 ? 1 : -1;
    const off = (8 + (CAM.boss.side - 8) * clamp((7 - d) / 4)) * Math.PI / 180, y = A - this.sgn * off, p = this.lk ||= { pos: { x: 0, y: 0, z: 0 } }; p.pos.x = h.pos.x + Math.sin(y) * d; p.pos.z = h.pos.z + Math.cos(y) * d; p.pos.y = Math.min(1.2, b.pos.y * .5); rig.lock(d > .5 ? p : null); const open = b.st === 'break'; if (open !== this.openCam && h.st !== 'air') { this.openCam = open; rig.set({ dist: CAM.boss.dist - (open ? 1 : 0), portrait: { dist: CAM.boss.tall - (open ? 1 : 0) } }, .4); } return true;
  },
  late() { if (!g.scene) g.hero.strike(); },
  frame(dt) {
    const h = g.hero, w = engine.time.world; g.fx.update(engine.paused ? 0 : w.fdt, engine.paused ? 0 : dt); g.hud.frame(engine.paused ? 0 : dt); sfx.listener(engine.camera, h.pos); sfx.speed(clamp(w._slow(w), .2, 1));
    const W = g.wordAt; if (W) { if ((W.t -= dt) <= 0) g.wordAt = null; else { const cam = engine.camera, q = h.root.position, V = W.it.p; V.set(q.x + W.dx * .5, q.y + 1.2, q.z + W.dz * .5).applyMatrix4(cam.matrixWorldInverse); const hh = -V.z * Math.tan(cam.fov * Math.PI / 360); V.y = hh * (1 - 2 * ((g.boss ? CAM.boss.word : CAM.word) - (W.up ? .06 : 0))) - W.it.size * .35; V.applyMatrix4(cam.matrixWorld); } } const T = h.target, m = this.mark; m.visible = !!T?.alive && h.alive; if (m.visible) { const p = T.c.root.position; m.position.set(p.x, ground(p.x, p.z) + .04, p.z); } const s = this.sweep, on = g.crowdLit && h.alive && h.st !== 'air'; s.visible = this.sweepTag.visible = on; if (on) { const p = h.root.position; s.position.set(p.x, p.y + .045, p.z); s.material.opacity = .34 + .2 * Math.sin(engine.time.real.t * 9); }
  },
  exit() { g.ring.dispose(); },
});
await engine.go('fight');
