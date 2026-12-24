// 特效要用的圖，用算的：粒子圖集、雜訊、地裂、毛筆字。只有算式、不碰網頁也不碰 three，所以可以放到背景執行緒算（檔尾），主程式才不會停住。
// fx.js 直接 import 也能用；boot.js 在下載模型的同時就先叫背景算。同樣的輸入一定算出同樣的圖。
export const TAU = Math.PI * 2;
export const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mx = (a, b, t) => a + (b - a) * t;
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// 可接縫雜訊 256×256：F 雲霧、S 沿 x 拉長的筆毛
export const NS = 256; export let F, S;
export function noiseTables() {
  if (F) return; F = new Float32Array(NS * NS); S = new Float32Array(NS * NS); const r = rng(77);
  const oct = (dst, px, py, amp) => { const L = Float32Array.from({length: px * py}, r);
    for (let y = 0; y < NS; y++) { const fy = y / NS * py, y0 = fy | 0, ty = fy - y0, wy = ty * ty * (3 - 2 * ty), a = y0 * px, b = (y0 + 1) % py * px;
      for (let x = 0; x < NS; x++) { const fx = x / NS * px, x0 = fx | 0, tx = fx - x0, wx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % px; dst[y * NS + x] += amp * mx(mx(L[a + x0], L[a + x1], wx), mx(L[b + x0], L[b + x1], wx), wy); } } };
  oct(F, 4, 4, .5); oct(F, 8, 8, .26); oct(F, 16, 16, .15); oct(F, 32, 32, .09); oct(S, 3, 32, .4); oct(S, 5, 72, .36); oct(S, 9, 128, .24);
  for (const T of [F, S]) { let lo = 9, hi = -9; for (const v of T) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < T.length; i++) T[i] = (T[i] - lo) / (hi - lo); }
}
export const tap = (T, x, y) => { x = (x - Math.floor(x)) * NS; y = (y - Math.floor(y)) * NS; const x0 = x | 0, y0 = y | 0, a = x - x0, b = y - y0, k = x0 & 255, x1 = (x0 + 1) & 255, i = (y0 & 255) * NS, j = ((y0 + 1) & 255) * NS; return (T[i + k] * (1 - a) + T[i + x1] * a) * (1 - b) + (T[j + k] * (1 - a) + T[j + x1] * a) * b; };

