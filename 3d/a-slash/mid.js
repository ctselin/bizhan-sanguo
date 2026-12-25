// 三波之後、程遠志之前的三段。每段教一個馬上能用的詞，詞就是操作；聽不懂也過得去，只是慢一點、痛一點。數字在 tune.js 的 MID。
//   chase 追糧車：「衝鋒」＝閃＋斬，用了才追得上
//   ring  被包圍：關羽喊「前面、後面、左邊、右邊」＝往那邊推＋斬，一刀一個
//   wall  盾牆：上面亮哪個字就打哪個成語，牆才會破
import * as THREE from 'three';
import { clamp, wrapPi } from '../core/engine.js';
import { MID, PROPS, FIELD } from './tune.js';
import { closeGate } from './stage.js';
import { ico } from './icon.js';

const GRAIN = [[.98, .78, .3], [.92, .62, .16], [1, .9, .55]], STRAW = [.86, .68, .32];
const HALF = Math.PI / 2, _e = new THREE.Euler(), el = (c, h = '') => { const e = document.createElement('div'); e.className = c; e.innerHTML = h; return e; };
// 四個方向：詞、英文、跟鏡頭差幾弧度、箭頭轉幾度
export const SIDES = { f: ['前面', 'Front!', 0, 0, '前'], r: ['右邊', 'Right!', -HALF, 90, '右'], l: ['左邊', 'Left!', HALF, -90, '左'], b: ['後面', 'Behind you!', Math.PI, 180, '後'] };
// 砍錯邊的時候關羽回的話
const OOPS = { l: ['另一個左邊！', 'Your OTHER left!'], r: ['另一個右邊！', 'Your OTHER right!'], f: ['往上推！', 'Push up!'], b: ['後面！他在你背後偷笑！', "Behind you! He's back there laughing!"] };
const KEY = { D: ['閃', 'dodge'], L: ['斬', 'sword'], H: ['劈', 'axe'], B: ['擋', 'shield'] }, STEP_OF = { chase: 'chaseT', ring: 'ringT', wall: 'wallT', quiet: 'quietT' }, AREA = [[FIELD.gates[0], FIELD.start - .5], [FIELD.gates[1], FIELD.gates[0]], [FIELD.end, FIELD.gates[1]]];
const live = L => L.filter(f => f?.alive && !f.dying);

export class Mid {
  constructor(g) {
    this.g = g; this.on = ''; this.cart = this.wall = this.call = null; this.jars = []; this.men = []; this.late = []; this.lateT = 0; this.cardT = 0;
    this.goalEl = el('h-goal'); this.dirEl = el('h-dir', `<i>${ico('up', 54)}</i><b></b><small></small><u></u><em></em>`); this.card = el('h-ord'); this.way = el('h-way', ico('up', 76)); g.hud.el.append(this.goalEl, this.way, this.dirEl); g.hud.openEl.before(this.card);
  }
  get cam() { return this.on ? MID.cam[this.on] : null; }
  static has(name) { return name in STEP_OF; }

  // ── 介面 ──
  // 上面中間：現在在幹嘛＋進度。n＝幾格；不給就是一條
  goal(icon, w, en, n = 0) { const nz = this.g.engine.nozh; this.goalN = n; this.goalEl.innerHTML = `${ico(icon, 20)}${nz ? '' : `<b data-zh="${w}">${this.g.zh.show(w)}</b>`}<small>${en}</small>${n ? '<p>' + '<s></s>'.repeat(n) + '</p>' : '<div class="h-bar"><u></u></div>'}`; this.goalEl.classList.add('on'); this.g.hud.el.classList.add('mid'); }
  fill(k, cls = 'ok') { if (!this.goalN) { const u = this.goalEl.querySelector('u'); if (u) u.style.transform = `scaleX(${clamp(k)})`; } else this.goalEl.querySelectorAll('s')[k]?.classList.add(cls); }
  // 隊友喊的牌子：倒數圈、誰喊的、詞、英文、按法（tip＝馬上看得到按法）
  say(who, w, en, keys, sec, tip = true) {
    const g = this.g, nz = g.engine.nozh, c = this.card; g.hud.hideShow(); this.cardT = this.cardS = sec;
    c.innerHTML = `<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle class="t" cx="22" cy="22" r="19"/></svg><i>${nz ? ico('flag', 26) : g.zh.show(who)}</i><div><b${nz ? '' : ` data-zh="${w}"`}>${nz ? [...w].map(k => g.zh.icon(k)).join('') || ico('flag', 34) : g.zh.show(w) + '！'}</b><small>${en}</small></div><p>${[...keys].map(k => `<u class="${k}">${nz ? ico(KEY[k][1], 22) : g.zh.show(KEY[k][0])}</u>`).join('')}</p>`;
    this.arc = c.querySelector('.t'); c.className = 'h-ord'; void c.offsetWidth; c.className = 'h-ord on' + (tip && keys ? ' tip' : ''); if (!nz) g.zh.speak?.(w); g.sfx.play('hey');
  }
  // 牌子收掉。ok：做對了，亮一下再收；fast：提示還沒出來就做對
  hush(ok = false, fast = false) { const c = this.card; if (!(this.cardT > 0)) return; this.cardT = 0; if (!ok) { c.className = 'h-ord'; return; } c.classList.add('ok'); if (fast) c.insertAdjacentHTML('beforeend', `<em>${this.g.engine.nozh ? ico('star', 26) : this.g.zh.show('秒懂')}</em>`); this.g.after(.5, () => { if (!(this.cardT > 0)) c.className = 'h-ord'; }, this.g.engine.time.real); }
  // 方向大字：從那一邊的畫面邊緣衝進來。how 2＝大字＋箭頭＋英文；1＝只有大字；0＝只剩一個小字（靠聽的）
  side(d, how = 2) { const e = this.dirEl, S = SIDES[d], H = this.g.hud.el.classList, nz = this.g.engine.nozh; if (!S) { if (!e.classList.contains('ok')) { e.className = 'h-dir'; H.remove('back'); } return; } e.children[0].style.transform = `rotate(${S[3]}deg)`; e.children[1].textContent = nz ? '' : this.g.zh.show(S[4]); e.children[2].textContent = S[1]; e.children[4].textContent = ''; e.className = 'h-dir'; void e.offsetWidth; e.className = `h-dir on ${d} n${nz ? 2 : how}`; H.toggle('back', d === 'b'); }

