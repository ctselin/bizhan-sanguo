// 打倒鄧茂以後：慢動作 → 喊戰吼 → 敵人丟下兵器落荒而逃 → 天亮 → 關羽趕來、劉備說話 → 第 15 秒結算、換裝、存檔。
import * as SAVE from '../core/save.js';
import { THREE, clamp, wrapPi } from '../core/engine.js';
import { icon } from '../core/icons.js';
import { T } from './tune.js';
import { GLB } from './hero.js';
import { onTap } from './tap.js';
import { OUT } from './hud.js';
import { pathLen, pick, route, shadeBody } from './models.js';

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
  reset() { const { S } = this; this.t = 0; S.engine.root.classList.remove('dawn'); S.won = false; S.posing = false; this.seeLiu(false); this.liuSlow = null; this.liuTalk = false; this.note.classList.remove('on'); S.rig.cancelShot(); if (this.lit) { this.lit = false; S.engine.setTimeOfDay(S.night); } this.spin = null; }
  // ── 劉備 ── 有 chars/liubei.glb 才會走進來；有 beckon 這個動作才招手。沒有檔案就跟以前一樣只有頭像說話
  async load() { const url = await pick(['liubei.glb']); if (!url) return; try { await this.S.chars.define('liubei', { url, scale: T.hero.scale, outline: false }); this.hasLiu = true; } catch (e) { console.warn('[end] 劉備沒載到', e); } }
  spawn() { if (!this.hasLiu || this.liu) return; const c = this.liu = this.S.chars.spawn('liubei', { x: 0, z: -21, yaw: 0 }), R = c.root, done = () => { this.arms(true); R.userData.shadeAll = true; shadeBody(this.S.engine, R); R.traverse(m => { if (m.userData.artOutline && m.name !== 'shade') m.castShadow = false; }); }; this.seeLiu(false); return Promise.all(['main', 'offhand'].map(s => c.equip(s, 'gear/main_liubei.glb').catch(() => null))).then(done); }
  // 雙劍：true 拿在手上，false 收到背上（背上那兩支劍柄出來）。行禮、招手前先收
  arms(on) { const c = this.liu; if (!c) return; for (const s of ['main', 'offhand']) for (const p of c.equipped[s]?.parts || []) p.visible = on; c.root.traverse(o => { if (/^liubei_hilt/.test(o.name)) o.visible = !on; }); }
  seeLiu(v) { const c = this.liu; if (!c) return; c.hidden = !v; c.root.visible = v; if (!v) this.liuSt = ''; }
  comeIn() { const c = this.liu; if (!c) return; this.liuSt = 'come'; this.liuTalk = false; c.spot = null; this.arms(true); c.warp(-1.9, 0, -19, 0); c.clock.clear(); c.stopUpper(0); c.play('run', { fade: 0 }); this.seeLiu(true); log('liubei', { ev: 'come' }); }
  // 跑進北門、繞過糧倉，最後三公尺用走的，站到你另一邊（關羽在左邊）。先收劍行禮，講話的時候招手
  walkLiu(dt) {
    const c = this.liu, { hero, chars } = this.S; if (!c || !this.liuSt || !dt || this.S.posing) return; const h = hero.pos, p = c.pos;
    if (this.liuSt === 'come') { const near = this.escort(c, 1, 6.6, 9, dt, 2.4); if (near) { const slow = c.stroll; if (slow !== this.liuSlow) { this.liuSlow = slow; c.play(slow ? 'walk' : 'run', { fade: .18 }); } return; } this.liuSt = 'here'; this.liuSlow = null; this.arms(false); this.S.sfx.play('equip', { pos: p }); c.play(chars.meta.bow_salute ? 'bow_salute' : 'idle', { fade: .2, ...(chars.meta.bow_salute && { loop: false, next: 'idle' }) }); log('liubei', { ev: 'here' }); }
    if (hero.c.base.loop && !hero.aiming && hero.c.body.vel.lengthSq() < .05) hero.c.faceTo?.(p, 4);          // 你沒在動就轉過去看他
    if (this.liuSt === 'here') { c.faceTo?.(h, 6); if (this.liuTalk && !c.isPlaying('bow_salute')) { this.liuTalk = false; if (chars.meta.beckon) c.play('beckon', { fade: .15, loop: false, next: 'idle' }); log('liubei', { ev: 'beckon', clip: !!chars.meta.beckon }); } }
  }
  // 站在你旁邊哪裡：side 1 是右邊、-1 是左邊。被東西擋住或出了寨子就換一個位置
  spotBy(side) { const { hero, physics } = this.S, h = hero.pos, L = [[2.3, -1.5], [2.3, .2], [2.3, 1.5], [.9, -2.4], [-2.3, -1.5], [-2.3, 1.5]].map(([x, z]) => ({ x: h.x + x * side, z: h.z + z })); return L.find(q => Math.abs(q.x) < 18.8 && Math.abs(q.z) < 12.8 && physics.free(q.x, q.z, .4, { bodies: false })) || L[0]; }
  // 一格一格跑到你旁邊，繞開糧倉和車。第 due 秒以前一定到：你一直跑的話，剩 1 秒就認定一個地方、趕快跑過去。最後三公尺時間夠就用走的（walk）。回傳還差幾公尺，到了是 0
  escort(c, side, v, due, dt, walk = 0) {
    const left = due - this.t, p = c.pos; if (!c.spot || left > 1) c.spot = this.spotBy(side); const P = route(p, c.spot, this.S.walls(.8)) || [p, c.spot], len = pathLen(P); if (len < .4 || left <= 0) return 0; c.stroll = walk > 0 && len < 3 && left > len / walk;
    let s = (c.stroll ? walk : Math.min(11, Math.max(v, len / Math.max(.1, left)))) * dt, x = p.x, z = p.z, yaw = c.yaw; for (let i = 1; i < P.length && s > 1e-6; i++) { const dx = P[i].x - x, dz = P[i].z - z, l = Math.hypot(dx, dz); if (l < 1e-6) continue; const k = Math.min(1, s / l); x += dx * k; z += dz * k; s -= l * k; yaw = Math.atan2(dx, dz); } c.warp(x, 0, z, yaw); return len;
  }
  // ── 分數 ── 結算表照這個列
  parts() {
    const { stat: s, parts, hero: h, camp } = this.S, won = this.S.won, sec = Math.floor(this.sec ?? this.S.director.t), P = [['打倒', 'KOs', s.kills, s.kills * 10], ['最高連殺', 'Best streak', s.best, s.best * 20], ['聽懂', 'Understood', s.fast + s.use, (s.fast + s.use) * 50 + s.fast * 30], ['合字', 'Combined', parts.fused?.length || 0, (parts.fused?.length || 0) * 100], ['完美裝填', 'Perfect reloads', h.perfects || 0, (h.perfects || 0) * 15], ['糧倉', 'Granary', Math.ceil(camp.hp), Math.ceil(camp.hp) * 5], ['受傷', 'Damage taken', Math.round(h.hurtSum || 0), -Math.round(h.hurtSum || 0) * 3]];
    if (won) P.push(['時間', 'Time', Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), 2000 + Math.max(0, 300 - sec) * 10]); return P;
  }
  get score() { return Math.max(0, this.parts().reduce((a, p) => a + p[3], 0)); }
  rank(v = this.score) { return T.ranks.filter(x => v >= x).length; }
  // ── 存檔 ── 打倒鄧茂的那一刻就記過關，跟裝備、戰利品同時存，演出看一半離開也算數。演出中還會加分，結算時再叫一次只更新最高分，同一局只算一次過關
  keep() {
    const v = this.score, r = this.rank(v) + 1, sec = Math.floor(this.sec); if (!this.S.saved) { this.S.saved = true; SAVE.finish('b', r, v, sec); for (const q of GAIN) SAVE.addGear(q[0]); SAVE.update(o => { if (!o.story.trophies.includes('dengmao_spearhead')) o.story.trophies.push('dengmao_spearhead'); }); }
    else SAVE.update(o => { const b = o.best.b; if (b) { b.score = Math.max(b.score, v); b.rank = Math.max(b.rank, r); } });
  }
  // ── 打倒的那一下 ──
  win(dir) {
    const { S } = this, { boss: b, foes, engine: E, rig, fx, sfx, director: D, hero, input, zh } = S, c = b.c, real = E.time.real, p = c.pos, P = E.size.portrait; S.won = true; b.dead = true; b.clear(); this.sec = D.t; this.at0 = real.t; D.done = true; D.phase = 'end'; D.lines.length = 0; for (const q of D.squads) q.todo.length = 0; const i = foes.list.indexOf(b.f); if (i >= 0) foes.list.splice(i, 1); for (const k in T.gates) { S.hud.arrow(k, false); S.camp.alert(k, false); }
    hero.draw = 0; S.cards.close(); c.stopUpper(0); c.moveScale = .5; c.body.vel.set(0, 0, 0); c.yaw = Math.atan2(-dir.x || 0, -dir.z || 1); c.play('knockdown', { fade: .04, speed: .9 }); S.hud.boss(false); S.hud.arrow('boss', false); this.keep();
    log('win', { sec: +this.sec.toFixed(1) }); log('phase', { phase: 'end' }); E.time.stopAll(.12); E.time.slow(N.slow, N.slowSec, { out: .25 }); rig.set({ dist: N.dist[P ? 1 : 0] }, .5); rig.shakePx(12, .5); input.vibrate([60, 40, 90]); const q = v3(p.x, 1.4, p.z); fx.kill(q, v3(dir.x, .4, dir.z), { level: 3, cloth: '#ffbf32' }); fx.debris(q, v3(0, 1, 0), 18, 7, 'metal', 1.3); fx.dustRing(v3(p.x, 0, p.z), 3.4); sfx.play('gong', { vol: 1 }); sfx.play('hitArmor', { pos: q, level: 3 }); if (S.flash('win')) E.art.pulse?.(p.x, p.z, 9, 2, .5); sfx.music?.stinger?.('win');
    const at = (s, f) => S.after(s, f, real), say = (o, sec, who) => D.say(D.call.say(o), 3, { sec, who });
    at(.3, () => S.cry.shout(true));
    at(1.15, () => { say({ type: 'win' }, 1.9); sfx.play('shout', { vol: 1 }); sfx.play('hornCharge', { vol: .9 }); S.ally.shout(); this.rout(); });
    at(1.7, () => { rig.set({ dist: T.view[P ? 1 : 0] }, 1.2); });
    at(2.2, () => this.sunrise());
    at(3.6, () => { say({ type: 'okGuard' }, 1.9); sfx.play('hey', { vol: .9 }); });
    at(4.4, () => S.mid.welcome());
    at(5.4, () => this.comeIn());
    at(7.2, () => rig.set({ dist: T.view[P ? 1 : 0] * (P ? .8 : .66) }, 1.4));          // 鏡頭靠近，才看得到劉備收劍、行禮、招手
    at(7.6, () => { say({ type: 'guanNice' }, 1.6, 'guan'); sfx.play('hey', { vol: .7, pitch: -2 }); });
    at(9.6, () => { this.liuTalk = true; say({ type: 'ending' }, 3, 'liu'); sfx.play('shout', { vol: .7, pitch: 1 }); });
    at(12.9, () => { say({ type: 'god' }, 2, 'zhang'); sfx.play('shout', { vol: .8 }); S.ally.shout(); });
    at(N.result, () => this.result());
  }
  rout() { const { foes, fx, zh, sfx } = this.S; let n = 0; for (const f of foes.list.slice().sort((a, b) => a.id - b.id)) { foes.rout(f); if (n++ < 5 && f.type === 'flee') f.tag = fx.tag(zh.show('落荒而逃') + '!', () => _a.set(f.c.pos.x, 2.2, f.c.pos.z), { h: .42, color: 'white' }); } zh.use('落荒而逃'); if (n) sfx.play('crowd', { vol: .9, pitch: 4 }); log('rout', { n }); }
  sunrise() {
    const { S } = this, E = S.engine; this.lit = true; E.root.classList.add('dawn'); let last = 0; this.note.textContent = S.zh.nozh() ? ABOUT[1] : ABOUT[0]; this.note.classList.add('on'); log('sunrise', {});
    S.tween(N.sunrise, k => { if (k - last < .012 && k < 1) return; last = k; E.setTimeOfDay(S.night, 'dawn', k); if (S.boss.f) S.boss.lift(1 - k); }, { clock: E.time.real, done: () => log('dawn', {}) });
  }
  tick(dt) { if (this.S.won) this.t = this.S.engine.time.real.t - this.at0; this.walkLiu(dt); const s = this.spin; if (s) { s.t = Math.min(1, s.t + (1 / 60) / .8); const k = s.t * s.t * (3 - 2 * s.t); this.S.hero.c.yaw = this.face + k * Math.PI * 2; if (s.t >= 1) this.spin = null; } }
  // ── 結算 ── 左邊是主角本人，右邊是成績和換裝
  result() {
    const { S } = this, { hero, rig, input, engine: E, hud, zh, foes, sfx, ally, mid, cards } = S, c = hero.c, P = E.size.portrait, score = this.score, r = this.rank(score), nz = zh.nozh(); S.over = true; S.posing = true; D0(S.director); hud.say(null); input.releaseAll(); input.show(false); this.note.classList.remove('on'); for (const f of foes.list.slice()) foes.remove(f);
    // 站到空地上、面對鏡頭；張飛和關羽站後面
    const [x, z, yaw] = N.stand, Y = yaw * Math.PI / 180, f = { x: Math.sin(Y), z: Math.cos(Y) }, R = { x: -f.z, z: f.x }; hero.reload = null; hero.draw = 0; c.aimAt(null); c.stopUpper(0); c.moveScale = 1; c.warp(x, 0, z, 0); this.face = Y + Math.PI + (P ? .15 : .35); c.yaw = c._py = this.face; c.root.rotation.y = this.face; c.play('cheer', { fade: 0, loop: false, next: 'idle' }); this.beside(ally.c, x + R.x * 1.7 + f.x * 1.6, z + R.z * 1.7 + f.z * 1.6); mid.guest = 3; mid.see(true); this.beside(mid.c, x - R.x * 1.5 + f.x * 2.2, z - R.z * 1.5 + f.z * 2.2); if (this.liu) { this.liuSt = 'pose'; this.arms(true); this.seeLiu(true); this.beside(this.liu, x + R.x * .35 + f.x * 3.2, z + R.z * .35 + f.z * 3.2); }
    const d = P ? 10.4 : 6.2,          /* 直式看的點不能低於 .3：鏡頭往後拉的射線會先碰到地面，整個人被推到臉前面 */
       tan = Math.tan(18 * Math.PI / 180) * d; this.at.pos.set(x + (P ? 0 : R.x * tan * E.size.w / E.size.h * .52), 0, z + (P ? 0 : R.z * tan * E.size.w / E.size.h * .52)); rig.shot({ target: this.at, dist: d, pitch: P ? 13 : 7, yaw, fov: 36, look: P ? .35 : 1.12, dur: 1e9, in: .01, out: .01 });
    this.keep(); const best = SAVE.load().best.b, [ch, mat, bg, fg] = RANK[r];
    sfx.play('drumroll'); sfx.play('levelup'); log('result', { win: true, rank: ch, score }); hud.mode = 'win'; const O = hud.over, s = t => zh.show(t), num = p => `<span><span data-zh="${p[0]}">${nz ? p[1] : s(p[0])}</span><b>${p[2]}</b><i>${p[3] >= 0 ? '+' : ''}${p[3]}</i></span>`;
    const look = S.director.call.say({ type: 'zhangPu' }), picks = cards.picks.filter(n => n !== 28), uniq = [...new Set(picks)];
    O.innerHTML = `<div class="res"><div class="top"><div class="seal" style="background:${bg};color:${fg}">${s(ch)}</div><div><h1>${nz ? 'We held it!' : `<span data-zh="守住">${s('守住了！')}</span><small>We held it!</small>`}</h1><div class="sc"><b>${score}</b>${best.score <= score ? `<em>${nz ? 'New best!' : s('新紀錄！')}</em>` : `<em class="o">${nz ? 'Best' : s('最高')} ${best.score}</em>`}</div></div></div>
      <div class="b-num">${this.parts().map(num).join('')}</div>${uniq.length ? `<div class="took">${uniq.map(n => { const q = zh.card(n), k = picks.filter(m => m === n).length; return `<span data-zh="${q.zh}">${nz ? q.en : s(q.zh)}${k > 1 ? '×' + k : ''}</span>`; }).join('')}</div>` : ''}
      <h2>${nz ? 'You got these. Tap to equip.' : `${s('拿到的裝備，點一下換上')}<small>Tap to equip</small>`}</h2><div class="gears"></div><div class="b-btns"><button data-id="again">${nz ? 'Try again' : `${s('再來')}<small>Try again</small>`}</button><button class="s" data-id="home">${nz ? OUT[1] : `${s(OUT[0])}<small>${OUT[1]}</small>`}</button><p class="look"></p></div></div>`;
    if (look && !nz) O.querySelector('.look').textContent = look.show; else if (look) O.querySelector('.look').textContent = look.en; this.gears(); O.classList.add('on', 'win'); E.root.classList.add('panel'); hud.wire(O);
  }
  beside(c, x, z) { c.body?.vel.set(0, 0, 0); c.warp(x, 0, z, this.face); c.stopUpper(0); c.moveScale = 1; c.play(c === this.S.ally.c ? 'laugh' : 'idle', { fade: 0 }); }
  gears() {
    const { zh } = this.S, nz = zh.nozh(), on = SAVE.load().gear.equipped, G = this.S.hud.over.querySelector('.gears'); G.replaceChildren(...GAIN.map(q => { const b = document.createElement('button'), w = on[q[1]] === q[0]; b.className = w ? 'on' : ''; b.dataset.g = q[0]; b.innerHTML = `${icon(q[4], { size: 30 })}<span><b data-zh="${q[2]}">${nz ? q[3] : zh.show(q[2])}</b><small>${nz ? q[6] : zh.show(q[5])}</small></span><i>${w ? icon('check', { size: 16 }) : ''}</i>`; onTap(b, () => this.wear(q)); return b; }));
  }
  // 換上或脫下：模型真的換、轉一圈、存檔
  async wear([id, slot]) {
    const { S } = this, { hero, fx, sfx, engine: E } = S, on = SAVE.load().gear.equipped[slot] === id, run = S.run; if (E.paused) E.resume(); SAVE.equip(slot, on ? null : id); this.gears(); sfx.play(on ? 'uiBack' : 'equip', { level: 4 }); log('wear', { id, on: !on }); this.spin = { t: 0 };
    if (GLB.has(id)) await hero.wear(slot, on ? null : id); if (S.run !== run) return; if (slot === 'offhand') { hero.hasBow = true; hero.w = !on && id === 'off_firebow' ? 'bow' : 'rep'; hero.pickGun(); hero.show(); } if (slot === 'item') hero.jars = on ? T.jar.start : T.jar.max; if (!on) fx.levelUp?.(v3(hero.pos.x, .05, hero.pos.z)); hero.c.play('cheer', { fade: .12, loop: false, next: 'idle' });
  }
}
const D0 = D => { D.cur = null; D.lines.length = 0; }, _a = v3();
