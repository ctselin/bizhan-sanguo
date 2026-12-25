// 《筆戰三國》B 關「守糧寨」：把各個模組接起來。
import { createEngine, THREE, clamp } from '../core/engine.js';
import { Input } from '../core/input.js';
import { CameraRig } from '../core/camera.js';
import { Physics } from '../core/physics.js';
import { CharLib } from '../core/char.js';
import * as fxlib from '../core/fx.js';
import { createSfx } from '../core/sfx.js';
import * as zh from '../core/zh.js';
import { T } from './tune.js';
import { Camp } from './camp.js';
import { Foes } from './foes.js';
import { Hero } from './hero.js';
import { Ally } from './ally.js';
import { Director } from './director.js';
import { Cards } from './cards.js';
import { Parts } from './parts.js';
import { Hud, ICON } from './hud.js';
import { Jars } from './jars.js';
import { Mid } from './mid.js';
import { Boss } from './boss.js';
import { Cry } from './cry.js';
import { End } from './end.js';
import { repeater, mergeRigid } from './models.js';

const E = await createEngine({ title: '守糧寨', art: 'comic', time: 'night', shadowHalf: 13 }), S = { engine: E, zh, run: 0, stat: {}, night: E.q.get('time') || 'night' };
// 排好的事和補間都認這一局：重來以後，上一局的不會跑進來
S.after = (sec, fn, clock) => { const r = S.run; return E.after(sec, () => S.run === r && fn(), clock); };
S.tween = (sec, fn, o = {}) => { const r = S.run, off = E.tween(sec, k => { if (S.run === r) fn(k); else off?.(); }, { ...o, done: () => S.run === r && o.done?.() }); return off; };
// 挑卡、挑戰吼的時候整個世界停住
S.held = () => S.cards.isOpen || S.cry.on;
// 走路要繞開的大東西：糧倉、停著的補給車。m 是離牆多遠
S.walls = (m = .7) => { const G = T.camp.granary, L = [{ x: 0, z: 0, w: G.w / 2 + m, d: G.d / 2 + m }]; if (S.mid.box) L.push({ x: T.mid.cart[0], z: T.mid.cart[1], w: 1.1 + m, d: 1.7 + m }); return L; };
S.far = () => (S.boss.on && !S.boss.dead ? T.boss.dist : T.view)[E.size.portrait ? 1 : 0];
// 踢飛的傷害數字沿著被撞的方向飄開，不蓋住人
S.drift = (f, d) => { const l = Math.hypot(d.x, d.z) || 1; for (const n of S.fx.nums) if (n.key === f.id && n.t < .06) { n.dr = { x: d.x / l, z: d.z / l }; n.p.x += d.x / l * .5; n.p.z += d.z / l * .5; } };
// 光敏感安全：大面積的亮光任何 1 秒內最多 3 次，超過就不閃（用真實時間算）
S.flashes = []; S.flash = why => { const t = E.time.real.t; S.flashes = S.flashes.filter(x => t - x < 1); if (S.flashes.length >= 3) return false; S.flashes.push(t); __t.log('flash', { why }); return true; };
await zh.load();
S.physics = new Physics(E, { bounds: { x0: -40, x1: 40, z0: -32, z1: 32 } });
const lab = c => zh.nozh() ? '' : zh.show(c);      // 不看中文的模式只留圖示，不放表情符號
S.input = new Input(E, {
  mouse: 'aim', rightStick: { id: 'shoot', aim: .12, fire: .35, tap: .18, x: 106, y: 80 }, buttons: [
    { id: 'dodge', text: lab('閃'), look: 'icon', icon: ICON.dodge, size: 68, x: 204, y: 36, key: 'Space', pad: 0, color: '#2f7fc4' }, { id: 'kick', text: lab('踢'), look: 'icon', icon: ICON.kick, size: 64, x: 222, y: 114, key: 'KeyF', pad: 2, color: '#c8622a' }, { id: 'reload', text: lab('裝'), look: 'icon', icon: ICON.reload, size: 60, x: 36, y: 182, key: 'KeyR', pad: 3, color: '#5a5148' },
    { id: 'jar', text: lab('罐'), look: 'icon', icon: ICON.jar, size: 60, x: 107, y: 183, key: 'KeyE', mouse: 2, pad: 5, aim: true, color: '#a8461c', badge: 2 }, { id: 'swap', text: lab('換'), look: 'icon', icon: ICON.bow, size: 56, x: 277, y: 58, key: 'KeyQ', pad: 6, color: '#6a4a8a', disabled: true },
    { id: 'cards', text: lab('升'), look: 'icon', icon: ICON.cards, size: 56, left: 34, y: 186, key: 'Tab', keyLabel: 'Tab', pad: 4, color: '#2f9e68', disabled: true }, { id: 'zi', text: lab('字'), look: 'icon', icon: ICON.zi, lookup: true, size: 56, x: 28, top: 92.5, color: '#2d6f96' }, { id: 'pause', icon: ICON.pause, look: 'icon', size: 56, x: 28, top: 28, pad: 9, color: '#4a4036' },
    { id: 'drop', text: '', size: 56, left: 28, top: 84, key: 'KeyX', color: '#8a5a22', hidden: true },
  ],
});
S.camSet = (c = T.cam) => { const q = i => ({ pitch: c.pitch[i], fov: c.fov[i], look: c.look[i], ahead: c.ahead[i] }); return { ...q(0), portrait: q(1) }; }; S.rig = new CameraRig(E, { mode: 'top', yaw: 180, input: S.input, physics: S.physics, ...S.camSet() }); S.chars = new CharLib(E, { physics: S.physics, shadows: 0 }); S.sfx = createSfx(); zh.bindInput(S.input);
S.fx = fxlib.create(E.scene, E.camera, E.art); S.fx.onPunch = (x, y, k) => E.post?.punch?.(x, y, k);
for (const [k, C] of [['camp', Camp], ['hero', Hero], ['foes', Foes], ['jars', Jars], ['mid', Mid], ['ally', Ally], ['cards', Cards], ['parts', Parts], ['hud', Hud], ['director', Director], ['boss', Boss], ['cry', Cry], ['end', End]]) S[k] = new C(S);

