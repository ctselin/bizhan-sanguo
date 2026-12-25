// 筆戰三國 A 關・動作砍殺：接線、波次、鏡頭、連擊與氣勢。主角在 hero.js、敵人在 foes.js、數字在 tune.js。
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
import { MODEL, TIER, RULE, RING, FIELD, HERO, CAM, BOSS, PROPS, COMIC, RUNMAX, MEN, MUSOU, SLOW } from './tune.js';
import { buildStage, ground } from './stage.js';
import { makeWaves } from './waves.js';
import { Arms, Cape, SHIELD } from './gear.js';
import { seeStage, aim as seeAim } from './see.js';
import { Hero } from './hero.js';
import { Foe } from './foes.js';
import { Hud } from './hud.js';
import { Props } from './props.js';
import { Friend } from './friend.js';
import { Order } from './order.js';
import { Mid } from './mid.js';
import { Musou } from './musou.js';
import { Finale } from './finale.js';
import { Result, names } from './result.js';
import { wear, dress, outfit, costume } from './dress.js';
import { slim } from './slim.js';
import * as SAVE from '../core/save.js';
import { hookTest } from './test.js';
import { wantsOpen, loadNames, defineFriends, heroFlag, playOpening } from './open.js';
import { writeLetter } from './letter.js';
import { G as IC, FX_FONT, ico, loadIcons } from './icon.js';
const _bp = new THREE.Vector3();

const engine = await createEngine({ title: '筆戰三國', art: 'comic', time: 'dusk', shadowHalf: 13 }), nozh = engine.nozh;
await zh.load(); await loadIcons(); await loadNames(); const T = c => zh.show(c);
const physics = new Physics(engine, { gravity: RULE.gravity, ground, bounds: { x0: -FIELD.x, x1: FIELD.x, z0: FIELD.end, z1: FIELD.start + 1 } });
// 按鈕：閃和擋比設計稿多往外 14，才放得下兩顆攻擊鈕上方的招名預覽
const input = new Input(engine, { swipe: false, buttons: [
  { id: 'L', text: T('斬'), size: 92, x: 58 - 12, y: 58 - 12, key: 'KeyJ', mouse: 0, pad: 2, color: '#e0703a' },
  { id: 'H', text: T('劈'), size: 76, x: 152 - 12, y: 46 - 8, key: 'KeyK', mouse: 2, pad: 3, color: '#b8402e' },
  { id: 'D', text: T('閃'), size: 72, x: 46 - 8, y: 168 - 12, key: 'Space', pad: 0, color: '#3f7fc1' },
  { id: 'B', text: T('擋'), size: 72, x: 148 - 12, y: 152 - 12, key: ['KeyL', 'ShiftLeft', 'ShiftRight'], pad: [4, 5], color: '#4e9f6d' },
  { id: 'Z', text: T('字'), lookup: true, size: 56, x: 28, top: 28, color: '#2d6f96' },
  { id: 'P', text: '', icon: ico('pause', 26), size: 56, left: 28, top: 28, color: '#5a4636', pad: 9 },
  { id: 'M', text: T('無雙'), size: 68, x: 210, y: 84, key: 'KeyI', pad: 7, color: '#c8871c', hidden: true },
] });
input.on('down', id => { if (id === 'P') engine.pause(); });
// 無雙鈕：橫拿放在攻擊鈕左邊，直拿往上移，才不會壓到搖桿
const placeM = () => input.button('M').set(engine.size.portrait ? { x: 40, y: 252 } : { x: 210, y: 84 }); placeM(); engine.on('resize', placeM);
// 鏡頭看的是主角旁邊一點的點（eye），主角就會站在畫面偏左，不會被右下的按鈕蓋到
function camOf(B, wide = false) { const W = CAM.wide, k = wide ? 1 : 0, one = (o, d) => ({ dist: o.dist + d * k, pitch: o.pitch + W.pitch * k, fov: o.fov, look: o.look }); return { ...one(B, W.dist), portrait: one(B.tall, W.tall) }; }
const rig = new CameraRig(engine, { mode: 'follow', input, physics, aimLead: CAM.mid, ...camOf(CAM) }); rig.auto = false;
const chars = new CharLib(engine, { physics, shadows: 6 }), sfx = createSfx({ rng: () => Math.random() });
engine.on('gesture', () => { sfx.music.start(.3); });