  // ── 開始、結束、每一步 ──
  start(name) { const g = this.g; this.stop(); this.on = name; this.t = 0; g.zone = { z0: FIELD.end, z1: FIELD.start }; g.order.reset(true); g.camBack(); this[name + 'Go'](); }
  stop() {
    const g = this.g, C = this.cart; if (C) { g.props._del(C); this.cart = null; } for (const j of this.jars) this.jarOff(j); this.jars.length = 0; for (const f of g.foes) { f.post = f.hook = null; if (f.rides) this.off(f); }
    this.on = ''; this.men = []; this.late.length = 0; this.call = this.wall = null; this.last = this.over = false; this.cardT = 0; this.goalEl.className = 'h-goal'; this.dirEl.className = 'h-dir'; this.way.className = 'h-way'; this.card.className = 'h-ord'; g.hud.el.classList.remove('mid', 'back', 'quiet'); g.goOn = false; g.hud.hideShow('mid'); this.tag?.remove(); this.tag = null;
  }
  // 每次邏輯都叫；dt 是世界時間（停格、慢動作時跟著慢），牌子的倒數用真的時間
  step(dt) {
    if (!this.on) return; const g = this.g; if (g.hero.st === 'dead') return;
    if (this.cardT > 0) { this.cardT -= 1 / 60; this.arc.style.strokeDashoffset = 119.4 * (1 - Math.max(0, this.cardT) / this.cardS); if (this.cardT <= 0) this.card.className = 'h-ord'; }
    if (!dt) return; this.t += dt; if (this.late.length) this.tuck(dt); for (const f of g.foes) if (f.leave && f.alive && (Math.abs(f.pos.x) > 11.1 || f.run?.t > 2.6)) { g.fx.dust(f.pos, { r: .6, n: 4 }); f.gone = true; } this[STEP_OF[this.on]](dt);
  }
  // 鏡頭：追車時跟著車轉；被包圍時不自己轉（左右才不會亂）；盾牆時慢慢轉到正面。true＝這裡管了
  steer() {
    const R = this.g.rig, h = this.g.hero, P = this.on === 'chase' ? this.cart : this.on === 'wall' ? this.wall : null; if (!this.on) return false; R.auto = false; if (R.lockOn) R.lock(null); R.aim.x = R.aim.z = 0; if (!P || P.dead) return true; const dx = P.x - h.pos.x, dz = P.z - h.pos.z; if (Math.hypot(dx, dz) < 1.4) return true;
    const a = wrapPi(Math.atan2(dx, dz) - R.yaw), w = Math.abs(a) - (this.on === 'chase' ? .12 : .3); if (w > 0) R.yaw += Math.sign(a) * Math.min(this.on === 'chase' ? .06 : .035, w * .08); return true;
  }
  // 機器人看的：現在該往哪走
  point() { const C = this.cart, W = this.wall; return C && !C.dead ? { x: C.x, z: C.z - .8 } : W ? { x: W.x, z: W.z } : null; }
  // 換下一段：人倒了就不換，存檔點留在倒下的那一段
  out(name) { const g = this.g; if (!g.hero.alive || g.over) return; return g.waves.start(name); }
  // 這一區前後兩道拒馬推回來，把主角關在裡面打
  shut() { const g = this.g, i = g.hero.pos.z > FIELD.gates[0] ? 0 : g.hero.pos.z > FIELD.gates[1] ? 1 : 2; for (const k of i === 0 ? [0] : i === 1 ? [0, 1] : [1]) { const G = g.stage.gates[k]; if (!G.open) continue; if (Math.abs(g.hero.pos.z - G.z) < 1.2) { this.late.push(G); this.lateT = 0; } else this.shutOne(G); } return this.area = AREA[i]; }
  shutOne(G) { const g = this.g; closeGate(g.physics, G); for (const x of [-3, 0, 3]) g.fx.dust({ x, y: 0, z: G.z }, { r: 1.2, n: 6 }); g.sfx.hit('wood', 3, { x: 0, y: 1, z: G.z }); }
  // 主角剛好站在缺口上：先把他往場地裡推一步，再關門，不然他走得出去、題目永遠不來
  tuck(dt) { const h = this.g.hero, mid = (this.area[0] + this.area[1]) / 2; this.lateT += dt; for (const G of [...this.late]) { const s = Math.sign(mid - G.z), in_ = (h.pos.z - G.z) * s; if (in_ < 1.25) { const z = G.z + s * 1.25; if (this.lateT < .6) { h.b.shift.z += clamp(z - h.pos.z, -11 * dt, 11 * dt); continue; } h.c.warp(h.pos.x, h.pos.y, z); h.b.warp(h.pos.x, h.pos.y, z); } this.late.splice(this.late.indexOf(G), 1); this.shutOne(G); } }