const stat = S.stat;
S.onKill = (f, src) => {
  stat.kills++; if (f.type === 'bomber') stat.bombers++; S.hero.onKill(); stat.combo++; stat.comboT = T.combo; stat.best = Math.max(stat.best, stat.combo); S.hud.combo(stat.combo); S.director.onCombo(stat.combo); if (S.won) return; const p = f.c.pos; S.cards.drop(p.x, p.z, f.K.xp); if (T.parts.sure.includes(stat.kills)) S.parts.drop(p.x, p.z, '火', 'near'); else if (E.rng.next() < T.parts.rate) S.parts.drop(p.x, p.z);
};
S.onBlocked = f => { S.director.onBlocked(); S.foes.flank(f); if (f.tag) f.tag.h = .85; S.after(.18, () => { if (f.tag && f.type === 'shield') f.tag.h = .58; }); };
// 自己爆掉的油罐兵：經驗照掉，不算你打倒的
S.onGone = f => S.cards.drop(f.c.pos.x, f.c.pos.z, f.K.xp);
// 爆炸框大字：只有油罐爆炸（轟）、一箭射倒三個（砰）、敵將破防（破）。約 0.25 秒就消失，出在準星的另一邊。真的有出才回傳 true，叫的人就不要再出小字
const _bg = new THREE.Vector3(), sideOf = q => { _bg.copy(q); _bg.y += .9; _bg.project(E.camera); return _bg.y < -.1 ? 0 : _bg.x < -.1 ? -1 : _bg.x > .1 ? 1 : 0; };          // 大字那一帶（畫面上半）的左邊或右邊有沒有這個點
S.big = (ch, p, gap = 1.4) => { const t = E.time.real.t, c = zh.show(ch), h = S.hero; if (t - (S.bigAt ?? -9) < gap || [...c].length !== 1 || S.held() || S.fx.t - (S.fx._bm ?? -9) < .4) return false; const a = sideOf(h.pos), b = h.dot?.visible ? sideOf(h.dot.position) : 0; if (a && b && a !== b) return false; S.bigAt = t; S.fx.boom(c, a < 0 ? _bg.copy(h.pos).setY(h.pos.y + .9) : b < 0 ? _bg.copy(h.dot.position).setY(h.dot.position.y + .9) : null);          /* 主角和準星各佔一邊、或上一個大字才剛出（共用檔 0.4 秒內不會再出）就不出，改出小字 */ window.__t.log('bigWord', { ch }); return true; };
S.onLost = by => {
  if (S.over || S.won) return; S.over = true; S.lostBy = by; if (by === 'granary') { S.hero.dead = true; S.hero.c.aimAt(null); S.hero.c.stopUpper(0); }
  S.cards.close(); S.cry.close(); S.boss.clear(); E.time.slow(.3, .6, { out: .1 }); E.root.classList.add('dead'); S.director.phase = 'lost'; S.director.cur = null; S.director.say(S.director.call.say({ id: 'b_downname' }), 3, { sec: 1.2 }); S.sfx.play('shout', { vol: 1 }); S.sfx.music?.stinger?.('lose'); __t.log('phase', { phase: 'lost' });
  S.after(1.15, () => { S.input.releaseAll?.(); S.hud.say(null); S.hud.panel('lost'); __t.log('result', { win: false, by: by === 'granary' ? 'granary' : S.hero.by }); }, E.time.real);
};
// 開局。again＝再來：不重新載入、不播開場
function begin(again) {
  S.run++; S.over = S.won = S.saved = S.posing = false; S.lostBy = null; S.keyCard = null; S.flashes.length = 0; S.toss.visible = false; E.time.reset(); E.time.world.scale = 1; S.end.reset(); S.cry.reset(); S.boss.reset(); if (E.paused) E.resume(); S.input.clear?.(); S.fx.clear(); S.physics.shots.clear(); Object.assign(stat, { kills: 0, bombers: 0, combo: 0, comboT: 0, best: 0, fast: 0, use: 0, t0: E.time.real.t }); E.rng.seed(+E.q.get('seed') || 20);
  S.hero.reset(); S.camp.reset(); S.foes.reset(); S.jars.reset(); S.mid.reset(); S.ally.reset(); S.cards.reset(); S.parts.reset(); S.hud.reset(); S.director.reset(again); const far = S.far(); S.dist = far; zh.startSession?.();
  if (again) { S.rig.set({ dist: far }, 0); S.hero.arm(); return; }
  S.rig.set({ dist: T.start.dist }, 0); S.rig.set({ dist: far }, T.start.zoom);
  // 0.5 秒：張飛把連弩丟過來
  const g = S.toss; S.after(.5, () => { S.ally.toss(); S.director.say(zh.dialog('{name}，接住！', { en: '{name}, catch!', ink: false }), 2, { sec: 1.4 }); S.sfx.play('shout', { vol: .8 }); const a = S.ally.c.pos.clone(); g.visible = true; __t.log('toss', {}); S.tween(.4, k => { const h = S.hero.pos; g.position.set(a.x + (h.x - a.x) * k, 1.5 + Math.sin(k * Math.PI) * 1.4 - k * .2, a.z + (h.z - a.z) * k); g.rotation.set(k * 9, k * 4, 0); }, { done: () => { g.visible = false; if (!S.hero.armed && !S.hero.dead) { S.hero.arm(); if (!S.hero.st && S.hero.speed < .3) { S.hero.c.play('pickup', { part: 'upper', fade: .08, speed: 1.6 }); S.after(.3, () => S.hero.c.over?.name === 'pickup' && S.hero.c.stopUpper(.12)); } S.fx.dustRing(new THREE.Vector3(S.hero.pos.x, 0, S.hero.pos.z), .7); } } }); });
  S.after(1.5, () => S.hud.hint());
}
S.restart = () => { const t0 = performance.now(); begin(true); __t.log('restart', { ms: Math.round(performance.now() - t0) }); };

