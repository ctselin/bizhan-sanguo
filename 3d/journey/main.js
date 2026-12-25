// 單人旅程：地圖 ↔ 裝備間。同一個 3D 場景，兩組東西輪流顯示，切換不用重新載入。
import { createEngine, THREE } from '../core/engine.js';
import { CharLib } from '../core/char.js';
import { loadWorld } from '../world/world.js';
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
import { createSfx } from '../core/sfx.js';
import { CHAPTERS, GEAR, NAKED, OPEN, TIGER, WORDS, tigers } from './data.js';
import { JourneyMap, PIECES, PictureMap, bareWorld } from './map.js';
import { need, settle, wins } from './need.js';
import { Rest } from './rest.js';
import * as FACTS from './facts.js';
import { Tent } from './tent.js';
import { SLOT_OF, UI } from './ui.js';
const Q = new URLSearchParams(location.search), AT = 'bz3.journey', damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const engine = await createEngine({ title: '單人旅程', art: 'comic', time: 'day', shadowHalf: 5 }); await zh.load(); zh.addWords(WORDS);
const chars = new CharLib(engine, { shadows: 1 }), sfx = createSfx(), J = { engine, chars, mode: 'map', items: {}, facts: [], ok: false, sel: 0, slot: null, gifts: [], to: { x: 0, z: 0 }, at: { x: 0, z: 0 }, sx: 0, sy: 0 }; window.__j = J;
const K = .42;       // 地圖整個縮小成 0.42 倍：美漫的墨線是照距離變淡的，鏡頭靠近一點，線稿才夠黑
let skipped = false;
const store = { get() { try { return JSON.parse(localStorage.getItem(AT)) || {}; } catch { return {}; } }, set(o) { try { localStorage.setItem(AT, JSON.stringify(o)); } catch {} } };
// 還沒打開看過的新裝備，格子上有紅點
const START = ['chest_daqin', 'cape_daqin', 'main_daqin'], looked = () => { const l = store.get().looked; return Array.isArray(l) ? l : []; }, seen = id => { const o = store.get(), l = looked(); if (!START.includes(id) && !l.includes(id)) store.set({ ...o, looked: [...l, id] }); }, news = () => { const l = looked(); return J.save.gear.owned.filter(id => GEAR.some(g => g.id === id) && !START.includes(id) && !l.includes(id)); };
const cleared = s => CHAPTERS.filter(c => c.key && wins(s, c.key) > 0).map(c => c.n), nowOf = s => { const d = cleared(s); for (let n = 1; n <= OPEN; n++) if (!d.includes(n)) return n; return OPEN; };
const flagChar = s => s.story.seen.includes('naming') || s.player.src !== 'default' ? [...(s.player.flag || '')][0] || '帥' : '帥';
const stay = () => { clearTimeout(J.leftT); J.left = false; J.ui.going(false); };      // 沒走成，或從關卡按上一頁回來
const go = {
  home() { sfx.play('uiBack'); location.href = '../index.html'; },
  map() { if (J.mode === 'map') return; sfx.play('uiBack'); J.ui.sweep(() => show('map')); }, tent() { if (J.mode === 'tent') return; sfx.play('uiOk'); J.ui.sweep(() => show('tent')); },
  close() { sfx.play('uiBack'); select(0); }, ch(n) { sfx.play('uiTap'); select(+n); }, gloss(a, el) { sfx.play('uiTap'); zh.openGloss(el.dataset.zh, { el }); }, name(id, el) { sfx.play('uiTap'); zh.openGloss(el.dataset.zh, { el }); },
  go(n) { const c = CHAPTERS[n - 1]; if (!c?.go || c.n > OPEN || J.left) return; J.left = true; sfx.play('drum'); const q = new URLSearchParams({ art: Q.get('art') || 'comic', from: 'journey' }); if (zh.nozh()) q.set('nozh', '1'); J.href = `../${c.go}/index.html?${q}`; J.ui.sweep(() => { if (J.stay) { J.left = false; return; } location.href = J.href; J.ui.going(true); clearTimeout(J.leftT); J.leftT = setTimeout(stay, 25000); }); },      // J.left：正在離開，別的鈕、鍵盤、點地圖都不理，按鈕寫「還在前往」。25 秒還在這一頁（網路斷了）就放開，讓他再按一次；太早放開的話，再按一次會把還在等的那次取消、從頭等起
  ask(n) { sfx.play('uiCard'); openAsk(+n); }, unask() { sfx.play('uiBack'); closeAsk(); },
  slot(id) { sfx.play('uiTap'); J.slot = J.slot === id ? null : id; for (const g of J.save.gear.owned) if (SLOT_OF(g) === J.slot) seen(g); J.ui.slots(J.save, J.slot, news()); }, wear(id, el) { wear(id, el); }, roar() { roar(); },
  gnext() { if (!J.gift) return; sfx.play('uiOk'); nextGift(); }, gskip() { sfx.play('uiBack'); J.gifts.length = 0; nextGift(); },
  gwear(id) { if (J.gift !== id) return; const s = SLOT_OF(id); J.save = SAVE.equip(s, id); seen(id); J.wore = id; sfx.play('equip'); J.tent.wear(s, id); nextGift(); },
};
// 真的假的？ 這一章的兩張。沒猜對的先問；都猜對了就直接翻開給他看
const factsOf = n => n <= OPEN ? (J.facts || []).filter(f => f.n === n) : [], tell = n => factsOf(n).map(f => FACTS.mark(f.id));
function openAsk(n) {
  const L = factsOf(n); if (!L.length) return; J.askN = n; const put = f => J.fact.show(f, FACTS.mark(f.id) === 1);
  J.fact ||= new FACTS.FactCard(J.ui.ask.querySelector('.box'), { play: k => sfx.play(k), more: () => factsOf(J.askN).length > 1, next: f => { const M = factsOf(J.askN); put(M[(M.indexOf(f) + 1) % M.length]); }, done: () => J.ui.pips(tell(J.askN)) });
  put(L.find(f => FACTS.mark(f.id) === null) || L.find(f => FACTS.mark(f.id) === 0) || L[0]); J.ui.ask.classList.add('on');
}
function closeAsk() { zh.closeGloss(); J.ui.ask.classList.remove('on'); award(); J.save = SAVE.load(); J.ui.head(J.save, J.mode, news().length); gift(); }
// 新裝備：達成了就寫進存檔（need.js），排隊一件一件秀。秀到一半關掉網頁也不會不見，東西已經在存檔裡
function award() { J.gifts.push(...settle()); }
function gift() {
  if (J.show || J.gift || J.ui.ask.classList.contains('on')) return; const id = J.gifts.shift(); if (id) { J.gift = id; J.giftI = (J.giftI || 0) + 1; J.ui.gift(id, J.giftI, J.giftI + J.gifts.length, need(id, J.save)); sfx.play('newMove'); return; }
  if (!J.giftI) return; J.giftI = 0; zh.closeGloss(); J.ui.gift(null); J.ui.head(J.save, J.mode, news().length); const w = J.wore; J.wore = null; if (!w) return; const go = () => { if (J.mode !== 'tent') show('tent'); else J.ui.slots(J.save, J.slot, news()); pose(w); }; if (J.mode === 'tent') go(); else J.ui.sweep(go);
}
const nextGift = () => { J.gift = null; gift(); };
// 換上以後的動作。黑虎四件剛好穿齊的那一次：大吼
function pose(id) { if (TIGER.includes(id) && tigers(J.save.gear.equipped) === TIGER.length) roar(); else J.tent.act(GEAR.find(q => q.id === id).act); }
function roar() { J.slot = null; J.ui.slots(J.save, null, news()); J.tent.roar({ sfx, shout: (z, e) => J.ui.shout(z, e), say: (z, e) => { const { w, h } = engine.size; J.hero.boneWorld('head', _v); _v.y += .36; _v.project(engine.camera); J.ui.say(z, e, (_v.x + 1) / 2 * w, (1 - _v.y) / 2 * h); } }); }
async function wear(id, el) {
  const slot = SLOT_OF(id), s = SAVE.load(), i = J.items[id]; if (!s.gear.owned.includes(id)) { sfx.play('uiWrong'); const g = GEAR.find(q => q.id === id), N = need(id, s); if (N) J.ui.tip(el, N.zh, zh.nozh() && N.enNo || N.en); else J.ui.tip(el, `第 ${g.at} 章拿得到`, `Win it in chapter ${g.at}`); return; }
  const off = s.gear.equipped[slot] === id; if (off && NAKED[slot] === id) { sfx.play('uiTap'); J.tent.act(GEAR.find(q => q.id === id).act); return; }
  const next = off ? NAKED[slot] || null : id; J.save = SAVE.equip(slot, next); J.ui.slots(J.save, J.slot, news()); const n = J.wearNo = (J.wearNo || 0) + 1; const ok = await J.tent.wear(slot, next); if (!ok) return; sfx.play('equip'); if (n === J.wearNo && J.mode === 'tent' && next) pose(next);
}
function select(n) { const c = CHAPTERS[n - 1] || null; J.sel = c ? n : 0; J.v = null; if (c) Object.assign(J.to, J.map.pos(n)); J.ui.chapter(c, J.save, J.now, J.map.lit.has(n), tell(n)); J.ui.marks(J.save, J.now, J.sel); J.ui.foot.hidden = !!c && (innerWidth < innerHeight || innerWidth < 800); }      // 窄的畫面卡片開著會壓到那行小字，先收起來
function show(mode) {
  J.mode = mode; const t = mode === 'tent', h = J.hero; zh.closeGloss(); J.map.root.visible = !t; J.tent.root.visible = t; J.ui.head(J.save, mode, news().length); J.ui.chapter(!t && J.sel ? CHAPTERS[J.sel - 1] : null, J.save, J.now, J.map.lit.has(J.sel), tell(J.sel)); J.cut = true; h.aimAt(null); h.stopUpper(0); J.tent._clear(); J.tent.actNo = (J.tent.actNo || 0) + 1; J.rest.stand(0);
  if (t) { h.scale = 1; h.warp(0, 0, 0, .25); J.tent.yaw = J.tent.want = .25; J.ui.slots(J.save, J.slot, news()); } else stand(J.now); J.ui.room.classList.toggle('on', t);
}
function stand(n) { const p = J.map.stand(n); J.hero.scale = K * 1.12; J.hero.warp(p.x * K, 0, p.z * K, J.map.yaw); }
/** 重新讀存檔（從關卡按上一頁回來也會走這裡）。剛過一關的話先演插旗。穿裝在背景補（J.dressed），裝備檔慢也不擋地圖 */
const litOf = (done, now) => { const l = new Set(done); for (let i = 1; i <= now; i++) l.add(i); return l; };
async function refresh(first) {
  clearShow(); award(); const s = J.save = SAVE.load(), done = cleared(s), now = nowOf(s), old = store.get(), had = Array.isArray(old.done) ? old.done : [], fresh = J.mode === 'map' ? done.filter(n => !had.includes(n)).at(-1) : 0, before = done.filter(n => n !== fresh); zh.setPlayer(s.player);
  const all = litOf(done, now), lit = fresh ? litOf(before, Math.min(fresh, ...[1, 2, 3].filter(n => !before.includes(n)))) : all; if (fresh) lit.add(fresh); J.now = now; J.map.light(lit); J.map.setFlags(done, flagChar(s), fresh); J.map.dress(J.tent.flag); store.set({ ...old, n: now, done }); J.dressed = J.tent.dress(s.gear.equipped); J.ui.head(s, J.mode, news().length); if (J.mode === 'tent') { J.ui.slots(s, J.slot, news()); gift(); return; }
  J.rest.stand(0); if (!fresh) { stand(now); select(now); if (first) J.cut = true; gift(); return; }
  const next = lit.has(now) ? 0 : now; if (next) J.map.readyColor(next); stand(fresh); select(0); Object.assign(J.to, J.map.pos(fresh)); J.cut = true; J.ui.marks(s, now, 0); J.show = { t: 0, n: fresh, next, all }; J.ui.el.classList.add('show');
}
J.refresh = refresh;       // 測試用
// 過關回到地圖：0.2 秒插旗 → 1 秒往下一章跑、下一章塗上顏色 → 2.6 秒打開下一章的卡片。點一下就跳過
function playShow(dt) {
  const S = J.show, h = J.hero, was = S.t, at = x => was < x && S.t >= x; S.t += dt; if (at(.2)) { sfx.play('glyph'); J.ui.shout('過關！', 'Cleared!'); } J.map.raise(Math.max(0, Math.min(1, (S.t - .2) / .45)));
  if (S.next) {
    if (at(1)) sfx.play('swingHeavy'); if (S.t > 1) J.map.color(S.next, Math.min(1, (S.t - 1) / 1.2)); if (at(1.35)) J.ui.shout(`第 ${S.next} 章`, `Chapter ${S.next}`);
    if (S.t > .95 && S.t < 2.3) { const k = q => S.n + (S.next - S.n) * Math.max(0, Math.min(1, (q - .95) / 1.3)), a = J.map.road(k(was)), b = J.map.road(k(S.t)), dx = (b.x - a.x) * K, dz = (b.z - a.z) * K; h.pos.x = b.x * K; h.pos.z = b.z * K; if (Math.hypot(dx, dz) > 1e-5) { h.face(dx, dz, 16); h.locomote(dx / dt, dz / dt, { dirs: false }); } Object.assign(J.to, b); }
    if (at(2.3)) J.rest.stand(.15);
  }
  if (S.t >= (S.next ? 2.6 : 1.5)) endShow();
}
// 演出收乾淨：旗子立好、大字和「牌子先藏起來」的記號拿掉。演完、點了跳過、演到一半離開又按上一頁回來（refresh）都走這裡
function clearShow() { J.show = null; J.map.raise(1); J.ui.pop.classList.remove('go'); J.ui.el.classList.remove('show'); }
function endShow() {
  const S = J.show; if (!S) return; clearShow(); if (S.next) J.map.color(S.next, 1); stand(J.now); J.rest.stand(.1); select(!S.next && cleared(J.save).length >= OPEN && CHAPTERS[OPEN] ? OPEN + 1 : J.now);      // 三章都過了：給他看下一章的封面
  gift();
}
// 可有可無的東西最多等 3 秒，等不到就先開地圖；晚到了再補上去（late）
const within = (p, late) => new Promise(ok => { let out = false; setTimeout(() => { out = true; ok(); }, 3000); p.then(() => { ok(); if (out && J.ui) late(); }, e => { console.warn('[journey] 少了一份資料', e?.message); ok(); }); });
const lateGear = () => { J.ui.gear(J.items); if (J.mode === 'tent') J.ui.slots(J.save, J.slot, news()); if (J.gift) J.ui.gift(J.gift, J.giftI, J.giftI + J.gifts.length, need(J.gift, J.save)); }, lateFacts = () => { if (J.mode === 'map' && J.sel && !J.show) J.ui.chapter(CHAPTERS[J.sel - 1], J.save, J.now, J.map.lit.has(J.sel), tell(J.sel)); };
// window.__jcss：樣式（index.html 加的）。沒到之前量到的牌子大小是錯的，所以要等；載不到就整個停下來，給「再試一次」
engine.define('main', {
  async load() {
    const [W] = await Promise.all([loadWorld([...new Set([...PIECES, 'baoxiang', 'muxiang', 'dun', 'taoguan'])], { art: engine.art }).catch(e => { console.warn('[journey] 場景零件載不下來，改用平面地圖', e.message); return bareWorld(engine); }), chars.init().then(() => chars.define('hero', { url: 'hero.glb' })),
      within(fetch('../core/gear.json').then(r => r.json()).then(g => { J.items = Object.fromEntries(g.items.filter(i => GEAR.some(q => q.id === i.id)).map(i => [i.id, i])); zh.addWords(Object.values(J.items)); }), lateGear), within(FACTS.load().then(l => { J.facts = l; }), lateFacts), window.__jcss]); J.W = W;
  },
  async enter() {
    J.hero = chars.spawn('hero', {}); J.hero.autoMove = false; J.rest = new Rest(J.hero); J.map = new (J.W.bare || Q.get('map') === 'pic' ? PictureMap : JourneyMap)(engine, J.W); J.map.root.scale.setScalar(K); J.tent = new Tent(engine, J.W, J.hero); J.ui = new UI(engine, (k, a, el) => J.left ? 0 : go[k]?.(a ?? el, el)); J.ui.gear(J.items);
    engine.on('resize', () => { const t = engine.size.portrait; if (t !== J.map.tall) { endShow(); J.map.turn(t); if (J.mode === 'map') { stand(J.now); select(J.sel); } } J.cut = true; }); await refresh(true); if (Q.get('view') === 'tent') show('tent');
  },
  tick(dt) {
    const h = J.hero, R = J.rest; R.id = J.tent.worn.main || '_'; R.bow = J.tent.worn.offhand === 'off_firebow'; if (J.show) playShow(dt); else if (J.mode === 'map') { const f = J.map.yaw, d = Math.atan2(Math.sin(f - h.yaw), Math.cos(f - h.yaw)); h.yaw += clamp(d, -dt * 6, dt * 6); } R.tick(dt);
    J.tent.tick(dt);
  },
  frame(dt) { if (J.bake) return; camera(dt); pins(); },       // bake：test/bake.mjs 拍頭像和裝備圖的時候用
});
const _v = new THREE.Vector3();
function camera(dt) {
  const cam = engine.camera, { w, h, portrait: P } = engine.size, cut = J.cut; J.cut = false; let ox = 0, oy = 0; const to = (a, b, k) => cut ? b : damp(a, b, k, dt);
  if (J.mode === 'map') {
    if (J.ui.card.classList.contains('on')) { const r = J.ui.card.getBoundingClientRect(); if (P) oy = (h - r.top) / 2 - 20 + Math.max(0, 760 - h) * .5; else { ox = (w - r.left) / 2; if (J.ui.tab.offsetWidth && J.ui.tab.classList.contains('on')) oy = 20; } }
    const V = J.V = J.map.view(w / h), k = V.wide / w; if (!V.side) { V.x0 -= ox * k; V.x1 += ox * k; V.z0 -= oy * k / Math.sin(V.pitch); V.z1 += oy * k / Math.sin(V.pitch); } const v = J.v, T = J.to, A = J.at; if (!J.held && v) { T.x += v.x; T.z += v.z; v.x *= .93; v.z *= .93; if (Math.hypot(v.x, v.z) < .002) J.v = null; } J.map.keep(T, V); if (J.held) Object.assign(A, T); else { A.x = to(A.x, T.x, 6); A.z = to(A.z, T.z, 6); }
    const c = Math.cos(V.pitch) * V.d, y = Math.sin(V.pitch) * V.d; if (V.side) { cam.position.set((A.x + 1.2 - c) * K, y * K, A.z * K); cam.lookAt((A.x + 1.2) * K, 0, A.z * K); } else { cam.position.set(A.x * K, y * K, (A.z + c) * K); cam.lookAt(A.x * K, 0, A.z * K); } set(cam, V.fov); engine.focus.set(A.x * K, 0, A.z * K);
  } else {
    const tray = J.ui.room.querySelector('.j-tray.on'), half = 1.12, need = P ? 2.35 : 2.75, d = P ? 6.2 : 5.6, fov = 2 * Math.atan(need / 2 / d) * 180 / Math.PI; cam.position.set(0, 1.25 + (J.tent.quake || 0) * Math.sin((J.shakeT = (J.shakeT || 0) + dt) * 70) * .05, d); cam.lookAt(0, half - (P ? .02 : -.08), 0); set(cam, P ? Math.max(fov, 2 * Math.atan(1.5 / 2 / d / (w / h)) * 180 / Math.PI) : fov); engine.focus.set(0, 0, 0);
    if (tray) { const r = tray.getBoundingClientRect(); if (P) oy = (h - r.top) / 2 - 24; else ox = tray.classList.contains('l') ? -(r.width + 8) / 2 : (r.width + 8) / 2; }
  }
  J.sx = to(J.sx, ox, 9); J.sy = to(J.sy, oy, 9); cam.setViewOffset(w, h, J.sx, J.sy, w, h); cam.updateMatrixWorld();
}
const set = (cam, fov) => { if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); } };
// 牌子跟著地圖走。被章節卡片或「真的假的？」小鈕蓋到的先收起來，不要露半截；選到的那一塊只碰到一點邊就留著
function pins() {
  if (J.mode !== 'map') return; const { w, h } = engine.size, on = q => q.classList.contains('on') && q.offsetWidth ? [q.getBoundingClientRect()] : [], R = [...on(J.ui.card), ...on(J.ui.tab)]; for (const c of CHAPTERS) { const b = J.ui.pin[c.n]; J.map.pin(c.n, _v).multiplyScalar(K).project(engine.camera); const x = (_v.x + 1) / 2 * w, y = (1 - _v.y) / 2 * h, on = x > -90 && x < w + 90 && y > -60 && y < h + 60; if (b._on !== on) { b._on = on; b.style.visibility = on ? '' : 'hidden'; } if (on) b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,0)`; if (on) { const bw = b._w ||= b.offsetWidth, bh = b._h ||= b.offsetHeight, l = x - bw / 2, e = c.n === J.sel ? -8 : 10, out = R.some(r => l + bw > r.left - e && l < r.right + e && y + bh > r.top - e && y < r.bottom + e); if (b._out !== out) { b._out = out; b.classList.toggle('out', out); } } }
}
// 手勢：地圖拖著走、點哪一章就看哪一章；帳篷裡拖著轉
{
  const el = engine.canvas; let id = null, x0 = 0, y0 = 0, lx = 0, ly = 0, far = 0; el.style.touchAction = 'none'; const ray = new THREE.Raycaster(), pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p2 = new THREE.Vector2(), hit = new THREE.Vector3();
  const at = (x, y) => { const { w, h } = engine.size; ray.setFromCamera(p2.set(x / w * 2 - 1, 1 - y / h * 2), engine.camera); return ray.ray.intersectPlane(pl, hit); };
  el.addEventListener('pointerdown', e => { if (id !== null) return; zh.closeGloss(); id = e.pointerId; try { el.setPointerCapture(id); } catch {} x0 = lx = e.clientX; y0 = ly = e.clientY; far = 0; J.v = 0; J.tent && (J.tent.held = true, J.tent.v = 0); });
  el.addEventListener('pointermove', e => { if (e.pointerId !== id || !J.ok) return; const dx = e.clientX - lx, dy = e.clientY - ly; far = Math.max(far, Math.hypot(e.clientX - x0, e.clientY - y0)); if (far < 6) return; lx = e.clientX; ly = e.clientY; if (J.mode === 'tent') { J.tent.drag(dx); return; } if (J.show) return; J.held = true; const V = J.V, k = V.wide / engine.size.w; J.v = V.side ? { x: dy * k, z: 0 } : { x: -dx * k, z: -dy * k / Math.sin(V.pitch) }; J.to.x += J.v.x; J.to.z += J.v.z; J.map.keep(J.to, V); });
  const end = e => { if (e.pointerId !== id) return; id = null; J.held = false; if (J.tent) J.tent.held = false; if (!J.ok || far >= 6 || e.type !== 'pointerup' || J.mode !== 'map' || J.show || J.left || skipped) return; const p = at(e.clientX, e.clientY); if (!p) return; let best = null, bd = 4; for (const c of CHAPTERS) { const q = J.map.pos(c.n), d = Math.hypot(p.x / K - q.x, p.z / K - q.z); if (d < bd) { bd = d; best = c; } } if (best) go.ch(best.n); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('wheel', e => { if (J.mode === 'map') { J.to.x += (e.deltaY + e.deltaX) * .01; J.map.keep(J.to, J.V); e.preventDefault(); } }, { passive: false });
  addEventListener('keydown', e => { if (!J.ok || J.left || e.repeat) return; if (J.gift) { if (e.code === 'Escape') go.gskip(); else if (/^(Enter|Space|ArrowRight)$/.test(e.code) && !e.target.closest?.('button')) go.gnext(); return; } if (J.ui.ask.classList.contains('on')) { if (e.code === 'Escape') go.unask(); return; } const n = J.sel || J.now; if (J.mode === 'map') { if (e.code === 'ArrowRight' || e.code === 'KeyD') go.ch(Math.min(8, n + 1)); else if (e.code === 'ArrowLeft' || e.code === 'KeyA') go.ch(Math.max(1, n - 1)); else if (e.code === 'KeyG') go.tent(); } else if (e.code === 'KeyM' || e.code === 'Escape') go.map(); });
}
// 插旗那一段：點哪裡、按什麼鍵都可以跳過
addEventListener('pointerdown', e => { if (!J.show) return; skipped = true; setTimeout(() => { skipped = false; }, 350); endShow(); e.stopPropagation(); e.preventDefault(); }, true); addEventListener('click', e => { if (skipped) { e.stopPropagation(); e.preventDefault(); } }, true); addEventListener('keydown', e => { if (J.show) { endShow(); e.stopImmediatePropagation(); } }, true);
addEventListener('pageshow', e => { if (e.persisted && J.ok) { stay(); refresh(); } });
await engine.go('main'); J.ok = true;      // 地圖、選章、控制列都好了，載入層也撤了，才算可以玩（index.html 看這個收掉提示）。中間哪一步壞掉都會走到 index.html 的「再試一次」