// 看主角的地方一律改看 eye
{ const look = rig.look.bind(rig); rig.look = (t, snap) => { if (t && t === g.hero?.c) { g.eyeAt(); t = g.eye; } return look(t, snap); }; }
const g = window.__g = { THREE, engine, physics, input, rig, chars, sfx, zh, foes: [], eye: { pos: { x: 0, y: 0, z: 0 } }, arrows: new Set(), startZ: 23.5, zone: { z0: FIELD.gates[0], z1: FIELD.start }, opt: { num: (() => { try { return localStorage.getItem('bz3.a.num') !== '0'; } catch { return true; } })() }, shoutCd: 0, section: 'open', left: 0, crowdLit: false,
  // 排好的事只算這一局的：重來之後，上一局還沒到的全部作廢
  epoch: 0, over: '', after(s, fn, c) { const e = g.epoch; return engine.after(s, () => { if (e === g.epoch) fn(); }, c?.clock || c); },
  newRun() { g.slowN = 0; g.run = { sec: 0, kills: 0, extra: 0, hits: 0, parry: 0, pdodge: 0, order: 0, musou: 0, best: 0, rankSec: [0, 0, 0, 0, 0], moves: {}, words: {} }; return g.run; },
  // 墨氣：氣勢越高漲越快
  inkUp(v) { g.hero.ink = Math.min(100, g.hero.ink + v * (g.run.musou ? MUSOU.again : 1) * [1, 1.1, 1.25, 1.4, 1.6][g.score.rank]); },
  icons: w => [...w].map(c => zh.icon(c) || IC.star).join(''),
  // 頭上的弱點字：提示的時候是空心，打成了才填滿（hud.js）
  tag(ch, c, color, up = 2.25) { return g.hud.tag(nozh ? zh.icon(ch) || ch : ch, o => { const p = c.root.position; o.x = p.x; o.y = p.y + up * c.scale; o.z = p.z; return o; }, { h: ch === '破' ? .72 : .52, color }); },
  // 往畫面深處退 d 公尺：光圈放在角色背後，不蓋住人
  behind(p, d) { const y = rig.yaw; return { x: p.x + Math.sin(y) * d, y: p.y, z: p.z + Math.cos(y) * d }; },
  ringBack(p, r) { const q = g.behind(p, .95), F = g.fx, m = c => c.map(v => v * .35); F.p(F.K.ring, q.x, q.y, q.z, 0, 0, 0, r * 1.5, 1.1, 0, m(F.col.gold[0]), m(F.col.gold[1])); },
  // 打到之後 0.1 秒才出來的那一層：火花、碎屑、墨，大招再一圈光
  // 第一波：還沒漂亮擋過的話，第一個出手的兵換成動作很慢的那一種，這時候別人都不出手
  slowMan(f) { if (g.section !== 'wave1' && g.section !== 'wave2' || f.type !== 'foot' || g.run.parry || (g.slowN || 0) >= SLOW.tries || g.foes.some(e => e !== f && (e.st === 'tell' || e.st === 'strike'))) return false; if (!g.slowN) g.after(.35, () => g.hud.sub('關羽', '他很慢。刀一亮，就按「擋」！', nozh ? "He's slow. When his blade flashes, press block!" : "He's slow. When his blade flashes, press 擋 (block)!", 2.6), engine.time.real); g.slowN = (g.slowN || 0) + 1; g.calm = engine.time.world.t + SLOW.tell + .7; g.hud.hint('B', 'slow', 3.4); return true; },
  burst(p, dir, lv, mat, ring) { const F = g.fx, K = F.K, n = [0, 0, 8, 13, 20, 28][lv] || 8, c = F.col.spark, l = F.col.low; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = .55 * Math.random(), v = (4 + lv * 1.5) * (.4 + Math.random()); F.p(K.spark, p.x, p.y, p.z, (dir.x + Math.cos(a) * s) * v, (.3 + dir.y + Math.random() * .5) * v * .6, (dir.z + Math.sin(a) * s) * v, .8 + lv * .08, 1, 0, c, l); } if (mat === 'armor') F.debris(p, { x: dir.x * .6, y: .7, z: dir.z * .6 }, 2 + lv, 3 + lv, 'armor', 1, .8); else F.ink(p, { x: dir.x, y: .15, z: dir.z }, 3 + lv * 2, 3 + lv, .85); if (ring) g.ringBack(p, .75 + lv * .16); },
  // 特效大字的字模：安靜的時候每 6 格畫一個，要用時才不會卡
  glyphs(s) { [...s].forEach((c, i) => g.after(.6 + i * .1, () => g.fx._glyph(nozh ? zh.icon(c) || IC.star : c), engine.time.real)); },
  shout(f, t, sec, en) { if (g.waves.off) return; g.shoutCd = 2.2; g.hud.say(f, T(t), sec, en); sfx.play('shout', { pos: f.pos, vol: .7 }); },
  // 任兩下攻擊打到的時間至少差 0.45 秒：玩家擋得完一下再擋下一下
  due: [], calm: 0, clearTo(sec) { const t = engine.time.world.t; if (t < g.calm) return false; g.due = g.due.filter(d => d > t - .5); return !g.due.some(d => Math.abs(d - t - sec) < RING.gap); },
  eyeAt() { const p = g.hero?.root.position, B = g.mid?.cam || (g.boss ? CAM.boss : CAM), k = engine.size.portrait ? B.tall.left : B.left, e = g.eye.pos; if (p) { e.x = p.x - Math.cos(rig.yaw) * k; e.y = p.y; e.z = p.z + Math.sin(rig.yaw) * k; } },
  camBack() { rig.set(camOf(g.mid?.cam || (g.boss ? CAM.boss : CAM)), .35); g.wide = false; },
  // 低角度快速退場：要追擊、開無雙、被打到的時候用。從現在的程度接著退，不會跳一下
  lowOut(sec = .12) { const S = rig._shot; if (!S?.low || S.quick) return; const k = clamp(Math.min(S.t / S.in, (S.dur + S.out - S.t) / S.out), 0, 1); S.quick = true; S.out = sec; S.t = S.dur + sec * (1 - k); },
  // 終結技的低角度：壓低靠近一下再拉回。連續打的時候不會每一下都推，免得頭暈
  low(n = 1) {
    const L = CAM.low, S = rig._shot, h = g.hero, t = engine.time.real.t; if (g.scene || g.mid.on === 'ring' || ['air', 'musou', 'dead', 'hurt', 'down'].includes(h.st) || S && !S.low) return; if (S) { if (S.t < S.dur) S.t = Math.min(S.t, S.in); return; } if (t < (this.lowT || 0) && n < L.n || engine.q.has('nolow')) return;
    this.lowT = t + L.gap; rig.shot({ target: g.eye, side: 0, dist: L.dist, pitch: L.pitch, fov: L.fov, look: L.look, in: L.in, dur: L.dur, out: L.out, ...(engine.size.portrait ? L.tall : {}) }); rig._shot.low = true;
  },
  // 三種打擊各自的鏡頭、慢動作、旁邊的人（數字在 tune.js 的 TIER）。tier：heavy｜finish｜parry；d 力的方向；hit 這一下打到的人
  feel(tier, d, hit = []) {
    const K = TIER[tier], h = g.hero, t = engine.time.real.t; g.fx._accent?.(tier); if (K.awe) for (const f of g.foes) if (!hit.includes(f) && f.dist < K.awe) f.awe?.(K.back); window.__t.log('tier', { tier });
    if (tier === 'heavy') return rig.kick(d.x, d.z, K.kick); if (tier === 'parry') return rig.punch(K.punch, K.sec); if (t >= (this.slowT || 0)) { this.slowT = t + K.gap; engine.time.slow(K.slow, K.sec, { out: .2, except: h.c }); }
  },
  // 直式：core 的爆炸框照畫面高算大小，直的會蓋掉半個螢幕，在這裡縮小、往上靠（core/fx.js 的 boom 有大小參數之後就可以拿掉）
  boomFit() { const f = g.fx, bill = f._bill.bind(f), K = COMIC.tall; let next = false; f._bill = (x, y, z, w, h, ...o) => { const b = o[1] === -2; if ((b || next) && engine.size.portrait) { x *= K.x; y *= K.y; w *= K.k; h *= K.k; } next = b; bill(x, y, z, w, h, ...o); }; },
  // 打中時的漫畫大字：同一刀只出一次；左上有敵人的臉、或成詞大字還在，就換到右上。同時冒出來的小字拿掉
  comic(w, force = false) {
    if (!w || !COMIC.on || g.scene || g.hero.st === 'musou' && !force) return; const cam = engine.camera, P = engine.size.portrait, cx = .54 * (P ? COMIC.tall.x : 1), cy = .34 * (P ? COMIC.tall.y : 1), hw = P ? .61 : .21, hh = P ? .26 : .42; let L = g.wordAt && g.wordAt.t > .3 ? 9 : 0, R = 0;
    for (const o of [g.hero, ...g.foes]) { if (o !== g.hero && !o.alive) continue; _bp.set(o.pos.x, o.pos.y + 1.6, o.pos.z).project(cam); if (_bp.z > 1 || Math.abs(_bp.y - cy) > hh || Math.abs(Math.abs(_bp.x) - cx) > hw) continue; if (_bp.x < 0) L++; else R++; }
    const p = L > R ? _bp.set(-.6, .6, .5).unproject(cam) : null;      // 傳一個左上角的點，它就會自己換到右上
    if (!g.fx.boom(nozh ? g.icons(w) : w, p, { kind: COMIC.kind[w] || 'heavy' })) return;      // 框的顏色看原來的字，關中文時換成圖示也一樣
    g.pow = { w, t: 0 }; g.fx.items = g.fx.items.filter(i => i.st !== 'word' && !(i.st === 'pop' && !i.n)); window.__t.log('comic', { word: w });
  },
  // 成詞：0.12 秒後大字從左邊蓋出來（先讓人看清楚打中誰），下中那一列閃金，鼓聲
  bigWord(w, size = .8, hold = .5) { g.fx.items = g.fx.items.filter(i => i.st !== 'idiom' && i.st !== 'word'); g.pow = null; g.fx.idiom(nozh ? g.icons(w) : w, { x: g.hero.pos.x, y: g.hero.pos.y + 2, z: g.hero.pos.z }, { size, hold, burst: false }); g.wordAt = { it: g.fx.items[g.fx.items.length - 1], n: [...w].length, t: hold + .6, big: size > .9 }; },
  idiom(r, p, foe) {
    const w = r.done.zh, first = r.first; { const ep = g.epoch, big = () => ep !== g.epoch ? 0 : g.pow ? g.after(.04, big, engine.time.real) : g.bigWord(w, r.idiom ? 1 : .7); g.after(.12, big, engine.time.real); } g.fx.items = g.fx.items.filter(i => i.st !== 'word' && !(i.st === 'pop' && !i.n)); g.hud.hush(); g.after(.05, () => { sfx.play('idiom'); sfx.play('drum', { level: 3 }); }, engine.time.real); if (r.idiom) g.hud.gold(first); g.score.idiom(w, r.idiom); g.run.words[w] = (g.run.words[w] || 0) + 1; if (r.idiom) g.run.moves[w] = 1; window.__t.log('word', { word: w, first }); g.hud.done(w); g.hud.hideShow({ 橫掃千軍: 'qian', 一刀兩斷: 'duan' }[w] || '-');
    if (first && r.idiom) g.after(.1, () => sfx.play('newMove'), engine.time.real); if (r.idiom && p) g.order.word(w, foe);
  },
  killed(f) { const p = { x: f.pos.x, y: f.pos.y + 1, z: f.pos.z }; g.after(.08, () => g.fx.kill(p, f.last || { x: 0, y: 1, z: 0 }, { level: 2 }), engine.time.real); sfx.play('kill', { pos: p }); g.score.kill(f); window.__t.log('death', { id: f.id, type: f.type }); g.waves.dead(f); },
  spawn(kind, x, z, o = {}) { const f = new Foe(g, kind, x, z, o); g.foes.push(f); return f; },
  lose(by) { if (g.over) return; g.over = 'lose'; input.show(false);      // 倒下之後不能暫停，暫停選單會蓋住「再來」
     const w = g.waves, cp = w.cp; w.deaths[cp] = (w.deaths[cp] || 0) + 1; if (w.lost && cp.startsWith('boss')) SAVE.update(o => { if (o.mode.a.cp?.at === 'boss1') o.mode.a.cp.lost = w.lost; }); window.__t.log('lose', { cp, by: by?.kind, n: w.deaths[cp] }); engine.time.slow(.2, .6, {}); sfx.play('gong'); sfx.music.stinger('lose'); g.hud.uncall(); g.after(1.2, () => g.over === 'lose' && g.hud.lose(true, by), engine.time.real); },
  // 還在飛的箭（連同彈回去的）全部收掉
  noArrows() { for (const s of [...physics.shots.live]) { s.onEnd?.(s, 'clear'); physics.shots.free(s); } g.arrows.clear(); },
  retry(cp) { g.result.wearDue(); g.noArrows(); g.fin = null; g.epoch++; g.result.hide(); g.hud.lose(false); g.hud.hush(); g.fx.clear(); g.wordAt = null; engine.time.reset(); g.chain.reset(); g.hud.railSet(); g.hud.uncall(); g.hud.hideShow(); g.score.reset(); g.scene = null; input.show(true); for (const b of ['L', 'H', 'D', 'B']) input.button(b).set({ hidden: false, glow: false }); g.waves.restart(cp); },
  // 從頭再打一次（結算的「再戰」、暫停選單的「從頭打」）
  replay() { SAVE.update(o => { delete o.mode.a.cp; }); g.waves.deaths = {}; g.waves.snap = null; g.letterOut = null; g.section = 'open'; g.retry('wave1'); g.hud.banner(T('第一波')); },
  // 贏了：勝負當場鎖定；等這一刀的連擊、成語、震波都算完（同一格的最後），才算分存檔、切到收尾演出
  finish(b, dir) { if (g.over) return; g.over = 'win'; g.waves.deaths = {}; g.section = 'finish'; window.__t.log('section', { name: 'finish' }); g.fin = { b, dir }; },
  settle() { const F = g.fin; if (!F) return; g.fin = null; g.result.settle(); g.finale = new Finale(g, F.b, F.dir); },
  // 下戰書：世界停下來，拼完就登場
  letter() { g.letterOut = null; g.friend.gone(); g.props.clear(); g.hud.hideShow(); const h = g.hero, S = g.scene = { tick() { h.b.vel.x = h.b.vel.z = 0; h.c.locomote(0, 0); } }; h.stopCharge(); h.st = 'free'; h.mv = null; h.c.stopUpper(.1); input.show(false); writeLetter(g).then(v => { if (g.scene !== S) return; g.scene = null; input.show(true); g.letterOut = v; g.waves.start('bossIntro'); }); },
};