// 載入時先把平常藏著的東西（特效、部件、拋弩…）全部打開，照真正的畫圖流程畫一次，第一箭和第一次爆炸才不會卡 0.2～0.3 秒。
// 只用 fx.prewarm 不夠：它不經過後製的畫布，實際畫的時候參數不同，會再編一次。燈光不能動，燈數一變就編到別的版本。
function warmUp() {
  const hid = [], cull = [], tmp = ['火', '木', '人'].map(c => S.parts.mesh(c)); let light;
  S.fx.ghost(S.hero.c.root);
  S.fx.ghost(S.hero.c.root);
  E.scene.traverse(o => { light = o.isLight; if (!light) o.traverse(q => { if (q.isLight) light = true; }); if (!o.visible && !light) { hid.push(o); o.visible = true; } if (o.isMesh && o.frustumCulled) { cull.push(o); o.frustumCulled = false; } });
  try { S.camp.veil(true); E.render(0); S.camp.veil(false); E.render(0); } finally { for (const o of hid) o.visible = false; for (const o of cull) o.frustumCulled = true; for (const m of tmp) m.removeFromParent(); S.fx.clear(); }
}
E.define('battle', {
  async load() {
    await S.chars.init(); await S.camp.load(); await S.hero.load(); await S.foes.load(); await S.jars.load(); await S.mid.load(); await S.ally.load(); await S.boss.load(); await S.end.load(); S.cards.load(); S.parts.load(); S.toss = S.hero.gun.sc?.clone() || repeater(); S.toss.visible = true; S.toss.traverse(o => { o.castShadow = false; }); mergeRigid(S.toss); E.art.apply?.(S.toss); S.toss.visible = false; E.stage.add(S.toss);
    S.warm = ['inf', 'shield', 'bare', 'archer', 'bomber', 'flee'].map((k, i) => S.chars.spawn(k, { x: 2 + i, z: 5 })); { const w = S.chars.spawn('hero', { x: 8, z: 5 }); await w.equip('bracer', 'gear/bracer_lishi.glb').catch(() => { }); w.root.removeFromParent(); E.prewarm(() => w.root); const off = E.on('scene', () => { off?.(); S.chars.remove(w); }); }          /* 中場二才拿到的護臂：第一次畫要編 0.2～0.5 秒。交給引擎在載入時跟正式畫面一起真的畫一次，畫完才拿走 */ S.fx.prewarm?.(E.renderer); await S.fx.preload?.('0123456789!！?+x%甲轟砰妙卡破連背爆升炎林休火木人箭弓突掃擲破綻落荒而逃力士護臂風起雲湧一鼓作氣百折不回燒連營旗開得勝同心協力勢如竹吃飽再戰我退萬夫莫敵雷霆鈞亻' + zh.getPlayer().cry + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 18, 19, 20, 24, 28].map(n => zh.card(n).zh).join(''));
  },
  enter() { S.hero.reset(); S.mid.reset(); S.ally.reset(); S.boss.spawn(); S.end.spawn(); warmUp(); for (const c of S.warm.splice(0)) c.remove(); E.onTick(() => S.boss.judge(), 90); begin(false); },
  tick() {
    const dt = E.time.world.dt; if (S.input.take('pause')) { if (S.over) return; return E.pause(); } if (S.input.take('cards') && !S.over && !S.won && !S.cry.on) S.cards.toggle(); if (S.cry.on) S.keyCard = null; if (S.keyCard !== null) { const k = S.keyCard; S.keyCard = null; S.cards.pick(k); }
    if (S.held()) { S.hero.letGo(); S.director.speak(); S.input.clear(); return; }          // 停住的時候：按鍵不算，搖桿放著沒關係，選完接著走
    if (S.input.take('drop')) { const t = E.time.real.t; if (t - (S.dropT || -9) < .45) S.parts.discard(); S.dropT = t; }
    S.hero.tick(); S.director.tick(dt); S.foes.tick(dt); S.ally.tick(); S.jars.tick(dt); S.camp.tick(dt); S.mid.tick(dt); S.parts.tick(dt); S.cards.tick(dt); S.end.tick(dt); S.boss.tick(dt); if (stat.combo && (stat.comboT -= dt) <= 0) { stat.combo = 0; S.hud.combo(0); }
  },
  frame(dt) {
    const w = E.time.world; S.camp.frame(dt * w.rate); S.hero.frame(dt); S.foes.frame(); S.jars.frame(dt); S.mid.frame(); S.boss.frame(dt); S.cards.frame(dt); S.parts.frame(); S.hud.frame(); for (const n of S.fx.nums) if (n.dr) { const v = 3.6 * Math.exp(-n.t * 5) * dt; n.p.x += n.dr.x * v; n.p.z += n.dr.z * v; } S.fx.update(dt * w.rate, dt); S.sfx.listener(E.camera, S.hero.pos); S.sfx.speed(clamp(w.rate || .3, .3, 1)); S.mus = (S.mus || 0) + ((S.foes.count ? .45 + Math.min(.5, S.foes.count * .05) : .18) - (S.mus || 0)) * Math.min(1, dt); S.sfx.music?.intensity?.(S.mus);
  },
});
E.on('gesture', () => S.sfx.music?.start?.()); E.on('resize', () => { const d = S.far(); if (S.dist && d !== S.dist) S.rig.set({ dist: S.dist = d }, .2); });
addEventListener('keydown', e => { const n = /^Digit([123])$/.exec(e.code); if (n && !e.repeat && S.cards.isOpen && !S.cry.on && !E.paused) S.keyCard = n[1] - 1; });

