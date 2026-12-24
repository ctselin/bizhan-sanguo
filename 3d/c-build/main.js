// 筆戰三國 C 關「一夜築城」：接引擎、開場 30 秒的腳本、自由建造、測試掛勾。
import { createEngine, THREE, Emitter, clamp } from '../core/engine.js';
import { Input } from '../core/input.js';
import { CameraRig } from '../core/camera.js';
import { Physics, G as GROUP } from '../core/physics.js';
import { CharLib } from '../core/char.js';
import { Flow } from '../core/flow.js';
import { Rings } from '../core/ground.js';
import { create as createFx } from '../core/fx.js';
import { createSfx } from '../core/sfx.js';
import * as zh from '../core/zh.js';
import { CAP, KEYS, G as GL, QUIP, cry, CRY_CHARS } from './data/glyphs.js';
import { START, NORTH, SLOTS, TUNE, BRIDGE, FLAG } from './data/level1.js';
import { World, height } from './world.js';
import { Build } from './build.js';
import { Player } from './player.js';
import { Foes } from './enemies.js';
import { Paths } from './path.js';
import { UI, BUTTONS } from './ui.js';
import { Shade } from './shade.js';
import { Night } from './night.js';
import { Flags } from './flags.js';
import { End } from './end.js';
import { GATES } from './data/waves.js';
import { loadBoss } from './boss.js';
import { warmHorses } from './horse.js';
import * as SAVE from '../core/save.js';
import { named } from '../core/name.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const engine = await createEngine({ title: '一夜築城', art: 'paint', time: 'day', shadowHalf: 16 }); await zh.load();
const physics = new Physics(engine, { ground: height, bounds: { x0: -29, x1: 29, z0: -29.5, z1: 29 } }), input = new Input(engine, { buttons: BUTTONS, holdTime: .15 }); zh.bindInput(input);
const CAM = { dist: 11.5, pitch: 50, fov: 45, lead: 2, look: .9, minPitch: 36, maxPitch: 70, zoomMin: 9, zoomMax: 18, portrait: { dist: 15.5, fov: 52, pitch: 54 } }, rig = new CameraRig(engine, { mode: 'free', input, physics, snap: 45, rotate: true, ...CAM });
const chars = new CharLib(engine, { physics, shadows: 0 }), sfx = createSfx(), fx = createFx(engine.scene, engine.camera, engine.art, { ground: height }); fx.onPunch = (x, y, s) => engine.post?.punch?.(x, y, s * .6); const ui = new UI(engine, input);