  // ───────── 一、追糧車 ─────────
  chaseGo() {
    this.g.props.stopRoll(); const g = this.g, h = g.hero, K = MID.chase, s = h.pos.x > 0 ? -1 : 1, x = clamp(h.pos.x + 3.2 * s, -3.6, 3.6), C = this.cart = { x, z: Math.max(FIELD.end + .5, h.pos.z - 9), y: 0, ry: 0, lane: x, hp: K.hp, st: 'pass', v: K.pass, cut: 0, t: 0, slow: 0, shake: 0, side: 1, went: 0, jar: 1.2, guard: [], stopT: 0 }; C.id = g.props._add('cart', C.x, 0, C.z, 0);
    this.goal('repair', '糧車', 'Grain cart'); this.fill(1); g.sfx.play('hornEnemy', { vol: .7 }); g.sfx.play('rockRoll', { pos: { x, y: 1, z: C.z } }); g.sfx.music.intensity(.8); h.inv = Math.max(h.inv, 1.2); g.hud.sub('張飛', '糧車跑了！快追！', 'The grain cart is getting away! After it!', 2.2);
    // 前面兩個人拉車，車上一個人丟油罐
    C.men = [-.55, .55].map(k => { const f = g.spawn('foot', x + k, C.z + 2); f.seat.ready = false; f.post = { x: x + k, z: C.z + 2, yaw: 0, run: 12 }; f.pull = k; return f; }); const r = C.rider = g.spawn('foot', x, C.z, { y: PROPS.top, nap: true }); r.rides = true; r.b.gravity = 0; r.b.noPush = true;
    g.rig.yaw = 0; g.rig.shot({ target: h.c, yaw: 78 * s, orbit: -46 * s, dist: 6.6, pitch: 12, look: 1.2, fov: 58, dur: .8, in: .16, out: .55 });
  }
  chaseT(dt) {
    const g = this.g, h = g.hero, C = this.cart, K = MID.chase, P = g.props; if (!C || C.dead) return; C.t += dt; const gap = C.z - h.pos.z, side = C.x - h.pos.x;
    if (C.st === 'pass' && gap > 3) { C.st = 'go'; C.t = 0; this.say('張飛', '衝鋒', 'Charge!', 'DL', 7); g.hud.hint('D', 'chase', 1.6); }
    if (C.st === 'stop' && (C.t > K.stop || C.t > 1.2 && !live(C.guard).length)) { C.st = 'go'; C.t = 0; g.sfx.play('rockRoll', { pos: { x: C.x, y: 1, z: C.z } }); const m = live(C.men)[0]; if (m) { g.shoutCd = 0; g.shout(m, '快跑！'); } if (!C.did) this.say('張飛', '衝鋒', 'Charge!', 'DL', 6); }
    const pull = live(C.men).length, v = C.st === 'stop' || C.st === 'jam' || C.st === 'last' ? 0 : C.st === 'pass' ? K.pass : K.gap.find(q => gap < q[0])[1] * (C.slow > 0 ? K.drag : 1) * (pull ? 1 : .75); C.v += clamp(v - C.v, -26 * dt, 9 * dt); if (C.slow > 0) C.slow -= dt; this.lead(C, C.st === 'go' && gap > 4.2 || C.st === 'jam' && gap > 3);
    // 第一次跑了幾秒還沒被砍停：輪子自己卡住，讓你追上
    if (C.st === 'go' && !C.cut && !C.jam && C.t > K.jam) { C.jam = true; C.st = 'jam'; C.t = 0; C.shake = 1.2; g.sfx.play('crack', { pos: { x: C.x, y: .6, z: C.z }, level: 2 }); g.fx.dust({ x: C.x, y: 0, z: C.z }, { r: 1.2, n: 8 }); g.hud.sub('張飛', '輪子卡住了！快砍！', "The wheel's stuck! Slash it!", 1.8); } if (C.st === 'jam' && C.t > K.jamT) { C.st = 'go'; C.t = 0; }
    // 路線：從旁邊的車道併到路中間，再左右擺一點
    const k = clamp((C.z + 24) / 11), wx = C.lane * (1 - k) + Math.sin(C.z * .21) * 1.7 * k, s = C.v * dt, dx = clamp(wx - C.x, -s * .5, s * .5); C.x += dx; C.z += s; C.went += s; if (s > 1e-4) C.ry += wrapPi(Math.atan2(dx, s) - C.ry) * Math.min(1, dt * 7); this.tailAt(C);
    if (C.shake > 0) C.shake = Math.max(0, C.shake - dt * 2.6); P._set(C, Math.abs(Math.sin(C.went * 2.1)) * .06 * Math.min(1, C.v / 3), _e.set(0, C.ry, (Math.sin(C.shake * 15) * .13 * C.shake + (C.st === 'stop' || C.st === 'jam' ? .09 : 0)) * C.side, 'YXZ')); const f = { x: Math.sin(C.ry), z: Math.cos(C.ry) }; if (C.v > 2 && g.engine.rng.chance(.5)) g.fx.dust({ x: C.x - f.x, y: 0, z: C.z - f.z }, { r: .7, n: 1 });
    for (const j of [...P.jars]) if (j.st === 'sit' && Math.abs(j.z - C.z) < 1.8 && Math.abs(j.x - C.x) < 1.7) { P.jars.splice(P.jars.indexOf(j), 1); P._drop(j); g.sfx.play('jar', { pos: { x: j.x, y: .5, z: j.z } }); g.fx.debris({ x: j.x, y: .6, z: j.z }, { x: 0, y: 1, z: .6 }, 8, 4, 'stone', 1, 1); }
    for (const q of C.men) if (q.post) { q.post.x = C.x + f.x * 2.15 + f.z * q.pull; q.post.z = C.z + f.z * 2.15 - f.x * q.pull; q.post.yaw = C.ry; }
    const r = C.rider; if (r?.rides) { if (!r.alive || r.st !== 'move' || !r.nap) this.off(r); else { r.b.shift.x += C.x - r.pos.x; r.b.shift.z += C.z - r.pos.z; r.pos.y = PROPS.top; r.b.vel.y = 0; } }
    // 車身：主角會被往旁邊推開，不會走進車子裡
    { const d = Math.hypot(side, gap); if (d < 1.45 && !h.airborne && C.st !== 'last') { const nx = d > .1 ? -side / d : 1, nz = d > .1 ? -gap / d : 0; h.b.shift.x += nx * (1.45 - d) * .4; h.b.shift.z += nz * (1.45 - d) * .4; } }
    if (r?.rides && C.st === 'go' && gap > 2.4 && gap < 15 && (C.jar -= dt) <= 0) { C.jar = K.jar.every; this.toss(r); } this.jarT(dt);
    if (h.st === 'atk' && h.key === '衝鋒' && !C.did) { C.did = true; g.hud.done('chase'); this.hush(true); } if (C.z > K.end && C.st !== 'last') this.cartEnd(false);
  }
  // 車上的人離開車子：重力還給他，自己掉下來
  off(r) { r.rides = false; r.b.gravity = 1; r.b.noPush = false; r.wake(); }
  // 掃到糧車（hero.strike 叫）
  strike(h, m) { const C = this.cart; if (!C || C.dead || C.st === 'pass' || h.hits.has(C)) return; if (C.st === 'last') { if (h.key === '降') this.cartEnd(true); return; } const all = m.shape === 'ring' || m.shape === 'circle', dx = C.x - h.pos.x, dz = C.z - h.pos.z, d = Math.hypot(dx, dz) || .01; if (d > (m.r || 2) + 1.35 || !all && d > 1.6 && Math.abs(wrapPi(Math.atan2(dx, dz) - h.yaw)) > Math.max(.75, (m.deg || 60) * Math.PI / 360)) return; h.hits.add(C); this.cartHit(h, m, dx / d, dz / d); }
  tailAt(C) { const t = C.tail; if (!t) return; const f = t.c.fwd; f.x = Math.sin(C.ry); f.z = Math.cos(C.ry); t.pos.x = C.x - f.x * .9; t.pos.z = C.z - f.z * .9; }
  // 附近沒有人的時候，車尾也算目標：會自己轉過去、衝過去
  aim(h, dir) {
    const C = this.cart; if (!C || C.dead || C.st === 'pass') return null; const M = this, t = C.tail ||= { get alive() { return M.cart === C && !C.dead; }, st: '', pos: { x: 0, y: 0, z: 0 }, c: { fwd: { x: 0, z: 1 } }, get dist() { return h.dist(this); } }; t.c.root ||= { position: t.pos }; this.tailAt(C); const dx = t.pos.x - h.pos.x, dz = t.pos.z - h.pos.z; return Math.hypot(dx, dz) < 6.5 && (!dir || Math.abs(wrapPi(Math.atan2(dx, dz) - Math.atan2(dir.x, dir.z))) < 1) ? t : null;
  }
  cartHit(h, m, dx, dz) {
    const g = this.g, C = this.cart, K = MID.chase, rush = h.key === '衝鋒', big = m.lv >= 3 || rush, raw = m.dmg * h.wp.dmg * (rush ? K.dash : 1) * (C.st === 'stop' && live(C.guard).length ? K.guarded : 1), dmg = Math.round(raw), p = { x: C.x - dx * 1.1, y: 1.05, z: C.z - dz * 1.1 }; this.chop(C, dmg); C.slow = rush ? 1 : .55; C.shake = big ? 1 : .6; C.side = dx * Math.cos(C.ry) - dz * Math.sin(C.ry) >= 0 ? 1 : -1;
    g.fx.hit(p, { x: -dx, y: .3, z: -dz }, big ? 3 : 2, 'wood', { dir: { x: dx, y: .2, z: dz }, ink: false }); g.fx.debris(p, { x: -dx * .4, y: .9, z: -dz * .4 }, big ? 12 : 6, big ? 5 : 3, 'wood', 1, 1); g.sfx.hit('wood', big ? 4 : 2, p); if (g.opt.num) g.fx.number(dmg, { x: C.x, y: 2.4, z: C.z }, { crit: big }); g.engine.time.hitstop([h.c], Math.min(110, m.stop) / 1000); g.rig.hit(big ? 'm' : 's', { x: dx, z: dz }); g.input.vibrate(big ? 25 : 12); g.score.hit(m, h.key, 1, { first: true, dmg }); window.__t.log('cartHit', { hp: Math.round(C.hp), move: h.key });
    if (h.res?.done && !h.res.partial && !h.idiomed) { h.idiomed = true; g.idiom(h.res, p, null); } const r = C.rider; if (r?.rides && C.cut > 0 && big) { this.off(r); g.props.drop(r, { x: dx, z: dz }, 200); }
    // 雙刀：左手也補一刀，倍率照右手這一下。換了一台車、翻車了、正要跳上去劈，就不補
    h.left(m.side, (no, side, cut, k) => { if (this.cart !== C || C.dead || C.st === 'last' || C.st === 'pass') return; const d = Math.round(raw * k); this.chop(C, d); g.fx.hit({ ...p, y: 1.25 }, { x: -dx, y: .3, z: -dz }, 1, 'wood', { dir: { x: dx, y: .2, z: dz }, ink: false }); g.sfx.hit('wood', 1, p); if (g.opt.num) g.fx.number(d, { x: C.x, y: 2.05, z: C.z }, {}); g.score.hit(cut, '左手', 1, { dmg: d }); window.__t.log('cartHit', { hp: Math.round(C.hp), move: '左手' }); this.cartNext(C); });
    this.cartNext(C);
  }
  // 車扣血：一次最多扣到這一截的底
  chop(C, d) { const K = MID.chase; C.hp = Math.max(C.cut < K.cut.length ? K.hp * K.cut[C.cut] - 1 : 0, C.hp - d); this.fill(C.hp / K.hp); }
  cartNext(C) { const K = MID.chase; if (C.hp <= 0) return this.leapOn(); if (C.cut < K.cut.length && C.hp < K.hp * K.cut[C.cut]) this.cartStop(C.cut++); }
  // 指路的大箭頭：車在畫面裡就飄在車頂往下指，在畫面外就貼著邊指過去
  lead(C, on) { const e = this.way, { w, h } = this.g.engine.size; e.classList.toggle('on', on); if (!on) return; const p = this.g.rig.toScreen({ x: C.x, y: 3.1, z: C.z }, 60), a = p.on ? 180 : p.angle * 180 / Math.PI + 90; e.style.left = clamp(p.x, 70, w - 70) + 'px'; e.style.top = clamp(p.y, this.cardT > 0 ? this.card.offsetTop + this.card.offsetHeight + 44 : 96, h * .6) + 'px'; e.firstElementChild.style.transform = `rotate(${a}deg)`; }
  // 最後一下：跳到車頂上空，慢動作，一刀劈到底
  leapOn() {
    const g = this.g, C = this.cart, h = g.hero, R = g.engine.time.real, l = Math.hypot(C.x - h.pos.x, C.z - h.pos.z) || 1, a = Math.atan2(C.x - h.pos.x, C.z - h.pos.z) * 180 / Math.PI; C.st = 'last'; C.t = 0; C.v = 0; C.hp = 1; this.hush(true); for (const j of this.jars) this.jarOff(j); this.jars.length = 0; g.lowOut(); window.__t.log('leapOn', { gap: +l.toFixed(1) });
    g.after(.1, () => { if (this.cart !== C || C.dead) return; if (!h.alive || h.st === 'musou') return this.cartEnd(true); h.pounce({ x: C.x, y: 2.9, z: C.z }); g.sfx.play('drumroll', { vol: .6 }); g.rig.shot({ target: { pos: { x: C.x, y: 0, z: C.z } }, yaw: a + 38, orbit: -14, dist: 6.4, pitch: 3, look: 2.35, fov: 60, dur: 1.15, in: .14, out: .5 }); g.after(.24, () => g.engine.time.slow(.3, .34, { out: .1 }), R); g.after(1.6, () => { if (this.cart === C && !C.dead) this.cartEnd(true); }, R); }, R);
  }
  // 糧袋炸開：金色的穀子噴一大片，慢慢落下來
  grain(p) { const g = this.g, F = g.fx, R = Math.random; for (let i = 0; i < 130; i++) { const a = R() * 6.28, v = 1 + R() * 5.5; F.chunk(GRAIN[i % 3], p.x + Math.cos(a) * .4, p.y + R() * .5, p.z + Math.sin(a) * .4, Math.cos(a) * v, 3 + R() * 8, Math.sin(a) * v, .03, .024, .06, 1.6 + R(), R() * .06); }
    // 四個糧袋往四邊飛
    (this.sacks ||= [0, 1, 2, 3].map(() => g.W.mesh('liangdai'))).forEach((m, i) => { if (m.parent) return; const o = m.userData.was ||= { s: m.scale.clone(), q: m.quaternion.clone() }; m.scale.copy(o.s); m.quaternion.copy(o.q); const a = i * 1.57 + .6; g.props.fling(m, { x: p.x + Math.cos(a) * .4, y: 1.2, z: p.z + Math.sin(a) * .4 }, { x: Math.cos(a) * 4.5, y: 6 + i * .7, z: Math.sin(a) * 4.5 }, { x: 4, y: 3, z: 5 }, { life: 2, floor: .16 }); }); for (let i = 0; i < 3; i++) this.g.after(.12 * i, () => F.debris(p, { x: 0, y: 1, z: 0 }, 14, 7, 'wood', 1.2, 1.3)); }
  // 砍掉一截：輪子卡住停下來，護車的人跳下來擋你
  cartStop(i) {
    const g = this.g, C = this.cart, p = { x: C.x, y: .6, z: C.z }; C.st = 'stop'; C.t = 0; C.shake = 1.3; g.sfx.play('crack', { pos: p, level: 3 }); g.fx.debris(p, { x: 0, y: 1, z: 0 }, 16, 6, 'wood', 1.3, 1.1); g.fx.dust({ x: C.x, y: 0, z: C.z }, { r: 1.3, n: 8 }); g.rig.hit('l');
    C.guard = MID.chase.guards[i].map((k, n) => { const s = n % 2 ? 1 : -1, f = g.spawn(k, clamp(C.x + s * (1.8 + n * .4), -10.5, 10.5), C.z - .4 - n * .5); f.seat.cd = .6 + n * .5; g.fx.dust(f.pos, { r: .7, n: 4 }); return f; }); g.shoutCd = 0; g.shout(C.guard[0], '別讓他靠近！');
  }
  // 車上丟下來的油罐：先看到地上的圈，罐子才落下
  toss(r) {
    const g = this.g, h = g.hero, J = MID.chase.jar, v = h.b.vel, to = { x: clamp(h.pos.x + v.x * J.tell * .5, -11, 11), z: h.pos.z + v.z * J.tell * .75 }, from = { x: r.pos.x, y: r.pos.y + 1.7, z: r.pos.z }, j = { t: 0, from, to }; j.id = g.props._add('jar', from.x, from.y, from.z, 0); j.warn = g.fx.warn({ shape: 'circle', pos: { x: to.x, y: 0, z: to.z }, r: J.r, time: J.tell, clock: g.engine.time.world }); this.jars.push(j); r.c.play('atk1', { fade: .06, speed: .9 }); g.sfx.play('swingMid', { pos: from }); g.sfx.play('hum', { pos: from, vol: .6 }); window.__t.log('tell', { by: 'cart', type: '油罐', ms: J.tell * 1000 });
  }
  jarOff(j) { this.g.props._del(j); j.warn?.end(); }
  jarT(dt) {
    const g = this.g, h = g.hero, J = MID.chase.jar; for (const j of [...this.jars]) {
      j.t += dt; const k = Math.min(1, j.t / J.tell), x = j.from.x + (j.to.x - j.from.x) * k, z = j.from.z + (j.to.z - j.from.z) * k; for (const [m, i] of j.id) m.set(i, x, j.from.y * (1 - k) + 5.2 * k * (1 - k), z, _e.set(j.t * 9, 0, j.t * 3, 'YXZ')); if (k < 1) continue; this.jars.splice(this.jars.indexOf(j), 1); this.jarOff(j);
      const p = { x, y: .4, z }, near = q => Math.hypot(q.x - x, q.z - z) < J.r + .2, on = near(h.pos); g.fx.explode(p, { r: 1.5, wood: 0, life: 1.4 }); g.sfx.play('jar', { pos: p }); g.sfx.play('explosion', { pos: p, level: 2, vol: .7 }); g.rig.hit('s'); if (h.alive && (on || h.st === 'dodge' && near(h.from))) h.struck({ ghost: !on, kind: 'jar', from: { x, z }, dmg: J.dmg, guard: 0, push: 1.1, red: true });
      for (const f of g.foes) if (f.hittable && !f.rides && f.pull === undefined && near(f.pos)) { const l = Math.hypot(f.pos.x - x, f.pos.z - z) || 1; f.hurt({ poise: 99, react: 'down', push: 2, up: .6, lv: 3 }, { key: '炸', dir: { x: (f.pos.x - x) / l, y: .4, z: (f.pos.z - z) / l }, dmg: 120, at: { x: f.pos.x, y: 1, z: f.pos.z } }); }
    }
  }
  cartEnd(win) {
    if (!this.cart || this.cart.dead) return; const g = this.g, C = this.cart, h = g.hero, l = Math.hypot(C.x - h.pos.x, C.z - h.pos.z) || 1, dir = { x: (C.x - h.pos.x) / l, z: (C.z - h.pos.z) / l }; C.dead = true; this.hush(); this.way.className = 'h-way'; for (const j of this.jars) this.jarOff(j); this.jars.length = 0; g.props._del(C); g.props.wreck({ x: C.x, z: C.z, ry: C.ry }, dir); g.sfx.play('drum', { level: 4 }); g.rig.hit('l', dir);
    for (const f of [...C.men, C.rider]) if (f?.alive) { f.post = null; if (f.rides) this.off(f); const s = f.pull ? Math.sign(f.pull) : 0; f.hurt({ poise: 99, react: 'down', push: 3, up: 1.3, lv: 4 }, { key: '糧車', dir: { x: dir.z * s + dir.x * .5, y: .5, z: -dir.x * s + dir.z * .5 }, dmg: 999, at: { x: f.pos.x, y: f.pos.y + 1, z: f.pos.z } }); }
    window.__t.log('chaseEnd', { win, sec: +this.t.toFixed(1), gap: +l.toFixed(1), dash: !!C.did }); if (win) { this.fill(0); g.comic('轟'); g.feel('finish', { x: dir.x, z: dir.z }); this.grain({ x: C.x, y: 1, z: C.z }); g.sfx.play('explosion', { pos: { x: C.x, y: 1, z: C.z }, level: 3 }); g.input.vibrate(60); h.ink = Math.min(100, h.ink + 40); g.score.add(40); g.run.chase = 1; g.dropMeat(); if (g.meat) g.meat.position.set(clamp(C.x, -8, 8), .35, Math.min(C.z, 24)); g.after(.4, () => g.hud.sub('張飛', '搶到了！', 'We got it!', 1.5)); } else g.hud.sub('張飛', '車自己翻了！算我們贏！', "It tipped over by itself! We'll call that a win!", 2); g.after(2, () => this.on === 'chase' && this.out('ring'));
  }