// ───────────────────────── 粒子圖集：4×4 格，每種美術各畫一套形狀 ─────────────────────────
// 紅＝形狀濃度（由外往內變大，可以一路侵蝕掉）、綠＝明暗、藍＝雜訊。會往前噴的一律朝 +x。
export const T = {GLOW: 0, SPARK: 1, STAR: 2, SMOKE: 3, SMOKE2: 4, FLAME: 5, FLAME2: 6, CUT: 7, DROP: 8, SHARD: 9, RING: 10, LEAF: 11, SPLAT: 12, BEAM: 13, WISP: 14, MOTE: 15}, TS = 256;
function painters(style) {
  const r = rng({real: 5, cel: 12, paint: 23}[style]), n = (x, y) => tap(F, x, y), s = (x, y) => tap(S, x, y), out = [0, 0], set = (a, b) => { out[0] = a; out[1] = b; }, len = Math.hypot, P = [];
  const spikes = (cnt, lo, hi, jit, pw = 1) => { const a = []; for (let i = 0; i < cnt * 2; i++) a.push({t: (i + (r() - .5) * jit) / (cnt * 2) * TAU, r: i % 2 ? lo * (.8 + r() * .4) : mx(hi * .4, hi, r() ** pw)}); return a; };
  const starD = (a, x, y) => { let t = Math.atan2(y, x); if (t < a[0].t) t += TAU; let i = 0; while (i < a.length - 1 && a[i + 1].t <= t) i++; const p = a[i], q = a[(i + 1) % a.length], x1 = Math.cos(p.t) * p.r, y1 = Math.sin(p.t) * p.r, x2 = Math.cos(q.t) * q.r, y2 = Math.sin(q.t) * q.r, c = Math.cos(t), d = Math.sin(t); starD.side = i % 2; return 1 - len(x, y) / ((x1 * y2 - y1 * x2) / (c * (y2 - y1) - d * (x2 - x1))); };
  const circles = (cnt, sp, a, b) => Array.from({length: cnt}, (_, i) => { const t = i / cnt * TAU + r(), q = i ? sp * (.55 + r() * .45) : 0; return [Math.cos(t) * q, Math.sin(t) * q, mx(a, b, r())]; });
  const circD = (cs, x, y) => { let d = -1, g = 0; for (const [cx, cy, cr] of cs) { const e = 1 - len(x - cx, y - cy) / cr; if (e > d) { d = e; g = ((x - cx) * -.55 + (y - cy) * .83) / cr * .2 + (y * .8 - x * .32) * 1.05; } } return [d, g]; };
  if (style === 'real') {
    const rays = Array.from({length: 13}, () => [r() * TAU, .3 + r() ** 2 * .66, .008 + r() * .016]), l1 = circles(7, .42, .34, .52), l2 = circles(9, .5, .26, .46);
    const puff = (l, o) => { const den = (x, y) => circD(l, x + (n(x * .5 + o, y * .5) - .5) * .5, y + (n(x * .5, y * .5 + o) - .5) * .5)[0] * .95 + (n(x * .9 + o, y * .9 + o) - .5) * .8; return (x, y) => { const d = den(x, y); set(cl(d * 1.25 + .08) * sm(1, .72, len(x, y)), cl(.5 + (d - den(x - .1, y + .15)) * 1.5)); }; };
    const tongue = o => (x, y) => { const h = (x + 1) / 2, w = .5 * Math.pow(1 - h, .75) * Math.sqrt(cl((h - .02) / .34)) + .001, yy = y + (n(h * .55 + o, .3 + o) - .5) * .75 * h + (n(h * 1.5 + o, y * .5) - .5) * .28; set(cl((1 - Math.abs(yy) / w) * (.65 + n(h * .8 + o, y * .9 + o) * .75)) * sm(1, .8, Math.abs(x)), cl(1 - h)); };
    P[0] = (x, y) => { const d = cl(1 - len(x, y)); set(d * d * (.55 + .45 * d), 1); };
    P[1] = (x, y) => { const w = .1 + .5 * sm(-1, .75, x); set(Math.exp(-((y / w * 2.1) ** 2)) * sm(-1, .55, x) * sm(1, .84, x), 1); };
    P[2] = (x, y) => { let v = Math.exp(-len(x, y) * 7.5) * 1.25 + cl(1 - len(x, y)) ** 3 * .22; for (const [a, L, w] of rays) { const u = x * Math.cos(a) + y * Math.sin(a), q = Math.abs(-x * Math.sin(a) + y * Math.cos(a)); if (u > 0 && u < L) v += Math.exp(-((q / (w * (1.2 - u / L))) ** 2)) * (1 - u / L) * .95; } set(cl(v), 1); };
    P[3] = puff(l1, .13); P[4] = puff(l2, .61); P[5] = tongue(.2); P[6] = tongue(.73);
    P[7] = (x, y) => { const w = .9 * Math.pow(cl(1 - x * x), 1.6); set(w > .01 ? cl(1 - Math.abs(y) / w) ** 1.5 : 0, 1); };
    P[8] = (x, y) => { const w = .34 * sm(-1, .55, x) * sm(.96, .7, x) + .001; set(cl((1 - Math.abs(y) / w) * 2), cl(.4 - y)); };
    const sh = spikes(4, .55, .8, .8); P[9] = (x, y) => set(cl(starD(sh, x, y) * 3), cl(n(x, y)));
    P[10] = (x, y) => { const q = len(x, y); set(sm(.8, .92, q) ** 2 * sm(.98, .93, q), 1); };
    P[13] = (x, y) => set(Math.exp(-((y / .34) ** 2)) * sm(-1, -.82, x) * Math.pow(cl((1 - x) / 2), 1.3) * (.7 + .5 * s(x * .1, y * .3)), 1);
    P[14] = (x, y) => set(cl(cl(1 - len(x * .98, y * 1.9)) * 1.5 * (.25 + n(x * .5, y * 1.1) * 1.1)), cl(.35 + n(x * .7 + .3, y + .2) * .6));
    P[15] = (x, y) => set(cl(Math.exp(-Math.abs(x) * 24 - Math.abs(y) * 4) + Math.exp(-Math.abs(y) * 24 - Math.abs(x) * 4) + Math.exp(-len(x, y) * 9)) * sm(1, .7, len(x, y)), 1);
  } else if (style === 'cel') {   // 細長星芒、一團一團的塊煙、三層平塗火舌
    const st = spikes(15, .13, .98, .8, 1.6), c1 = circles(8, .5, .28, .44), c2 = circles(7, .52, .26, .46);
    const tongue = (o, k) => (x, y) => { const h = (x + 1) / 2; let d = -1; for (const [cy, L, w0] of k) { const hh = h / L, w = w0 * Math.pow(cl(1 - hh), .8) * Math.sqrt(cl((hh - .02) / .36)) + .001, yy = y - cy * (1 - hh * .5) + Math.sin(hh * 5 + o + cy * 9) * .11 * hh; if (hh < 1) d = Math.max(d, (1 - Math.abs(yy) / w) * (1.05 - hh * .5)); } set(cl(d), 1 - h); };
    P[0] = (x, y) => set(cl(1 - len(x, y) * 1.05), 1);
    P[1] = (x, y) => { const w = .5 * (x < .5 ? Math.pow(cl((x + 1) / 1.5), 1.2) : cl((1 - x) / .5)) + .001; set(cl((1 - Math.abs(y) / w) * 1.05), 1); };
    P[2] = (x, y) => set(cl(Math.max(starD(st, x, y), 1 - len(x, y) / .24)), 1);
    P[3] = (x, y) => { const q = circD(c1, x, y); set(cl(q[0] * 1.5), cl(.5 + q[1] * .8)); }; P[4] = (x, y) => { const q = circD(c2, x, y); set(cl(q[0] * 1.5), cl(.5 + q[1] * .8)); };
    P[5] = tongue(0, [[0, 1, .46], [.34, .62, .26], [-.32, .7, .28]]); P[6] = tongue(2, [[.06, .95, .42], [-.36, .5, .24], [.36, .78, .24]]);
    P[7] = (x, y) => { const w = .86 * Math.pow(cl(1 - Math.abs(x)), .9) + .001; set(cl(1 - Math.abs(y) / w), 1); };
    P[8] = (x, y) => { const w = .5 * Math.sqrt(cl((x + 1) / 1.5)) * sm(1, .5, x) + .001; set(cl(1 - Math.abs(y) / w), cl(.5 - y)); };
    const sh = spikes(3, .5, .9, .9); P[9] = (x, y) => set(cl(starD(sh, x, y) * 2), x > y ? .9 : .1);
    P[10] = (x, y) => { const q = len(x, y), a = Math.atan2(y, x); set(cl(1 - Math.abs(q - .86) / (.012 + .055 * (.5 + .5 * Math.cos(a * 2 + 1)))), 1); };
    P[13] = (x, y) => set(cl(1 - Math.abs(y) / (.62 * (1.02 - (x + 1) * .22))) * sm(-1, -.96, x) * cl((1 - x) * 1.4), 1);
    P[14] = (x, y) => { const q = circD([[-.5, 0, .3], [-.1, .06, .36], [.36, -.02, .3], [.68, 0, .2]], x, y * 1.5); set(cl(q[0] * 1.5), cl(.5 + q[1] * .8)); };
    P[15] = (x, y) => set(cl((1 - Math.sqrt(Math.abs(x)) - Math.sqrt(Math.abs(y))) * 2.2), 1);
  } else {   // 厚塗低多邊形：每一塊切面一個色，消失時一塊一塊剝落
    const CN = 9, pts = Array.from({length: CN * CN}, (_, i) => [((i % CN) + r()) / CN * 2 - 1, ((i / CN | 0) + r()) / CN * 2 - 1, r()]);
    const facet = (sx, sy, fn) => { const cs = pts.map(([x, y, q]) => { const c = fn(x / sx, y / sy); return [x / sx, y / sy, c[0], c[1], q]; }); return (x, y) => { let b = null, m = 9; const gx = (x * sx + 1) / 2 * CN | 0, gy = (y * sy + 1) / 2 * CN | 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const u = gx + i, v = gy + j; if (u < 0 || v < 0 || u >= CN || v >= CN) continue; const c = cs[v * CN + u], d = ((x - c[0]) * sx) ** 2 + ((y - c[1]) * sy) ** 2; if (d < m) { m = d; b = c; } } const e = fn(x, y), d = b ? Math.min(e[0] * 2.4, e[0] * .35 + b[2] * .55 + b[4] * .22) : 0; set(cl(d), cl((b ? b[3] : .5) + (s(x * .2, y * .5) - .5) * .28)); }; };
    const c1 = circles(8, .46, .3, .46), c2 = circles(7, .48, .3, .48), cloud = c => (x, y) => { const q = circD(c, x, y); return [q[0] * 1.3, .5 + q[1] * .7]; };
    const tongue = k => (x, y) => { const h = (x + 1) / 2; let d = -1; for (const [cy, L, w0] of k) { const hh = h / L, w = w0 * cl((1 - hh) * 1.15, 0, 1) * Math.sqrt(cl((hh - .02) / .36)) + .001; if (hh < 1) d = Math.max(d, 1 - Math.abs(y - cy * (1 - hh * .6)) / w); } return [d, 1 - h * .9]; };
    const st = spikes(9, .3, .98, .95, 1.5), shard = (x, y) => { const d = starD(st, x, y); set(cl(d * 1.4), starD.side ? .85 : .3); };
    const stroke = (L, W, g) => (x, y) => { const h = s(x * .16, y * .3); set(cl(Math.min(1 - Math.abs(y) / W - (h - .5) * .5, (1 - Math.abs(x) / L - (h - .35) * .5) * 2.4) * 1.3), cl(g + (h - .5) * .6 - y * .5)); };
    P[0] = facet(1, 1, (x, y) => [1 - len(x, y) * 1.05, .9]); P[1] = (x, y) => { const w = .46 * (x < .4 ? cl((x + 1) / 1.4) : cl((1 - x) / .6)) + .001; set(cl(1 - Math.abs(y) / w), y > 0 ? .95 : .35); }; P[2] = shard;
    P[3] = facet(1, 1, cloud(c1)); P[4] = facet(1, 1, cloud(c2)); P[5] = facet(1, 1.3, tongue([[0, 1, .44], [.36, .6, .26], [-.32, .72, .28]])); P[6] = facet(1, 1.3, tongue([[.05, .96, .42], [-.36, .52, .24], [.34, .8, .26]]));
    P[7] = (x, y) => { const w = .8 * Math.pow(cl(1 - x * x), .8) + .001, h = s(x * .12, y * .2); set(cl((1 - Math.abs(y) / w) * 1.6 - (h - .3) * .5 * Math.abs(x)), cl(.4 + h * .6)); }; P[8] = stroke(.8, .42, .6);
    const sh = spikes(3, .5, .92, .9); P[9] = (x, y) => set(cl(starD(sh, x, y) * 2), x > y * .6 ? .9 : .25);
    P[10] = (x, y) => { const q = len(x, y), a = Math.atan2(y, x) / TAU + .5, h = s(a * .5, q * .7); set(cl((1 - Math.abs(q - .78) / .19) * 1.6 - h * .9), h); };
    P[13] = (x, y) => { const h = s(x * .12, y * .35); set(cl((1 - Math.abs(y) / .6) * 1.5 - h * .7 - sm(.1, 1, x) * .8), h); };
    P[14] = facet(1, 1.6, (x, y) => { const q = circD([[-.5, 0, .32], [-.1, .06, .38], [.36, -.02, .32], [.68, 0, .22]], x, y * 1.5); return [q[0] * 1.4, .5 + q[1] * .7]; }); P[15] = (x, y) => { const d = 1 - (Math.abs(x) + Math.abs(y)) / (.28 + .72 * Math.abs(Math.cos(Math.atan2(y, x) * 2)) ** 3); set(cl(d * 1.5), x * y > 0 ? .95 : .4); };
  }
  // 三種共用的墨：潑墨（毛筆甩出去的形狀）、葉子
  const c = circles(12, .74, .04, .17), k = spikes(11, .24, .66, .9, 1.4); P[12] = (x, y) => { const X = x + (n(x, y) - .5) * .22, Y = y + (n(y, x + .4) - .5) * .22; set(cl(Math.max(starD(k, X, Y) * 1.7, circD(c, X, Y)[0] * 1.3)), cl(n(x * 2, y * 2))); };
  P[11] = (x, y) => { const w = .5 * Math.pow(cl(1 - x * x), .7) + .001; set(cl((1 - Math.abs(y - x * x * .18 + .06) / w) * 1.7), cl(.3 + (y > x * x * .18 - .06 ? .55 : 0) + n(x, y) * .12)); };
  return (i, x, y) => { P[i](x, y); return out; };
}
export function atlasData(style) {
  noiseTables(); const p = painters(style), W = TS * 4, d = new Uint8Array(W * W * 4);
  for (let t = 0; t < 16; t++) { const ox = t % 4 * TS, oy = (t >> 2) * TS;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const u = (x + .5) / TS * 2 - 1, v = (y + .5) / TS * 2 - 1, o = p(t, u * 1.03, v * 1.03), i = ((oy + y) * W + ox + x) * 4, m = Math.max(Math.abs(u), Math.abs(v)) > .985 ? 0 : 1; d[i] = o[0] * 255 * m; d[i + 1] = o[1] * 255; d[i + 2] = tap(F, u * .5 + t * .31, v * .5) * 255; d[i + 3] = 255; } }
  return d;
}
export function noiseData() { noiseTables(); const d = new Uint8Array(NS * NS * 4); for (let i = 0; i < NS * NS; i++) { d[i * 4] = S[i] * 255; d[i * 4 + 1] = F[i] * 255; d[i * 4 + 2] = F[(i * 7 + 9973) % (NS * NS)] * 255; d[i * 4 + 3] = 255; } return d; }
// 地裂：兩張 512。地面碎成一塊塊石板的樣子（放射狀的 Voronoi 邊界，中間碎、外面大塊，越外面裂縫越細越斷）。紅＝離裂縫多近、綠＝離中心多遠、藍＝雜訊
export function crackData(style) {
  noiseTables(); const Z = 512, d = new Uint8Array(Z * 2 * Z * 4), base = {real: .021, cel: .026, paint: .027}[style], rough = {real: .05, cel: .012, paint: .02}[style], hash = (a, b) => { const h = Math.sin(Math.min(a, b) * 127.1 + Math.max(a, b) * 311.7) * 43758.5453; return h - Math.floor(h); };
  for (let k = 0; k < 2; k++) { const r = rng(31 + k * 8), P = [];
    for (const [q, n] of [[.07, 3], [.2, 6], [.38, 9], [.62, 11], [.9, 13], [1.2, 15]]) { const o = r() * TAU; for (let i = 0; i < n; i++) { const a = o + (i + (r() - .5) * .75) / n * TAU, l = q * (.86 + r() * .28); P.push([Math.cos(a) * l, Math.sin(a) * l]); } }
    const BS = 16, near = [];
    for (let by = 0; by < Z; by += BS) for (let bx = 0; bx < Z; bx += BS) { const cx = (bx + BS / 2) / Z * 2 - 1, cy = (by + BS / 2) / Z * 2 - 1, l = P.map((p, i) => [Math.hypot(p[0] - cx, p[1] - cy), i]).sort((a, b) => a[0] - b[0]); near.length = 0; for (const e of l) if (e[0] < l[1][0] + .14 && near.length < 12) near.push(e[1]);
      for (let y = by; y < by + BS; y++) for (let x = bx; x < bx + BS; x++) { const u0 = (x + .5) / Z * 2 - 1, v0 = (y + .5) / Z * 2 - 1, u = u0 + (tap(F, u0 * 1.6 + k * .3, v0 * 1.6) - .5) * rough * 2, v = v0 + (tap(F, v0 * 1.6, u0 * 1.6 + .4) - .5) * rough * 2, q = Math.hypot(u0, v0); let m = 9, a = 0; for (const i of near) { const p = P[i], e = (u - p[0]) ** 2 + (v - p[1]) ** 2; if (e < m) { m = e; a = i; } }
        let val = 0; for (const i of near) if (i !== a) { const p = P[i], g = P[a], L = Math.hypot(p[0] - g[0], p[1] - g[1]), e = ((u - p[0]) ** 2 + (v - p[1]) ** 2 - m) / (2 * L), h = hash(a, i), rad = Math.abs((p[0] - g[0]) * v0 - (p[1] - g[1]) * u0) / (L * q + .001), end = .42 + .56 * h * (.35 + rad * .65), w = base * (.35 + h * 1.15) * (.45 + rad * .75) * cl((end - q) / .35 + .02) * (.65 + tap(F, u0 * 3, v0 * 3 + h) * .8); if (w > .0012) val = Math.max(val, 1 - e / (w * 2.1)); }
        const o = (y * Z * 2 + x + k * Z) * 4; d[o] = cl(val) * 255; d[o + 1] = Math.min(255, q * 255); d[o + 2] = tap(F, x / Z * 2, y / Z * 2) * 255; d[o + 3] = 255; } } }
  return d;
}