// ───────── 連擊與氣勢 ─────────
g.score = { combo: 0, t: 0, val: 0, idle: 0, best: 0, kills: 0, killT: 0, killN: 0, lastW: '', rep: 0, words: {},
  total: 0, add(v, why) { if (why === '擋') g.run.parry++; if (why === '閃') g.run.pdodge++; this.val = clamp(this.val + v, 0, 400); this.idle = 0; }, get rank() { return Math.min(4, Math.floor(this.val / 100)); },
  hit(m, key, n, o) { this.combo += n; this.best = Math.max(this.best, this.combo); g.run.best = Math.max(g.run.best, this.combo); this.t = RULE.combo; this.idle = 0; if (o.first) { this.val = clamp(this.val + (o.air ? RULE.rank.air : m.light ? RULE.rank.light : 6) + (o.weak ? RULE.rank.weak : 0), 0, 400); if (m.light) g.inkUp(3); } this.total += o.dmg || 0; g.hud.combo(this.combo, this.total); if (key === 'L1' || key === 'L2') g.hud.done('L'); },
  idiom(w, full) { this.rep = w === this.lastW ? this.rep + 1 : 0; this.lastW = w; this.words[w] = (this.words[w] || 0) + 1; this.add(full ? RULE.rank.idiom[Math.min(2, this.rep)] : 10); if (full) g.inkUp(6); },
  hurt() { this.combo = this.total = 0; this.t = 0; this.val = Math.max(0, this.val - 100); g.hud.combo(0); }, reset() { this.combo = this.total = this.val = 0; g.hud.combo(0); },
  kill(f) { this.kills++; g.run.kills++; if (f?.extra) g.run.extra++; this.killN = this.killT > 0 ? this.killN + 1 : 1; this.killT = .7; if (this.killN === 5) { const f = g.hero.nearest(12); if (f) g.shout(f, '他不是一個人嗎？！'); } },
  tick(dt) { if (this.killT > 0) this.killT -= dt; if (this.t > 0 && (this.t -= dt) <= 0) { this.combo = this.total = 0; g.hud.combo(0); } this.idle += dt; if (this.idle > 2) this.val = Math.max(0, this.val - RULE.rank.decay * dt); g.ring.melee = g.boss ? 1 : this.rank >= 3 ? 3 : RING.melee; const r = this.rank; g.hud.rank(r, r >= 4 ? 1 : this.val % 100 / 100, r > (this._r || 0)); if (r > (this._r || 0)) sfx.play('charge', { vol: .4 }); this._r = r; if (this.idle < 2 && g.hero.alive) g.run.rankSec[r] += STEP; } };
