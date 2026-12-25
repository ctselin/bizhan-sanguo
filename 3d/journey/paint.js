// 地圖的地面：整張用程式畫（沒有外部圖片）。一章一格漫畫，格子中間是白色的縫；走到的格子上了色，還沒走到的只有墨線稿。
// 站著的東西（山、樹、浪）用 up() 畫：直拿手機時鏡頭轉 90 度，圖也要跟著轉，不然山會躺著。
import { CHAPTERS } from './data.js';
export const AREA = { x0: -13, x1: 77, z0: -17, z1: 12 };
const PAPER = '#f6ecd4', INK = '#120e0b';
const HUE = { 1: { g: '#f2ac25', d: '#d17a12', l: '#ffd45e', m: '#5a86d8', ms: '#2c4e9e' }, 2: { g: '#3f5fb4', d: '#243a86', l: '#6f92e0', m: '#5a3f9c', ms: '#33215f' }, 3: { g: '#6fb23c', d: '#3f7f2a', l: '#a4d95a', m: '#e2652f', ms: '#a83a1c' } };
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** 路：每章的點連成一條彎的線。t＝第幾章（可以有小數） */
export function road(t) { const P = CHAPTERS, i = Math.max(0, Math.min(P.length - 2, Math.floor(t - 1))), k = Math.max(0, Math.min(1, t - 1 - i)), a = P[i], b = P[i + 1], e = k * k * (3 - 2 * k); return { x: a.x + (b.x - a.x) * k, z: a.z + 1.5 + (b.z - a.z) * e + Math.sin(k * Math.PI) * (i % 2 ? -.9 : .9) }; }
const seam = (i, z) => (CHAPTERS[i].x + CHAPTERS[i + 1].x) / 2 + (i % 2 ? 1 : -1) * z * .085;      // 第 i 和 i+1 章中間那條斜縫
export const PX = 4096 / (AREA.x1 - AREA.x0);
/** 第 n 章那一格的左右範圍（上色動畫用） */
export const strip = n => [n > 1 ? (CHAPTERS[n - 2].x + CHAPTERS[n - 1].x) / 2 - 1.6 : AREA.x0, n < CHAPTERS.length ? (CHAPTERS[n - 1].x + CHAPTERS[n].x) / 2 + 1.6 : AREA.x1];
/** lit(n)＝第 n 章要不要上色；x0、x1＝只畫這一段（座標是地圖的 x） */
export function paintMap({ tall = false, canvas, lit = () => true, x0 = AREA.x0, x1 = AREA.x1 } = {}) {
  const cv = canvas || document.createElement('canvas'), S = PX, g = cv.getContext('2d'); let R = rng(41); const r = (a, b) => a + (b - a) * R(); cv.width = Math.round((x1 - x0) * S); cv.height = Math.round((AREA.z1 - AREA.z0) * S); const far = CHAPTERS.reduce((a, c) => lit(c.n) ? c.n : a, 1);
  g.setTransform(S, 0, 0, S, -x0 * S, -AREA.z0 * S); g.lineJoin = g.lineCap = 'round'; g.fillStyle = PAPER; g.fillRect(AREA.x0, AREA.z0, 90, 29);
  const line = (pts, lw, c = INK) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineWidth = lw; g.strokeStyle = c; g.stroke(); };
  // 毛筆線：中間粗、兩頭細
  const brush = (pts, lw, c = INK) => { const L = [], M = [], n = pts.length; for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, q = lw / 2 * (.18 + Math.sin(Math.PI * i / (n - 1)) * .82); L.push([pts[i][0] - dy / l * q, pts[i][1] + dx / l * q]); M.unshift([pts[i][0] + dy / l * q, pts[i][1] - dx / l * q]); } g.beginPath(); [...L, ...M].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = c; g.fill(); };
  const poly = (pts, fill, lw, c = INK) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (lw) { g.lineWidth = lw; g.strokeStyle = c; g.stroke(); } };
  const up = (x, z, fn) => { g.save(); g.translate(x, z); if (tall) g.rotate(Math.PI / 2); fn(); g.restore(); };
  // 網點：越往 dir 那一邊越小
  const dots = (x0, z0, x1, z1, c, big = .13, step = .3, fade = p => 1) => { g.fillStyle = c; let k = 0; g.beginPath(); for (let z = z0; z < z1; z += step * .87, k++) for (let x = x0 + (k % 2) * step / 2; x < x1; x += step) { const q = big * fade((x - x0) / (x1 - x0), (z - z0) / (z1 - z0)); if (q > .012) { g.moveTo(x + q, z); g.arc(x, z, q, 0, 7); } } g.fill(); };
  const mountain = (x, z, w, h, on, C) => up(x, z, () => {
    const L = [[-w / 2, 0]], n = 7; for (let i = 1; i < n; i++) { const k = i / n, t = k < .5 ? k * 2 : 2 - k * 2; L.push([-w / 2 + w * k + r(-.05, .05) * w, -h * Math.pow(t, .8) * r(.88, 1.06)]); } const top = L.reduce((a, b) => b[1] < a[1] ? b : a); L.push([w / 2, 0]);
    poly(L, on ? C.m : PAPER); const side = [top, ...L.slice(L.indexOf(top) + 1), [top[0] + w * .1, 0], [top[0] + w * .02, -h * .35], [top[0] + w * .07, -h * .62]]; poly(side, on ? C.ms : '#d9ceb4');
    g.save(); g.beginPath(); side.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.clip(); for (let i = 0; i < 9; i++) { const q = i / 9; brush([[top[0] + w * .5 * q - .1, -h * (1 - q) - .05], [top[0] + w * .5 * q - .02, -h * (1 - q) * .55], [top[0] + w * .5 * q - .15, 0]], .11 + .05 * (1 - q)); } g.restore();
    for (let i = 0; i < 4; i++) { const q = r(.15, .8); brush([[top[0] - w * .42 * q, -h * (1 - q)], [top[0] - w * .42 * q + .1, -h * (1 - q) * .72], [top[0] - w * .4 * q - .03, -h * (1 - q) * .5]], .05); }
    brush(L.slice(0, L.indexOf(top) + 1), .1); brush(L.slice(L.indexOf(top)), .2); });
  const tree = (x, z, s, on, c) => up(x, z, () => { g.fillStyle = INK; g.fillRect(-.05 * s, -.35 * s, .1 * s, .4 * s); g.beginPath(); for (const [a, b, q] of [[-.26, -.55, .28], [.24, -.52, .27], [0, -.82, .33]]) { g.moveTo(a * s + q * s, b * s); g.arc(a * s, b * s, q * s, 0, 7); } g.lineWidth = .12 * s; g.strokeStyle = INK; g.stroke(); g.fillStyle = on ? c : PAPER; g.fill(); g.beginPath(); for (let i = 0; i < 4; i++) { g.moveTo((.05 + i * .1) * s, -.4 * s); g.lineTo((.18 + i * .09) * s, -.62 * s); } g.lineWidth = .04 * s; g.stroke(); });
  const last = CHAPTERS.length - 1;
  CHAPTERS.forEach((c, i) => {
    R = rng(41 + c.n * 97); const on = lit(c.n), C = HUE[c.n] || HUE[1], G = .2, zs = [AREA.z0 + .9, AREA.z1 - .9], L = z => i ? seam(i - 1, z) + G : AREA.x0 + 1.2, Rr = z => i < last ? seam(i, z) - G : AREA.x1 - 1.2, box = [[L(zs[0]), zs[0]], [Rr(zs[0]), zs[0]], [Rr(zs[1]), zs[1]], [L(zs[1]), zs[1]]], xa = Math.min(L(zs[0]), L(zs[1])), xb = Math.max(Rr(zs[0]), Rr(zs[1]));
    g.save(); g.beginPath(); box.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.clip(); g.fillStyle = on ? C.g : PAPER; g.fillRect(xa, zs[0], xb - xa, 30);
    // 遠處一大片暗色＋網點過渡（直拿時「遠處」在右邊，兩種拿法都看得到就好）
    if (on) { g.fillStyle = C.d; g.fillRect(xa, zs[0], xb - xa, 5.5); dots(xa, -10.8, xb, -6.4, C.d, .2, .34, (a, b) => 1 - b); dots(xa, 5.4, xb, zs[1], C.l, .17, .34, (a, b) => .2 + b); } else { dots(xa, -11, xb, -6.6, '#cfc4a8', .13, .3, (a, b) => 1 - b); }
    if (c.n === 1) for (let z = -6; z < zs[1]; z += .62) { const p = []; for (let x = xa; x < xb + .5; x += .7) p.push([x, z + Math.sin(x * .5 + z) * .22]); brush(p, on ? .13 : .06, C.d); }                                                          // 麥田的田溝
    if (c.n === 2) for (let k = 0; k < 26; k++) { const x = r(xa, xb), z = r(-6, zs[1]), l = r(.5, 1.6); brush([[x, z], [x + l / 2, z - .06], [x + l, z + .02]], .1, k % 3 ? C.d : C.l); }
    if (c.n === 3) for (let k = 0; k < 60; k++) { const x = r(xa, xb), z = r(-6, zs[1]); up(x, z, () => { for (const a of [-.16, 0, .16]) brush([[a, 0], [a * 1.4, -.16], [a * 2, -.3]], .07, C.d); }); }
    R = rng(7 + c.n * 31); if (!on) for (let k = 0; k < 16; k++) { const x = r(xa, xb), z = r(-5.5, zs[1]), l = r(.4, 1.2); brush([[x, z], [x + l / 2, z - .05], [x + l, z]], .045); }
    // 後面的山、旁邊的樹（上色前後要一模一樣，所以亂數重新開始）
    R = rng(1000 + c.n * 53);
    const N = tall ? [[2.4, 3.2, 3], [6, 3.6, 3.4]] : [[1, 4, 3.2], [4.2, 3.2, 2.4], [6.8, 3.8, 3.1]]; if (tall) { mountain(c.x + 3.1, -5.6, 3.6, 2.5, on, C); mountain(c.x + 1.2, -7.6, 3.2, 2.9, on, C); mountain(c.x - 2.6, 7.2, 3.6, 2.2, on, C); } else { for (const [dx, w2, h] of N) mountain(c.x - 4 + dx + r(-.3, .3), -6.6 + r(-.5, .5), w2, h * (c.n === 7 ? 1.35 : 1), on, C); mountain(c.x + 2.4, -5.1, 2.6, 1.6, on, C); }
    for (let k = 0; k < 9; k++) { const side = k % 2 ? 1 : -1, x = c.x + r(-3.4, 3.4), z = side > 0 ? r(5.2, 8.5) : r(-4.7, -3.6); tree(x, z, r(.7, 1.05), on, c.n === 2 ? '#2f7f6a' : c.n === 1 ? '#7fae2c' : '#2f8a3a'); }
    g.restore(); poly(box, null, .16);
  });
  // 河：第 2、3 章之間（上了色）和第 6、7 章之間（線稿）
  for (const [x, on] of [[12, lit(3)], [44, lit(7)]]) { R = rng(x); const P = []; for (let z = AREA.z0 + .9; z <= AREA.z1 - .9; z += .5) P.push([x + 1.7 + Math.sin(z * .42) * .9, z]); line(P, 2.3); line(P, 1.98, on ? '#2c9be6' : PAPER); if (on) line(P.map(([a, b]) => [a - .5, b]), .5, '#8fdcff'); for (let k = 0; k < 40; k++) { const q = P[Math.floor(r(2, P.length - 2))], a = q[0] + r(-.7, .55), b = q[1]; up(a, b, () => brush([[-.3, 0], [-.12, -.1], [.08, 0], [.3, -.08]], .06, on && k % 3 === 0 ? '#ffffff' : INK)); } }
  // 路：黑邊＋底色；還沒開放的那一段是虛線
  const P = []; for (let t = 1; t <= 8.001; t += .04) { const p = road(t); P.push([p.x, p.z]); } const p0 = P[0], cut = Math.round((far - 1 + .5) / .04) + 1, A = [[p0[0] - 9, p0[1] + .9], [p0[0] - 4, p0[1] + .7], ...P.slice(0, cut)], B = P.slice(cut - 1);
  line(A, 1.42); line(A, 1.16, '#fff0c4'); line(A.map(([a, b]) => [a, b + .4]), .16, '#d9a94e'); line(B, 1.4); line(B, 1.2, '#fbf5e4'); g.setLineDash([.5, .62]); line(B, .16); g.setLineDash([]);
  return cv;
}
/** 帳篷裡的地毯和帆布 */
export function paintTent() {
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }, R = rng(7), r = (a, b) => a + (b - a) * R();
  const [floor, f] = mk(1024, 1024); f.fillStyle = '#b9772f'; f.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 16; i++) { f.fillStyle = i % 2 ? '#a9682a' : '#c08236'; f.fillRect(0, i * 64, 1024, 64); f.fillStyle = INK; f.fillRect(0, i * 64 - 3, 1024, 6); for (let k = 0; k < 9; k++) { const x = r(0, 1024), l = r(40, 160), y = i * 64 + r(14, 52); f.fillRect(x, y, l, 3); } f.fillRect(r(100, 900), i * 64, 6, 64); }
  const ring = (q, c) => { f.beginPath(); f.arc(512, 512, q, 0, 7); f.fillStyle = c; f.fill(); }; ring(352, INK); ring(340, '#c3281e'); ring(300, INK); ring(292, '#ffd23c'); ring(272, INK); ring(264, '#a81e18'); f.fillStyle = '#ffd23c'; for (let i = 0; i < 24; i++) { f.save(); f.translate(512, 512); f.rotate(i / 24 * Math.PI * 2); f.fillRect(-9, -331, 18, 20); f.restore(); }
  for (let y = 270, k = 0; y < 760; y += 17, k++) for (let x = 262 + (k % 2) * 10; x < 770; x += 20) { const d = Math.hypot(x - 512, y - 512); if (d < 250) { const q = 7.5 * Math.max(0, (y - 420) / 330); if (q > 1) { f.beginPath(); f.arc(x, y, q, 0, 7); f.fillStyle = '#7a120f'; f.fill(); } } }
  const [wall, c] = mk(1024, 512); c.fillStyle = '#f0dcae'; c.fillRect(0, 0, 1024, 512); for (let i = 0; i < 8; i++) { const x = i * 128; if (i % 2) { c.fillStyle = '#d5402b'; c.fillRect(x, 0, 128, 512); } c.fillStyle = INK; c.fillRect(x - 3, 0, 7, 512); for (let k = 0; k < 11; k++) { const l = 74 - k * 6, y0 = 508 - k * 15; c.beginPath(); c.moveTo(x + 5, y0 - 3); c.lineTo(x + 5 + l * .8, y0 - l * .5); c.lineTo(x + 5, y0 + 3); c.fillStyle = INK; c.fill(); } for (let y = 300, q = 0; y < 512; y += 15, q++) for (let a = 8 + (q % 2) * 8; a < 124; a += 16) { const z = 6.5 * (y - 300) / 212; if (z > .8) { c.beginPath(); c.arc(x + a, y, z, 0, 7); c.fillStyle = i % 2 ? '#8f1d14' : '#d3ae66'; c.fill(); } } } c.fillStyle = INK; c.fillRect(0, 0, 1024, 10);
  return { floor, wall };
}
/** 佔位底圖：羊皮紙、一條路、8 個圓圈。只給 ?map=pic 試版面，阿鐵的圖到了就不會用到 */
export function paintStub(M) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = M.w; c.height = M.h; g.fillStyle = '#ecd9ac'; g.fillRect(0, 0, M.w, M.h); g.strokeStyle = INK; g.lineJoin = g.lineCap = 'round'; const path = () => { g.beginPath(); M.at.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }; g.lineWidth = 34; path(); g.strokeStyle = '#f8ecc9'; g.lineWidth = 24; path(); g.strokeStyle = INK; g.lineWidth = 7;
  for (const [x, y] of M.at) { g.beginPath(); g.arc(x, y, 58, 0, 7); g.fillStyle = '#d8bf86'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(x - 34, y + 22); g.lineTo(x, y - 34); g.lineTo(x + 34, y + 22); g.closePath(); g.stroke(); } g.strokeRect(20, 20, M.w - 40, M.h - 40); return c;
}
