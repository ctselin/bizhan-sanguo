// 結算：分數在敵將倒下那一刻就算好、存好（settle），這裡只負責演給你看。換裝備馬上穿在身上。
import { STEP } from '../core/engine.js';
import * as SAVE from '../core/save.js';
import * as zh from '../core/zh.js';
import { SCORE as S } from './tune.js';
import { ico } from './icon.js';
import { wear } from './dress.js';
import { HOME, JOURNEY } from './hud.js';

// 旅程頁：有那一頁才出「回地圖」
const GRADE = [null, ['勇', '挺身而出'], ['猛', '義不容辭'], ['霸', '身先士卒'], ['神', '勢如破竹']], NAME = {}, WHAT = { main_daqin: 'Short. Hits harder.', main_han: 'Faster, longer. Every 4th cut +20%.', shoulder_cheng: 'Perfect block is easier.', main_twin: 'Very fast. Every swing hits twice.', main_hammer: 'Slow. Smashes shields and sends them flying.', shoulder_general: 'Looks scary.', none: 'Nothing on' };
const SHORT = { 勢如破竹: 'Unstoppable', 一刀兩斷: 'Clean cut', 橫掃千軍: 'Sweep them all', 一飛沖天: 'Sky high', 從天而降: 'Out of the sky', 以牙還牙: 'Tooth for a tooth', 萬眾一心: 'All as one', 同心協力: 'Together' };
const SLOT = { main: ['main_daqin', 'main_han', 'main_twin', 'main_hammer'], shoulder: [null, 'shoulder_cheng', 'shoulder_general'] }, mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, AT = { x: 0, z: -18.6 }, Y = Math.PI + .2;
/** 裝備名字只有一份：core/gear.json。在背景載，不擋進關（斷線重抓由 boot.js 管）；到結算還沒到就不寫名字，獎品照領、照換 */
export const names = () => fetch('../core/gear.json').then(r => r.json()).then(j => { for (const i of j.items) NAME[i.id] = [i.zh, i.en, i.zi || [...i.zh].at(-1)]; }).catch(e => console.warn('[a-slash] 裝備名字載不下來', e.message));
const el = (p, c, h = '') => { const d = document.createElement('div'); d.className = c; d.innerHTML = h; p.append(d); return d; };
export class Result {
  constructor(g) {
    this.g = g; this.on = false; this.cur = el(g.engine.root, 'h-cur'); this.el = el(g.engine.root, 'h-res'); this.el.addEventListener('click', e => { if (!this.on || this.t < .5) return; const q = k => e.target.closest(k); if (q('.a')) return this.again(); if (q('.hm')) { g.sfx.play('uiTap'); location.href = HOME.url; return; } const b = q('[data-slot]'); if (b) this.swap(b.dataset.slot); });
    addEventListener('keydown', e => { if (this.on && this.t > .8 && e.code === 'Enter' && !e.repeat) this.again(); });
  }
  again() { this.g.sfx.play('uiOk'); this.wearDue(); this.g.replay(); }
  // 還沒播到撿起來那一段就離開：直接換上
  wearDue() { for (const s in this.due) wear(this.g, s, this.due[s], false); this.due = {}; }
  // ── 算分、存檔（只會跑一次，跟這一局綁在一起） ──
  settle() {
    const g = this.g, r = g.run, men = r.kills - r.extra, n = Object.keys(r.moves).length, sum = [men * S.man, S.boss, Math.min(S.secMax, Math.max(0, Math.round((S.par - r.sec) * S.sec))), Math.min(r.best, S.hitMax) * S.hit, Math.min(9, n) * S.move, r.order ? S.order + (r.order > 1 ? S.fast : 0) : 0, Math.min(S.most, r.parry) * S.parry + Math.min(S.most, r.pdodge) * S.dodge, S.rank.reduce((a, v, i) => a + v * Math.min(S.rankSec, r.rankSec[i] || 0), 0), -r.hits * S.hurt], score = Math.max(0, Math.round(sum.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0))), rank = 1 + S.grade.filter(v => score >= v).length, was = SAVE.load(), old = was.best.a, own = was.gear.owned, gifts = [];
    const on = g.hero.gear || {}, give = (slot, id, base) => { if (own.includes(id)) return; if ((on[slot] ?? null) === base) gifts.push([slot, id]); else SAVE.addGear(id); };      // 手上（肩上）已經是自己挑的別件：收進旅程頁就好，不要換掉
    give('main', 'main_han', 'main_daqin'); if (rank >= 3) give('shoulder', 'shoulder_cheng', null); for (const [s, id] of gifts) { SAVE.addGear(id); SAVE.equip(s, id); } SAVE.finish('a', rank, score, Math.round(r.sec)); SAVE.update(o => { delete o.mode.a.cp; });
    this.due = Object.fromEntries(gifts);      // 已經存成穿在身上了，只差畫面上換過去
    this.res = { score, rank, sum, men, moves: n, gifts, best: old?.score || 0, first: !old?.clears, run: JSON.parse(JSON.stringify(r)) }; window.__t.log('settle', { score, rank, sum, gifts: gifts.map(q => q[1]) });
  }
  // ── 畫面：0.2 秒黑一下，換成主角站在左邊、成績在右邊 ──
  show() {
    const g = this.g, e = g.epoch; this.on = true; this.t = 0; this.cur.classList.add('on'); g.after(.2, () => { if (e !== g.epoch) return; this.stage(); this.draw(); g.section = 'result'; window.__t.log('section', { name: 'result' }); this.cur.classList.remove('on'); }, g.engine.time.real);
  }
  hide() { this.on = false; this.el.classList.remove('on'); this.el.innerHTML = ''; this.cur.classList.remove('on'); this.g.hud.el.classList.remove('end', 'fin'); }
  stage() {
    const g = this.g, h = g.hero, c = h.c, F = g.friend, tall = g.engine.size.portrait; for (const f of g.foes) f.remove(); g.foes.length = 0; g.boss = null; g.hud.bossBar(null); g.props.clear(); g.noMeat(); g.fx.clear(); g.wordAt = null; g.engine.time.reset(); g.score.reset(); g.hud.hush(); g.hud.el.classList.add('end'); g.input.show(false);
    c.warp(AT.x, 0, AT.z, Y); h.b.warp(AT.x, 0, AT.z); h.reset(); h.inv = 99; h.hp = 1000; c.stopUpper(0); c.play('idle', { fade: 0 }); g.cape.reset(); F.show(AT.x + (tall ? 1.05 : 1.3), AT.z + 1.2, Math.PI + .3); g.flag.at(AT.x + (tall ? .4 : 2.6), AT.z + 3.6); for (const m of g.stage.back) m.visible = true; F.c.play('poleIdle', { fade: 0 }); g.rig._shot = null; g.rig.yaw = 0; g.rig.shot({ target: { pos: { x: AT.x - (tall ? -.35 : 1.45), y: 0, z: AT.z } }, yaw: 0, dist: tall ? 6.4 : 4.3, pitch: tall ? 7 : 5, look: tall ? .3 : 1.02, fov: tall ? 50 : 42, orbit: 0, dur: 1e6, in: .001, out: .4 });
    this.q = [...this.res.gifts]; this.next = this.q.length ? .7 : 9e9; this.spin = 0; g.after(.15, () => c.play('cheer', { fade: .2 }), g.engine.time.real); this.cheer = 1.4;
    g.scene = { tick: dt => { this.t += STEP; h.b.vel.x = h.b.vel.z = 0; F.c.j.tick(STEP); if (this.spin > 0) { this.spin = Math.max(0, this.spin - STEP / .75); const k = 1 - this.spin; c.yaw = Y + Math.PI * 2 * (k * k * (3 - 2 * k)); } if (this.cheer > 0 && (this.cheer -= STEP) <= 0) c.play('idle', { fade: .25 }); if (this.t > this.next) this.gift(); } };
  }
  // 拿到新東西：主角彎腰撿起來、換上、轉一圈
  gift() {
    const g = this.g, c = g.hero.c, [slot, id] = this.q.shift(), N = NAME[id]; this.next = this.q.length ? this.t + 2 : 9e9; this.cheer = 0; const ep = g.epoch, put = () => { if (ep !== g.epoch || this.due?.[slot] !== id) return; delete this.due[slot]; wear(g, slot, id, false).then(() => this.gearRow()); g.sfx.play('equip'); g.sfx.play('perfect'); const p = { x: AT.x, y: 1.1, z: AT.z }; g.ringBack(p, 1); for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 4; g.fx.p(g.fx.K.spark, p.x, p.y, p.z, Math.cos(a) * v, Math.sin(a) * v + 1, .5, 1, 1.4); } this.spin = 1; this.new = id; const n = this.el.querySelector('.nw'); if (n && N) { n.innerHTML = `<b data-zh="${N[0]}">${g.engine.nozh ? ico('sword', 26) : zh.show(N[0])}</b><small>New! ${N[1]}</small>`; n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); } };
    if (slot === 'main') { c.play('pickup', { fade: .12 }); g.after(.22, put, g.engine.time.real); g.after(.6, () => c.play('idle', { fade: .2 }), g.engine.time.real); } else put(); window.__t.log('gift', { id });
  }
  // 點裝備：換下一件，馬上看到
  swap(slot) {
    const g = this.g, own = SAVE.load().gear.owned, L = SLOT[slot].filter(i => i === null || own.includes(i)); if (L.length < 2) { g.sfx.play('uiWrong'); return; } const now = g.hero.gear?.[slot] ?? null, id = L[(L.indexOf(now) + 1) % L.length]; this.new = ''; this.cheer = 0; if (this.due?.[slot]) { delete this.due[slot]; this.q = this.q.filter(q => q[0] !== slot); if (!this.q.length) this.next = 9e9; } g.hero.c.play('idle', { fade: .15 }); wear(g, slot, id).then(() => this.gearRow()); g.sfx.play('equip'); this.spin = 1; window.__t.log('swap', { slot, id });
  }
  gearRow() {
    const box = this.el.querySelector('.ge'); if (!box) return; const g = this.g, nz = g.engine.nozh, own = SAVE.load().gear.owned; box.innerHTML = Object.keys(SLOT).map(s => { const id = g.hero.gear?.[s] ?? null, N = NAME[id], lock = SLOT[s].filter(i => i === null || own.includes(i)).length < 2; return `<button data-slot="${s}" class="${lock ? 'lk' : ''}${this.new && this.new === id ? ' nu' : ''}"><i>${nz ? ico(s === 'main' ? 'sword' : 'shield', 26) : N ? N[2] : s === 'shoulder' ? '肩' : '劍'}</i><span><b${N && !nz ? ` data-zh="${N[0]}"` : ''}>${N ? nz ? N[1] : zh.show(N[0]) : nz ? '—' : id ? '' : zh.show(lock ? '還沒拿到' : '沒穿')}</b><small>${lock && !id ? `Reach ${nz ? '★★★' : zh.show('霸')} to win it` : WHAT[id] || WHAT.none}</small></span>${lock ? '' : ico('retry', 18)}</button>`; }).join('');
  }
  draw() {
    const g = this.g, R = this.res, r = R.run, nz = g.engine.nozh, T = s => zh.show(s), G = GRADE[R.rank], L = (z, e, v, i) => `<li><b>${nz ? ico(i, 18) : T(z)}</b><small>${e}</small><i>${v}</i></li>`, W = Object.entries(r.words).filter(e => e[0].length === 4), cnt = { ...Object.fromEntries(W) }; if (r.musou) cnt.萬眾一心 = r.musou; if (r.order) cnt.同心協力 = 1; const words = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 8), up = R.score > R.best;
    this.el.innerHTML = `<div class="nw"></div><section><header><div class="gr r${R.rank}">${nz ? '★'.repeat(R.rank) : T(G[0])}</div><div><b class="id"${nz ? '' : ` data-zh="${G[1]}"`}>${nz ? '' : T(G[1])}</b><small>${zh.word(G[1])?.en || ''}</small><h2>0</h2><small class="bs">${R.first ? 'First clear!' : up ? 'New best!' : `Best ${R.best.toLocaleString('en-US')}`}</small></div></header>
<ul>${L('打倒', 'KOs', R.men + 1, 'sword')}${L('時間', 'Time', mmss(r.sec), 'play')}${L('連擊', 'Best combo', r.best, 'star')}${L('招式', 'Moves', `${Math.min(9, R.moves)}/9`, 'scroll')}${L('軍令', 'Order', r.order > 1 ? 'Fast!' : r.order ? 'Yes' : '—', 'flag')}${L('完美', 'Perfect', r.parry + r.pdodge, 'shield')}${L('無雙', 'Musou', r.musou, 'fire')}${L('被打', 'Hits taken', r.hits, 'heart')}</ul>
<div class="wd">${words.map(([w, n]) => `<span${nz ? '' : ` data-zh="${w}"`}><b>${nz ? g.icons(w) : T(w)}</b><small>${SHORT[w] || ''} ×${n}</small></span>`).join('')}</div><div class="ge"></div>
<footer><button class="a">${ico('retry', 24)} ${nz ? '' : T('再戰')} <small>Again</small></button><button class="hm">${JOURNEY ? ico('map', 22) : ''}${nz ? '' : T(HOME.zh)} <small>${HOME.en}</small></button></footer></section><p class="nt">${nz ? '' : T('改編自《三國演義》，主角是虛構的，戰役順序與人物相遇經過改編。')}</p>`;
    this.gearRow(); this.el.classList.add('on'); const h2 = this.el.querySelector('h2'), t0 = performance.now(), run = n => { if (!this.on || !h2.isConnected) return; const k = Math.min(1, (n - t0 - 250) / 900); h2.textContent = Math.round(R.score * (k <= 0 ? 0 : 1 - (1 - k) ** 3)).toLocaleString('en-US'); if (k < 1) requestAnimationFrame(run); }; requestAnimationFrame(run); g.sfx.play('levelup'); g.after(.35, () => { g.sfx.play('drum', { level: 4 }); g.sfx.play('gong', { vol: .6 }); }, g.engine.time.real);
  }
}
