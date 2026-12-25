// 取名開場：關羽站在帥旗旁邊問名字，誰說話就拍誰。人在畫面左邊、右邊留給大字（直式：人在中間、字在上面），台詞在最下面，都不蓋到臉。
// 拍法和尺寸比照砍殺關（a-slash/open.js）。鏡頭一律直接切，像漫畫一格一格換。遊戲的規則先停住（g.opening），世界照常會動。
import { named } from '../core/name.js';
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
import { THREE, clamp, smooth } from '../core/engine.js';
const Q = new URLSearchParams(location.search), force = Q.has('open');
// 帥旗上寫哪個字：取過名（或跳過取名）的人用存檔裡的旗字，還沒取過名的寫「帥」。開局和取完名都問這裡，重整前後才會一樣
export const flagOf = () => { const s = SAVE.load(), f = s.player.flag; return s.story.seen.includes('naming') && typeof f === 'string' && f ? [...f][0] : '帥'; };
export const wantsOpen = () => !zh.nozh() && Q.get('name') !== '0' && (force || !named());
export async function loadOpen(g) { await Promise.all([g.chars.define('guan', { url: 'guanyu.glb', dummy: { gear: 'soldier', detail: 2, color: 0x2f6b45 } }), g.chars.define('zhang', { url: 'zhangfei.glb', dummy: { gear: 'soldier', detail: 2, color: 0x3a3a44 } })]); }
// 關羽面向北（鏡頭從北往南拍，後面是營地、河和山）；r＝畫面右邊幾公尺，f＝往鏡頭幾公尺
const GX = -.55, GZ = -1.1, YAW = 0, at = (r, f) => ({ pos: { x: GX - r, y: 0, z: GZ - f } });
export async function playOpen(g) {
  const { engine: E, rig, chars, sfx } = g, real = E.time.real, tall = () => E.size.portrait, h = g.hero.h, act = [], live = () => window.camp === g; let zOn = false, cur = null, done = false;
  const guan = chars.spawn('guan', { x: GX, z: GZ, yaw: Math.PI, scale: 1.1 }), zhang = chars.spawn('zhang', { x: GX + 2.35, z: GZ + .1, yaw: Math.PI + .12, scale: 1.06 }); for (const c of [guan, zhang]) { c.autoMove = false; c.data ||= {}; } guan.equip('main', 'gear/gd_dao.glb'); guan.play('poleIdle', { fade: 0 }); zhang.root.visible = zhang.visible = false; const hy = h.yaw, far = zhang.pos.x + 2.6, home = zhang.pos.x;
  const off = E.onTick(() => { for (const f of act) f(1 / 60); }, 5), foot = g.hero.foot; if (foot) foot.on = false; g.hero.detail(true); h.yaw = 0; h.play('idle', { fade: 0 });
  // 每一格：{ r, f 看哪裡, dist, pitch, yaw, look, fov, orbit }；直式拉遠、往左、看低一點
  const shot = o => { const p = tall(), k = p && !o.p ? { dist: o.dist * 1.55, r: o.r - .75, look: o.look - .35 } : p ? o.p : {}, s = { ...o, ...k }; cur = o; guan.visible = guan.root.visible = o !== S.zhang; zhang.visible = zhang.root.visible = zOn && o !== S.guan && o !== S.think; const T = o.hero ? { pos: { x: h.pos.x + s.r, y: 0, z: h.pos.z } } : at(s.r, s.f || 0); rig.shot({ dur: 99, in: .001, out: .001, orbit: 0, ...s, p: undefined, target: T, yaw: (o.hero ? 180 : YAW) + (o.yaw || 0) }); };
  const S = {
    wide: { r: 1.25, f: .7, dist: 5, pitch: 7, yaw: 7, look: 1.25, fov: 44 }, guan: { r: 1.12, dist: 3.1, pitch: 4, yaw: 4, look: 1.42, fov: 40, orbit: 5, p: { r: .25, dist: 4.8, look: 1.42 } }, think: { r: 1.12, dist: 2.8, pitch: 3, yaw: 4, look: 1.5, fov: 38, orbit: 3, p: { r: .25, dist: 4.4, look: 1.4 } },
    zhang: { r: -1.2, dist: 3.1, pitch: 3, yaw: 5, look: 1.42, fov: 42, orbit: -4, p: { r: -2.4, dist: 4.5, look: 1.25 } }, pick: { r: -1.1, dist: 3.4, pitch: 3, yaw: 2, look: 1.45, fov: 50, p: { r: .3, dist: 4.9, look: 1.05, fov: 40 } },
    hero: { hero: 1, r: .5, dist: 2.7, pitch: 5, yaw: -8, look: 1.32, fov: 38, p: { r: 0, dist: 4, look: 1 } }, name: { r: .6, dist: 6.2, pitch: 1, yaw: 3, look: 2.35, fov: 50, p: { r: -1.2, dist: 10, look: 2.95 } },
  };
  const pop = () => { if (zOn) return; zOn = true; zhang.visible = zhang.root.visible = true; zhang.play('run', { fade: 0 }); sfx.play('swingMid', { pos: zhang.pos }); let q = 0; act.push(dt => { if (q >= 1) return; q = Math.min(1, q + dt / .3); zhang.pos.x = far + (home - far) * (1 - (1 - q) ** 2); if (q >= 1) { zhang.play('laugh', { fade: .15 }); g.fx.dust({ x: home + .3, y: .1, z: GZ }, { r: .8, n: 6 }); } }); };
  let naming = false; const say = { guan() { if (cur !== S.pick) shot(naming ? S.guan : cur && cur !== S.wide && cur !== S.hero ? S.guan : S.wide); if (!guan.isPlaying('talk')) guan.play('talk', { fade: .15 }); }, zhang() { pop(); shot(S.zhang); if (zhang.isPlaying('laugh') || zhang.isPlaying('run')) return; zhang.play('talk', { fade: .15 }); }, hero() { shot(S.hero); h.play('talk', { fade: .1 }); } };
  const beat = {
    ask() { shot(S.wide); guan.play('push', { from: .1, stopAt: .28, fade: .2, speed: .7 }); sfx.play('hum', { vol: .5 }); E.after(1.35, () => { if (done || !live() || cur !== S.wide) return; naming = true; guan.release?.(); guan.play('talk', { fade: .25 }); shot(S.guan); }, real); },
    think() { shot(S.think); guan.play('think', { fade: .2 }); },
    pick() { pop(); shot(S.pick); guan.play('think', { fade: .2 }); E.after(.4, () => { if (!done) zhang.play('think', { fade: .2 }); }, real); },
    name(i) { if (!live()) return; g.world.setFlag(g.flagChar = i.flag); naming = true; pop(); if (done) return; shot(S.name); E.after(.35, () => { if (!done) zhang.play('cheer', { fade: .15 }); }, real); guan.play('talk', { fade: .2 }); sfx.play('drum', { level: 3 }); g.world.dropFlag && E.tween(.7, k => { g.world.flag.rotation.z = Math.sin(k * 9) * .05 * (1 - k); }, { clock: real }); },
  };
  let named_ = false; const p = await import('../core/naming.js').then(N => N.runNaming({ mount: E.root, banner: false, again: force, onBeat: (b, i) => { if (!live()) return; if (b === 'name') named_ = true; beat[b]?.(i); }, speaker: who => { if (!live() || !who) return; if (named_ && who === 'guan') { if (cur !== S.name) shot(S.name); return; } say[who]?.(); } })).catch(() => null);
  done = true; off(); if (!live()) return p; g.hero.detail(false); if (flagOf() !== g.flagChar) g.world.setFlag(g.flagChar = flagOf()); guan.remove(); zhang.remove(); if (foot) foot.on = true; h.yaw = hy; h.play('idle', { fade: 0 }); rig._shot = null; rig.snap(); return p;
}

