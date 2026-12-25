// 筆戰三國 v3 輸入：浮動搖桿（單／雙）、中文按鈕、滑動、長按、連打、輸入緩衝；觸控／鍵鼠／手把同一套介面。
// 遊戲只問三件事：input.move（方向）、input.take('light')（剛剛有沒有按）、input.held('guard')（有沒有按著）。
import { STEP, Shared, clamp } from './engine.js';

const CSS = `.in-l{position:absolute;inset:0;z-index:20;touch-action:none;font-family:"Noto Serif TC","Songti TC","PMingLiU",serif}
.in-l.off{visibility:hidden;pointer-events:none}.in-st{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:2px solid #ffffff55;background:radial-gradient(#0000 45%,#00000030);opacity:.42;transition:opacity .15s;pointer-events:none}.in-st.on{opacity:1}.in-st.fire{border-color:#ffb35a;box-shadow:0 0 14px #ffb35a88}
.in-st.r::after{content:"";position:absolute;inset:calc(50% - 21px);border-radius:50%;border:1.5px dashed #ffffff66}
.in-st i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:#ffffffb8;box-shadow:0 2px 8px #0006}
.in-b{position:absolute;border-radius:50%;pointer-events:none;color:#fff;background:#14161b8c;border:2px solid #ffffff70;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;transform:translate(-50%,-50%) scale(1);transition:transform .07s,opacity .2s;text-shadow:0 1px 3px #000;will-change:transform}
.in-b.dn{transform:translate(-50%,-50%) scale(.9);background:var(--c,#e0703a)}.in-b.glow{border-color:var(--c,#ffc861);box-shadow:0 0 0 3px #ffc86166,0 0 22px var(--c,#ffc861)}.in-b.dis{opacity:.38}.in-b.hid{display:none}
.in-b .fl{position:absolute;inset:0;border-radius:50%;background:#fff;opacity:0}.in-b.fla .fl{animation:infl .09s linear}@keyframes infl{0%{opacity:.85}100%{opacity:0}}
.in-b .t{font-weight:900;white-space:nowrap;position:relative}.in-b .s{font:600 11px/1.1 system-ui,sans-serif;opacity:.88;margin-top:3px;white-space:nowrap;position:relative;order:2}.in-b .ic{display:block;line-height:0;position:relative;order:1;margin-top:2px}.in-b .ic svg,.in-b .ic img{width:1em;height:1em}.in-b .ic:empty,.in-b .s:empty{display:none}
.in-b.ico .ic{order:0;margin:0}.in-b.ico .t{position:absolute;right:-4px;bottom:-4px;padding:3px;border-radius:6px;background:#14161be0}.in-b .n{position:absolute;right:-4px;top:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;font:700 12px/20px system-ui;text-align:center;background:#f2ead8;color:#222;text-shadow:none}.in-b .n:empty,.in-b .pv:empty{display:none}
.in-b .pv{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);display:flex;gap:1px;font-size:16px;font-weight:700;white-space:nowrap;padding:3px 6px;border-radius:7px;background:#14161b80}.in-b .pv i{font-style:normal;opacity:.45;transition:opacity .08s,color .08s,transform .12s}.in-b .pv i.on{opacity:1;color:var(--p,#ffd36b);transform:scale(1.12)}.in-b .pv.blink i{animation:inbk .5s infinite alternate}@keyframes inbk{to{opacity:1}}
.in-b .k{position:absolute;left:-4px;top:-4px;font:700 11px/1 system-ui;padding:3px 5px;border-radius:5px;background:#f2ead8;color:#222;text-shadow:none;display:none}.in-l.kb .in-b .k:not(:empty){display:block}.in-l.kb .in-st{display:none}
.in-b .cd{position:absolute;inset:-2px;border-radius:50%;background:conic-gradient(#000b calc(var(--cd,0)*360deg),#0000 0)}
.in-l.lk{box-shadow:inset 0 0 0 4px #7fc4e8aa}.in-l.lk .in-b{border-color:#7fc4e8;border-style:dashed}.in-l.lk .in-b.lkb{background:#2d6f96;border-style:solid}.in-b.lkb .t{transform:translateY(-1px)}
.in-b .am{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px;border-radius:50%;background:#fffc;display:none}.in-b.aiming .am{display:block}`;

const R = 60, DEAD = .12, TAP = 10, D2R = Math.PI / 180;
const KEYNAME = c => c ? c.replace(/^Key|^Digit/, '').replace('Space', '空白').replace(/^(Shift|Control|Alt)(Left|Right)/, '$1').replace('Escape', 'Esc') : '';

