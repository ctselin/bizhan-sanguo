// 打倒鄧茂以後：慢動作 → 喊戰吼 → 敵人丟下兵器落荒而逃 → 天亮 → 關羽趕來、劉備說話 → 第 15 秒結算、換裝、存檔。
import * as SAVE from '../core/save.js';
import { THREE, clamp, wrapPi } from '../core/engine.js';
import { icon } from '../core/icons.js';
import { T } from './tune.js';
import { GLB } from './hero.js';
import { onTap } from './tap.js';

const N = T.end, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), log = (e, o) => window.__t.log(e, o);
const RANK = [['丙', '木', '#8a5a30', '#f6dfb4'], ['乙', '銅', '#b06a34', '#ffe9cc'], ['甲', '銀', '#8f9aa6', '#ffffff'], ['神', '金', '#d99a1c', '#fff6cf']];
// 這一關拿到的東西：[代號, 存檔的欄位, 名字, 英文, 圖示, 一句話, 英文]
const GAIN = [
  ['bracer_lishi', 'bracer', '力士護臂', "Strongman's Bracers", 'kick', '踢擊兩倍', '2x kicks'], ['off_firebow', 'offhand', '火箭弓', 'Fire-Arrow Bow', 'firearrow', '開場就有弓', 'Start with it'],
  ['off_repeater', 'offhand', '連弩', 'Repeating Crossbow', 'crossbow', '連著射', 'Rapid fire'], ['item_oiljar', 'item', '火油罐', 'Fire-Oil Jar', 'oiljar', '開場帶三罐', 'Start with 3 jars'],
];
const ABOUT = ['改編自《三國演義》，主角是虛構的，戰役順序與人物相遇經過改編。', 'Based on Romance of the Three Kingdoms. The hero is fictional, and the order of events has been changed.'];