// ── 測試介面 ──
const X = window.__t, base = X.state.bind(X), press = X.press.bind(X), r1 = v => Math.round(v * 10) / 10; let hot = 0;
X.state = () => {
  const s = E.stats(), h = S.hero, d = S.director; return { ...base(), tReal: +E.time.real.t.toFixed(3), tSim: +(d.t || 0).toFixed(3), phase: d.phase, squad: d.squads?.at(-1)?.id || 0, timeScale: E.time.world.rate, hp: h.hp, granaryHp: S.camp.hp, xpDropped: S.cards.dropped, xpAbsorbed: S.cards.got, level: S.cards.level, picksOwed: S.cards.owed, cards: S.cards.picks.slice(), cardRow: S.cards.isOpen ? S.cards.set : null, weapon: h.w === 'bow' ? 'firebow' : h.ten ? 'repeater10' : 'repeater', hasBow: h.hasBow, draw: +h.draw.toFixed(2), mag: h.mag, reload: h.reload && { k: r1(h.reload.t / h.reload.dur), gold: h.reload.gold > 0, judged: h.reload.judged }, jars: h.jars, pools: S.camp.pools.length, heldPart: S.parts.held, buffs: Object.keys(h.buff).filter(k => h.buff[k] > 0), reserved: d.reserved,
    enemies: S.foes.list.map(f => ({ id: f.id, type: f.type, hp: r1(f.hp), shieldHp: +f.shield.toFixed(1), burn: +f.burn.toFixed(1), x: r1(f.c.pos.x), z: r1(f.c.pos.z), state: f.st, target: f.goal === 'g' ? 'granary' : 'hero', near: f.near })), enemyCount: S.foes.count, boss: S.boss.on && S.boss.f ? { hp: r1(S.boss.hp), stage: S.boss.stage, st: S.boss.f.st, move: S.boss.f.move || '', moveT: r1(S.boss.f.t), open: r1(S.boss.f.open), x: r1(S.boss.c.pos.x), z: r1(S.boss.c.pos.z), dir: S.boss.f.dir, spot: S.boss.f.spot || null, dead: S.boss.dead } : null, held: S.held(), cry: S.cry.on ? S.cry.set.map(q => q[0]) : null, won: S.won, bracer: h.bracer, score: S.end.score, kills: stat.kills, combo: stat.combo, best: stat.best, heardFast: stat.fast, heardUse: stat.use, fused: S.parts.fused.slice(), parts: S.parts.list.map(p => ({ ch: p.ch, x: r1(p.x), z: r1(p.z) })), orbs: S.cards.orbs.length, hero: { x: r1(h.pos.x), z: r1(h.pos.z), yaw: r1(h.c.yaw), st: h.st, dead: h.dead, armed: h.armed, shots: h.shots, hits: h.hits, aim: h.aiming }, mid: S.mid.on ? { no: S.mid.no, parked: S.mid.parked, taken: S.mid.taken } : null, over: S.hud.mode || '', drawCalls: s.main.calls, tris: s.main.tris, frameMs: s.gap };
};
// 角度：0 是右（東），90 是上（北）
X.press = (what, ms = 60) => { const [k, a, p] = String(what).split(':'); if (k === 'move' || k === 'aim') { const r = +a * Math.PI / 180, l = +(p ?? 1), x = Math.cos(r) * l, y = Math.sin(r) * l; X.log('input', { what }); if (k === 'move') return X.stick(x, y, ms); X.aim(x, y); const me = ++hot; E.after(ms / 1000, () => { if (me === hot) X.aim(0, 0); }, E.time.real); return true; } X.log('input', { what }); if (k === 'card') return S.cards.pick(a - 1); return press(k, ms); };
X.give = v => { if (typeof v === 'number') { S.hero.cards[v] = (S.hero.cards[v] || 0) + 1; S.cards.picks.push(v); S.hero.onCard(v); } else if (v === 'bow') { S.hero.getBow(); S.hud.weapon(); } else if (v === 'jar') S.hero.addJar(); else if ('火木人'.includes(v)) { S.parts.held = v; S.parts.show(); } }; X.set = o => { if ('hp' in o) { S.hero.hp = o.hp; S.hud.hurt(); } if ('granary' in o) { S.camp.hp = o.granary; S.hud.granary(true); } if ('boss' in o && S.boss.f) { S.boss.f.hp = o.boss; S.boss.onHurt(S.boss.f); } }; X.S = S; X.tune = T;
// 從某一段開始：照那時候該有的經驗、等級、弓給好（卡片用前面幾張，十矢在第三波開始前就拿得到）
const JUMP = { w1: [0, 0, []], w2: [1, 18, [1]], mid1: [2, 58, [1, 2, 5, 3]], w3: [2, 58, [1, 2, 5, 3]], w4: [3, 121, [1, 2, 5, 3, 1, 18]], mid2: [4, 200, [1, 2, 5, 3, 1, 18, 7, 6, 20]] }; for (const k of ['boss', 'boss2', 'boss3', 'end']) JUMP[k] = JUMP.mid2;
for (const id in JUMP) E.test.section(id, () => { begin(true); const [w, xp, picks] = JUMP[id], D = S.director; if (!w) return; for (const n of picks) X.give(n); S.cards.got = S.cards.dropped = xp; let l = 0, q = xp; while (q >= T.xp.need(l + 1)) q -= T.xp.need(++l); S.cards.level = l; S.cards.picked = picks.length; S.cards.badge(); S.hud.xp(); D.jump(Math.min(w, 3)); S.camp.refill(Math.min(w, 3)); if (id === 'w3' || w > 2) X.give('bow');
  if (w > 3) { D.next = 99; D.waveClear(); if (id !== 'mid2') { D.asked = D.carted = true; S.cry.done = true; D.phase = 'boss'; S.hud.stage(4); S.hero.bracer = true; S.hero.wear('bracer', 'bracer_lishi'); S.hero.addJar(2); S.camp.refill(4); S.boss.start(); const k = { boss2: .66, boss3: .33, end: 0 }[id]; if (k !== undefined) { S.boss.c.warp(0, 0, 9, Math.PI); if (k) { if (k < .5) S.boss.stage = 2; X.set({ boss: T.boss.hp * k }); } else S.foes.damage(S.boss.f, 1e5, { x: 0, z: 1 }); } } }
  if (id === 'mid1') { D.jump(1); D.next = 99; } });
await E.go('battle');
