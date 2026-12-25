// window.__t：給自動測試用。引擎已經有 ready/seed/speed/press/stick/log/ff，這裡補 A 關自己的。
import * as zh from '../core/zh.js';
import { WAVES, BOSS } from './tune.js';
import { ZONES } from './waves.js';
const r2 = v => +(+v).toFixed(2), P = p => [r2(p.x), r2(p.y), r2(p.z)];
export function hookTest(g) {
  const E = g.engine, T = window.__t, S = E.test; if (T._a) return; T._a = true;
  S.state('rt', () => Math.round(performance.now())); S.state('section', () => g.section); S.state('timeScale', () => r2(E.time.world.rate || E.time.world._slow(E.time.world))); S.state('lookup', () => !!g.input.looking);
  S.state('hero', () => { const h = g.hero; return { hp: h.hp, guard: r2(h.guard), ink: r2(h.ink), st: h.st, move: h.st === 'atk' || h.st === 'air' ? h.key || 'jump' : h.st === 'dodge' ? '閃' : h.st, clip: h.c.playing, moveT: Math.round(h.c.time * 1000), pos: P(h.pos), yaw: r2(h.yaw), airborne: h.airborne, invuln: h.invuln, target: h.target?.id || null, frozen: h.clock.isFrozen, counter: r2(h.counterT) }; });
  S.state('rail', () => [0, 1, 2, 3].map(i => g.chain.cells[i] || '')); S.state('preview', () => { const p = g.chain.preview(), f = q => q ? q.label : ''; return { L: f(p.L), H: f(p.H), Llit: p.L?.lit || 0, Hlit: p.H?.lit || 0, hot: [...g.chain.hot] }; });
  S.state('rank', () => g.score.rank); S.state('rankValue', () => r2(g.score.val)); S.state('combo', () => g.score.combo); S.state('kills', () => g.score.kills); S.state('sweep', () => g.crowdLit);
  S.state('enemies', () => g.foes.filter(f => f.st !== 'dead').map(f => ({ id: f.id, type: f.type, hp: Math.max(0, f.hp), state: f.st, t: r2(f.t), pos: P(f.pos), tag: f.weakCh, hasToken: f.seat.token, onScreen: f.seat.onScreen, shield: f.shielded, dist: r2(f.dist) }))); S.state('tokens', () => ({ melee: g.ring.used('melee'), ranged: g.ring.used('ranged'), maxMelee: g.ring.melee })); S.state('perf', () => E.stats());
  const seed = T.seed; T.seed = n => { seed.call(T, n); zh.resetWords(); return n; };
  const press = T.press; T.press = (id, ms) => id === 'P' ? (E.pause(), true) : press(id, ms);
  T.spawn = (type, x, z, o) => g.spawn({ step: 'foot' }[type] || type, x, z, o).id;
  // 清場：只留主角，不放敵人（測單一招式用）
  T.clear = (x = 0, z = 18, yaw = Math.PI) => { g.zone = ZONES.find(Z => z >= Z.z0 && z <= Z.z1) || g.zone; g.epoch++; g.over = ''; g.scene = null; g.hud.lose(false); g.result.hide(); g.props.clear(); g.mid.stop(); g.friend.gone(false); g.order.reset(true); g.input.show(true); g.waves.off = true; g.waves.queue.length = 0; g.waves.going = false; for (const f of g.foes) f.remove(); g.foes.length = 0; g.boss = null; g.hud.bossBar(null); g.hud.uncall(); g.easy = false; g.rig.lock(null); g.left = 0; g.section = 'lab'; const h = g.hero; h.revive(z); h.c.warp(x, 0, z, yaw); h.b.warp(x, 0, z); g.chain.reset(); g.score.reset(); g.rig.yaw = yaw; g.rig.cancelShot(); g.rig._shot = null; g.rig.look(h.c, true); g.camBack(); E.time.reset(); g.fx.clear(); T.events.length = 0; return true; };
  T.foe = id => g.foes.find(f => f.id === id);
  S.state('boss', () => g.boss ? { hp: Math.max(0, g.boss.hp), posture: r2(g.boss.posture), phase: g.boss.phase, move: g.boss.mv, st: g.boss.st, t: r2(g.boss.t), tag: g.boss.weakCh, shout: g.hud.callWho === g.boss && g.hud.callT > 0 ? g.boss.mv : null, stuck: g.boss.stuck, clip: g.boss.c.playing } : null);
  S.state('player', () => { const p = zh.getPlayer() || {}; return { name: p.zh, flag: p.flag, cry: p.cry }; });
  S.state('call', () => g.order.cur ? { word: g.order.cur.word, keys: g.order.cur.keys, t: r2(g.order.cur.t), tip: g.order.cur.hintShown } : null); S.state('run', () => ({ ...g.run })); S.state('weapon', () => g.hero.gear?.main || ''); S.state('over', () => g.over); S.state('jars', () => g.props.jars.map(j => [r2(j.x), r2(j.z), j.st])); S.state('cart', () => { const o = g.props.rolling; return o ? { x: r2(o.c.x), z: r2(o.c.z), dx: r2(o.dir.x), dz: r2(o.dir.z), t: r2(o.t) } : null; });
  const go = n => { g.waves.off = false; g.retry(n); };
  S.state('mid', () => { const M = g.mid, C = M.cart, c = M.call, W = M.wall; return M.on ? { on: M.on, t: r2(M.t), cart: C && !C.dead ? { x: r2(C.x), z: r2(C.z), hp: Math.round(C.hp), st: C.st, v: r2(C.v), gap: r2(Math.hypot(C.x - g.hero.pos.x, C.z - g.hero.pos.z)) } : null, call: c ? { d: c.d, by: c.f.id, t: r2(c.t), T: c.T, tip: c.tip, how: c.how } : null, last: !!M.last, over: !!M.over, n: M.n, ok: M.ok, wall: W ? { x: r2(W.x), z: r2(W.z), i: W.i, st: W.st, t: r2(W.t), word: W.word || '', keys: W.keys || '', tip: !!W.tip } : null } : null; });
  for (const n of [...Object.keys(WAVES), 'chase', 'ring', 'wall', 'bossIntro', 'boss1', 'boss2']) S.section(n, () => go(n));
  S.section('bossBreak', () => { go('boss1'); const h = g.hero, b = g.boss; b.c.warp(h.pos.x, 0, h.pos.z - 2.2); b.b.warp(h.pos.x, 0, h.pos.z - 2.2); b.set('move'); b.shatter({ x: 0, z: -1 }); });
  S.section('lose', () => { g.hero.hp = 1; g.hero.inv = 0; g.hero.st = 'free'; g.hero.struck({ kind: '橫掃', from: { x: g.hero.pos.x, z: g.hero.pos.z - 1 }, dmg: 999, guard: 0 }); });
  S.section('win', () => { if (!g.boss) go('boss2'); g.boss.set('move'); g.boss.hp = 0; g.boss.kill({ x: 0, y: 0, z: -1 }); }); S.section('finish', () => { go('boss2'); g.boss.set('move'); g.boss.hp = 0; g.boss.kill({ x: 0, y: 0, z: -1 }); }); S.section('result', () => { go('boss2'); g.over = 'win'; g.section = 'finish'; g.result.settle(); g.result.show(); });
}
