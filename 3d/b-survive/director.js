// 出兵和喊話：先預約 → T−2.0 秒張飛喊 → T−0.8 秒燈籠、鼓、箭頭 → T 進門。順便判定玩家有沒有聽懂。
import { STEP, wrapPi } from '../core/engine.js';
import { T } from './tune.js';

const D = Math.PI / 180, L = T.lead, PRE = .9;            // 敵人提早 0.9 秒在門外黑處出現、往門跑，第 T 秒剛好跨過門檻
const WORD = { east: '東邊', west: '西邊', south: '南邊', north: '北邊' };

export class Director {
  constructor(S) { this.S = S; this.call = S.zh.Callout({ rng: () => S.engine.rng.next() }); }
  reset(again = false) { Object.assign(this, { t: 0, wave: 0, next: 0, squads: [], lastCall: -99, waitUntil: 0, phase: 'w1', done: false, again, lines: [], showing: 0, said: {}, blockT: 0, praise: 0, m2: 0, asked: false, carted: false, nextAdd: T.boss.adds.first, addN: 0, knocks: 0, knockAt: undefined, first: again ? T.start.again : T.start.first, kicks: 0, blockAt: -9, cur: null, holds: 0, tests: 0 }); this.S.hud.say(null); for (const k in T.gates) this.S.hud.arrow(k, false); window.__t.log('phase', { phase: 'w1' }); }
  get reserved() { return this.squads.reduce((a, q) => a + q.todo.length, 0); }
  gates(list) { return [...new Set(list.map(q => q[0]))]; }
  // 這一波這種兵的血量
  hpOf(type) { return T.waves[Math.min(this.wave, T.waves.length - 1)].hp[type] ?? T.foes[type].hp; }
  // 直接跳到某一波（測試、練習用）
  jump(w) { this.wave = w; this.next = 0; this.squads = []; this.phase = T.waves[w]?.id || 'boss'; this.waitUntil = 0; this.S.hud.stage(w); }
  // ── 每次邏輯 ──
  tick(dt) {
    const S = this.S; this.t += dt; this.speak(); if (S.hero.dead || this.done) return; const t = this.t, W = T.waves[this.wave];
    for (const q of this.squads) this.run(q, dt);
    // 預約下一隊：人數上限夠、離上次喊話夠久；上一隊剩 3 個以下就不用等
    if (W && this.next < W.squads.length && t >= this.waitUntil) {
      const list = W.squads[this.next], n = list.reduce((a, q) => a + q[2], 0), last = this.squads.at(-1), left = S.foes.count + this.reserved, since = t - this.lastCall;
      const ok = !last ? t >= this.first - L.call - 1e-6 : last.wave !== this.wave ? true : since >= W.gap && (left <= W.keep || since >= W.gap + 5);
      if (ok && T.cap - left >= n - (W.over ?? L.over)) this.reserve(list, n);
    }
    // 一隊清完
    for (const q of this.squads) if (!q.cleared && !q.todo.length && q.entered && q.live.every(f => f.gone || f.st === 'die')) { q.cleared = true; window.__t.log('squadClear', { squad: q.id }); S.cards.squadCleared(); }
    if (W && this.next >= W.squads.length && this.squads.every(q => q.cleared)) return this.waveClear();
    if (this.phase === 'mid2') this.break2(); if (this.phase === 'boss') this.more();
    this.tips(dt);
  }
  // 中場二：先挑卡、再挑戰吼，然後車推進來、南門關上。拿到護臂（或等太久）敵將就踹門進來
  break2() {
    const S = this.S, M = T.mid2, t = this.t - this.m2, free = !S.cards.pending;
    if (!this.asked) { if (t > M.wait && free || t > 5) { this.asked = true; S.cry.ask(); } return; }
    if (!this.carted) { if (S.cry.on) return; this.carted = true; this.m2 = this.t; S.mid.start(2); S.boss.shut(); S.camp.refill(4); S.hud.stage(4); return; }
    // 等你拿護臂的時候，敵將在外面撞南門：一下比一下重
    if (S.mid.parked && t > (this.knockAt ??= t + .4)) { this.knockAt = t + M.knock; const n = this.knocks = (this.knocks || 0) + 1, p = { x: 0, y: 1.2, z: 13.4 }; S.sfx.play('hitWood', { vol: .8, pitch: -4 }); S.sfx.play('drum', { vol: .7, pitch: -2 }); S.rig.shakePx(Math.min(6, 2 + n), .22); S.fx.debris(p, { x: 0, y: .4, z: -1 }, 5, 4, 'wood', 1.2); S.fx.dust({ x: 0, y: 0, z: 13 }, { r: 1.4, n: 4 }); S.hud.arrow('south', true); }
    if (t >= M.sec && (S.mid.taken || t >= M.ask) && !S.cry.busy && free) { this.phase = 'boss'; S.hud.arrow('south', false); S.boss.start(); }
  }
  // 敵將叫來的補兵：一樣先喊方位
  more() {
    const S = this.S, A = T.boss.adds, b = S.boss; if (b.dead || b.t < this.nextAdd || b.busy) return; if (this.addN >= A.gates.length) return; const n = A.squad.reduce((a, q) => a + q[1], 0); if (S.foes.count - 1 + this.reserved + n > A.max) { this.nextAdd = b.t + 1.5; return; }
    const g = A.gates[this.addN++]; this.nextAdd = b.t + A.every; this.reserve(A.squad.map(([type, k]) => [g, type, k]), n);
  }
  reserve(list, n) {
    if (this.phase === 'mid1') this.enter(this.wave);
    const gates = this.gates(list), q = { id: ++this.sid || (this.sid = 1), wave: this.wave, i: this.next++, list, gates, T: this.t + L.call, todo: [], live: [], called: false, icon: false, entered: false, fast: 0, heard: null };
    const lane = {}; for (const [g, type, k, goal] of list) for (let i = 0; i < k; i++) { lane[g] ??= 0; q.todo.push({ g, type, goal, lane: lane[g], at: q.T + lane[g] * T.stagger }); lane[g]++; }
    this.squads = this.squads.filter(o => !o.cleared || o === this.squads.at(-1)); this.squads.push(q); this.lastCall = this.t; window.__t.log('reserve', { squad: q.id, T: +q.T.toFixed(3), n }); this.shout(q);
  }
  run(q, dt) {
    const S = this.S, t = this.t; if (q.fast > 0) q.fast -= dt; if (q.heard) this.listen(q);
    if (!q.icon && t >= q.T - L.icon - 1e-6) { q.icon = true; for (const g of q.gates) { S.camp.alert(g, true); S.hud.arrow(g, true); S.sfx.play(T.gates[g].drum, {}); } window.__t.log('icon', { squad: q.id, gates: q.gates.join() }); }
    while (S.foes.count < T.cap && q.todo.some(o => t >= o.at - PRE - 1e-6)) { const i = q.todo.findIndex(o => t >= o.at - PRE - 1e-6); if (i < 0) break; const o = q.todo.splice(i, 1)[0]; q.live.push(S.foes.spawn(o.type, o.g, o.lane, PRE, q, o.goal)); }
    if (!q.entered && t >= q.T - 1e-6) { q.entered = true; if (q.bonus) q.fast = T.heard.bonusSec; q.heard = null; window.__t.log('spawn', { squad: q.id, gates: q.gates.join() }); S.sfx.play('crowd', { pos: { x: T.gates[q.gates[0]].x, y: 1, z: T.gates[q.gates[0]].z }, vol: .8 }); if (q.i === 0 && this.phase !== 'boss') S.sfx.play('hornEnemy', { vol: .8 }); }          // 每一波第一隊跨過門：號角。等方位鼓敲完才吹，不蓋掉方位
    if (q.entered && !q.dark && t > q.T + 2.6) { q.dark = true; for (const g of q.gates) { S.camp.alert(g, false); S.hud.arrow(g, false); } }
  }
  // ── 喊話 ──
  shout(q) {
    const S = this.S, g = q.gates, has = k => q.list.some(l => l[1] === k); q.called = true; for (const o of this.squads) if (o !== q && o.icon && !o.dark && this.t > o.T + .6) { o.dark = true; for (const k of o.gates) if (!q.gates.includes(k)) { S.camp.alert(k, false); S.hud.arrow(k, false); } } let line = this.call.say(g.length > 2 ? { type: 'D3' } : g.length === 2 ? { type: 'D2', dir: g[0], dir2: g[1] } : has('shield') ? { type: 'E1', dir: g[0], enemy: this.foeId('盾兵') } : has('archer') ? { type: 'E2', dir: g[0], enemy: this.foeId('弓手') } : { type: 'D1', dir: g[0] });
    if (q.list.some(l => l[3] === 'g')) { line = [line, this.call.say({ type: 'E3' })]; window.__t.log('callout', { tip: 'E3', squad: q.id }); }          // 有衝糧倉的：方位後面接著喊
    this.say(line, 3, { portrait: true, sec: line.length ? 2 : 1.6 }); S.sfx.play('shout', { vol: .9 }); S.ally?.shout(); window.__t.log('callout', { squad: q.id, zh: [].concat(line).map(l => l?.zh).join(''), gates: g.join(), wave: this.wave });
    if (g.length === 1 && !S.zh.nozh()) q.heard = { gate: g[0], from: this.toward(S.hero.heading() ?? S.hero.c.yaw), was: null, t: 0 };
  }
  foeId(zh) { const w = this.S.zh.word(zh); return w ? w.id : zh; }
  // 方向 yaw 指著哪個門（±45°）
  toward(yaw) { if (yaw === null) return null; const p = this.S.hero.pos; let b = null, bd = T.heard.cone * D; for (const k in T.gates) { const g = T.gates[k], a = Math.abs(wrapPi(Math.atan2(g.x - p.x, g.z - p.z) - yaw)); if (a <= bd) { bd = a; b = k; } } return b; }
  // 聽懂判定：第一次明確轉向，朝同一個門連續 0.3 秒
  listen(q) {
    const S = this.S, h = q.heard, now = this.toward(S.hero.heading()); if (now === null || now === h.from) { h.was = null; h.t = 0; if (now === null) return; if (h.from === h.gate) { q.heard = null; } return; } if (now !== h.was) { h.was = now; h.t = 0; } if ((h.t += STEP) < T.heard.sec) return;
    const w = WORD[h.gate], ev = now !== h.gate ? 'miss' : q.icon ? 'use' : 'fast'; q.heard = null; window.__t.log('heard', { squad: q.id, word: w, kind: ev });
    if (ev === 'miss') { S.zh.miss(w); return; } S.stat[ev]++; S.zh.use(w, { fast: ev === 'fast' }); if (ev === 'fast') { q.bonus = true; S.hud.stamp(); S.sfx.play('perfect', { vol: .8 }); }
  }
  /* 上中只有一列，一次一條：方位和危險 3 ＞ 敵將說話 2.5 ＞ 弱點動作 2 ＞ 拼字、拿到東西 1.5 ＞ 稱讚 1。
     3 馬上播；其他的排隊，敵將出招時一律先等（先看人和紅圈，再看字）。等太久就不播了。 */
  say(line, pri = 1, o = {}) {
    if (!line) return; const now = this.S.engine.time.real.t, wait = this.cur && now < this.cur.until; if (pri < 3 && (this.S.boss.busy || wait && pri <= this.cur.pri + (this.cur.pri >= 2 ? 0 : -1))) { this.lines.push({ line, pri, o, at: now }); this.lines.sort((a, b) => b.pri - a.pri || a.at - b.at); this.lines.length = Math.min(3, this.lines.length); return; }
    this.cur = { pri, until: now + (o.sec || 1.6) }; this.S.hud.say(line, o); window.__t.log('say', { pri, zh: line.lane ? line.text : [].concat(line).map(l => l?.zh).join('') });
  }
  lane(text, en = '', sec = 1.3, pri = 1.5) { this.say({ lane: true, text, en }, pri, { sec }); }
  speak() {
    const now = this.S.engine.time.real.t; if (this.cur && now >= this.cur.until) { this.cur = null; this.S.hud.say(null); } if (this.cur || !this.lines.length) return; this.lines = this.lines.filter(n => now - n.at < 1.2 + n.pri); if (this.S.boss.busy) return; const n = this.lines.shift(); if (n) this.say(n.line, n.pri, n.o);
  }
  // ── 弱點和動作提醒 ──
  onBlocked() { this.blockAt = this.t; }
  onKick() { this.kicks++; }
  tips(dt) {
    if (this.S.boss.busy) return; const S = this.S, h = S.hero.pos; if (this.t - (this.blockAt ?? -9) < .4) this.blockT += dt; else this.blockT = Math.max(0, this.blockT - dt * 2);
    if (this.blockT > 1.5 && this.t - (this.said.W2 ?? -99) > 12) { this.said.W2 = this.t; this.blockT = 0; this.say(this.call.say({ type: 'W2' }), 2); S.sfx.play('hey', { vol: .8 }); window.__t.log('callout', { tip: 'W2' }); }
    if (this.t - (this.said.W3 ?? -99) > 9 && S.foes.list.some(f => (f.type === 'shield' || f.type === 'bomber') && f.st === 'run' && Math.hypot(f.c.pos.x - h.x, f.c.pos.z - h.z) < 3)) { this.said.W3 = this.t; this.say(this.call.say({ type: 'W3' }), 2); S.sfx.play('hey', { vol: .8 }); window.__t.log('callout', { tip: 'W3' }); S.after(S.zh.nozh() ? 0 : .5, () => { S.input.button('kick').set({ glow: true }); S.after(1.6, () => S.input.button('kick').set({ glow: false }), S.engine.time.real); }, S.engine.time.real); }
    if (this.said.W1 !== this.wave && S.hero.hasBow && S.foes.list.filter(f => f.type === 'shield' && !f.bare && f.st !== 'enter').length >= 2) { this.said.W1 = this.wave; this.say(this.call.say({ type: 'W1' }), 2); S.sfx.play('hey', { vol: .8 }); window.__t.log('callout', { tip: 'W1' }); }
    const H = S.parts.hinted(dt); if (H && S.parts.hints < T.parts.hints && t0(this.said.H1, this.t) > 15) {          // 喊三次就好，之後看地上的虛線
      const line = this.call.say({ type: 'H1', id: H[0] === H[1] ? 'b_hint' : 'b_hint2', char: H[2] }); if (line) { S.parts.hints++; this.said.H1 = this.t; this.say(line, 1); window.__t.log('callout', { tip: 'H1', zh: line.zh }); } }
  }
  // 一罐炸倒五個以上
  cheer() { if (t0(this.said.P, this.t) < 8) return; this.said.P = this.t; this.say(this.S.zh.dialog(this.S.engine.rng.next() < .5 ? '好樣的！' : '漂亮！', { en: 'Nice one!', ink: false }), 1); this.S.sfx.play('hey', { vol: .8 }); }
  // 二十連殺：全寨跟著喊你的戰吼
  onCombo(n) { if (this.S.won) return; if (n % 20 === 0) return void this.S.cry.shout(false); if (n % 10 === 0) { this.say(this.call.say({ type: 'zhangMore', id: 's_zhang_more' }), 1, { portrait: true }); this.S.sfx.play('hey', { vol: .7 }); } }
  waveClear() {
    const S = this.S, was = this.wave; S.parts.vacuum(); S.hero.heal(T.waveHeal); window.__t.log('waveClear', { wave: was }); S.sfx.music?.stinger?.('wave'); this.wave++; this.next = 0; this.waitUntil = this.t + (T.waves[this.wave]?.rest ?? L.rest); if (was === 2) S.mid.leave();
    if (this.wave >= T.waves.length) { this.phase = 'mid2'; this.m2 = this.t; window.__t.log('phase', { phase: 'mid2' }); this.say(this.call.say({ type: 'waveClear' }), 2, { sec: 1.6 }); return; }
    if (was === 1) { this.phase = 'mid1'; this.waitUntil = this.t + T.mid.sec - L.call; S.after(.5, () => !S.over && S.mid.start()); window.__t.log('phase', { phase: 'mid1' }); S.after(T.mid.sec - 3, () => this.phase === 'mid1' && this.enter(2)); return; }          // 中場一：拿到弓就叫第三波；一直不拿，12 秒後照樣開始
    const w = this.wave; if (w === 3) this.say(this.call.say({ type: 'wave4' }), 2, { sec: 1.8 }); S.after(.8, () => this.enter(w));
  }
  // 換到第 w 波：補東西、亮燈號（只做一次）
  enter(w) { const S = this.S; if (this.phase === T.waves[w].id || this.wave !== w || S.over || S.won || S.hero.dead) return;          /* 已經輸了、贏了就不再換波 */ S.camp.refill(w); S.hud.stage(w); this.phase = T.waves[w].id; window.__t.log('phase', { phase: this.phase }); }
  // 中場一：wait 秒後喊第三波，不用乾等
  hurry(wait = 0) { if (this.phase !== 'mid1') return; this.waitUntil = Math.min(this.waitUntil, this.t + wait); }
}

const t0 = (at, now) => now - (at ?? -99);