export class End {
  constructor(S) { this.S = S; const { engine: E } = S; this.note = document.createElement('div'); this.note.className = 'b-note'; E.root.append(this.note); this.at = { pos: v3() }; }
  reset() { const { S } = this; this.t = 0; S.won = false; S.posing = false; this.note.classList.remove('on'); S.rig.cancelShot(); if (this.lit) { this.lit = false; S.engine.setTimeOfDay(S.night); } this.spin = null; }
  // ── 分數 ── 結算表照這個列
  parts() {
    const { stat: s, parts, hero: h, camp } = this.S, won = this.S.won, sec = Math.floor(this.sec ?? this.S.director.t), P = [['打倒', 'KOs', s.kills, s.kills * 10], ['最高連殺', 'Best streak', s.best, s.best * 20], ['聽懂', 'Understood', s.fast + s.use, (s.fast + s.use) * 50 + s.fast * 30], ['拼字', 'Fused', parts.fused?.length || 0, (parts.fused?.length || 0) * 100], ['完美裝填', 'Perfect reloads', h.perfects || 0, (h.perfects || 0) * 15], ['糧倉', 'Granary', Math.ceil(camp.hp), Math.ceil(camp.hp) * 5], ['受傷', 'Damage taken', Math.round(h.hurtSum || 0), -Math.round(h.hurtSum || 0) * 3]];
    if (won) P.push(['時間', 'Time', Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), 2000 + Math.max(0, 300 - sec) * 10]); return P;
  }
  get score() { return Math.max(0, this.parts().reduce((a, p) => a + p[3], 0)); }
  rank(v = this.score) { return T.ranks.filter(x => v >= x).length; }
  // ── 打倒的那一下 ──
  win(dir) {
    const { S } = this, { boss: b, foes, engine: E, rig, fx, sfx, director: D, hero, input, zh } = S, c = b.c, real = E.time.real, p = c.pos, P = E.size.portrait; S.won = true; b.dead = true; b.clear(); this.sec = D.t; this.at0 = real.t; D.done = true; D.phase = 'end'; D.lines.length = 0; for (const q of D.squads) q.todo.length = 0; const i = foes.list.indexOf(b.f); if (i >= 0) foes.list.splice(i, 1); for (const k in T.gates) { S.hud.arrow(k, false); S.camp.alert(k, false); }
    hero.draw = 0; S.cards.close(); c.stopUpper(0); c.moveScale = .5; c.body.vel.set(0, 0, 0); c.yaw = Math.atan2(-dir.x || 0, -dir.z || 1); c.play('knockdown', { fade: .04, speed: .9 }); S.hud.boss(false); S.hud.arrow('boss', false); for (const id of ['bracer_lishi', 'off_firebow', 'off_repeater', 'item_oiljar']) SAVE.addGear(id); SAVE.update(o => { if (!o.story.trophies.includes('dengmao_spearhead')) o.story.trophies.push('dengmao_spearhead'); });
    log('win', { sec: +this.sec.toFixed(1) }); log('phase', { phase: 'end' }); E.time.stopAll(.12); E.time.slow(N.slow, N.slowSec, { out: .25 }); rig.set({ dist: N.dist[P ? 1 : 0] }, .5); rig.shakePx(12, .5); input.vibrate([60, 40, 90]); const q = v3(p.x, 1.4, p.z); fx.kill(q, v3(dir.x, .4, dir.z), { level: 3, cloth: '#ffbf32' }); fx.debris(q, v3(0, 1, 0), 18, 7, 'metal', 1.3); fx.dustRing(v3(p.x, 0, p.z), 3.4); sfx.play('gong', { vol: 1 }); sfx.play('hitArmor', { pos: q, level: 3 }); if (S.flash('win')) E.art.pulse?.(p.x, p.z, 9, 2, .5); sfx.music?.stinger?.('win');
    const at = (s, f) => S.after(s, f, real), say = (o, sec, who) => D.say(D.call.say(o), 3, { sec, who });
    at(.3, () => S.cry.shout(true));
    at(1.15, () => { say({ type: 'win' }, 1.9); sfx.play('shout', { vol: 1 }); S.ally.shout(); this.rout(); });
    at(1.7, () => { rig.set({ dist: T.view[P ? 1 : 0] }, 1.2); });
    at(2.2, () => this.sunrise());
    at(3.6, () => { say({ type: 'okGuard' }, 1.9); sfx.play('hey', { vol: .9 }); });
    at(4.4, () => S.mid.welcome());
    at(7.6, () => { say({ type: 'guanNice' }, 1.6, 'guan'); sfx.play('hey', { vol: .7, pitch: -2 }); });
    at(9.6, () => { say({ type: 'ending' }, 3, 'liu'); sfx.play('shout', { vol: .7, pitch: 1 }); });
    at(12.9, () => { say({ type: 'god' }, 2, 'zhang'); sfx.play('shout', { vol: .8 }); S.ally.shout(); });
    at(N.result, () => this.result());
  }
  rout() { const { foes, fx, zh, sfx } = this.S; let n = 0; for (const f of foes.list.slice().sort((a, b) => a.id - b.id)) { foes.rout(f); if (n++ < 5 && f.type === 'flee') f.tag = fx.tag(zh.show('落荒而逃') + '!', () => _a.set(f.c.pos.x, 2.2, f.c.pos.z), { h: .42, color: 'white' }); } zh.use('落荒而逃'); if (n) sfx.play('crowd', { vol: .9, pitch: 4 }); log('rout', { n }); }
  sunrise() {
    const { S } = this, E = S.engine; this.lit = true; let last = 0; this.note.textContent = S.zh.nozh() ? ABOUT[1] : ABOUT[0]; this.note.classList.add('on'); log('sunrise', {});
    S.tween(N.sunrise, k => { if (k - last < .012 && k < 1) return; last = k; E.setTimeOfDay(S.night, 'dawn', k); if (S.boss.f) S.boss.lift(1 - k); }, { clock: E.time.real, done: () => log('dawn', {}) });
  }
  tick(dt) { if (this.S.won) this.t = this.S.engine.time.real.t - this.at0; const s = this.spin; if (s) { s.t = Math.min(1, s.t + (1 / 60) / .8); const k = s.t * s.t * (3 - 2 * s.t); this.S.hero.c.yaw = this.face + k * Math.PI * 2; if (s.t >= 1) this.spin = null; } }
  // ── 結算 ── 左邊是主角本人，右邊是成績和換裝
  result() {
    const { S } = this, { hero, rig, input, engine: E, hud, zh, foes, sfx, ally, mid, cards } = S, c = hero.c, P = E.size.portrait, score = this.score, r = this.rank(score), nz = zh.nozh(); S.over = true; S.posing = true; D0(S.director); hud.say(null); input.releaseAll(); input.show(false); this.note.classList.remove('on'); for (const f of foes.list.slice()) foes.remove(f);
    // 站到空地上、面對鏡頭；張飛和關羽站後面
    const [x, z, yaw] = N.stand, Y = yaw * Math.PI / 180, f = { x: Math.sin(Y), z: Math.cos(Y) }, R = { x: -f.z, z: f.x }; hero.reload = null; hero.draw = 0; c.aimAt(null); c.stopUpper(0); c.moveScale = 1; c.warp(x, 0, z, 0); this.face = Y + Math.PI + (P ? .15 : .35); c.yaw = c._py = this.face; c.root.rotation.y = this.face; c.play('cheer', { fade: 0, loop: false, next: 'idle' }); this.beside(ally.c, x + R.x * 1.7 + f.x * 1.6, z + R.z * 1.7 + f.z * 1.6); mid.guest = 3; mid.see(true); this.beside(mid.c, x - R.x * 1.5 + f.x * 2.2, z - R.z * 1.5 + f.z * 2.2);
    const d = P ? 10.4 : 6.2,          /* 直式看的點不能低於 .3：鏡頭往後拉的射線會先碰到地面，整個人被推到臉前面 */
       tan = Math.tan(18 * Math.PI / 180) * d; this.at.pos.set(x + (P ? 0 : R.x * tan * E.size.w / E.size.h * .52), 0, z + (P ? 0 : R.z * tan * E.size.w / E.size.h * .52)); rig.shot({ target: this.at, dist: d, pitch: P ? 13 : 7, yaw, fov: 36, look: P ? .35 : 1.12, dur: 1e9, in: .01, out: .01 });
    if (!this.S.saved) { this.S.saved = true; SAVE.finish('b', r + 1, score, Math.floor(this.sec)); } const best = SAVE.load().best.b, [ch, mat, bg, fg] = RANK[r];
    sfx.play('drumroll'); sfx.play('levelup'); log('result', { win: true, rank: ch, score }); hud.mode = 'win'; const O = hud.over, s = t => zh.show(t), num = p => `<span><span data-zh="${p[0]}">${nz ? p[1] : s(p[0])}</span><b>${p[2]}</b><i>${p[3] >= 0 ? '+' : ''}${p[3]}</i></span>`;
    const look = S.director.call.say({ type: 'zhangPu' }), picks = cards.picks.filter(n => n !== 28), uniq = [...new Set(picks)];
    O.innerHTML = `<div class="res"><div class="top"><div class="seal" style="background:${bg};color:${fg}">${s(ch)}</div><div><h1>${nz ? 'We held it!' : `<span data-zh="守住">${s('守住了！')}</span><small>We held it!</small>`}</h1><div class="sc"><b>${score}</b>${best.score <= score ? `<em>${nz ? 'New best!' : s('新紀錄！')}</em>` : `<em class="o">${nz ? 'Best' : s('最高')} ${best.score}</em>`}</div></div></div>
      <div class="b-num">${this.parts().map(num).join('')}</div>${uniq.length ? `<div class="took">${uniq.map(n => { const q = zh.card(n), k = picks.filter(m => m === n).length; return `<span data-zh="${q.zh}">${nz ? q.en : s(q.zh)}${k > 1 ? '×' + k : ''}</span>`; }).join('')}</div>` : ''}
      <h2>${nz ? 'You got these. Tap to equip.' : `${s('拿到的裝備，點一下換上')}<small>Tap to equip</small>`}</h2><div class="gears"></div><div class="b-btns"><button data-id="again">${nz ? 'Again' : s('再來')}</button><button class="s" data-id="home">${nz ? 'Home' : s('首頁')}</button><p class="look"></p></div></div>`;
    if (look && !nz) O.querySelector('.look').textContent = look.show; else if (look) O.querySelector('.look').textContent = look.en; this.gears(); O.classList.add('on', 'win'); E.root.classList.add('panel'); hud.wire(O);
  }
  beside(c, x, z) { c.body?.vel.set(0, 0, 0); c.warp(x, 0, z, this.face); c.stopUpper(0); c.moveScale = 1; c.play(c === this.S.ally.c ? 'laugh' : 'idle', { fade: 0 }); }
  gears() {
    const { zh } = this.S, nz = zh.nozh(), on = SAVE.load().gear.equipped, G = this.S.hud.over.querySelector('.gears'); G.replaceChildren(...GAIN.map(q => { const b = document.createElement('button'), w = on[q[1]] === q[0]; b.className = w ? 'on' : ''; b.dataset.g = q[0]; b.innerHTML = `${icon(q[4], { size: 30 })}<span><b data-zh="${q[2]}">${nz ? q[3] : zh.show(q[2])}</b><small>${nz ? q[6] : zh.show(q[5])}</small></span><i>${w ? icon('check', { size: 16 }) : ''}</i>`; onTap(b, () => this.wear(q)); return b; }));
  }
  // 換上或脫下：模型真的換、轉一圈、存檔
  async wear([id, slot]) {
    const { S } = this, { hero, fx, sfx, engine: E } = S, on = SAVE.load().gear.equipped[slot] === id, run = S.run; if (E.paused) E.resume(); SAVE.equip(slot, on ? null : id); this.gears(); sfx.play(on ? 'uiBack' : 'equip', { level: 4 }); log('wear', { id, on: !on }); this.spin = { t: 0 };
    if (GLB.has(id)) await hero.wear(slot, on ? null : id); if (S.run !== run) return; if (slot === 'offhand') { hero.hasBow = true; hero.w = !on && id === 'off_firebow' ? 'bow' : 'rep'; hero.show(); } if (slot === 'item') hero.jars = on ? T.jar.start : T.jar.max; if (!on) fx.levelUp?.(v3(hero.pos.x, .05, hero.pos.z)); hero.c.play('cheer', { fade: .12, loop: false, next: 'idle' });
  }
}
const D0 = D => { D.cur = null; D.lines.length = 0; }, _a = v3();
