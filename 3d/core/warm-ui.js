// 介面預熱。Chrome 畫 HTML 也是用顯示卡：每一種新樣式（文字、圓角、漸層、陰影、模糊、半透明圖層）第一次出現，
// 瀏覽器會當場編譯一個小著色器，平常 10～30 毫秒，電腦忙時實測 500～2000 毫秒，而且會把遊戲畫面一起卡住。
// 做法：讀網頁上所有 CSS 規則，照選擇器各做一個樣品（「.h-rank.up b」→ 真的做一個），在讀取畫面上用 1% 透明度畫一次。
// 三關不用做任何事；engine.warm() 會自己叫。之後才加的 <style> 要再叫一次 warmUI()。
const SVG = 'http://www.w3.org/2000/svg', SV = new Set(['svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'use', 'text', 'defs', 'mask', 'clipPath']), done = new Set(), doneLive = new Set();
const PAINT = /background|border|shadow|filter|opacity|transform|clip-path|mask|blend|stroke|fill|color|font|outline|animation|transition|text-decoration/;
function* rules(list) { for (const r of list) { if (r.type === 1) { yield r; if (r.cssRules?.length) yield* rules(r.cssRules); } else if (r.type === 4) { if (matchMedia(r.conditionText || r.media.mediaText).matches) yield* rules(r.cssRules); } else if (r.cssRules && r.type !== 7) yield* rules(r.cssRules); } }
// 把「.a.b > c[d=e]:last-child」拆成一串 {tag, cls, id, attr}
function parse(sel) {
  const out = []; for (const part of sel.replace(/\s*([>+~])\s*/g, ' ').trim().split(/\s+(?![^[(]*[\])])/)) { let s = part.replace(/::?[\w-]+(\([^()]*(\([^()]*\))?[^()]*\))?/g, m => /^:(is|where)\(/.test(m) ? m.replace(/^:\w+\(|\)$/g, '').split(',')[0] : ''); const n = { tag: '', cls: [], id: '', attr: [] }; s = s.replace(/\[([\w-]+)(?:[~|^$*]?=["']?([^\]"']*)["']?)?[^\]]*\]/g, (m, k, v) => { n.attr.push([k, v || '']); return ''; }); for (const m of s.matchAll(/([.#]?)((?:\\.|[\w-]|[^\x00-\x7f])+)/g)) { if (m[1] === '.') n.cls.push(m[2]); else if (m[1] === '#') n.id = m[2]; else n.tag = m[2]; } if (/^(html|body)$/i.test(n.tag) && !n.cls.length) continue; out.push(n); }
  return out;
}
function make(n, inSvg, next) {
  const tag = n.tag || (next && /^(li)$/.test(next.tag) ? 'ul' : 'div'), svg = tag === 'svg' || inSvg && SV.has(tag) || SV.has(tag) && tag !== 'text', e = svg ? document.createElementNS(SVG, tag) : document.createElement(/^(script|style|iframe|link|audio|video|input|img)$/i.test(tag) ? 'div' : tag); if (n.cls.length) e.setAttribute('class', n.cls.join(' ')); if (n.id) e.id = n.id; for (const [k, v] of n.attr) if (!/^on|^src|^href/i.test(k)) e.setAttribute(k, v);
  if (tag === 'svg') { e.setAttribute('viewBox', '0 0 48 48'); if (!next) e.innerHTML = '<path d="M4 6L40 9 28 42Z" fill="currentColor"/><circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="3"/>'; } else if (tag === 'circle') { for (const [k, v] of [['cx', 24], ['cy', 24], ['r', 19]]) e.setAttribute(k, v); } else if (tag === 'path') e.setAttribute('d', 'M4 6L40 9 28 42Z');
  else if (tag === 'canvas') { e.width = e.height = 48; const g = e.getContext('2d'); g.fillStyle = '#fff8'; g.arc(24, 24, 20, 0, 7); g.fill(); } return { e, svg };
}
// 至少等 min 毫秒（動畫要跑過一輪，模糊會變大變小，每種大小是不同的著色器），而且連續 3 格順了才走
const settle = async (cap, min) => { const t0 = performance.now(); let ok = 0, last = t0; while (performance.now() - t0 < cap) { const t = await new Promise(r => requestAnimationFrame(r)); ok = t - last < 45 ? ok + 1 : 0; last = t; if (ok >= 3 && t - t0 > min) return; } };
const HIDE = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;contain:strict;', CELL = 'position:absolute;contain:layout;';
// 把一條選擇器做成假的元素，回傳 [最外層, 全部元素]
function sample(sel) {
  const P = parse(sel); if (!P.length || P.some(p => p.cls[0]?.startsWith('eg-load'))) return null; let at = null, svg = false; const all = []; P.forEach((n, i) => { const m = make(n, svg, P[i + 1]); at?.append(m.e); at = m.e; svg = m.svg; all.push(m.e); }); if (!svg && !/^(CANVAS|BR|HR)$/.test(at.tagName)) at.append('永9Aa'); return [all[0], all];
}
// 畫面上真的有「差一個狀態 class」的元素（例如規則是 .rail.new、現在只有 .rail），就複製真的那塊再加上那個 class，最準
const esc = s => CSS.escape(s);
function live(sel, root) {
  const out = []; for (const m of sel.matchAll(/\.((?:\\.|[\w-]|[^\x00-\x7f])+)/g)) {
    const cut = sel.slice(0, m.index) + sel.slice(m.index + m[0].length); if (!/[\w*\])]/.test(cut[m.index - 1] || '')) continue; const same = cut.slice(0, m.index).match(/[^\s>+~]*$/)[0]; let q; try { q = root.querySelector(cut); } catch { continue; } const host = q?.closest(same.replace(/::?[\w-]+(\([^)]*\))?/g, '') || '*'); if (!host || !root.contains(host) || host === root || host.closest('.eg-load') || host.classList.contains(m[1]) || host.querySelectorAll('*').length > 60) continue;
    const e = host.cloneNode(true), c0 = host.querySelectorAll('canvas'), c1 = e.querySelectorAll('canvas'); c1.forEach((c, i) => { const o = c0[i]; if (o.width * o.height && o.width < 600) try { c.getContext('2d').drawImage(o, 0, 0); } catch { } }); e.classList.add(m[1]); let top = e; for (let p = host.parentElement; p && p !== root; p = p.parentElement) { const k = p.cloneNode(false); k.style.setProperty('background', 'none', 'important'); k.append(top); top = k; } const all = [e, ...e.querySelectorAll('*')]; for (let k = e.parentElement; k; k = k.parentElement) all.unshift(k); all.main = e; out.push([top, all]);
  } return out;
}
const state = c => ({ hid: c.display === 'none', zero: c.opacity === '0' && c.animationName === 'none', vis: c.visibility === 'hidden', anim: c.animationName, dur: parseFloat(c.animationDuration) || 0, tr: /transform|opacity|filter|all/.test(c.transitionProperty) && parseFloat(c.transitionDuration) > 0, lay: c.filter !== 'none' || c.willChange !== 'auto' || +c.opacity < 1 || c.mixBlendMode !== 'normal' });
// early：樣式表一載好就能先做的部分（照選擇器做假元素），趁下載模型的空檔先畫；最後再叫一次，補上畫面真的長出來之後才有的
export async function warmUI(root = document.body, { cap = 1200, sync = null, max = 260, early = false } = {}) {
  const t0 = performance.now(), A = [], B = [], K = new Map(); if (document.hidden) return { n: 0, ms: 0 };
  for (const sh of document.styleSheets) { let R; try { R = sh.cssRules; } catch { continue; } for (const k of R) if (k.type === 7) K.set(k.name, /blur|drop-shadow/.test(k.cssText) ? 2 : /transform|opacity|filter|translate|scale|rotate/.test(k.cssText) ? 1 : 0); for (const r of rules(R)) { const css = r.style?.cssText || ''; if (!css || !PAINT.test(css)) continue; for (const sel of r.selectorText.split(/,(?![^(]*\))/)) { const key = sel + '{' + css; if (/&|\*\s*$/.test(sel)) continue; try { if (!done.has(key)) { done.add(key); const a = sample(sel); if (a) { a.sel = sel; A.push(a); } } if (!early && !doneLive.has(key)) { doneLive.add(key); for (const l of live(sel, root)) B.push(l); } } catch { } } } }
  if (!A.length && !B.length) return { n: 0, ms: 0 }; const div = css => { const d = document.createElement('div'); d.style.cssText = css; return d; }, box = div(HIDE + 'z-index:95;opacity:.01'), back = div(HIDE), front = div(HIDE); box.setAttribute('aria-hidden', 'true'); box.append(back, front); back.append(...A.map(a => a[0])); front.append(...B.map(b => b[0])); root.append(box);
  // 後層：照真的位置和大小，全部疊在一起（畫樣式用的著色器）。前層：會動的、有濾鏡的、真的複製品，一格一格排開，
  // 因為被蓋住的圖層瀏覽器不會去疊，疊圖層用的著色器就沒準備到。
  // 動畫停在幾個時間點各放一個，不用等它跑：模糊大小不同就是不同的著色器，所以有模糊的放 7 個，其他 3 個。
  for (const L of [A, B]) for (const a of L) a.F = a[1].map(e => state(getComputedStyle(e))); const C = []; const put = (a, ph) => { a.ph = ph; C.push(a); };
  for (const a of A) { const m = Math.max(-1, ...a.F.flatMap(f => f.anim === 'none' ? [] : f.anim.split(', ').map(n => K.get(n) ?? 0))); if (m > 0) for (const ph of m > 1 ? [0, .05, .2, .4, .6, .8, .97] : [0, .3, .7]) { const b = sample(a.sel); b.F = a.F; put(b, ph); } else if (a.F.some(f => f.tr || f.lay)) { const b = sample(a.sel); b.F = a.F; put(b, 0); } }
  for (const b of B) put(b, .3); C.length = Math.min(C.length, max); const show = a => a[1].forEach((e, i) => { const f = a.F[i], s = e.style, set = (k, v) => s.setProperty(k, v, 'important'); if (f.hid) set('display', e.tagName === 'DIV' || !a[1].main ? 'block' : 'inline-block'); if (f.zero) set('opacity', '.9'); if (f.vis) set('visibility', 'visible'); if (f.anim !== 'none') { set('animation-delay', `-${(f.dur * (a.ph ?? .5)).toFixed(3)}s`); set('animation-play-state', 'paused'); set('animation-iteration-count', '1'); set('animation-fill-mode', 'both'); } });
  const W = innerWidth, H = innerHeight, S = Math.max(28, Math.floor(Math.sqrt(W * H / Math.max(1, C.length)) * .94 / 4) * 4), nx = Math.max(1, Math.floor(W / S)), ny = Math.max(1, Math.floor(H / S)); C.forEach((b, i) => { b.cell = div(CELL + `width:${S}px;height:${S}px;left:${i % nx * S}px;top:${(Math.floor(i / nx) % ny) * S}px`); b.wrap = div('position:absolute;left:0;top:0;width:100%;height:100%'); b.wrap.append(b[0]); b.cell.append(b.wrap); }); front.replaceChildren(...C.map(b => b.cell));
  // 後層不准自己分出圖層：全螢幕的圖層太多會把顯示卡記憶體用光，反而什麼都沒畫
  for (const a of A) { show(a); a[1].forEach((e, j) => { const s = e.style; s.setProperty('will-change', 'auto', 'important'); s.setProperty('transition', 'none', 'important'); if (a.F[j].anim !== 'none' && a.F[j].anim.split(', ').some(n => K.get(n))) s.setProperty('animation', 'none', 'important'); }); } C.forEach(show);
  for (const [b, x, y] of C.map(b => { const c = b.cell.getBoundingClientRect(), r = (b[1].main || b[1].at(-1)).getBoundingClientRect(); return [b, c.left + S / 2 - r.left - Math.min(r.width, S) / 2, c.top + S / 2 - r.top - Math.min(r.height, S) / 2]; })) { b.wrap.style.left = Math.round(x) + 'px'; b.wrap.style.top = Math.round(y) + 'px'; }
  await settle(cap * .6, 60); sync?.(); for (const b of C) b[1].forEach((e, i) => { if (b.F[i].tr) { e.style.setProperty('transform', 'translate(3px,2px) rotate(3deg) scale(1.08)'); e.style.setProperty('opacity', '.6', 'important'); } }); await settle(cap * .4, 120); sync?.(); box.remove(); return { n: A.length, live: B.length, layers: C.length, ms: Math.round(performance.now() - t0) };
}