class Game extends Emitter {
  constructor() {
    super(); Object.assign(this, { engine, physics, input, rig, chars, sfx, fx, ui, G: GROUP, res: { 木: 2, 石: 0, 水: 0, 火: 0 }, found: new Set(), flagHp: FLAG, phase: 'start', step: 'chop', t: 0, sunT: null, sunMax: 1, tearing: false, over: false, squads: 0, eye: { pos: V(), x: 0, z: 0 } });
    this.world = new World(this); this.build = new Build(this); this.hero = new Player(this); this.foes = new Foes(this); this.paths = new Paths(this); this.night = new Night(this); this.end = new End(this); const p = SAVE.load().player; this.flagChar = p.src === 'default' || !p.flag ? '帥' : p.flag;
  }
  log(e, d) { window.__t.log(e, d); }
  // ── 材料 ──
  can(c) { for (const k in c) if (this.res[k] < c[k]) return false; return true; }
  pay(c) { if (!this.can(c)) { ui.poor(c); return false; } for (const k in c) this.res[k] -= c[k]; ui.res(); return true; }
  give(k, n, pos) { const v = Math.min(CAP[k], this.res[k] + n); this.log('give', { k, n }); this.res[k] = v; ui.res(); if (pos) ui.fly(k, n, pos); }
  ink(n) { this.hero.ink = clamp(this.hero.ink + n, 0, 100); }
  learn(ch, pos) { if (this.found.has(ch)) return; this.found.add(ch); this.log('found', { ch }); zh.seen(ch); if (pos) { fx.char(zh.nozh() ? '!' : zh.show(ch), V(pos.x, (pos.y || 1) + .9, pos.z), { level: 4, color: 'gold' }); ui.fly(ch, 1, pos, true); } sfx.play('uiOk', { level: 3 }); ui._paint(); this.emit('learn', ch); }
  no(why, q) { ui.no(why, q); sfx.play('uiWrong', { vol: .8 }); rig.shakePx(2, .15); }
  // 夜裡鏡頭拉遠、放低一點，遠處的人和旗子才看得到
  cam(sec = .35) { rig.set(this.night.on ? { ...CAM, dist: 14.5, pitch: 41, lead: 3, portrait: { ...CAM.portrait, dist: 18, pitch: 47 } } : { ...CAM }, sec); }
  hitFlag(d, c) { if (this.over || this.night.won) return; if (c?.data.squad?.rush) d += c.data.wave > 0 ? TUNE.rushHit : 4; this.flagHp = Math.max(0, this.flagHp - d); if (this.t - (this.flagT ?? -9) > 9) { this.flagT = this.t; ui.say('帥旗被打了，快回來！', 'They are hitting the flag! Come back!', 2.6); } sfx.play('hitWood', { pos: V(0, 1, 0), level: 3 }); fx.hit(V(0, 1.2, 0), V(0, 0, 1), 2, 'wood', { ink: false }); if (this.flagHp <= 0) this.end.lose(c); }
  // ── 合字的結果 ──
  made(r, parts) {
    const h = this.hero.h, f = h.fwd, at = V(h.pos.x + f.x * 2.2, 0, h.pos.z + f.z * 2.2); ui.guide = null; if (this.ui.hintId === 'craft') ui.hint(null); this.log('glyph', { ch: r.char || null, parts: parts.join(''), ok: !!r.ok, order: r.order, kind: r.kind });
    if (!r.ok) { ui.tried.add(parts.join('')); ui.card(r); this.build.blob(at.x, at.z); return ui.say(...QUIP.blob); }
    ui.sayEl.classList.remove('on'); const ch = r.char, first = !ui.made[ch], q = QUIP[ch]; ui.made[ch] = true; ui.card(r); if (first) this.ink(15); if (!GL[ch].instant || ch !== '呂') ui.remember(ch); if (this.night.started && !this.build.fresh.has(ch)) { this.build.fresh.add(ch); this.build.free = ch; } const n = parts.length > 1 ? [parts[0], parts[1]] : [ch, ch]; if (r.order === 'swapped') n.reverse();
    if (!zh.nozh()) fx.fuse(zh.show(n[0]), zh.show(n[1]), zh.show(ch), h.pos, { h: 2.5, size: 2, color: r.kind === 'odd' ? 'white' : 'gold' }); sfx.play('fuse', { pos: h.pos, level: 3 }); engine.after(.28, () => { sfx.play('inkRise', { pos: at }); this.use(ch); }, engine.time.real); if (q && first) engine.after(.8, () => ui.say(...q), engine.time.real); this.emit('made', ch);
  }
  use(ch) {
    if (this.over) return; if (ch === '沐') { if (!this.pay(GL.沐.cost)) return; const f = this.hero.h.fwd, p = this.hero.h.pos; return this.build.rain(p.x + f.x * 3, p.z + f.z * 3); } if (ch === '呂') { if (this.build.lv) return ui.say(...QUIP.呂2); return this.build.lubu(this.hero.h); }
    if (!this.can(GL[ch].cost)) return ui.poor(GL[ch].cost); if (GL[ch].max && [...this.build.grid.items.values()].filter(o => o.ch === ch).length >= GL[ch].max) return this.no('已經夠多了', this.hero.h.pos); this.tear(false); this.hero.startPlace(ch); ui.mode('place'); ui.input.button('main').set({ badge: ui._afford(ch) }); rig.set({ dist: 14.5, pitch: 60, portrait: { dist: 18.5, pitch: 62 } }, .3); this.log('placing', { ch }); this.emit('placing', ch);
  }
  endPlace() { if (this.hero.mode !== 'place') return; this.hero.mode = 'act'; this.hero.job = this.hero.want = null; this.build.preview(null); ui.mode('act'); this.cam(); this.emit('placed', this.hero.P); }
  tear(on) { if (this.tearing === on) return; this.tearing = on; this.hero.face = null; if (on) { ui.goal('對著要拆的東西按「拆」，按 ✕ 離開', 'Hit "Remove" on a building. ✕ to stop.'); ui.btn('act', '✕', 'Done'); ui.actKey = 'tear'; input.button('act').set({ hidden: false, glow: false }); } else { ui.actKey = null; input.button('act').set({ hidden: true }); this._goal(); } }
  // ── 每次邏輯 ──
  tick(dt) {
    this.t += dt; const h = this.hero; if (this.over) return; if (h.mode === 'act' && !ui.open) { if (this.tearing) { if (input.take('act')) this.tear(false); } if (input.take('craft')) { this.tear(false); ui.show(); } for (const i of [1, 2, 3]) if (input.take('q' + i) && ui.recent[i - 1]) this.use(ui.recent[i - 1]); }
    if (ui.open && input.take('craft')) ui.close(); this.world.tick(dt); h.tick(dt); this.build.tick(dt); this.foes.tick(dt); this._script(dt); this.night.tick(dt);
  }
  frame(dt) { this.world.frame(); this.build.frame(dt * engine.time.world.rate); this.paths.frame(dt * engine.time.world.rate); this.night.frame(dt * engine.time.world.rate); this.flags.frame(dt * engine.time.world.rate); this.foes.frame(dt * engine.time.world.rate); ui.frame(dt); this._look(dt); sfx.listener(engine.camera, this.hero.h.pos); sfx.speed(engine.time.world.rate || .05); fx.update(dt * engine.time.world.rate, dt); }
  // 鏡頭看的點：平常是主角；有事要看就往那邊偏（最多 3.6 公尺，主角一定留在畫面裡）；放東西時看主角和墨影的中間；開字盤時把主角讓到沒被字盤蓋住的地方
  _look(dt) {
    const p = this.hero.h.root.position, q = this.hero.mode === 'place' && this.build.pv, L = this.eye, port = engine.size.portrait; const F = this.focus; let ox = 0, oz = 0, slow = false; if (F && (F.t -= dt) > 0 && !q && !ui.open) { ox = (F.x - p.x) * F.k; oz = (F.z - p.z) * F.k; const n = Math.hypot(ox, oz), m = F.far || 3.6, c = m / Math.max(m, n); ox *= c; oz *= c; } else if (q) { ox = (q.x - p.x) * .5; oz = (q.z - p.z) * .5; } else if (ui.open) { const r = rig.dir({ x: 1, y: 0 }), f = rig.dir({ x: 0, y: 1 }), a = port ? 0 : 4, b = port ? -2.6 : .6; ox = r.x * a + f.x * b; oz = r.z * a + f.z * b; } else if (this.night.started) { let n = 0, x = 0, z = 0; for (const c of this.foes.list) { const dx = c.pos.x - p.x, dz = c.pos.z - p.z, d = Math.hypot(dx, dz); if (c.data.hp > 0 && d < 17) { const w = 1 / (3 + d); n += w; x += dx * w; z += dz * w; } } if (n) { ox = x / n * .5; oz = z / n * .5; const l = Math.hypot(ox, oz), c = 2.5 / Math.max(2.5, l); ox *= c; oz *= c; slow = true; } }
    if (this.view) { const k = 1 - Math.exp(-5 * dt); L.pos.x += (this.view.x - L.pos.x) * k; L.pos.y += -L.pos.y * k; L.pos.z += (this.view.z - L.pos.z) * k; return; } const k = 1 - Math.exp(-(F?.t > 0 ? 4 : slow || this.night.started ? 2.5 : 9) * dt); L.x += (ox - L.x) * k; L.z += (oz - L.z) * k; L.pos.set(p.x + L.x, p.y, p.z + L.z);
  }
  _goal() { const G = { chop: ['砍倒大樹，砸扁他們！', 'Chop the tree down on them!'], book: ['撿起竹簡「冊」', 'Grab the bamboo scroll'], craft: ['按「合」，拼出 木＋冊', 'Tap Craft: 木 + 冊'], lay: ['按住「放」，往缺口跑', 'Hold Place and run along the gap'], watch: ['看墨線：敵人改路了！', 'Ink line: they changed course!'], free: ['天黑前把洞補好！', 'Plug the gaps before dark!'] }[this.step]; if (G) ui.goal(...G); }
  _to(s) { this.step = s; this.stepT = 0; this._goal(); this.log('step', { s }); }
  // ── 開場 30 秒 ──
  _script(dt) {
    this.stepT = (this.stepT || 0) + dt; const s = this.step, t = this.t;
    if (!this.found.has('冊') && !this.bookOut && t >= TUNE.bookLate) { this._book(null); ui.say('冊，就是綁成一排的竹片。木加冊，試試看。', '冊 is a row of bamboo strips. Try 木 + 冊.', 5); }
    if (s === 'lay') { if (this.build.counts.柵 >= 2) { this._marks(false); this._to('watch'); rig.set({ dist: 17.5, pitch: 54, portrait: { dist: 21, pitch: 58 } }, .7); this.focus = { x: 0, z: -14.5, k: .6, t: 7 }; this.foes.squad(3, 0, -21.5, { angry: false, calm: true }); } else if (this.stepT > 14 && !this.nudge) { this.nudge = true; ui.say('按住「放」不要放開，再跑。', 'Keep holding Place while you run.'); } }
    if (s !== 'free' && (s === 'watch' && this.stepT > 7.5 || t > 60)) this._free();
    if (s === 'free') { const T = this.freeT += dt; this.sunT = Math.max(0, 50 - T); engine.setTime(clamp(.3 + T / 50 * .25, 0, .55)); if (T >= this.nextSquad && T < 34) { this.squads++; this.nextSquad = 99; this.foes.squad(Math.min(5, 2 + this.squads), NORTH[0], NORTH[1] + 1); ui.say('北門有步兵！', 'Footmen at the north gate!', 2.6, '探子'); } if (T >= 50 && this.phase === 'free') { this.end.save(); this.paths.show(false); this.night.dusk(); this.step = 'night'; } }
  }
  _book(p) { this.bookOut = true; const h = this.hero.h.pos; if (p) this.world.scroll('冊', p.x, p.z, true, V(p.x, 1, p.z)); else this.world.scroll('冊', clamp(h.x + (h.x > 0 ? -1 : 1), -6, 6), h.z + 1, true, V(3.6, 1.6, 2.6)); if (this.step === 'chop') this._to('book'); }
  // 黃圈只標兩格：正中間，加上敵人現在要走的那一邊。補上以後敵人一定得換邊，路線彎得很明顯
  _marks(on) { this.marks?.forEach(r => r.remove()); this.marks = null; if (!on) return; const q = this.paths.pts?.find(p => p.z > -10), side = (q?.x ?? 1) >= 0 ? 2 : -2; this.want2 = SLOTS.filter(s => s[3] === 'n' && this.build.grid.can('柵', s[0], s[1], s[2]).ok).sort((a, b) => Math.abs(a[0] - side * .6) - Math.abs(b[0] - side * .6)).slice(0, 2); this.marks = this.want2.map(s => this.rings.add({ x: s[0], z: s[1], r: .95, color: 0xffc83a, pulse: true })); }
  _free() { if (this.hero.mode === 'act') rig.set({ ...CAM }, 1); this.foes.list.forEach(c => { c.data.calm = false; }); this.phase = 'free'; this.freeT = 0; this.nextSquad = 22; this.sunMax = 50; this.sunT = 50; this._marks(false); this.paths.show(true); this._to('free'); this.learn('小', V(CARTX + .4, 1.4, 2.8)); engine.after(.25, () => this.learn('大', V(CARTX - .4, 1.4, 2.8))); ui.say('天黑以前把洞補起來。上面小，下面大，會怎樣？自己試。', 'Plug the holes before dark. Small on top, big below... what happens? Try it.', 6); }
  start() {
    ui.hint('main'); this._goal(); this.focus = { x: 0, z: -14.5, k: .5, t: 4.6 }; const F = START.scouts.map(([x, z], i) => { const c = this.foes.spawn(x, z, { angry: true }); let wait = 1.5, cry = false; c.face(0, 1); c.data.script = (c, dt) => { if (c.pos.z < START.stop - i * 1.1) { c.body.vel.x = 0; c.body.vel.z = 3; c.face(0, 1); c.locomote(0, 3); return; } c.body.vel.x = c.body.vel.z = 0; if (!cry) { cry = true; c.play('cheer', { fade: .12, speed: 1.3 }); sfx.play('shout', { pos: c.pos, level: 3 }); } if ((wait -= dt) <= 0) { c.data.script = null; c.data.aggro = 8; c.play('idle'); } }; return c; }); engine.after(.35, () => this.foes.say(F[0], '嘿！', 'red', 1.2));
    this.on('kill', c => { if (!this.found.has('冊') && !this.bookOut && F.includes(c)) this.bookOut = true, engine.after(.45, () => this._book(V(clamp(c.pos.x, -5, 5) + .9, 0, c.pos.z))); }); this.on('tree', () => { if (ui.hintId === 'main') ui.hint(null); });
    this.on('learn', ch => { if (ch !== '冊') return; ui.guide = ['木', '冊']; ui.hint('craft'); this._to('craft'); if (this.t < TUNE.bookLate) ui.say('冊，就是綁成一排的竹片。木加冊，試試看。', '冊 is a row of bamboo strips. Try 木 + 冊.', 5); });
    this.on('placing', ch => { if (ch === '柵' && this.step === 'craft') { this._to('lay'); this.paths.show(true); this._marks(true); ui.hint('main'); } }); this.on('placed', () => { if (ui.hintId === 'main') ui.hint(null); if (this.step === 'lay' && !(this.build.counts.柵 >= 2)) this.lay2 = true; });
     this.on('repath', b => { if (this.step === 'night' || this.step === 'free' || this.step === 'watch' || this.step === 'lay') { fx.word(cry('繞路！'), V(b.x, 1.6, b.z), { size: 1.2, color: 'orange', hold: 1 }); } }); this.on('done', o => { if (o.ch === '坑') this.ui.say('坑在柵欄外面，敵人看不出來。', "The pit is hidden. They can't see it."); });
  }
}
const CARTX = 4.2; let game = null;
engine.define('camp', {
  async load() {
    const g = game = new Game(); window.camp = g; await chars.init(); await Promise.all([g.hero.load(), g.foes.load(), chars.define('jy', { url: 'jianyong.glb', dummy: { gear: 'none', detail: 1, color: 0x3e6a52 } })]);
    g.flow = new Flow(engine, { size: 60 }); g.rings = new Rings(engine, { ground: height, max: 60 }); g.shade = new Shade(g); await g.world.load(); g.build.load(); g.flags = new Flags(g); g.paths.load(); g.flow.type('foot', { goal: { x: .5, z: .5 }, speed: TUNE.foot.speed, dps: 5, rule: o => o.name === '尖' ? { slow: .5 } : null }); g.flow.type('horse', { goal: { x: .5, z: .5 }, speed: TUNE.horse.speed, dps: 0, rule: o => o.name === '尖' ? (g.foes.known.has(o.id) ? { block: true } : { free: true }) : null }); g.flow.update(); g.night.load();
    const shaft = new THREE.CylinderGeometry(.018, .018, .8, 5).rotateX(Math.PI / 2), arrow = physics.view('arrow', shaft, engine.mat('wood', { color: '#2c2018' }), 24); arrow.castShadow = true; await fx.preload(CRY_CHARS() + (zh.nozh() ? '' : '冊小大口土亢由反尖柵油炎磊板斧墨+25')); fx.prewarm(engine.renderer);
    await loadBoss(g); engine.prewarm(() => g.world.W.mesh('xing', 'xing_fruit')); engine.prewarm(warmHorses);      // 半路才出現的東西先畫一次，第一次出現不會卡
  },
  enter() {
    const g = game; g.hero.spawn(...START.hero); const jy = g.jy = chars.spawn('jy', { x: 3.1, z: 2.9, yaw: Math.PI * .95 }); jy.play('talk'); g.shade.off(jy.root); if (SAVE.load().gear.owned.includes('main_axe')) g.world.chest.known = true; ui.bind(g); rig.yaw = Math.PI; rig.set({ ...CAM, dist: 13, pitch: 44, portrait: { ...CAM.portrait, dist: 17, pitch: 48 } }, 0); g.eye.pos.copy(g.hero.h.pos); rig.look(g.eye, true); engine.after(4.2, () => { if (g.hero.mode === 'act') rig.set({ ...CAM }, 1.2); }); engine.setTime(.3); if (engine.gestured) sfx.music.start(.25); g.hero.wear();
    // 還沒有名字的人先取名（同一個存檔只問一次），取完旗子換字、直接開打
    if (zh.nozh() || named() || new URLSearchParams(location.search).get('name') === '0' || engine._manual) { g.start(); engine.time.world.scale = 1; return; } engine.time.world.scale = 0; ui.hudOff(true);
    import('../core/naming.js').then(N => N.runNaming({ mount: engine.root, banner: false })).catch(() => null).then(p => { if (game !== g) return; if (p?.flag) g.world.setFlag(g.flagChar = p.flag); ui.hudOff(false); g.start(); engine.time.world.scale = 1; });
  },
  tick(dt) { game.tick(dt); }, frame(dt) { game.frame(dt); }, exit() { fx.clear(); game._offs?.forEach(f => f()); },
});
// 開音樂要算一下，晚一點才開，免得卡到玩家的第一斧
engine.on('gesture', () => setTimeout(() => sfx.music.start(.25), 1500)); input.on('tap', e => { const g = game; if (!g || g.hero.mode !== 'place') return; const s = engine.size, p = rig.groundAt(e.x / s.w * 2 - 1, 1 - e.y / s.h * 2); if (p && Math.hypot(p.x - g.hero.h.pos.x, p.z - g.hero.h.pos.z) < 6.5) { g.hero.P.at = { x: p.x, z: p.z }; sfx.play('uiTap'); } });
// ── 測試掛勾（欄位照設計 9.4） ──
const st = (k, fn) => engine.test.state(k, () => game?.hero?.h ? fn(game) : null), r2 = v => +v.toFixed(2);
st('phase', g => g.phase); st('step', g => g.step); st('scale', () => r2(engine.time.world.rate)); st('wave', g => g.night.i); st('night', g => ({ on: g.night.on, t: r2(g.night.t), seed: g.night.seed, at: g.night.at, know: { ...g.night.know }, lit: Object.keys(g.night.lit), left: g.night.left(g.night.i - 1), tries: g.night.tries })); st('gates', g => Object.fromEntries(g.paths.K.filter(l => l.on && l.pts).map(l => [l.key, l.pts.map(p => [r2(p.x), r2(p.z)])]))); st('boss', g => g.night.boss?.state || null); st('score', g => g.end.score || null); st('bridge', g => g.world.crossed || null); st('flagHp', g => g.flagHp); st('player', g => ({ hp: Math.round(g.hero.hp), x: r2(g.hero.h.pos.x), z: r2(g.hero.h.pos.z), ink: g.hero.ink, move: g.hero.h.playing, mode: g.hero.mode, want: g.hero.want?.type || null })); st('res', g => ({ ...g.res })); st('found', g => [...g.found]); st('builds', g => [...g.build.grid.items.values()].filter(o => o.name !== '舊柵').map(o => ({ ch: o.name, x: o.x, z: o.z, rot: o.rot, built: o.built, hp: o.hp }))); st('enemies', g => g.foes.list.map(c => ({ id: c.uid, x: r2(c.pos.x), z: r2(c.pos.z), hp: c.data.hp, kind: c.data.kind || 'foot', on: !!c.data.mounted, move: c.playing, pit: !!c.data.pit }))); st('pathVersion', g => g.paths.version); st('paths', g => g.paths.pts?.map(p => [r2(p.x), r2(p.z)]) || []); st('gaps', g => ({ n: g.build.gapsLeft('n'), all: g.build.gapsLeft() })); st('kills', g => g.foes.kills); st('perf', () => engine.stats());
Object.assign(window.__t, { game: () => game, give(k, n = 1) { game.give(k, n); }, learn(c) { game.learn(c); }, combine(list) { const p = [...list]; ui.show(); p.forEach(x => ui.pick(x)); return zh.compose(p, { only: 'c', peek: true }).char || null; }, place(ch, x, z, rot = 0, built = true) { const o = game.build.place(ch, { x, z, rot }); if (o && built && o.built < 1) game.build.finish(o); return !!o; }, spawn(n = 1, x = 0, z = -24) { return game.foes.squad(n, x, z).map(c => c.uid); }, warp(x, z, yaw) { const h = game.hero.h; h.body.warp(x, height(x, z), z); if (yaw !== undefined) h.yaw = yaw; } });
engine.test.section('start', () => engine.go('camp')); const toFree = () => { const g = game; g.bookOut = true; g.foes.list.slice().forEach(c => { c.data.script = null; g.foes.hurt(c, 99, 0, 1); }); g.found.add('冊'); if (g.step !== 'free' && g.step !== 'night') g._free(); ui.hint(null); ui.guide = null; }, toDusk = () => { toFree(); if (game.night.on) return; game.freeT = 50; game.nextSquad = 99; };
engine.test.section('free', toFree); engine.test.section('dusk', toDusk); engine.test.section('wave1', () => { toDusk(); engine.after(.05, () => { game.night.t = game.night.W[0].S - 8.1; game.night.said = 9; }); }); for (const [n, i] of [['wave2', 1], ['wave3', 2]]) engine.test.section(n, () => { toDusk(); engine.after(.05, () => { const N = game.night; N.said = 9; N.i = i; N.started = true; N.W.forEach((w, j) => { if (j < i) w.dot = w.arrow = w.out = true; }); N.t = N.W[i].S - 8.1; }); }); engine.test.section('boss', () => { toDusk(); engine.after(.05, () => { const N = game.night; N.said = 9; N.i = 3; N.started = true; N.t = 100; N.news = 100; N.W[3].S = 100 + (window.__bossIn ?? 9); N.told.C = 100; }); }); engine.test.section('win', () => { if (!game.night.on) toDusk(); engine.after(.1, () => { game.night.won = true; game.end.win(); }); }); engine.test.section('lose', () => { if (!game.night.on) toDusk(); engine.after(.1, () => { const c = game.foes.spawn(0, -3, { gate: 'n', kind: 'foot' }); c.data.tr = [[0, -27], [0, -18], [1, -11], [1, -8], [0, -3]]; game.flagHp = 1; game.hitFlag(6, c); }); });
await engine.go('camp');