// ═════════ 簡雍開場：大軍今晚就到，他躺在糧車上翹腳吃梨 ═════════
// 共 5.95 秒，點一下就跳過；看過一次（存檔 story.seen 有 'open-c'）就不再播，網址加 ?open 可以重看。時間全部跟著遊戲的格數走，所以從旅程頁進來、還在等「好了」的時候不會偷跑。
const JY = { top: [4.2, 1.85, 3.4], yaw: -2.2, land: [3.0, 0, 5.0], face: -.63, home: [3.1, 0, 2.9, Math.PI * .95], say: [[['波才的大軍，今晚就到。', "Bo Cai's army gets here tonight."]], [['我們有……', 'And we have… '], ['一道破柵欄。', 'one broken fence.']]] };      // 第二句分兩次出現，後半等鏡頭切到柵欄才亮
// 動作檔沒載到（用替代動作在玩）就整段略過，也不記成看過，下次再播
const ACTS = ['lie_pear', 'hop_down', 'scratch_head'];
export const wantsJy = g => Q.get('name') !== '0' && (force || !SAVE.load().story.seen.includes('open-c')) && ACTS.every(k => g.chars.meta[k]);
// 梨：8 邊形轉一圈加一根梗，共 86 面；咬過的那幾面是白的。材質借杏子的（載入時本來就會編好）
export function loadJy(g) {
  const P = [[0, -.062], [.044, -.055], [.064, -.018], [.056, .020], [.031, .054], [.021, .076], [0, .082]], N = 8, pos = [], nor = [], col = [], C = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; }, pt = (i, j) => { const a = j / N * Math.PI * 2, [r, y] = P[i]; return [Math.cos(a) * r, y, Math.sin(a) * r]; }, tri = (c, ...v) => { for (const p of v) { pos.push(...p); const l = Math.hypot(p[0], p[1] * .7, p[2]) || 1; nor.push(p[0] / l, p[1] * .7 / l, p[2] / l); col.push(...c); } };
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < N; j++) { const bite = (j === 1 || j === 2) && (i === 2 || i === 3), c = C(bite ? '#fbf3d6' : i < 2 ? '#c2a92f' : '#dcc545'), a = pt(i, j), b = pt(i + 1, j), d = pt(i + 1, j + 1), e = pt(i, j + 1); if (i < P.length - 2) tri(c, a, b, d); if (i) tri(c, a, d, e); }
  for (let j = 0; j < 3; j++) { const q = (k, y, x) => [Math.cos(k * 2.0944) * .006 + x, y, Math.sin(k * 2.0944) * .006], a = q(j, .074, 0), b = q(j, .112, .012), d = q(j + 1, .112, .012), e = q(j + 1, .074, 0), c = C('#5a3a20'); tri(c, a, b, d); tri(c, a, d, e); }
  const geo = new THREE.BufferGeometry(); for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); const m = g.pear = new THREE.Mesh(g.own(geo), g.world.W.geos('xing', 'xing_fruit')[0].material); m.name = 'pear'; m.castShadow = false; m.receiveShadow = true; m.visible = false; g.engine.stage.add(m);
}
const fist = (c, on) => c.root.traverse(o => { const i = o.morphTargetDictionary?.gripR; if (i !== undefined) o.morphTargetInfluences[i] = on ? 1 : 0; });
// 進關就先躺好：取名那一段拍到營地時，他已經在吃了
export function lieJy(g) { const c = g.jy; c.autoMove = false; c.warp(...JY.top, JY.yaw); c.play('lie_pear', { fade: 0 }); fist(c, true); const m = g.pear; m.visible = true; m.position.set(0, .06, 0); m.rotation.set(0, 0, 0); c.bones.weaponR.add(m); }
// 回傳 'done' 播完｜'skip' 點掉｜'cancel' 整局被換掉（從頭）｜'fail' 出錯。不管哪一種，遮罩、按鍵、每格工作都從 end() 這一個出口收
export async function playJy(g) {
  const { engine: E, rig, sfx } = g, real = E.time.real, c = g.jy, h = g.hero.h, foot = g.hero.foot, home = [h.pos.x, h.pos.y, h.pos.z, h.yaw], pear = g.pear, live = () => window.camp === g && c.alive;
  if (!ACTS.every(k => g.chars.meta[k])) { pear?.removeFromParent(); fist(c, false); c.autoMove = true; c.warp(...JY.home); c.play('talk', { fade: 0 }); return 'fail'; } css(); const el = (t, k, p) => { const e = document.createElement(t); e.className = k; p.append(e); return e; }, root = el('div', 'jyo', E.root), say = el('div', 'jyo-say', root), who = el('div', 'jyo-who', say), txt = el('div', 'jyo-l', say), skip = el('button', 'jyo-skip', root), nz = zh.nozh(); skip.type = 'button'; skip.innerHTML = (nz ? '' : `<b>${zh.show('跳過')}</b> `) + 'Skip'; who.innerHTML = (nz ? '' : `<b>${zh.show('簡雍')}</b>`) + '<span>Jian Yong</span>'; say.setAttribute('aria-live', 'polite');
  // 鏡頭：[從哪裡, 看哪裡, 視角]，頭尾兩組慢慢推；直式另外一組
  const K = {
    camp: { l: [[[1.35, 2.45, 6.6], [3.2, 1.75, 2.9], 40], [[1.5, 2.4, 6.35], [3.25, 1.8, 2.9], 38]], p: [[[.3, 3.0, 8.2], [3.9, 1.3, 3.0], 58], [[.45, 2.9, 8.0], [3.95, 1.35, 3.0], 56]], walk: { l: [1.6, -2.2, .2], p: [5, -2.6, -.13] } },
    face: { l: [[[1.55, 2.5, 5.0], [4.05, 1.95, 3.35], 34], [[1.75, 2.45, 4.9], [4.05, 1.97, 3.35], 32]], p: [[[.9, 2.75, 7.0], [4.35, 1.55, 3.55], 50], [[1.05, 2.7, 6.85], [4.35, 1.55, 3.55], 48]] },
    wait: { l: [[[2.35, 2.35, 4.75], [4.2, 2.0, 3.45], 32], [[2.45, 2.33, 4.65], [4.2, 2.02, 3.45], 30]], p: [[[1.6, 2.6, 6.3], [4.5, 1.7, 3.7], 48], [[1.7, 2.6, 6.2], [4.5, 1.7, 3.7], 46]] },
    gap: { l: [[[12.4, 1.72, 7.1], [4.2, 1.45, 2.9], 36], [[12.1, 1.72, 6.95], [4.2, 1.47, 2.9], 34]], p: [[[12.9, 1.8, 7.1], [4.2, 1.2, 3.1], 48], [[12.6, 1.8, 6.95], [4.2, 1.2, 3.1], 46]] },
    hop: { l: [[[.0, 1.5, 8.1], [3.7, 1.95, 4.0], 45], [[.5, 1.35, 7.5], [3.2, .72, 4.6], 38]], p: [[[-.2, 1.7, 8.1], [3.7, 1.5, 4.0], 55], [[0, 1.5, 8.0], [3.3, .7, 4.5], 51]] },
  };
  let t = 0, i = 0, cur = null, t0 = 0, S = null, off = null, offT = null, end = null, fly = null, hop = null, over = false; const mix = (a, b, k) => a.map((v, n) => v + (b[n] - v) * k), T = { pos: { x: 0, y: 0, z: 0 } };
  // 支點放在鏡頭前面 1 公尺：看出去的方向一樣，中間隔著柵欄也不會被推到前面去
  const aim = () => { if (!cur) return; const [a, b] = K[cur.k][E.size.portrait ? 'p' : 'l'], q0 = Math.min(1, (t - t0) / cur.sec), k = cur.k === 'hop' ? smooth(clamp((q0 - .32) / .4)) : q0, f = mix(a[0], b[0], k), q = mix(a[1], b[1], k), x = q[0] - f[0], y = q[1] - f[1], z = q[2] - f[2], l = Math.hypot(x, y, z); T.pos.x = f[0] + x / l; T.pos.y = f[1] + y / l; T.pos.z = f[2] + z / l; Object.assign(S, { yaw: Math.atan2(x, z) * 180 / Math.PI, pitch: -Math.asin(y / l) * 180 / Math.PI, fov: a[2] + (b[2] - a[2]) * k }); };
  const shot = (k, sec) => { cur = { k, sec }; t0 = t; rig.shot({ target: T, dist: 1, look: 0, orbit: 0, dur: 99, in: .001, out: .001, yaw: 0, pitch: 0 }); S = rig._shot; aim(); }, line = (n, upto) => { const z = [], e = []; JY.say[n].forEach(([a, b], k) => { const q = el('span', k < upto ? '' : 'off', txt), p = document.createElement('span'); if (!nz) zh.render(zh.dialog(a, { ink: false }), q, { reading: zh.settings().reading }); p.className = q.className; p.textContent = b; z.push(q); e.push(p); }); const s = document.createElement('small'); s.append(...e); txt.replaceChildren(...(nz ? [] : z), s); say.classList.add('on'); };
  const crunch = () => sfx.play('stepDirt', { pos: c.pos, pitch: 8 }), HOP = (g.chars.meta.hop_down.ev ?? []).reduce((o, e) => (o[e.name] = e.t, o), { takeoff: .28, touch: .64 });
  const steps = [
    [0, () => { shot('camp', 1.15); c.play('lie_pear', { fade: 0, from: 0 }); const [x, z, a] = K.camp.walk[E.size.portrait ? 'p' : 'l']; h.warp(x, 0, z, a); h.play('walk', { fade: 0 }); if (foot) foot.on = false; }],
    [.95, crunch],
    [1.15, () => { shot('face', 1.6); h.play('idle', { fade: 0 }); line(0, 1); zh.speak(JY.say.flat().map(q => q[0]).join(''), { rate: 1.1 }); }],
    [2.75, () => { shot('wait', .65); line(1, 1); }],
    [3.4, () => { shot('gap', .9); line(1, 2); }],
    [4.3, () => { shot('hop', .9); c.play('hop_down', { fade: .08 }); hop = 0; }],
    [4.95, () => { say.classList.remove('on'); }],
    [5.2, () => { c.play('scratch_head', { fade: .1, next: 'talk' }); }],
    [5.95, () => end('done')],
  ];
  const tick = () => {
    if (!live()) return end('cancel'); if (zh.glossOpen()) return; const dt = real.dt; t += dt; while (i < steps.length && t >= steps[i][0]) { steps[i++][1](); if (over) return; } aim();
    // 嘴：咬梨張一下、說話開合（跟引擎 talk 的算法一樣）、搔頭時不好意思地笑
    c.mood = t > 5.2 ? { smile: .7 } : t < 1.15 ? { shout: t > .72 && t < .95 ? .45 : 0 } : t < 4.6 ? { shout: Math.max(0, .24 + .24 * Math.sin(t * 17) * Math.sin(t * 6.1 + 1)), smile: .2 } : { smile: .3 };
    if (t < 1.15) { h.pos.x += Math.sin(h.yaw) * 1.1 * dt; h.pos.z += Math.cos(h.yaw) * 1.1 * dt; }
    // 跳車：動作裡沒有位移，這裡照離地和落地的時間移；往車子旁邊跳，邊跳邊轉過去。梨一離手就往旁邊丟
    if (hop !== null) { const a = HOP.takeoff, b = HOP.touch; hop += dt; const u = Math.min(1, Math.max(0, (hop - a) / (b - a))), [x0, y0, z0] = JY.top, [x1, y1, z1] = JY.land; c.yaw = JY.yaw + (JY.face - JY.yaw) * Math.min(1, hop / (a + .1)); c.pos.x = x0 + (x1 - x0) * u; c.pos.z = z0 + (z1 - z0) * u; c.pos.y = y0 + (y1 - y0) * u + 2.9 * u * (1 - u); if (u > 0 && !fly) { E.stage.attach(pear); fist(c, false); fly = { x: -1.6, y: 2.6, z: 1.4 }; } if (u >= 1) { hop = null; sfx.play('land', { pos: c.pos }); g.fx.dust({ x: x1 + .4, y: .05, z: z1 - .55 }, { r: .35, n: 5 }); } }
    if (fly && pear.visible) { fly.y -= 9.8 * dt; pear.position.x += fly.x * dt; pear.position.y += fly.y * dt; pear.position.z += fly.z * dt; pear.rotation.x += 9 * dt; if (pear.position.y < .05) pear.visible = false; }
  };
  // 帳篷平常離鏡頭近就變透明；這一段的鏡頭是擺好的，照實畫就好，近景和隔著柵欄看的那幾格會被它搶到畫面，先收起來
  const tent = g.world.tents[0];
  return new Promise(ok => {
    // 只認「短短點一下」：長按是查字（查到時 input.js 會先送 pointercancel），滑動、放開字卡那一下都不算
    let dn = null; const poke = () => { if (t >= .4 && !zh.glossOpen()) end('skip'); }, key = e => { if (!['Space', 'Enter', 'Escape', 'KeyJ'].includes(e.code)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) poke(); };      // 還不能跳過的頭 0.4 秒也要攔下來，不然 Esc 會變成暫停
    end = how => { if (over) return; over = true; g.quitOpen = null; off?.(); offT?.(); removeEventListener('keydown', key, true); if (how === 'done' || how === 'skip') { root.classList.add('bye'); setTimeout(() => root.remove(), 260); } else root.remove(); if (how !== 'done') globalThis.speechSynthesis?.cancel(); if (how !== 'cancel' && live()) { if (how !== 'fail') SAVE.update(o => { if (!o.story.seen.includes('open-c')) o.story.seen.push('open-c'); }); pear.removeFromParent(); fist(c, false); c.autoMove = true; c.warp(...JY.home); c.mood = null; c.play('talk', { fade: 0 }); h.warp(...home); h.play('idle', { fade: 0 }); if (foot) foot.on = true; g.input.clear(); rig._shot = null; rig.snap(); } ok(how); };
    const safe = f => () => { try { f(); } catch (e) { console.warn('[open]', e); end('fail'); } };      // 哪一步出錯都直接收掉開打，不留一層透明的擋著
    g.quitOpen = () => end('cancel'); root.addEventListener('pointerdown', e => { if (!dn && !zh.glossOpen()) dn = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }; }); root.addEventListener('pointercancel', e => { if (dn?.id === e.pointerId) dn = null; });
    root.addEventListener('pointerup', e => { if (dn?.id !== e.pointerId) return; const d = dn; dn = null; if (e.timeStamp - d.t >= 340 || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 26) return; e.stopPropagation(); poke(); }); skip.onclick = poke; addEventListener('keydown', key, true);
    safe(() => { offT = E.onFrame(() => { tent.t.visible = false; tent.m.visible = cur.k === 'camp' || cur.k === 'hop'; }, 3); off = E.onTick(safe(tick), 5); steps[i++][1](); })();      // 第一格馬上擺好，才不會閃到平常的鏡頭
  });
}
function css() {
  if (document.getElementById('jyo-css')) return; const s = document.createElement('style'); s.id = 'jyo-css';      // 樣子跟取名那一段的字幕一樣
  s.textContent = `.jyo{position:absolute;inset:0;z-index:60;box-sizing:border-box;overflow:hidden;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;color:#fbf4e2;transition:opacity .22s;--l:max(16px,env(safe-area-inset-left));--r:max(16px,env(safe-area-inset-right));--t:max(12px,env(safe-area-inset-top));--b:max(12px,env(safe-area-inset-bottom));--han:"Noto Serif TC","Source Han Serif TC","Songti TC","PMingLiU","MingLiU","Songti SC","SimSun",serif;--ui:system-ui,-apple-system,"Segoe UI",Roboto,"PingFang TC","Microsoft JhengHei",sans-serif;font:500 16px/1.35 var(--ui)}
.jyo *{box-sizing:border-box}.jyo.bye{opacity:0;pointer-events:none}.jyo b{font-family:var(--han);font-weight:900}
.jyo-skip{position:absolute;right:var(--r);top:var(--t);opacity:.82;min-width:56px;min-height:56px;padding:0 18px;font:700 17px/1 var(--ui);color:#fbf4e2;background:#17100cd9;border:2px solid #e9c98a90;border-radius:6px 16px 7px 14px;cursor:pointer}.jyo-skip b{font-size:20px;margin-right:2px}
.jyo-say{position:absolute;left:0;right:0;bottom:0;padding:34px var(--r) var(--b) var(--l);display:flex;align-items:flex-end;justify-content:center;gap:14px;background:linear-gradient(#0000,#120c09c4 34%,#120c09e6);opacity:0}.jyo-say.on{opacity:1}
.jyo-who{flex:none;display:flex;flex-direction:column;align-items:center;min-width:64px;padding:6px 8px 5px;border-radius:4px 10px 5px 9px;background:#3e6a52;font-size:12px;line-height:1.2;white-space:nowrap}.jyo-who b{font-size:21px;letter-spacing:.05em}
.jyo-l{flex:0 1 640px;min-width:0;font:900 26px/1.5 var(--han);text-shadow:0 2px 4px #000}.jyo-l .off{visibility:hidden}.jyo-l small{display:block;font:500 16px/1.3 var(--ui);margin-top:3px;color:#ffe9b8;opacity:1}`;
  document.head.append(s);
}