export class Input extends Shared {
  // buttons：[{ id, text:'斬', sub:'Slash', icon, badge, preview, lit, look:'text'|'icon', size:76, x, y（中心離安全區右、下緣）或 left／top（離左、上緣）,
  //            key:'KeyJ'|[..], mouse:0, pad:2, aim:false, hold:.15, color, virtual:false }]   不寫位置＝自動排成拇指弧形
  // rightStick：{ id:'shoot', aim:.12, fire:.35, tap:.18 }   右半邊浮動搖桿：內圈只瞄準、外圈＝按住 id；短點一下送出 id 的 'tap'
  // mouse：'drag'（拖曳轉鏡頭）| 'lock'（點一下鎖住滑鼠）| 'aim'（滑鼠當準星，俯角射擊用）
  // 查字鈕：{ id:'zi', text:'字', lookup:true, size:56 }，鍵盤 H。按了進入查字，點哪個字就發 'lookup' 事件（鈕面的字也行，不會出招）
  // 鍵盤固定：Esc 暫停、H 查字；閃避請用 key:'Space'
  // bufferClock：給主角的 Clock；他停格時緩衝計時也跟著停
  constructor(engine, { buttons = [], stick = true, rightStick = null, mouse = rightStick ? 'aim' : 'drag', swipe = !rightStick, holdTime = .15, buffer = .2, lookSpeed = 1, bufferClock = null } = {}) {
    super(); Object.assign(this, { engine, mouseMode: mouse, swipeOn: swipe, holdTime, buffer, lookSpeed, stickOn: stick, rs: rightStick && { aim: .12, fire: .35, tap: .18, ...rightStick }, bufferClock });
    this.move = { x: 0, y: 0, len: 0 };                                        // x 右、y 上（往前推），長度 0~1
    this.aimStick = { x: 0, y: 0, len: 0, active: false, firing: false };       // 右搖桿／手把右類比；x 右、y 上，單位方向在 x,y，推多遠在 len
    this.look = { x: 0, y: 0 }; this.zoom = 0; this.pointer = { x: 0, y: 0, active: false }; this.device = 'touch'; this.enabled = true; this.looking = false; this._lkCd = 0; this._et = 0;
    this.tune = { parry: 200, parryMash: 90, block: 60, mashGap: 450, lookScale: .25, lookSec: 3, lookCool: 5, textHold: 350, textMove: 10 };      // 可調參數（毫秒／秒）
    this.queue = []; this.history = []; this.btn = new Map(); this.ptr = new Map(); this.keys = new Set(); this._pad = new Set(); this._inj = { x: 0, y: 0, on: false }; this._injA = null; this.t = 0; this.bt = 0; this._gx = this._gy = this._rx = this._ry = 0; this._ox = this._oy = 0; this.safe = { l: 12, r: 12, t: 12, b: 12 };
    if (!document.getElementById('in-css')) { const s = document.createElement('style'); s.id = 'in-css'; s.textContent = CSS; document.head.append(s); }
    const L = this.layer = document.createElement('div'); L.className = 'in-l'; engine.root.append(L); const mk = c => { const el = document.createElement('div'); el.className = 'in-st ' + c; el.innerHTML = '<i></i>'; L.append(el); return { el, knob: el.firstChild, id: null, x: 0, y: 0, dx: 0, dy: 0, raw: 0, home: { x: 0, y: 0 } }; };
    this.st = stick ? mk('l') : null; this.sr = this.rs ? mk('r') : null;
    this._probe = document.createElement('div'); this._probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; L.append(this._probe);
    if (this.rs && !buttons.some(b => b.id === this.rs.id)) buttons = [...buttons, { id: this.rs.id, virtual: true, mouse: 0, pad: 7 }];
    for (const b of buttons) this.addButton(b, false); this._bind(); this.layout();
    this._offs = [engine.onTick(() => this._tick(), -900, { keep: true }), engine.onFrame(() => this._gamepad(), -900, { keep: true }), engine.on('resize', () => this.layout()), engine.on('hide', () => this.releaseAll()), engine.on('pause', () => this.releaseAll()), engine.on('exit', () => { this.endLookup(); this.clear(); })]; this._hookTest();
  }
  // ── 按鈕 ──
  addButton(o, relayout = true) {
    const el = document.createElement('div'), self = this; el.className = 'in-b' + (o.look === 'icon' ? ' ico' : ''); el.dataset.id = o.id; el.innerHTML = '<span class="cd"></span><span class="fl"></span><span class="t"></span><span class="ic"></span><span class="s"></span><span class="n"></span><span class="k"></span><span class="pv"></span><span class="am"></span>'; if (!o.virtual) this.layer.append(el); const $ = c => el.querySelector('.' + c);
    const b = { id: o.id, o: { size: 72, ...o }, el, down: false, by: new Set(), t0: 0, aimX: 0, aimY: 0, aimLen: 0, aiming: false, cx: -999, cy: -999, r: 36, longSent: false,
      // 隨時換字、圖、顏色、冷卻、角標、上方小字：
      // input.button('light').set({ text:'劈', sub:'Chop', icon:'🪓', badge:3, cd:.4, glow:true, preview:'勢如破竹', lit:2, previewColor:'#fd6', blink:false })
      set(p) {
        Object.assign(b.o, p); const s = b.r * 2, ico = b.o.look === 'icon';
        if ('text' in p || '_fit' in p) { const v = b.o.text || '', n = [...v].length, t = $('t'); if (t.textContent !== v) t.textContent = v; t.style.fontSize = s * (ico ? (n <= 1 ? .34 : .26) : n <= 1 ? .45 : n === 2 ? .34 : n === 3 ? .26 : .21) + 'px'; }
        if ('sub' in p) $('s').textContent = b.o.sub || ''; if ('badge' in p) $('n').textContent = b.o.badge ?? '';
        if ('preview' in p) { const v = b.o.preview || ''; if (b._pv !== v) { b._pv = v; $('pv').replaceChildren(...[...v].map(c => { const i = document.createElement('i'); i.textContent = c; return i; })); } }
        if ('preview' in p || 'lit' in p) [...$('pv').children].forEach((c, i) => c.classList.toggle('on', i < (b.o.lit || 0))); if ('previewColor' in p) $('pv').style.setProperty('--p', p.previewColor || '#ffd36b'); if ('blink' in p) $('pv').classList.toggle('blink', !!p.blink);
        if ('icon' in p) { const c = $('ic'), v = b.o.icon || ''; if (/^\s*<svg/i.test(v)) c.innerHTML = v; else if (/\.(png|webp|svg|jpg)$/i.test(v)) { const i = new Image(); i.src = v; c.replaceChildren(i); } else { c.textContent = v; c.style.lineHeight = 1; } }
        if ('icon' in p || '_fit' in p) $('ic').style.fontSize = s * (ico ? .56 : b.o.text ? .22 : .5) + 'px';
        if ('color' in p) el.style.setProperty('--c', p.color); if ('cd' in p) el.style.setProperty('--cd', clamp(p.cd || 0)); if ('glow' in p) el.classList.toggle('glow', !!p.glow);
        if ('disabled' in p) { el.classList.toggle('dis', !!p.disabled); if (p.disabled) self._up(b, 'all', true); } if ('hidden' in p) { el.classList.toggle('hid', !!p.hidden); if (p.hidden) self._up(b, 'all', true); }
        if (self._ready && ('size' in p || 'x' in p || 'y' in p || 'hidden' in p || 'left' in p || 'top' in p)) self.layout(); return b;
      } };
    if (o.lookup) { el.classList.add('lkb'); b.o.key ??= 'KeyH'; b.o.pad ??= 8; o.key ??= 'KeyH'; } $('k').textContent = o.keyLabel ?? (KEYNAME([].concat(o.key || [])[0]) || (o.mouse === 0 ? '左鍵' : o.mouse === 2 ? '右鍵' : '')); this.btn.set(o.id, b);
    b.set({ text: o.text, sub: o.sub, icon: o.icon, badge: o.badge, preview: o.preview, lit: o.lit, color: o.color || '#e0703a', cd: o.cd || 0, glow: o.glow }); if (o.previewColor) b.set({ previewColor: o.previewColor }); if (o.disabled) b.set({ disabled: true }); if (o.hidden) b.set({ hidden: true }); if (relayout) this.layout(); return b;
  }
  button(id) { return this.btn.get(id); }
  removeButton(id) { const b = this.btn.get(id); if (b) { this._up(b, 'all', true); b.el.remove(); this.btn.delete(id); this.layout(); } }
  show(on = true) { this.layer.classList.toggle('off', !on); if (!on) this.releaseAll(); this.enabled = on; }
  // 安全區＝瀏海內縮再讓 12px。自動排版：第一顆在右下角最大，其餘繞著它排兩圈
  layout() {
    this._ready = true; const { w, h, portrait } = this.engine.size, cs = getComputedStyle(this._probe), px = k => parseFloat(cs[k]) || 0, S = this.safe; S.l = px('paddingLeft') + 12; S.r = px('paddingRight') + 12; S.t = px('paddingTop') + 12; S.b = Math.max(px('paddingBottom'), 6) + 12;
    const k = portrait ? .9 : clamp(Math.min(w, h) / 390, .85, 1.25), list = [...this.btn.values()].filter(b => !b.o.hidden && !b.o.virtual), auto = list.filter(b => b.o.x === undefined && b.o.left === undefined && b.o.top === undefined); let i = 0; const main = auto[0], R0 = main ? Math.max(56, main.o.size * k) / 2 : 0, mx = R0 + 6, my = R0 + 6, ring1 = [180, 135, 90], ring2 = [186, 158, 130, 102];
    for (const b of list) {
      const s = Math.max(56, b.o.size * k), o = b.o; let x, y; if (!auto.includes(b)) { x = o.left !== undefined ? w - S.r - S.l - o.left * k : (o.x ?? 0) * k; y = o.top !== undefined ? h - S.b - S.t - o.top * k : (o.y ?? 0) * k; }
      else if (b === main) { x = mx; y = my; i = 1; } else { const n = i++ - 1, r1 = n < 3, a = (r1 ? ring1[n] : ring2[(n - 3) % 4]) * D2R, d = R0 + s / 2 + 12 + (r1 ? 0 : s + 12); x = mx - Math.cos(a) * d; y = my + Math.sin(a) * d; }
      b.r = s / 2; b.cx = clamp(w - S.r - x, S.l + b.r, w - S.r - b.r); b.cy = clamp(h - S.b - y, S.t + b.r, h - S.b - b.r); }
    // 間隔至少 8：太近的互相推開
    for (let it = 0; it < 24; it++) { let hit = false; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j], dx = b.cx - a.cx, dy = b.cy - a.cy, d = Math.hypot(dx, dy) || .01, need = a.r + b.r + 8.5 - d; if (need <= 0) continue; hit = true; const ka = a.r / (a.r + b.r), nx = dx / d, ny = dy / d; for (const [o, m] of [[a, -need * (1 - ka)], [b, need * ka]]) { o.cx = clamp(o.cx + nx * m, S.l + o.r, w - S.r - o.r); o.cy = clamp(o.cy + ny * m, S.t + o.r, h - S.b - o.r); } } if (!hit) break; }
    for (const b of list) { const s = b.r * 2; Object.assign(b.el.style, { width: s + 'px', height: s + 'px', left: b.cx + 'px', top: b.cy + 'px' }); b.set({ _fit: 1 }); }
    if (this.st) { this.st.home = { x: S.l + 78 * k, y: h - S.b - 78 * k }; if (this.st.id === null) this._stickAt(this.st, this.st.home.x, this.st.home.y); } if (this.sr) { const o = this.rs; this.sr.home = { x: w - S.r - (o.x ?? 98) * k, y: h - S.b - (o.y ?? 88) * k }; if (this.sr.id === null) this._stickAt(this.sr, this.sr.home.x, this.sr.home.y); }
    const rc = this.engine.root.getBoundingClientRect(); this._ox = rc.left; this._oy = rc.top;
  }
  // 檢查觸控規則（至少 56、間隔 8、離安全區邊 12），回傳不合格的清單，測試用
  check() { const L = [...this.btn.values()].filter(b => !b.o.hidden && !b.o.virtual), { w, h } = this.engine.size, S = this.safe, bad = []; L.forEach((a, i) => { if (a.r * 2 < 56) bad.push(a.id + ' 太小'); if (a.cx - a.r < S.l - .6 || a.cx + a.r > w - S.r + .6 || a.cy - a.r < S.t - .6 || a.cy + a.r > h - S.b + .6) bad.push(a.id + ' 太靠邊'); for (const b of L.slice(i + 1)) if (Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - b.r < 7.9) bad.push(a.id + '-' + b.id + ' 太近'); }); return bad; }
  _stickAt(s, x, y) { s.x = x; s.y = y; s.el.style.left = x + 'px'; s.el.style.top = y + 'px'; }
  // ── 事件 ──
  _bind() {
    const L = this.layer, on = (el, t, f) => el.addEventListener(t, e => { this._et = e.timeStamp; f(e); this._et = 0; }, { passive: false }), stop = e => e.cancelable && e.preventDefault(); for (const t of ['touchstart', 'touchmove', 'contextmenu', 'dblclick']) on(L, t, stop); on(document, 'gesturestart', stop);
    on(L, 'pointerdown', e => { if (!this.enabled) return; if (e.pointerType === 'mouse') this._mouseDown(e); else { this._setDevice('touch'); this._touchDown(e.pointerId, e.clientX - this._ox, e.clientY - this._oy, e.timeStamp); } try { L.setPointerCapture(e.pointerId); } catch { } });
    on(L, 'pointermove', e => e.pointerType === 'mouse' ? this._mouseMove(e) : this._touchMove(e.pointerId, e.clientX - this._ox, e.clientY - this._oy, e.timeStamp));
    const up = e => e.pointerType === 'mouse' ? (e.type === 'pointerup' ? this._mouseUp(e) : this._mouseOff()) : this._touchUp(e.pointerId, e.timeStamp, e.type !== 'pointerup', e.clientX - this._ox, e.clientY - this._oy); on(L, 'pointerup', up); on(L, 'pointercancel', up); on(L, 'lostpointercapture', e => { if (e.pointerType !== 'mouse' && this.ptr.has(e.pointerId)) up(e); }); on(L, 'wheel', e => { stop(e); this.zoom += Math.sign(e.deltaY); });
    this._kd = e => { if (!this.enabled || e.target?.matches?.('input,textarea')) return; if (/^(Arrow|Space|Tab)/.test(e.code)) stop(e); if (e.repeat) return; this._et = e.timeStamp; this._setDevice('kb'); if (e.code === 'Escape') { const E = this.engine; E.paused ? E.resume() : E.pause(); } this.keys.add(e.code); for (const b of this.btn.values()) if ([].concat(b.o.key || []).includes(e.code)) this._down(b, 'k' + e.code); this._et = 0; };
    this._ku = e => { this._et = e.timeStamp; this.keys.delete(e.code); for (const b of this.btn.values()) this._up(b, 'k' + e.code); this._et = 0; }; this._bl = () => this.releaseAll(); addEventListener('keydown', this._kd); addEventListener('keyup', this._ku); addEventListener('blur', this._bl);
    // 選單上的字（蓋在按鈕層上面、有 data-zh 的元素）：長按 350 毫秒查字，移動超過 10 像素取消；查到之後不觸發點擊（先送一個 pointercancel，底下的按鈕就當這一下取消了）；每根手指各算各的
    this._td = e => { if (e.target.closest?.('.in-l')) return; const el = e.target.closest?.('[data-zh]'); if (!el) return; const x = e.clientX, y = e.clientY, id = e.pointerId; let done = false, syn = false; const end = ev => { if (syn || (ev && ev.pointerId !== id)) return; clearTimeout(tm); removeEventListener('pointermove', mv, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); if (done) { const k = c => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', k, { capture: true, once: true }); setTimeout(() => removeEventListener('click', k, true), 80); } }, mv = m => { if (!done && m.pointerId === id && Math.hypot(m.clientX - x, m.clientY - y) > this.tune.textMove) end(); }, tm = setTimeout(() => { done = syn = true; try { e.target.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, pointerType: e.pointerType, bubbles: true })); } catch { } syn = false; this._lookAt(el, x, y, id); }, this.looking ? 0 : this.tune.textHold); addEventListener('pointermove', mv, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true); }; document.addEventListener('pointerdown', this._td, true);
  }
  _setDevice(d) { if (this.device === d) return; this.device = d; this.layer.classList.toggle('kb', d !== 'touch'); this.emit('device', d); }
  // 按鈕永遠優先於搖桿；判定比外觀大 10px，重疊時歸圓心近的
  _hit(x, y, all) { let best = null, bd = 1e9; for (const b of this.btn.values()) { if (b.o.hidden || (b.o.disabled && !all) || b.o.virtual) continue; const d = Math.hypot(x - b.cx, y - b.cy); if (d < b.r + 10 && d < bd) { bd = d; best = b; } } return best; }
  // 真的看得到嗎：關掉、透明（連同外層）、被外框切掉、設了 inert 的都不算。HUD 常設 pointer-events:none，所以不看那個
  _seen(el, x, y) { if (!el.isConnected || el.closest('[inert]') || getComputedStyle(el).visibility !== 'visible') return false; let a = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || (a *= +s.opacity) < .2) return false; if (n !== el && s.overflow !== 'visible' && s.display !== 'inline') { const r = n.getBoundingClientRect(); if (x < r.left - 6 || x > r.right + 6 || y < r.top - 6 || y > r.bottom + 6) return false; } if (n === this.engine.root) break; } return true; }
  // 畫面上可以查的字：有 data-zh 的元素（值省略就用元素裡的文字）。回傳座標底下、現在看得到的那一個
  _text(x, y) { let best = null, ba = 1e12; for (const el of this.engine.root.querySelectorAll('[data-zh]')) { const r = el.getBoundingClientRect(); if (x + this._ox < r.left - 6 || x + this._ox > r.right + 6 || y + this._oy < r.top - 6 || y + this._oy > r.bottom + 6 || !r.width) continue; const a = r.width * r.height; if (a < ba && this._seen(el, x + this._ox, y + this._oy)) { ba = a; best = el; } } return best; }
  _lookAt(el, x, y, pid) { this._startLook(false); const text = el.dataset.zh || el.textContent.trim(); window.__t?.log?.('lookup', { text }); this.emit('lookup', { text, el, x, y, pid }); }
  _startLook(mode = true) { if (mode) { this.looking = true; this.layer.classList.add('lk'); this._lkT = this.tune.lookSec; } if (!this._lk && this._lkCd <= 0) { this._lk = this.engine.time.slow(this.tune.lookScale, this.tune.lookSec, { out: .12 }); this._lkCd = this.tune.lookSec + this.tune.lookCool; } this.emit('looking', true); }
  // 解釋卡關掉時呼叫：立刻回到正常速度
  endLookup() { const was = this.looking || this._lk; this.looking = false; this.layer.classList.remove('lk'); if (this._lk) { this._lk.cancel(); this._lk = null; this._lkCd = Math.min(this._lkCd, this.tune.lookCool); } if (was) this.emit('looking', false); }
  _lookTap(x, y) { const b = this._hit(x, y, true); if (b?.o.lookup) return this.endLookup(); if (b) { const text = b.o.preview && y < b.cy - b.r ? b.o.preview : b.o.text; window.__t?.log?.('lookup', { text }); return this.emit('lookup', { text, id: b.id, x, y }); } const el = this._text(x, y); if (el) return this._lookAt(el, x + this._ox, y + this._oy); this.emit('lookup', { text: null, x, y }); }      // text 是 null：點到 3D 畫面，遊戲自己判斷點到誰
  _touchDown(id, x, y, t) {
    if (this.looking) { this.ptr.set(id, { role: 'none' }); return this._lookTap(x, y); }
    const b = this._hit(x, y); if (b) { this.ptr.set(id, { role: 'btn', b, x0: x, y0: y }); b.aimX = b.aimY = b.aimLen = 0; b.aiming = false; return this._down(b, 'p' + id); }
    const el = this._text(x, y); if (el) { const p = { role: 'text', x0: x, y0: y }; p.tm = setTimeout(() => { if (this.ptr.get(id) === p) this._lookAt(el, x + this._ox, y + this._oy, id); }, this.tune.textHold); return this.ptr.set(id, p); }
    const { w, h } = this.engine.size, S = this.safe, grab = (s, role, x0, x1) => { s.id = id; s.t0 = t; s.far = 0; s.el.classList.add('on'); this._stickAt(s, clamp(x, x0, x1), clamp(y, S.t + R * .6, h - S.b - R + 18)); this.ptr.set(id, { role, x0: x, y0: y }); s.gx = x - s.x; s.gy = y - s.y; this._stickMove(s, x, y); };
    if (this.st && this.st.id === null && x < w * .45 && y > h * .2) return grab(this.st, 'stick', S.l + R - 12, w * .45);
    if (this.sr && this.sr.id === null && x > w * .5 && y > h * .2) return grab(this.sr, 'rstick', w * .5, w - S.r - R + 12);
    this.ptr.set(id, { role: 'look', x, y, x0: x, y0: y, t0: t, hx: 0, hy: 0, live: false }); this._pinch = 0;
  }
  // 底盤被推離手指時（按在螢幕邊），以手指落點為準，不會一按就跑
  _stickMove(s, x, y) {
    x -= s.gx; y -= s.gy; let dx = x - s.x, dy = y - s.y, l = Math.hypot(dx, dy); if (l > R * 1.4) { const over = l - R * 1.4, S = this.safe, e = this.engine.size; this._stickAt(s, clamp(s.x + dx / l * over, S.l + R - 12, e.w - S.r - R + 12), clamp(s.y + dy / l * over, S.t + R * .6, e.h - S.b - R + 18)); dx = x - s.x; dy = y - s.y; l = Math.hypot(dx, dy); }   // 拖太遠，底盤會跟上來
    const k = l > R ? R / l : 1; s.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; s.far = Math.max(s.far, l); s.raw = Math.min(1, l / R); s.dx = l ? dx / l : 0; s.dy = l ? dy / l : 0;
    if (s === this.sr) this._rightFire(s.raw > this.rs.fire || (this.aimStick.firing && s.raw > this.rs.fire - .06), 'rs');   // 留 6% 緩衝，手抖不會斷火
  }
  _rightFire(on, by) { const a = this.aimStick; if (on === a.firing) return; a.firing = on; this.sr?.el.classList.toggle('fire', on); const b = this.btn.get(this.rs.id); on ? this._down(b, by) : this._up(b, by); }
  _stickEnd(s) { s.id = null; s.dx = s.dy = s.raw = 0; s.knob.style.transform = ''; s.el.classList.remove('on'); this._stickAt(s, s.home.x, s.home.y); }
  _touchMove(id, x, y, t) {
    const p = this.ptr.get(id); if (!p || p.role === 'none') return; if (p.role === 'text') { if (Math.hypot(x - p.x0, y - p.y0) > this.tune.textMove) clearTimeout(p.tm); return; } if (p.role === 'stick') return this._stickMove(this.st, x, y); if (p.role === 'rstick') return this._stickMove(this.sr, x, y);
    if (p.role === 'btn') { const b = p.b; if (b.o.aim) { const dx = x - p.x0, dy = y - p.y0, l = Math.hypot(dx, dy); if (l > 14 || b.aiming) { b.aiming = true; const k = Math.min(1, l / 60); b.aimLen = k; b.aimX = l ? dx / l * k : 0; b.aimY = l ? -dy / l * k : 0; b.el.classList.add('aiming'); b.el.lastChild.style.transform = `translate(${b.aimX * b.r}px,${-b.aimY * b.r}px)`; } } return; }
    const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; const looks = [...this.ptr.values()].filter(q => q.role === 'look'); if (looks.length >= 2) { const d = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y); if (this._pinch) this.zoom -= (d - this._pinch) / 40; this._pinch = d; for (const q of looks) q.live = true; return; }
    if (!p.live) { p.hx += dx; p.hy += dy; const age = t - p.t0, sp = Math.hypot(x - p.x0, y - p.y0) / Math.max(8, age); if (!this.swipeOn || age > 130 || (age > 50 && sp < .35)) { p.live = true; this._addLook(p.hx, p.hy); } return; }   // 快速甩動先不轉鏡頭，等確定不是滑動
    this._addLook(dx, dy);
  }
  _addLook(dx, dy) { const s = this.engine.size, k = clamp(390 / Math.min(s.w, s.h), .5, 1.2) * this.lookSpeed; this.look.x += dx * .25 * D2R * k; this.look.y += dy * .15 * D2R * k; }   // 橫 0.25°/px、直 0.15°/px
  _touchUp(id, t, cancel, x, y) {
    const p = this.ptr.get(id); if (!p) return; this.ptr.delete(id); if (p.role === 'none') return; if (p.role === 'text') return clearTimeout(p.tm); if (p.role === 'btn') return this._up(p.b, 'p' + id, cancel); if (p.role === 'stick') { const s = this.st, tap = !cancel && Math.max(s.far, x === undefined ? 0 : Math.hypot(x - p.x0, y - p.y0)) < TAP && t - s.t0 < 220 && Math.hypot(p.x0 - s.home.x, p.y0 - s.home.y) > R + 12; this._stickEnd(s); if (tap) this.emit('tap', { x: p.x0, y: p.y0 }); return; }      // 左邊也收「點一下」（蓋東西時點哪裡放哪裡），點在搖桿圓圈上的不算
    if (p.role === 'rstick') { const s = this.sr, tap = !cancel && s.far < 12 && t - s.t0 < this.rs.tap * 1000; this._rightFire(false, 'rs'); this._stickEnd(s); if (cancel) this.emit('cancel', { id: this.rs.id }); if (tap) { this._push(this.rs.id, 'tap'); this.emit('tapfire'); } return; }
    if (cancel) return; const dx = p.x - p.x0, dy = p.y - p.y0, l = Math.hypot(dx, dy), dt = t - p.t0; if (this.swipeOn && !p.live && l > 40 && dt < 260) this._push('swipe', 'down', { x: dx / l, y: -dy / l }); else if (l < 10 && dt < 250) { this._push('tap', 'down', { x: p.x, y: p.y }); this.emit('tap', { x: p.x, y: p.y }); }
  }
  _mouseDown(e) { this._setDevice('kb'); this._mouseMove(e); if (this.looking) return this._lookTap(e.clientX - this._ox, e.clientY - this._oy); if (e.button === 0 && document.pointerLockElement !== this.layer) { const el = this._text(e.clientX - this._ox, e.clientY - this._oy); if (el) return this._lookAt(el, e.clientX, e.clientY); } const locked = document.pointerLockElement === this.layer, h = !locked && this._hit(e.clientX - this._ox, e.clientY - this._oy); if (h) { this._mb = h; return this._down(h, 'mb'); } if (this.mouseMode === 'lock' && !locked) try { this.layer.requestPointerLock()?.catch?.(() => { }); } catch { } for (const b of this.btn.values()) if (b.o.mouse === e.button) this._down(b, 'm' + e.button); this._drag = { x: e.clientX, y: e.clientY }; }
  _mouseMove(e) { const s = this.engine.size, d = this._drag; this.pointer.x = (e.clientX - this._ox) / s.w * 2 - 1; this.pointer.y = 1 - (e.clientY - this._oy) / s.h * 2; this.pointer.active = true; if (document.pointerLockElement === this.layer) { this.look.x += e.movementX * .0026 * this.lookSpeed; this.look.y += e.movementY * .0026 * this.lookSpeed; } else if (d && e.buttons && this.mouseMode !== 'aim') { this.look.x += (e.clientX - d.x) * .005 * this.lookSpeed; this.look.y += (e.clientY - d.y) * .004 * this.lookSpeed; d.x = e.clientX; d.y = e.clientY; } }
  _mouseOff() { this._drag = null; if (this._mb) { this._up(this._mb, 'mb', true); this._mb = null; } for (const b of this.btn.values()) for (let i = 0; i < 5; i++) this._up(b, 'm' + i, true); this.emit('cancel', {}); }      // 滑鼠被系統取消：全部放開，不算出招
  _mouseUp(e) { this._drag = null; if (this._mb) { this._up(this._mb, 'mb'); this._mb = null; } for (const b of this.btn.values()) this._up(b, 'm' + e.button); }
  _gamepad() {
    let p = null; for (const q of navigator.getGamepads?.() || []) if (q?.connected) { p = q; break; } if (!p) { this._gx = this._gy = this._rx = this._ry = 0; return; } const dz = v => Math.abs(v || 0) < .18 ? 0 : (v - Math.sign(v) * .18) / .82, a = p.axes; this._gx = dz(a[0]); this._gy = -dz(a[1]); this._rx = dz(a[2]); this._ry = -dz(a[3]); if (this._gx || this._gy || this._rx || this._ry) this._setDevice('pad');
    if (!this.rs && this.mouseMode !== 'aim') { this.look.x += this._rx * .045 * this.lookSpeed; this.look.y -= this._ry * .03 * this.lookSpeed; }
    p.buttons.forEach((b, i) => { const on = b.pressed || b.value > .4; if (on === this._pad.has(i)) return; if (on) { this._pad.add(i); this._setDevice('pad'); } else this._pad.delete(i); for (const k of this.btn.values()) if ([].concat(k.o.pad ?? []).includes(i)) on ? this._down(k, 'g' + i) : this._up(k, 'g' + i); });
  }
  // ── 按下／放開（同一顆可以同時被手指、鍵盤、手把按住，全部放開才算放開）──
  _down(b, by) { if (!b || this.engine.paused || b.o.disabled || b.o.hidden || !this.enabled || b.by.has(by)) return; if (b.o.lookup) return this.looking ? this.endLookup() : this._startLook(); if (this.looking && by !== 'test') return; b.by.add(by); if (b.by.size > 1) return; b.down = true; b.t0 = this.t; b.longSent = false; const c = b.el.classList; c.add('dn'); c.remove('fla'); if (!b.o.virtual) { void b.el.offsetWidth; c.add('fla'); } b.ev = this._push(b.id, 'down'); this.emit('down', b.id); }
  _up(b, by, cancel) { if (!b) return; if (by === 'all') b.by.clear(); else if (!b.by.delete(by)) return; if (b.by.size || !b.down) return; b.down = false; b.el.classList.remove('dn', 'aiming'); const held = this.t - b.t0; if (cancel) { const old = q => q !== b.ev && (q.id !== b.id || q.kind === 'down' || q.t < b.t0); this.queue = this.queue.filter(old); this.history = this.history.filter(old); } else this._push(b.id, 'up', { held, aimed: b.aiming, x: b.aimX, y: b.aimY, long: b.longSent }); this.emit('up', b.id, held, !!cancel); }
  _push(id, kind, data = {}) { if (this.engine.paused) return; const e = { id, kind, t: this.t, bt: this.bt, rt: this._et || (this.engine._manual ? this.engine.tickTime : performance.now()), ...data }; this.queue.push(e); if (this.queue.length > 32) this.queue.shift(); if (kind === 'down') { window.__t?.log?.('input', { id }); this.history.push(e); if (this.history.length > 32) this.history.shift(); } return e; }
  _tick() {
    if (this._lkCd > 0) { this._lkCd -= STEP; if (this._lk && this._lk.left <= 0) { this._lk = null; } } if (this.looking && (this._lkT -= STEP) <= 0) this.endLookup();
    this.t += STEP; if (!this.bufferClock?.isFrozen) this.bt += STEP; const K = this.keys, k = (a, b) => (K.has(a) || K.has(b) ? 1 : 0), m = this.move, a = this.aimStick; let x = 0, y = 0;
    if (this.st?.id != null && this.st.raw > DEAD && this.st.far >= TAP) { const f = (this.st.raw - DEAD) / (1 - DEAD); x = this.st.dx * f; y = -this.st.dy * f; } const kx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), ky = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'); if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; } else if (this._gx || this._gy) { x = this._gx; y = this._gy; } if (this._inj.on) { x = this._inj.x; y = this._inj.y; } if (!this.enabled) x = y = 0;
    let l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; l = 1; } m.x = x; m.y = y; m.len = l;
    if (this.rs) { const s = this.sr, j = this._injA, put = (dx, dy, len, min) => { a.len = len; a.active = len > min; if (a.active) { a.x = dx; a.y = dy; } }; if (j) { const n = Math.hypot(j.x, j.y) || 1; put(j.x / n, j.y / n, Math.min(1, n), this.rs.aim); this._rightFire(a.len > this.rs.fire, 'rs'); } else if (s.id !== null) put(s.dx, -s.dy, s.raw, this.rs.aim); else { const n = Math.hypot(this._rx, this._ry) || 1; put(this._rx / n, this._ry / n, Math.min(1, Math.hypot(this._rx, this._ry)), .1); } }
    for (const b of this.btn.values()) if (b.down && !b.longSent && this.t - b.t0 >= (b.o.hold ?? this.holdTime) - 1e-6) { b.longSent = true; this._push(b.id, 'hold'); this.emit('hold', b.id); }
    while (this.queue.length && this.bt - this.queue[0].bt > 1) this.queue.shift();
  }
  // ── 遊戲用的查詢 ──
  _find(ids, within, kind) { const a = [].concat(ids), r = []; for (const e of this.queue) if (e.kind === kind && this.bt - e.bt <= (typeof within === 'object' ? within[e.id] ?? this.buffer : within) + 1e-6 && a.includes(e.id)) r.push(e); return r; }
  // 取走緩衝裡最早的一次按下。within 秒內按過都算（可以寫成 {light:.2, dodge:.25}），所以收招前先按也會接上。
  // kind：down｜up｜hold（按住夠久）｜tap（右搖桿短點）
  take(ids, { within = this.buffer, kind = 'down' } = {}) { const e = this._find(ids, within, kind)[0]; if (!e) return null; this.queue.splice(this.queue.indexOf(e), 1); if (kind === 'down') this.engine._fb.push(e); return e; }
  // 只認最後一個指令，前面的丟掉（動作砍殺用這個）
  takeLast(ids, { within = this.buffer, kind = 'down' } = {}) { const r = this._find(ids, within, kind), e = r[r.length - 1]; if (!e) return null; this.queue = this.queue.filter(q => !r.includes(q)); if (kind === 'down') this.engine._fb.push(e); return e; }
  peek(ids, { within = this.buffer, kind = 'down' } = {}) { return this._find(ids, within, kind)[0] || null; }
  peekLast(ids, { within = this.buffer, kind = 'down' } = {}) { return this._find(ids, within, kind).pop() || null; }
  held(id) { const b = this.btn.get(id); return b?.down ? Math.max(STEP, this.t - b.t0) : 0; }          // 按住幾秒，沒按是 0
  // 防守判定，在「被打到的那一刻」呼叫：'perfect' 完美格擋｜'block' 普通格擋｜null 沒擋到。用按下的事件時間算，不受掉格影響
  // 命中前 200 毫秒內按都算完美；連續亂按縮成 90；按下 60 毫秒後接手普通格擋（數字在 input.tune）
  guard(id = 'guard', at = this.engine.tickTime) { const L = this.history.filter(e => e.id === id && e.rt <= at + 1), e = L[L.length - 1]; if (!e) return null; const T = this.tune, ago = at - e.rt, prev = L[L.length - 2], mash = prev && e.rt - prev.rt < T.mashGap; if (ago <= (mash ? T.parryMash : T.parry) + .5) return 'perfect'; return this.isDown(id) && ago >= T.block ? 'block' : null; }
  isDown(id) { return !!this.btn.get(id)?.down; }
  aim(id) { const b = this.btn.get(id); return b?.down && b.aiming ? { x: b.aimX, y: b.aimY, len: b.aimLen } : null; }     // aim:true 的按鈕按住拖曳＝選方向／落點
  mash(id, sec = 1) { let n = 0; for (const e of this.history) if (e.id === id && this.t - e.t <= sec) n++; return n; }    // 最近 sec 秒按了幾下
  recent(n = 4, sec = 1.2) { return this.history.filter(e => this.t - e.t <= sec).slice(-n).map(e => e.id); }               // 最近的按鍵順序
  takeLook() { const l = { x: this.look.x, y: this.look.y }; this.look.x = this.look.y = 0; return l; }
  takeZoom() { const z = this.zoom; this.zoom = 0; return z; }
  clear() { this.queue.length = this.history.length = 0; this.look.x = this.look.y = this.zoom = 0; }
  releaseAll() { this.endLookup(); for (const id of [...this.ptr.keys()]) this._touchUp(id, 0, true); this.keys.clear(); for (const b of this.btn.values()) this._up(b, 'all', true); this.aimStick.firing = this.aimStick.active = false; this._pad.clear(); this._drag = this._mb = null; this.queue.length = this.history.length = 0; this.emit('cancel'); }      // 暫停、切到背景前先按的招，回來不會自己出
  vibrate(ms = 12) { try { if (this.device === 'touch') navigator.vibrate?.(ms); } catch { } }      // iPhone 不支援，沒作用
  dispose() { this.releaseAll(); this._offs.forEach(f => f()); removeEventListener('keydown', this._kd); removeEventListener('keyup', this._ku); removeEventListener('blur', this._bl); document.removeEventListener('pointerdown', this._td, true); this.layer.remove(); }
  _hookTest() {
    const I = this, E = this.engine, T = window.__t = window.__t || {}; Object.assign(T, {
      press(id, ms = 60) { const b = I.btn.get(id); if (!b) { I._push(id, 'down'); return false; } I._down(b, 'test'); E.after(ms / 1000, () => I._up(b, 'test'), E.time.real); return true; },
      stick(x = 0, y = 0, ms = 0) { const j = I._inj = { x, y, on: !!(x || y) }; if (ms) E.after(ms / 1000, () => { if (I._inj === j) I._inj = { x: 0, y: 0, on: false }; }, E.time.real); },
      tap(x, y) { const t = E._manual ? E.tickTime : performance.now(); I._touchDown('t', x, y, t); I._touchUp('t', t + 40); }, aim(x = 0, y = 0) { I._injA = x || y ? { x, y } : null; if (!I._injA && I.rs) I._rightFire(false, 'rs'); },
      input: { down(id) { I._down(I.btn.get(id), 'test'); }, up(id) { I._up(I.btn.get(id), 'test'); }, look(x, y) { I.look.x += x; I.look.y += y; }, swipe(x, y) { I._push('swipe', 'down', { x, y }); }, where(id) { const b = I.btn.get(id); return b && { x: b.cx + I._ox, y: b.cy + I._oy, r: b.r }; }, get raw() { return { move: { ...I.move }, aim: { ...I.aimStick }, queue: I.queue.map(e => e.id + ':' + e.kind), down: [...I.btn.values()].filter(b => b.down).map(b => b.id), device: I.device, pointers: [...I.ptr.values()].map(p => p.role) }; } },
    });
  }
}