  // ───────── 二、被包圍 ─────────
  ringGo() {
    const g = this.g, h = g.hero, K = MID.ring, A = this.shut(), all = live(g.foes), old = all.filter(f => f.pos.z > A[0] + .6 && f.pos.z < A[1] - .6); for (const f of all) if (!old.includes(f)) this.away(f);      // 被拒馬隔在外面的人進不來，讓他跑掉
    g.noArrows(); this.c = { x: clamp(h.pos.x, -4, 4), z: clamp(h.pos.z, A[0] + 6, A[1] - 6) }; this.r = K.r + 3; this.n = this.ok = this.bad = this.idle = this.none = 0; this.wait = K.intro; this.prev = ''; h.inv = Math.max(h.inv, 1.4);
    // 追車時剩下的人直接加入，不夠的從兩邊麥田跑出來
    for (let i = 0; i < K.n; i++) this.join(old[i], i); for (const f of old.slice(K.n)) this.away(f); this.goal('alert', '被包圍', 'Surrounded', K.calls); g.sfx.play('hornEnemy'); g.sfx.play('crowd', { vol: .8 }); g.sfx.music.intensity(.9); g.hud.alarm('被包圍了！', 'Surrounded!', 1.4); g.after(1.45, () => this.on === 'ring' && g.hud.sub('關羽', '我喊哪邊，你就砍哪邊！', "I'll call a side. You slash that side!", 2.4));
    g.rig.shot({ target: h.c, yaw: g.rig.yaw * 180 / Math.PI - 50, orbit: 50, dist: 6.5, pitch: 30, look: .9, fov: 62, dur: 1.1, in: .3, out: .6 });
  }
  join(f, i) { const g = this.g; if (!f) { const a = i / MID.ring.n * Math.PI * 2 + g.rig.yaw, s = Math.sin(a) >= 0 ? 1 : -1; f = g.spawn('foot', s * 11.3, clamp(this.c.z + Math.cos(a) * 6 + g.engine.rng.range(-1, 1), this.area[0] + 1.4, this.area[1] - 1.2)); } f.cancelAtk(); if (['tell', 'strike', 'rec'].includes(f.st)) { f.c.stopUpper(.08); f.back(); } f.seat.ready = false; f.leave = false; f.post = { x: f.pos.x, z: f.pos.z, run: 5.4 }; f.hook = (m, o, q) => this.ringHurt(q, m, o); return this.men[i] = f; }
  // 跑掉：丟下武器往麥田裡鑽
  away(f, wait = 0) { f.post = f.hook = null; f.cancelAtk(); if (f.st !== 'move') f.set('move'); f.run = { x: (f.pos.x >= 0 ? 1 : -1) * .94, z: .34, wait, t: 0 }; f.leave = true; }
  ringT(dt) {
    const g = this.g, h = g.hero, K = MID.ring, E = g.engine, C = this.c, yaw = g.rig.yaw, A = this.area; if (this.over) return;
    // 圈子慢慢跟著主角走
    for (const a of ['x', 'z']) C[a] += clamp(h.pos[a] - C[a], -1.9 * dt, 1.9 * dt); C.x = clamp(C.x, -5, 5); C.z = clamp(C.z, A[0] + 5.6, A[1] - 5.6); this.r += ((this.last ? K.close : K.r) - this.r) * Math.min(1, dt * (this.last ? 2.4 : 1.8));
    for (let i = 0; i < K.n; i++) { const f = this.men[i]; if (!f?.alive || f.dying) { if (!this.last) this.join(null, i).extra = true; continue; } if (!f.post) continue; const a = yaw + i / K.n * Math.PI * 2; f.post.x = clamp(C.x + Math.sin(a) * this.r, -11.2, 11.2); f.post.z = clamp(C.z + Math.cos(a) * this.r, A[0] + 1, A[1] - .8); }
    if (this.last) return this.ringLast(dt); const c = this.call, mu = h.st === 'musou'; this.dirEl.classList.toggle('mu', mu); if (mu) { if (c) c.mu = true; else return; }      // 放無雙時不喊；喊到一半放的，放完重喊一次，不算錯
    if (c) { c.t += dt; this.dirEl.children[3].style.transform = `scaleX(${clamp(1 - c.t / c.T)})`; if (c.done || !c.f.alive || c.f.dying || c.t > c.T + .5) this.callEnd(); return; }
    if ((this.wait -= dt) > 0) return; if (this.n >= K.calls || !live(this.men).length) return this.finale();
    // 喊一邊：挑剛好站在那一邊的人；不會連續兩次同一邊
    const teach = this.n < K.teach, L = teach ? ['r', 'l', 'f', 'b'].slice(this.n) : ['f', 'r', 'l', 'b'].map(d => [E.rng.next(), d]).sort((a, b) => a[0] - b[0]).map(q => q[1]); for (const d of L) { if (d === this.prev) continue; let best = null, bs = .6; for (const f of live(this.men)) { if (f.st !== 'move' || !f.post) continue; const q = f.dist, a = Math.abs(wrapPi(Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z) - yaw - SIDES[d][2])); if (q > 2.4 && q < 9 && a < bs) { bs = a; best = f; } } if (best) return this.shout(d, best, teach); }
    // 三秒都沒有人站到位（卡在東西後面）：把一個人直接帶到該站的地方，題目一定要出得來
    this.wait = .2; if ((this.none = (this.none || 0) + .2) < 3) return; const f = live(this.men).find(f => f.post && f.st === 'move'), D = [...new Set([...L, 'f', 'r', 'l', 'b'])].filter(d => d !== this.prev); let d, q; for (d of [...D, this.prev]) if (d && (q = this.room(d))) break; if (!f || !q) return; const { x, z } = q; this.none = 0; f.c.warp(x, 0, z); f.b.warp(x, 0, z); g.fx.dust({ x, y: 0, z }, { r: .8, n: 6 }); window.__t.log('seat', { d }); this.shout(d, f, teach);
  }
  // 主角的那一邊站不站得下一個人：夾回場內以後，還要真的在那一邊、離得夠遠、沒有東西擋著。貼著拒馬、在角落時那邊沒地方，回傳 null
  room(d) { const g = this.g, h = g.hero.pos, A = this.area, y = g.rig.yaw + SIDES[d][2]; for (const l of [4, 3.3, 2.7]) for (const o of [0, .3, -.3]) { const x = clamp(h.x + Math.sin(y + o) * l, -11, 11), z = clamp(h.z + Math.cos(y + o) * l, A[0] + 1, A[1] - .8), dx = x - h.x, dz = z - h.z; if (Math.hypot(dx, dz) > 2.4 && Math.abs(wrapPi(Math.atan2(dx, dz) - y)) < .6 && g.physics.free(x, z, .35, { bodies: false })) return { x, z }; } return null; }
  shout(d, f, teach) { this.none = 0; const g = this.g, K = MID.ring, i = this.n++, T = teach ? K.tell[0] : i < K.calls - K.ear ? K.tell[1] : K.tell[2], S = SIDES[d], how = teach || g.engine.nozh || g.easy || this.bad >= 2 || this.idle >= 2 ? 2 : i >= K.calls - K.ear ? 0 : 1, c = this.call = { d, f, t: 0, T, i, teach, how, tip: how > 1, yaw: g.rig.yaw }; this.prev = d; this.side(d, how); g.zh.speak?.(S[0]); g.sfx.play('hey'); g.zh.seen(S[0]); g.sfx.play({ f: 'drumN', b: 'drumS', l: 'drumW', r: 'drumE' }[d], { vol: .7 }); f.lunge(T, { dmg: K.dmg, guard: K.guard }); window.__t.log('tell', { by: f.id, type: S[0], ms: T * 1000, teach }); }
  // 主角按斬或劈的時候問：關羽喊的那一邊，搖桿有沒有推對。只看喊話當時的鏡頭和喊的是哪邊；兵站在哪只拿來瞄準，不拿來判對錯
  answer(h) { const c = this.call; if (this.on !== 'ring' || !c || c.done || c.t < .08 || !c.f.alive || c.f.st !== 'tell' || this.g.input.move.len < .35) return null; const a = Math.abs(wrapPi(Math.atan2(h.d.x, h.d.z) - c.yaw - SIDES[c.d][2])); if (a < .95) return c.f; if (a > 1.2 && c.t > .3) c.wrong = true; return null; }
  // 被喊的那個人，在他撲過來之前砍中：一刀打飛。答對的資格（c.go）綁在推對方向的那一招上，那招取消、換招就失效；別的招碰巧砍到的，照平常受傷，不算對也不算錯
  ringHurt(f, m, o) { const g = this.g, c = this.call; if (!o.hero || !c || c.f !== f || c.done || f.st !== 'tell') return null; if (!c.go || o.no !== c.go) { if (o.no < c.go) return { dmg: 0, blocked: true };      /* 答對以前那一招的左手，晚了一點點才到：不算數 */ c.done = 'idle'; return null; } c.done = 'ok'; c.fast = !c.tip && c.t < c.T * MID.ring.fast; f.hook = null; const r = f.hurt({ ...m, react: 'down', push: 5, up: 1.35, poise: 99, lv: 4 }, { ...o, dmg: 999 }); r.weak = r.crit = true; if (c.fast) this.dirEl.children[4].textContent = g.engine.nozh ? '★' : g.zh.show('秒懂'); this.dirEl.classList.add('ok'); g.after(.45, () => { if (!this.call) { this.dirEl.className = 'h-dir'; g.hud.el.classList.remove('back'); } else this.dirEl.classList.remove('ok'); }, g.engine.time.real); return r; }
  // 他撲到了（foes.js 的 leap 回報）
  landed(f, r) { const c = this.call; if (c?.f === f && !c.done) c.done = r === 'hit' || r === 'dead' ? 'bad' : r === 'miss' ? 'miss' : 'held'; }
  callEnd() { const g = this.g, c = this.call, K = MID.ring; if (c.mu && c.done !== 'ok') { this.call = null; this.side(''); this.n--; this.wait = K.gap[0]; return; } const ok = c.done === 'ok', idle = c.done === 'idle', held = idle || c.done === 'held' || c.done === 'miss'; this.idle = idle ? (this.idle || 0) + 1 : ok ? 0 : this.idle; this.call = null; if (!ok) this.side(''); this.fill(c.i, ok ? 'ok' : held ? 'mid' : 'no'); if (ok) { this.ok++; g.zh.use(SIDES[c.d][0], { fast: c.fast }); g.inkUp(c.fast ? 12 : 8); g.score.add(c.fast ? 30 : 18); if (c.fast) g.sfx.play('perfect'); } if (!idle) this.bad = ok || held ? 0 : this.bad + 1; if (!ok && (c.wrong || c.done === 'bad') && this.t - (this.oops ?? -9) > 5) { this.oops = this.t; g.hud.sub('關羽', ...OOPS[c.d], 1.6); } this.wait = c.teach ? K.gap[0] : K.gap[1]; window.__t.log('sideEnd', { d: c.d, r: c.done || 'none', fast: !!c.fast }); }
  // 最後：全部的人圍上來，一招橫掃千軍打飛；不會打就等關羽衝進來
  finale() { const g = this.g, K = MID.ring; this.last = true; this.lt = 0; for (let i = 0; i < K.n; i++) { const f = this.men[i]; if (!f?.alive || f.dying) this.join(null, i); this.men[i].hp = Math.min(this.men[i].hp, 90); } this.say('關羽', '橫掃千軍', g.zh.word('橫掃千軍')?.en || '', 'LHH', K.last); g.hud.show('LHH', 'mid'); g.sfx.play('drumroll', { vol: .8 }); }
  ringLast(dt) {
    const g = this.g, K = MID.ring, L = live(this.men); this.lt += dt; if (L.length > 1 && this.lt < K.last) return; this.over = true; this.hush(L.length < K.n - 3); g.hud.hideShow('mid'); for (let i = 0; i < K.calls; i++) this.fill(i, 'end');
    const go = () => { for (const f of g.foes) if (f.alive && !f.dying) this.away(f, .1); if (this.ok >= K.calls) g.hud.sub('關羽', '好！一個都沒漏！', 'Good! You got every single one!', 1.6); g.after(1.7, () => this.on === 'ring' && this.out('wall')); }; if (L.length > 2 && !g.friend.on) { g.friend.assist(L[0], false); g.after(1.3, go); } else g.after(.6, go);
  }

  // ───────── 三、盾牆 ─────────
  wallGo() {
    const g = this.g, h = g.hero, K = MID.wall, A = this.shut(), far = h.pos.z - A[0] > 6.5 ? A[0] + 3.2 : A[1] - 2.4, W = this.wall = { x: clamp(h.pos.x, -5, 5), z: far, yaw: far < h.pos.z ? 0 : Math.PI, i: 0, st: 'come', t: 0, cd: K.first, lt: 0, hitAt: -9 }; this.men = []; for (let i = 0; i < K.men; i++) { const f = g.spawn('shield', W.x + (i - (K.men - 1) / 2) * K.step, W.z); f.ix = i; f.seat.ready = false; f.tag?.remove(); f.tag = null; f.post = { x: f.pos.x, z: f.pos.z, yaw: W.yaw, run: 4.4 }; f.hook = (m, o, q) => this.wallHurt(q, m, o); this.men.push(f); }
    this.goal('shield', '盾牆', 'Shield wall', K.words.length); g.dropMeat(); g.sfx.play('drumroll', { vol: .7 }); g.sfx.play('crowd', { vol: .6 }); g.hud.alarm('盾牆！', 'Shield wall!', 1.4); g.after(1.4, () => this.on === 'wall' && !this.card.classList.contains('on') && g.hud.sub('關羽', '牆上的字，就是破牆的招！', 'The character on the wall tells you which move breaks it!', 2.4)); g.glyphs(K.words.map(w => w[1]).join(''));
  }
  turn(st) { const W = this.wall; W.st = st; W.t = 0; const L = live(this.men), pose = { tell: 'block', push: 'push' }[st] || ''; for (const q of L) { if (!q.post) continue; if (pose) q.c.play(pose, { fade: pose === 'push' ? .05 : .1 }); else if (q.post.pose) q.c.play('idleShield', { fade: .2 }); q.post.pose = pose; } return L; }
  // 牆上亮一個字：現在要打哪個成語
  ask() { const g = this.g, W = this.wall, [w, ch, color] = MID.wall.words[W.i]; W.word = w; W.ch = ch; W.lt = 0; W.keys = g.chain.keysOf(w).keys.join(''); W.tip = g.zh.heard(w) < 4 || g.easy; W.moves = g.chain.def.lines.find(l => l.w === w && l.from === 'stand').moves; this.tag?.remove(); this.tag = g.hud.tag(g.engine.nozh ? g.zh.icon(ch) || ch : ch, o => { o.x = W.x; o.y = 2.75; o.z = W.z; return o; }, { h: 1.1, color }); this.tell(W.tip); g.zh.seen(w); window.__t.log('ask', { word: w, tip: W.tip }); }
  tell(tip) { const g = this.g, W = this.wall; this.say('關羽', W.word, g.zh.word(W.word)?.en || '', W.keys, 8, tip); if (tip) { g.hud.hints.mid = null; g.hud.show(W.keys, 'mid'); } }
  wallT(dt) {
    const g = this.g, h = g.hero, W = this.wall, K = MID.wall, A = this.area; let L = live(this.men); if (W.st === 'end' || !L.length) return; W.t += dt; const dx = h.pos.x - W.x, dz = h.pos.z - W.z, d = Math.hypot(dx, dz) || 1; if (W.st !== 'push') W.yaw += clamp(wrapPi(Math.atan2(dx, dz) - W.yaw), -K.turn * dt, K.turn * dt); const f = { x: Math.sin(W.yaw), z: Math.cos(W.yaw) }; let v = 0;
    if (W.st === 'come') { v = d > 5 ? 3.8 : 2.2; if (d <= K.near + .3 || W.t > 6) { this.turn('hold'); this.ask(); } }      // 你站在角落、牆擠不過去，六秒後也照樣亮字
    else if (W.st === 'hold') {
      v = d > K.near ? 2 : d < 1.6 ? -1.2 : 0; W.lt += dt; if (!W.tip && W.lt > 1.8) { W.tip = true; this.card.classList.add('tip'); g.hud.hints.mid = null; g.hud.show(W.keys, 'mid'); } if (!(this.cardT > 0)) this.tell(true); W.cd -= dt;
      if (W.cd <= 0 && d < 4.4 && !(h.st === 'atk' && W.moves.includes(h.key)) && g.engine.time.world.t - W.hitAt > .5) { const m = this.turn('tell')[L.length >> 1]; W.cd = K.every; for (const s of [-.8, .8]) g.fx.tell({ x: W.x + f.x * .5 + f.z * s, y: 1.5, z: W.z + f.z * .5 - f.x * s }, 'block'); g.sfx.play('ding', { pos: m.pos }); g.shoutCd = 0; g.shout(m, '推！'); g.hud.hint('B', 'wall', .8); window.__t.log('tell', { by: m.id, type: '盾牆', ms: K.tell * 1000 }); }
      else if (W.lt > K.help && !g.friend.on) { W.lt = 0; g.friend.assist(L[L.length >> 1], false); }
    } else if (W.st === 'tell') { v = -.7; if (W.t >= K.tell) { this.turn('push'); W.hit = false; g.sfx.play('swingMid', { pos: { x: W.x, y: 1, z: W.z } }); g.fx.dash(L[L.length >> 1].pos, f); } }
    else if (W.st === 'push') { v = K.dash / K.dashT; const s = dx * f.x + dz * f.z, u = Math.abs(dx * f.z - dz * f.x); if (s > -.6 && s < 1.45 && u < L.length * K.step / 2 + .4) { v = 0; if (!W.hit) { W.hit = true; const m = [...L].sort((p, q) => p.dist - q.dist)[0], r = h.struck({ kind: 'bash', foe: m, from: { x: h.pos.x - f.x, z: h.pos.z - f.z }, dmg: K.dmg, guard: K.guard, push: 1.7 }); if (r === 'parry') { this.turn('open'); W.cd = K.every; for (const q of L) q.c.flinch(-f.x, -f.z, 1.6); } } } if (W.st === 'push' && W.t > K.dashT) this.turn('hold'); }
    else if (W.st === 'open') { if (W.t > K.open) this.turn('hold'); } else if (W.st === 'back') { v = W.t < .35 ? -6.5 : 0; if (W.t > K.regroup) this.turn('come'); }
    W.x = clamp(W.x + f.x * v * dt, -8.5, 8.5); W.z = clamp(W.z + f.z * v * dt, A[0] + 3.2, A[1] - 2.4); L.sort((p, q) => p.ix - q.ix).forEach((q, i) => { if (!q.post) return; const s = (i - (L.length - 1) / 2) * K.step; q.post.x = clamp(W.x - f.z * s, -11.4, 11.4); q.post.z = W.z + f.x * s; q.post.yaw = W.yaw; q.post.run = { push: 14, back: 8 }[W.st] || 4.6; });
    if (W.wrong) { W.wrong = false; if (h.st === 'atk') h.recoil(L[0]); }
  }
  // 牆被打到：這個成語用得到的每一刀都砍得進去，最後那一刀破一層；別招彈開。站不穩（完美格擋後）時哪個成語都行
  wallHurt(f, m, o) {
    const g = this.g, W = this.wall, h = g.hero, R = { dmg: 1, killed: false, blocked: false, broke: false, weak: false, crit: false, mat: 'shield' }; if (!W || W.st === 'back' || W.st === 'end') { R.blocked = true; return R; } f.c.flinch(o.dir.x, o.dir.z, .8); const ally = o.key === '合擊' || o.key === '無雙' && o.big; if (!o.hero && !ally) { R.dmg = 5; return R; } W.hitAt = g.engine.time.world.t; if (W.st === 'come') { this.turn('hold'); this.ask(); }
    if (ally || h.res?.done && !h.res.partial && (h.res.done.zh === W.word || W.st === 'open' && h.res.idiom)) { if (!W.brk) { W.brk = true; g.after(0, () => this.breakWall(ally)); } R.broke = R.weak = R.crit = true; R.dmg = Math.round(o.dmg); return R; }
    const i = W.moves.indexOf(o.key); if (i >= 0 || W.st === 'open') { R.dmg = 12 + Math.max(0, i) * 9; R.stop = 60; g.sfx.play('crack', { pos: f.pos, level: 1 + Math.max(0, i), vol: .5 }); return R; } if (h.wp.smash && m.breaks && o.hero && !W.st.match(/open|push/)) { this.turn('open'); W.cd = MID.wall.every; for (const q of live(this.men)) q.c.flinch(o.dir.x, o.dir.z, 1.6); R.dmg = 20; R.stop = 90; window.__t.log('smash', { word: W.word }); return R; } R.blocked = true; if (m.lv >= 3) W.wrong = true; return R;
  }
  breakWall(ally) {
    const g = this.g, W = this.wall, K = MID.wall; if (!W || this.on !== 'wall' || W.st === 'end') return; W.brk = false; const fast = !ally && !W.tip, L = live(this.men).sort((a, b) => a.dist - b.dist), end = W.i >= K.words.length - 1, out = end ? L : L.slice(0, K.out[W.i]), bx = -Math.sin(W.yaw), bz = -Math.cos(W.yaw); g.hud.hideShow('mid'); this.fill(W.i, ally ? 'mid' : 'ok'); this.hush(true, fast); this.tag?.hit(); this.tag = null;
    out.forEach((f, i) => { f.hook = f.post = null; const s = out.length < 2 ? 0 : i % 2 ? 1 : -1; f.hurt({ poise: 99, react: 'down', push: 4.6 + i * .3, up: 1.6, lv: 5, breaks: 1 }, { key: '破牆', dir: { x: bx * .8 + bz * s * .6, y: .5, z: bz * .8 - bx * s * .6 }, dmg: 999, at: { x: f.pos.x, y: 1.1, z: f.pos.z } }); }); this.turn('back'); for (const f of live(this.men)) f.c.flinch(bx, bz, 1.8);
    g.score.add(fast ? 40 : 25); g.inkUp(12); window.__t.log('wall', { i: W.i, word: W.word, fast, ally }); W.i++; W.lt = 0; W.cd = K.every; if (!end) return; W.st = 'end'; g.engine.time.slow(.25, .7, { out: .25 }); g.sfx.music.stinger('wave'); g.after(1, () => g.hud.sub('關羽', '路開了！去找程遠志！', 'The way is open! Go get Cheng Yuanzhi!', 1.8), g.engine.time.real); g.after(2.6, () => this.on === 'wall' && this.leave(), g.engine.time.real);
  }
  // 黑一下，人已經站在營門前，接著下戰書。走到這裡血太少就補到七成：敵將一下就要兩成
  leave() { const g = this.g, h = g.hero, C = g.result.cur; if (!h.alive) return; h.inv = 3; C.classList.add('on'); g.after(.24, () => { this.stop(); for (const f of g.foes) f.remove(); g.foes.length = 0; if (h.st !== 'free') h.free(); h.c.play('idle', { fade: 0 }); h.c.warp(0, 0, -18.2, Math.PI); h.b.warp(0, 0, -18.2); h.hp = Math.max(h.hp, MID.rest); g.cape.reset(); g.rig._shot = null; g.rig.yaw = Math.PI; g.rig.look(h.c, true); g.noMeat(); this.quiet(); C.classList.remove('on'); }, g.engine.time.real); }
  // 破牆之後、下戰書之前安靜三秒：鼓停了，只剩風聲和落下來的塵土，關羽走到旁邊說一句話
  quiet() {
    const g = this.g, h = g.hero, F = g.friend, R = g.engine.time.real, x = h.pos.x, z = h.pos.z, tall = g.engine.size.portrait, gx = tall ? 1.05 : 1.35; this.on = 'quiet'; this.t = 0; g.hud.el.classList.add('quiet'); g.input.show(false); g.sfx.music.intensity(0, true); this.wind(3.6); if (F.on) F.gone(false); const c = F.show(x + 3.6, z + 1.9, Math.PI); c.play('walk', { fade: 0 }); let on = true;
    F.job = dt => { const dx = x + gx - c.pos.x, dz = z + .25 - c.pos.z, d = Math.hypot(dx, dz), s = Math.min(1.75 * dt, d); if (d > .06) { c.pos.x += dx / d * s; c.pos.z += dz / d * s; c.face(dx, dz, 8); } else { if (on) { on = false; c.play('poleIdle', { fade: .25 }); } c.faceTo({ x: 0, z: z - 12 }, 4); } };
    g.rig.shot({ target: { pos: { x: x + (tall ? .52 : .55), y: 0, z } }, yaw: 180, orbit: tall ? -3 : -7, dist: 4.7, pitch: 3, look: 1.45, fov: tall ? 66 : 48, dur: 3.4, in: .001, out: .3 }); g.after(1.2, () => this.on === 'quiet' && g.hud.sub('關羽', '他就在裡面。開打以前，先寫封信給他！', "He's in there. Before we fight, we write him a letter.", 2.1), R); g.after(MID.quiet, () => { if (this.on !== 'quiet') return; F.gone(false); g.input.show(true); this.out('letter'); }, R);
  }
  quietT(dt) { const F = this.g.fx, h = this.g.hero.pos, R = Math.random; if (R() < .55) F.chunk(STRAW, h.x - 7 + R() * 9, 1.5 + R() * 3, h.z + 1 - R() * 7, 2.4 + R() * 1.6, .6 + R(), .3, .05, .008, .018, 2.2); if (this.t < 1.4) F.chunk(F.dCol.stone, h.x + (R() - .5) * 9, 3.5 + R() * 2, h.z - R() * 6, .5, 0, 0, .02, .02, .02, 1.6); }
  // 風聲：自己合成的（共用的聲音檔裡沒有風）；靜音時不出聲
  wind(sec) {
    const s = this.g.sfx, m = s.mix; if (!m || s.muted || m.c.state !== 'running') return; const c = m.c, t = c.currentTime, n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const q = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); q.buffer = n; q.loop = true; b.type = 'bandpass'; b.Q.value = 2.2;
    b.frequency.setValueAtTime(320, t); b.frequency.linearRampToValueAtTime(620, t + sec * .35); b.frequency.linearRampToValueAtTime(380, t + sec * .7); b.frequency.linearRampToValueAtTime(520, t + sec); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.5, t + .5); a.gain.linearRampToValueAtTime(.28, t + sec * .6); a.gain.linearRampToValueAtTime(0, t + sec); q.connect(b).connect(a).connect(m.sfx); q.start(t); q.stop(t + sec + .05);
  }
}