g.newRun();

g.waves = makeWaves(g);
g.count = () => { g.left = g.waves.alive + g.waves.queue.length; };

// ───────── 肉包：走過去就吃 ─────────
const BUN = mergeGeometries([new THREE.SphereGeometry(.2, 12, 8, 0, 6.3, 0, 1.75), new THREE.ConeGeometry(.07, .08, 7).translate(0, .2, 0)]);
g.dropMeat = () => { if (g.meat) return; const h = g.hero.pos, m = g.meat = new THREE.Group(), b = new THREE.Mesh(BUN, engine.mat('cloth', { color: '#f3e4c8' })); m.add(b); b.castShadow = true; m.position.set(clamp(h.x + 3.5, -9, 9), .35, h.z - 5); engine.stage.add(m); m.userData.tag = g.hud.tag(nozh ? IC.bun : '包', o => { o.x = m.position.x; o.y = 1; o.z = m.position.z; return o; }, { h: .4, color: 'gold' }); };
g.noMeat = () => { const m = g.meat; if (!m) return; m.userData.tag.remove(); m.removeFromParent(); g.meat = null; };
g.tickMeat = dt => { const m = g.meat; if (!m) return; m.rotation.y += dt * 1.5; const h = g.hero; if (h.alive && Math.hypot(m.position.x - h.pos.x, m.position.z - h.pos.z) < 1.1 && h.hp < HERO.hp) { h.hp = Math.min(HERO.hp, h.hp + 300); g.fx.heal(h.pos, { ch: nozh ? IC.heart : '癒' }); sfx.play('heal', { pos: h.pos }); g.noMeat(); } };