// 毛筆字：楷體加粗 → 邊緣抖動 → 飛白 → 甩墨點。al 是主程式畫好的字（每像素一個透明度），dn 筆畫多密。回傳每像素兩個數：筆畫、外擴的墨邊
export function glyphData(ch, Z, al, dn) {
  noiseTables(); const r = rng(ch.codePointAt(0)), num = /[0-9!]/.test(ch), N = Z * Z, a = new Float32Array(N), b = new Float32Array(N), e = new Float32Array(N), J = Z * mx(.05, .022, dn); for (let i = 0; i < Z; i++) for (let j = 0; j < Z; j++) { const u = j / Z, v = i / Z, X = cl(j + (tap(F, u * 1.6, v * 1.6 + .3) - .5) * J | 0, 0, Z - 1), Y = cl(i + (tap(F, u * 1.6 + .5, v * 1.6) - .5) * J | 0, 0, Z - 1); a[i * Z + j] = al[Y * Z + X] / 255; }
  if (!num) for (let k = 0; k < 16; k++) { const an = r() * TAU, q = Z * (.36 + r() * .11), cx = Z / 2 + Math.cos(an) * q, cy = Z / 2 + Math.sin(an) * q, cr = (1 + r() * r() * 3.6) * Z / 256; let hit = 0; for (let t = 0; t < 12; t++) for (const l of [0, cr + Z * .03]) { const X = cx + Math.cos(t) * l | 0, Y = cy + Math.sin(t) * l | 0; if (X < 0 || Y < 0 || X >= Z || Y >= Z || a[Y * Z + X] > .1) hit = 1; } if (hit) continue; for (let i = Math.max(0, cy - cr | 0); i <= cy + cr && i < Z; i++) for (let j = Math.max(0, cx - cr | 0); j <= cx + cr && j < Z; j++) if (Math.hypot(i - cy, j - cx) < cr) a[i * Z + j] = 1; }
  const blur = (s, d, w) => { for (let i = 0; i < Z; i++) { let q = 0; for (let j = -w; j < Z; j++) { if (j + w < Z) q += s[i * Z + j + w]; if (j - w - 1 >= 0) q -= s[i * Z + j - w - 1]; if (j >= 0) d[j * Z + i] = q / (2 * w + 1); } } }, w = Math.max(1, Z / 36 | 0); blur(a, b, w); blur(b, e, w); blur(e, b, w); blur(b, e, w);
  const o = new Uint8Array(N * 2); for (let i = 0; i < N; i++) { const X = i % Z / Z, Y = (i / Z | 0) / Z, dry = tap(S, X * .5 + Y * .22, Y * .9 - X * .35); o[i * 2] = a[i] * (1 - (num ? 0 : sm(.66, .82, dry) * sm(.75, .4, e[i]) * .75)) * 255; o[i * 2 + 1] = Math.min(1, e[i] * 1.35) * 255; } return o;
}

// ── 背景執行緒：收 {id, fn, a:[參數]}，算完把圖交回去 ──
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) { const FN = {atlas: atlasData, noise: noiseData, crack: crackData, glyph: glyphData}; globalThis.onmessage = ({data: m}) => { try { const d = FN[m.fn](...m.a); globalThis.postMessage({id: m.id, d}, [d.buffer]); } catch (e) { globalThis.postMessage({id: m.id, err: String(e)}); } }; }