engine.define('fight', {
  async load() {
    names(); await chars.init(); const W = g.W = await loadWorld(['mai', 'cao', 'juma', 'dun', 'daqi', 'zha', 'wanglou', 'men', 'zhangpeng', 'huopen', 'yuanshan', 'shu', 'shu2', 'kushu', 'shi1', 'shi2', 'liangche', 'youtong', 'liangdai', 'caodui', 'muxiang'], { art: engine.art }); await chars.define('hero', { url: MODEL.hero, dummy: { gear: 'none', detail: 2, color: 0x9c3b2e } }); await chars.define('boss', { url: MODEL.boss, dummy: { gear: 'soldier', detail: 2, color: 0x55502a } }); await defineFriends(g); for (const [id, url] of [['banditS', MODEL.shield], ['banditA', MODEL.archer]]) await chars.define(id, { url, crowd: true, max: 8, dummy: { gear: 'none', detail: 1.1, oneMaterial: true } }); await chars.define('banditE', { url: MODEL.elite, crowd: true, max: 2, dummy: { gear: 'none', detail: 1.1, oneMaterial: true } }); await chars.define('bandit', { url: MODEL.foot, crowd: true, max: 16, dummy: { gear: 'none', detail: 1.1, oneMaterial: true } });
    g.fx = createFx(engine.scene, engine.camera, engine.art.name === 'grey' ? 'real' : engine.art, { ground, font: FX_FONT }); g.boomFit(); { const scr = g.fx.screen.bind(g.fx), big = g.flashes = []; g.bigFlash = () => { const now = engine.time.real.t; while (big.length && (now - big[0] > 1 || now < big[0])) big.shift(); if (big.length && now - big[big.length - 1] < .05) return true; if (big.length >= 3 || now - (big[big.length - 1] ?? -9) < .3) return false; big.push(now); return true; }; g.fx.screen = (o = {}) => { let f = (o.flash || 0) * .55; if (f > .04 && !g.bigFlash()) f = 0; scr({ ...o, flash: f, dur: f ? Math.min(o.dur ?? .2, .18) : o.dur }); }; }   // 光敏感安全：大面積閃光一秒最多三次
    g.fx.remake = root => { g.fx.gsrc.delete(root); g.fx.ghost(root, { max: 1 }); for (const q of g.fx.ghosts) if (!q.k) { q.k = 1; for (const m of q.parts) m.visible = false; } };      // 換了裝備，殘影的形狀先重做好（這一次不顯示）
    g.fx.onPunch = (x, y, s) => engine.post?.punch?.(x, y, s); await g.fx.preload('勢如破竹一刀兩斷橫掃千軍一飛沖天從天而降以牙還牙反擊掄起閃擋癒0123456789'); g.fx.prewarm(engine.renderer); g.stage = await buildStage(engine, W, physics, engine.rng, { nozh }); this.arms = g.arms = new Arms(engine, W, 16); await this.arms.plates(chars, MODEL.eliteShield); g.props = new Props(g); await this.warm();
  },
  enter() {
    g.ring = new Ring(engine, { center: null, camera: rig, ...RING }); g.chain = zh.Chain({ tree: 'a_slash', onBreak: () => g.hud?.break() }); const h = g.hero = new Hero(g); g.ring.center = h.c; input.bufferClock = h.clock; rig.look(h.c, true);
    g.cape = new Cape(engine, h.c); dress(g); this.arms.attach(g.foes); this.aimShield();
    // 腳下淡白環：現在會打誰。四人以上圍過來時，主角腳下的大圈＝「掃」
    const ringMesh = (a, b, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.userData.artSkip = true; m.renderOrder = 5; m.visible = false; engine.stage.add(m); return m; }; this.mark = ringMesh(.52, .6, .55); this.sweep = ringMesh(RULE.crowd - .14, RULE.crowd, .5); g.hud ||= new Hud(g); this.sweepTag = g.hud.tag(nozh ? zh.icon('掃') : '掃', o => { const p = h.root.position; o.x = p.x; o.y = p.y + 2.45; o.z = p.z; return o; }, { h: .5, color: 'white' }); this.sweepTag.visible = false; g.friend = new Friend(g); g.order = new Order(g); g.mid = new Mid(g); g.musou = new Musou(g); g.result = new Result(g);
    zh.bindInput(input);      // 「字」模式點空白會關字卡並離開
    engine.onTick(() => this.late(), 60); engine.onFrame(dt => this.view(dt), 55); g.flag = heroFlag(g, -6.2, 18.4); hookTest(g); if (wantsOpen(engine.q)) { g.section = 'open'; playOpening(g).then(o => { this.begin(false); if (!o.quick) g.after(.2, () => g.hud.sub('', '我完全不知道剛才發生什麼事。不過，我好像有名字了。', 'I have no idea what just happened. But I think I have a name.', 3.6, true), engine.time.real); }); } else { const cp = this.saved(); if (cp) this.resume(cp); else this.begin(true); }
  },
  // 上次打到一半：從那一段接著打（網址有測試參數時不管）
  saved() { const q = engine.q, c = SAVE.load().mode.a.cp; if (!c || q.has('seed') || q.has('nocam')) return null; const run = ['wave2', 'wave3', 'chase', 'ring', 'wall', 'boss1'].includes(c.at) && this.fixRun(c.run); if (run) return { at: c.at, run, lost: c.at === 'boss1' && Number.isInteger(c.lost) ? clamp(c.lost, 0, 9) : 0 }; SAVE.update(o => { delete o.mode.a.cp; }); return null; },
  // 存檔裡的東西不能直接相信：每一格都要是正常的數字，壞的補 0；整包壞掉就只丟掉這個接續點，名字、裝備、別關都留著
  // 上限看 tune.js 的 RUNMAX；招式和詞只收這一關打得出來的
  fixRun(r) {
    const obj = o => o && typeof o === 'object' && !Array.isArray(o), num = (v, max, int = true) => typeof v !== 'number' || !Number.isFinite(v) || v < 0 ? 0 : Math.min(max, int ? Math.floor(v) : v); if (!obj(r)) return null; const N = { ...g.newRun() }, own = (o, k) => obj(o) && Object.hasOwn(o, k) ? o[k] : 0, words = new Set(g.chain.def.lines.filter(l => !l.partial).map(l => l.w));
    for (const k in RUNMAX) if (k in N && typeof N[k] === 'number') N[k] = num(r[k], RUNMAX[k], k !== 'sec'); N.rankSec = N.rankSec.map((v, i) => num(r.rankSec?.[i], RUNMAX.sec, false));
    N.extra = Math.min(N.extra, N.kills); N.kills = Math.min(N.kills, N.extra + MEN);
    for (const w of words) { const n = num(own(r.words, w), RUNMAX.words); if (n) N.words[w] = n; if (([...w].length === 4 || w === '掄起' || w === '反擊') && num(own(r.moves, w), 1)) N.moves[w] = 1; } return N;
  },
  resume(cp) { g.waves.snap = JSON.stringify(cp.run); g.run = JSON.parse(g.waves.snap); g.waves.deaths = cp.lost ? { boss1: cp.lost } : {}; g.waves.restart(cp.at); g.hud.banner(T('接著打！')); g.hud.sub('', '', nozh ? '' : 'Picking up where you left off', 2); window.__t.log('resume', { at: cp.at }); },
  begin(cam) {
    const h = g.hero; g.waves.start('wave1'); g.glyphs('斬轟鏘破砰');
    // 第一秒：鏡頭從側前方甩到背後，這段時間就能動、能砍
    if (cam && !engine.q.has('nocam')) rig.shot({ target: h.c, dist: 4.2, pitch: 9, side: 118, orbit: -88, fov: 48, dur: .55, in: .01, out: .8 }); g.after(.5, () => { const f = g.foes.find(f => f.kind === 'lead') || g.foes[0]; if (f) { g.shoutCd = 0; g.shout(f, '他一個人而已！'); } }); g.after(1.7, () => g.hud.hint('L', 'L', 2.4));
  },
  // 讀取畫面還蓋著的時候，把所有東西先畫過一次：第一刀才不會卡
  async warm() {
    seeStage(g);
    const f = g.fx, p = new THREE.Vector3(0, 1, 18), n = { x: 0, y: .2, z: 1 }, cam = engine.camera; cam.position.set(0, 3, 24); cam.lookAt(p); cam.updateMatrixWorld(); const c = [chars.spawn('hero', { z: 18 }), chars.spawn('bandit', { x: 1, z: 18 }), chars.spawn('boss', { x: -1, z: 18 }), chars.spawn('guan', { x: -2, z: 18 }), chars.spawn('zhang', { x: 2, z: 18 }), chars.spawn('banditS', { x: 1.5, z: 18 }), chars.spawn('banditA', { x: -1.5, z: 18 }), chars.spawn('banditE', { x: 2.4, z: 18 })]; c.forEach(slim); await c[3].equip('main', MODEL.guanBlade); await c[2].equip('main', MODEL.bossBlade); const me = c[0], cloak = new Cape(engine, me); await costume(me, { ...outfit(), main: 'main_han', shoulder: 'shoulder_cheng' }); const W = g.W, bits = ['liangche', 'youtong', 'liangdai'].map((id, i) => { const m = W.mesh(id); m.position.set([-2, 1, 0][i], 0, 17); engine.stage.add(m); return m; }); g.props.place([[2, 17]], [[-3, 16, 0]]); for (const k of this.arms.pl) { k.visible = true; k.matrix.makeTranslation(0, 1, 18); } const fire = f.fire({ x: 0, y: 1, z: 18 }, { size: 1 }); f.explode({ x: 0, y: 1, z: 18 }, { r: 2, wood: .4, life: 1 }); f.finale('萬眾一心', { p }); f.dash?.(p, n);
    f.hit(p, n, 5, 'flesh', { dir: n, crit: true }); f.kill(p, n, { level: 2 }); f.block(p, n, 2); f.parry(p, n); f.shieldBreak(p, n); f.crack(p, { r: 2, level: 4 }); f.inkMark(p, { r: 2 }); f.dustRing(p, 2); f.launch(p); f.heal(p); f.tell(p); f.number(120, p, { crit: true }); f.idiom('勢如破竹', p); f.char('閃', p); f.edge(undefined, .5); f.screen({ flash: .3, lines: .5, dur: .3, at: p }); f.ghost(c[0].root); f.warn({ shape: 'line', pos: p, dir: n, time: 1 }); f.warn({ shape: 'fan', pos: p, dir: n, r: 2, time: 1 }); f.warn({ shape: 'circle', pos: p, r: 2, time: 1 }); f.tell(p, 'danger'); f.trail((a, b) => { a.set(Math.random(), 1, 18); b.set(Math.random(), 2, 18); }, { power: 4 }); f.arrow({ pos: p, vel: { x: 1, y: 0, z: 0 }, g: 0 }); c[0].flash(0xffffff, .1);
    for (const k of Object.values(this.arms.kinds)) for (const m of k.l) { m.count = 1; m.visible = true; m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1, 18)); }
    // 腳下的圈、肉包打到一半才出現：材質先編譯好（留著不 dispose，著色器才不會被丟掉）
    const pre = this.pre = new THREE.Group(), pm = (m, shadow) => { const o = new THREE.Mesh(new THREE.SphereGeometry(.2, 6, 4), m); o.position.copy(p); o.castShadow = shadow; o.userData.artSkip = !shadow; pre.add(o); }; pm(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false, toneMapped: false }), false); pm(engine.mat('cloth', { color: '#f3e4c8' }), true); pm(engine.mat('cloth', { color: '#f3e4c8' }), false); engine.stage.add(pre);
    try { for (let i = 0; i < 5; i++) { if (i === 2) { await costume(me, outfit()); f.gsrc.delete(me.root); f.ghost(me.root, { max: 1 }); } chars._frame(.016, 1); cloak.frame(.016); f.update(.016, .016); await engine.warm(); } } finally {      // 前兩輪穿著結算會送的兩件，後三輪換回他自己的一套：結算換裝、進關第一次閃都不會頓
    fire.stop(); g.props.clear(); for (const m of bits) m.removeFromParent(); for (const k of this.arms.pl) k.visible = false;
    f.clear(); cloak.off(); for (const x of c) x.remove(); pre.removeFromParent(); }
  },
  // 用防守姿勢反推盾該怎麼掛在前臂上，正面才會朝前
  aimShield() { const c = chars.spawn('bandit', { x: 0, z: -80 }); c.play('block', { fade: 0 }); c._stale = c._now = true; c._place(0, 1); c._pose(1); const i = c.lib && this.arms.kinds.shield.i, f = c.wm[i], p = new THREE.Vector3().setFromMatrixPosition(f), q = new THREE.Matrix4().compose(new THREE.Vector3(p.x * .55, p.y + .02, p.z + .24), new THREE.Quaternion().setFromEuler(new THREE.Euler(-.08, .12, 0)), new THREE.Vector3(1.04, 1.04, 1.04)); SHIELD.copy(f).invert().multiply(q); this.arms.kinds.shield.off.copy(SHIELD); c.remove(); },
  tick(dt) {
    const h = g.hero; if (g.scene) return g.scene.tick(dt); if (g.shoutCd > 0) g.shoutCd -= dt; g.musou.tick(); h.tick(dt); for (const f of g.foes) f.tick(dt); g.friend.tick(dt); g.props.tick(dt); for (let i = g.foes.length; i--;) if (g.foes[i].gone) { g.foes[i].remove(); g.foes.splice(i, 1); } g.waves.tick(dt); g.mid.step(dt); g.tickMeat(dt); g.score.tick(STEP); g.order.tick(STEP); if (h.alive) g.run.sec += STEP;
    // 弱點字：寡不敵眾 → 掃；場上亮著的字會在按鈕預覽裡標色
    let near = 0, near6 = 0; const hot = new Set(); for (const f of g.foes) { if (!f.alive) continue; const d = f.dist; if (d < RULE.crowd && f !== g.boss) near++; if (d < 6) near6++; if (f.weak && d < 11) hot.add(f.weakCh); } g.crowdLit = near >= RULE.crowdN; if (g.mid.wall) { hot.clear(); if (g.mid.wall.ch) hot.add(g.mid.wall.ch); } else if (g.crowdLit) hot.add('掃'); g.chain.setHot([...hot]); this.near6 = near6;
    // 鏡頭：出招時不自動轉；敵人全在畫面外時，慢慢幫忙轉過去
    if (!g.mid.steer() && !this.bossCam()) this.fightCam();
    if (near >= CAM.wide.n) this.wideT = CAM.wide.hold; else this.wideT = (this.wideT || 0) - STEP; const wide = this.wideT > 0; if (h.st !== 'air' && h.st !== 'musou' && !g.boss && !g.mid.on && wide !== g.wide) { g.wide = wide; rig.set(camOf(CAM, wide), .5); }
    if (this.k = (this.k || 0) + 1, this.k % 30 === 0 && g.mid.on !== 'quiet') sfx.music.intensity(clamp(.25 + g.score.rank * .14 + near * .05));
  },
  fightCam() {
    const h = g.hero, free = h.st === 'free' && h.t > .8; rig.auto = free; if (rig.lockOn) rig.lock(null); const alive = g.foes.filter(f => f.alive && f.st !== 'dead'); if (alive.length && !alive.some(f => f.seat.onScreen && f.dist < 14) && !rig._shot) { this.lost = (this.lost || 0) + STEP; if (this.lost > .4) { const f = h.nearest(30); if (f) { const a = wrapPi(Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z) - rig.yaw); rig.yaw += clamp(a * .08, -.036, .036); } } } else this.lost = 0;
    // 主角會擋住正前方的人：目標剛好在正前方時，鏡頭慢慢偏開一點，看得到刀砍在誰身上
    const L = h.target, near1 = L?.alive && !rig._shot && h.st !== 'dead' && L.dist < 4.5; if (!near1) { rig.aim.x = rig.aim.z = 0; return; }
    const dx = L.pos.x - h.pos.x, dz = L.pos.z - h.pos.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, d / 1.2) / d; rig.aim.x = dx * k; rig.aim.z = dz * k; const a = wrapPi(Math.atan2(dx, dz) - rig.yaw), w = CAM.side * Math.PI / 180 - Math.abs(a);
    if (h.st !== 'free' || input.move.len < .3) { if (w > .01) rig.yaw -= (a > .14 ? 1 : -1) * Math.min(.014, w * .07); else if (Math.abs(a) > 1.25) rig.yaw += Math.sign(a) * Math.min(.014, (Math.abs(a) - 1.25) * .06); }      // 太偏就慢慢轉回來
  },
  // 敵將戰：鏡頭在主角後方，兩個人都看得到；主角偏一邊，不會擋住敵將
  bossCam() {
    const b = g.boss, h = g.hero; if (!b?.alive || !g.section.startsWith('boss')) return false; rig.auto = false; rig.aim.x = rig.aim.z = 0; const dx = b.pos.x - h.pos.x, dz = b.pos.z - h.pos.z, d = Math.hypot(dx, dz) || .01, A = Math.atan2(dx, dz), a = wrapPi(A - rig.yaw); if (Math.abs(a) > .5 || !this.sgn) this.sgn = a >= 0 ? 1 : -1;
    const sd = b.st === 'break' ? CAM.boss.open : CAM.boss.side, off = (8 + (sd - 8) * clamp((7 - d) / 4)) * Math.PI / 180, y = A - this.sgn * off, p = this.lk ||= { pos: { x: 0, y: 0, z: 0 } }; const r = Math.min(d, 5.5); p.pos.x = h.pos.x + Math.sin(y) * r; p.pos.z = h.pos.z + Math.cos(y) * r; p.pos.y = Math.min(1.2, b.pos.y * .5); rig.lock(d > .5 ? p : null); const open = b.st === 'break'; if (open !== this.openCam && h.st !== 'air') { this.openCam = open; const C = camOf(CAM.boss); if (open) { C.dist -= .9; C.portrait.dist -= .9; } rig.set(C, .4); } return true;
  },
  // 長柄橫掃在 0.24 秒前後，刀柄尾端會穿過腰：慢動作時讓那一小段快點過去（只動姿勢，命中時間另外算）
  hilt() { const w = engine.time.world; if (w._slow(w) > .9) return; for (const c of [g.boss?.c, g.friend?.c]) { const b = c?.base; if (b?.name === 'poleAtk3' && b.t > .212 && b.t < .268) b.t = Math.min(.268, b.t + .014); } },
  late() { this.hilt(); if (!g.scene) { g.hero.strike(); g.musou.strike(); } g.settle(); if (g.musou.live && g.hero.st !== 'musou') g.musou.stop(); },
  // 鏡頭動之前：把鏡頭要看的點放好
  frame() { g.eyeAt(); },
  // 鏡頭動完之後（55，鏡頭是 50）：字、特效、介面都照這一張的鏡頭放，鏡頭衝近時才不會慢一拍
  view(dt) {
    const h = g.hero, w = engine.time.world; if (!engine.paused) g.props.frame(w.fdt); seeAim(engine.renderer, engine.camera, h.root.position); g.hud.frame(engine.paused ? 0 : dt);      // 先算這一格挖空哪裡，介面才知道誰被挖掉
    sfx.listener(engine.camera, h.pos); sfx.speed(clamp(w._slow(w), .2, 1));
    // 成詞大字固定在畫面左邊：不會壓到敵人、敵將的血條和右邊的按鈕
    if (g.pow && (g.pow.t += dt) > COMIC.sec) g.pow = null;
    const W = g.wordAt; if (W) { if ((W.t -= dt) <= 0) g.wordAt = null; else { const cam = engine.camera, tall = engine.size.portrait, z = 6, hh = z * Math.tan(cam.fov * Math.PI / 360), ww = hh * cam.aspect, cols = tall && W.n > 2 ? 2 : W.n, s = Math.min((tall ? .42 : .29) * 2 * ww / (cols * .95), (tall ? .1 : .21) * 2 * hh) * (W.big ? 1 : .8); W.it.size = s; W.it.p.set(-ww * (tall ? .93 : .9) + s * cols * .5, hh * (1 - 2 * (tall ? .33 : g.order.el.classList.contains('on') ? .41 : .31)), -z).applyMatrix4(cam.matrixWorld); } }
    g.W?.see?.(h.pos); g.fx.update(engine.paused ? 0 : w.fdt, engine.paused ? 0 : dt);      // 大字要先放好位置再畫，不然生出來那一張會橫在畫面正中央
    const T = h.target, m = this.mark; m.visible = !!T?.alive && h.alive && h.st !== 'musou' && !g.scene; if (m.visible) { const p = T.c.root.position; m.position.set(p.x, ground(p.x, p.z) + .04, p.z); } const s = this.sweep, on = g.crowdLit && !g.mid.wall && h.alive && h.st !== 'air' && h.st !== 'musou' && !g.scene; s.visible = on; this.sweepTag.visible = on && !rig._shot; if (on) { const p = h.root.position; s.position.set(p.x, p.y + .045, p.z); s.material.opacity = .34 + .2 * Math.sin(engine.time.real.t * 9); }
  },
  exit() { g.ring.dispose(); },
});
await engine.go('fight');
