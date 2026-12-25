// A 關可調參數。調手感只動這個檔。時間：秒（動作鐘），距離：公尺，角度：度，停格：毫秒。
// 命中時間不寫在這裡：讀 chars/anim.json（以它為準）。

// 模型：檔案一到，改這裡就換上（檔案不在會自動用替代人偶）
export const MODEL = { hero: 'hero.glb', foot: 'bandit-lod.glb', shield: 'bandit-shield.glb', archer: 'bandit-archer.glb', elite: 'bandit-elite.glb', eliteShield: ['gear/en_shield_elite.glb', 'gear/en_shield_elite_crack.glb', 'gear/en_shield_elite_split.glb'], cape: 'gear/cape_daqin.glb', chest: 'gear/chest_daqin.glb', main: 'gear/main_daqin.glb', mainScale: 1.32, boss: 'chengyuanzhi.glb', bossBlade: 'gear/cyz_dao.glb', guan: 'guanyu.glb', guanBlade: 'gear/gd_dao.glb', zhang: 'zhangfei.glb', zhangBlade: 'gear/zf_mao.glb' };   // 短劍放大一點，手機上才看得清楚刀在哪

// win：[打到人, 揮空] 從第幾秒起可接下一招。free：收招到這裡就能走路或重新起手。side：受力往哪邊（R 往右、L 往左、F 往前、O 往外、U 往上、D 往下）
// react：small 小硬直｜stun 硬直｜down 擊倒｜launch 挑空｜slam 砸地彈起。push 推幾公尺、up 離地高度。lv 特效等級、fs 音量等級
export const MOVES = {
  L1: { clip: 'atk1', win: [.19, .24], free: .30, move: .7, shape: 'fan', r: 1.9, deg: 100, max: 3, dmg: 40, poise: 12, react: 'small', stun: .25, push: .3, side: 'R', stop: 45, shake: '', lv: 1, sw: 1, light: 1, sweep: 1 },
  L2: { clip: 'atk2', win: [.18, .23], free: .29, move: .6, shape: 'fan', r: 1.9, deg: 100, max: 3, dmg: 45, poise: 12, react: 'small', stun: .25, push: .3, side: 'L', stop: 45, shake: '', lv: 1, sw: 1, light: 1, sweep: 1 },
  L3: { clip: 'atk3', win: [.22, .28], free: .36, move: .8, shape: 'fan', r: 2.1, deg: 160, max: 5, dmg: 60, poise: 20, react: 'stun', stun: .35, push: .75, back: 1, side: 'R', stop: 65, shake: 's', lv: 2, sw: 2, light: 1, sweep: 1 },
  L4: { clip: 'atk4', free: .50, move: 5, pierce: 1, shape: 'line', r: 1.9, w: .6, dmg: 110, poise: 40, react: 'down', push: 3.2, up: 1.2, side: 'F', stop: 150, cap: 175, shake: 'm', lv: 4, sw: 3, far: { reach: 10, move: 8 } },
  掃: { clip: 'spin', win: [.30, .36], free: .46, move: .3, shape: 'circle', r: 2.8, dmg: 80, poise: 35, react: 'stun', stun: .4, push: 2, side: 'O', stop: 80, shake: 'm', lv: 2, sw: 3, tp: 2.8 },
  千軍: { clip: 'heavy', free: .60, move: 0, armor: [.1, .34], shape: 'ring', r: 4.5, r2: 5.5, dmg: 130, poise: 60, react: 'down', push: 3.8, up: 1.6, side: 'O', stop: 165, cap: 175, shake: 'l', lv: 4, sw: 3, tp: 2.9, breaks: 1, ground: 1 },
  兩斷: { clip: 'heavy', speed: 1.15, free: .52, move: .9, armor: [.1, .295], shape: 'fan', r: 2.6, deg: 40, dmg: 170, poise: 80, react: 'slam', up: 1.1, push: .8, side: 'D', stop: 165, cap: 175, shake: 'l', lv: 4, sw: 3, breaks: 1, ground: 1 },
  沖天: { clip: 'launch', free: .5, move: .5, shape: 'fan', r: 2.4, deg: 120, dmg: 80, poise: 50, react: 'launch', side: 'U', stop: 90, cap: 160, shake: 'm', lv: 3, sw: 3, chase: [.24, .56] },
  劈: { clip: 'heavy', free: .60, move: .5, armor: [.1, .34], shape: 'fan', r: 2.2, deg: 60, dmg: 120, poise: 45, react: 'down', push: 2.8, up: .2, side: 'F', stop: 95, shake: 'm', lv: 3, sw: 3, ground: 1 },
  掄起: { clip: 'launch', free: .5, move: 1, armor: [0, .24], shape: 'fan', r: 2.6, deg: 140, dmg: 150, poise: 70, react: 'launch', side: 'U', stop: 120, shake: 'm', lv: 3, sw: 3, breaks: 1, chase: [.24, .56] },
  衝鋒: { clip: 'atk1', win: [.19, .24], free: .30, move: 3.5, shape: 'fan', r: 1.9, deg: 100, max: 3, dmg: 70, poise: 25, react: 'stun', stun: .35, push: 1.2, side: 'F', stop: 70, shake: 's', lv: 2, sw: 2, light: 1 },
  反擊: { clip: 'atk2', free: .28, move: 0, invuln: [0, .28], shape: 'fan', r: 2.3, deg: 120, dmg: 150, poise: 60, react: 'stun', stun: .5, push: .6, side: 'F', stop: 120, shake: 'm', lv: 3, sw: 2, blink: 6 },
  以牙還牙: { clip: 'heavy', from: .15, free: .60, move: 2.6, invuln: [0, .19], shape: 'fan', r: 2.6, deg: 90, dmg: 120, poise: 100, react: 'down', push: 4.2, up: 1.5, side: 'F', stop: 170, cap: 175, shake: 'l', lv: 4, sw: 3, breaks: 1, ground: 1 },
  從: { clip: 'airAtk', win: [.14, .14], shape: 'ball', r: 1.8, dmg: 35, poise: 10, react: 'air', side: 'L', stop: 40, shake: '', lv: 1, sw: 1 },
  天: { clip: 'airAtk', win: [.14, .14], shape: 'ball', r: 1.8, dmg: 35, poise: 10, react: 'air', side: 'R', stop: 40, shake: '', lv: 1, sw: 1 },
  而: { clip: 'airAtk', win: [.14, .14], shape: 'ball', r: 1.8, dmg: 40, poise: 10, react: 'air', side: 'L', stop: 45, shake: 's', lv: 2, sw: 2 },
  降: { clip: 'airSlam', free: .55, dmg: 160, ring: { r: 3.2, dmg: 100, push: 2.5, up: .6 }, weak: .7, poise: 90, react: 'slam', up: .8, push: 0, side: 'D', stop: 170, cap: 175, shake: 'l', lv: 5, sw: 3, ground: 1 },
};
// 無雙「萬眾一心」：special 這個動作有六個命中點。前五下把人往身邊拉，最後一下全部轟飛
export const MUSOU = { need: 100, again: .27, r: 4.5, rEnd: 6, dmg: 60, end: 300, stop: 50, stopEnd: 160, wind: .4, words: { 0: '萬', 2: '眾', 4: '一', 5: '心' } };
// 關羽的軍令：全關一次。sec 倒數、hint 幾秒後出按法、min 場上至少幾人才發
// 第一波那個動作很慢的兵：tell 舉刀多久、wait 快砍下來時時間放慢最多等幾秒、tries 沒擋到最多再來幾次。按了「擋」就一定是完美格擋
export const SLOW = { tell: 1.7, k: .1, wait: 1.8, tries: 6, dmg: 30 };
export const ORDER = { sec: 8, hint: 1.5, calm: 2.2, min: 2, list: ['橫掃千軍', '一刀兩斷', '勢如破竹', '一飛沖天'], dmg: 250, r: 5, fast: 1.5, ink: 20, heal: 100, rank: 50 };
// 第三波的東西。jars 油罈、carts 糧車 [x, z, 轉幾度(弧度)]；top 糧車站人的高度；boom 爆炸
export const PROPS = {
  jars: [[-3.6, -18.4], [3.9, -19.8], [-8.4, -19.2], [8.6, -23.4], [.4, -25.4]], carts: [[-6.6, -22.6, .55], [5.9, -24.6, -.75]], top: 1.42, bossJars: [[-7.4, -17.6], [7.6, -25]],
  jar: { r: .42, kick: 12, up: 3.4, aim: 9, half: 42, fuse: .85 }, boom: { r: 3.3, dmg: 170, push: 4.2, up: 1.4, cut: 30 }, roll: { tell: 1.5, speed: 12.5, half: 1.45, dmg: 160, len: 24 },
};
// 換上的武器：打擊力、快慢、多長、第四下加成（數字照 gear.json，開場的短劍＝1）
export const WEAPON = { main_daqin: { dmg: 1, speed: 1, reach: 0, fourth: 1, scale: 1.32, blade: [.14, .9] }, main_han: { dmg: .85, speed: 1.2, reach: .2, fourth: 1.2, scale: 1.12, blade: [.12, .95] },
  // 雙刀：右手砍中，左手 t 秒後再補一刀（連擊多一下）。一刀很輕、手短一點
  main_twin: { dmg: .62, speed: 1.4, reach: -.1, fourth: 1, scale: 1.4, blade: [.1, .69], hands: 2, echo: { t: .07, dmg: .45 } },
  // 鐵瓜錘：招式表另外算（在下面）。第三下和「劈」直接敲破盾；敲到盾牆，整面牆站不穩，哪個成語都能破
  main_hammer: { dmg: 1.3, speed: 1, reach: .15, fourth: 1, scale: 1.1, blade: [.4, .93], smash: true, tier: { L3: 'heavy' } },
};
{
  const up = { '': 's', s: 'm', m: 'l', l: 'l' }, K = { light: .78, heavy: .88, push: 1.4, r: 1.12, stop: 1.25 }, M = WEAPON.main_hammer.moves = {};
  for (const [k, m] of Object.entries(MOVES)) { M[k] = { ...m, speed: (m.speed || 1) * (m.light ? K.light : K.heavy), push: (m.push || 0) * K.push, stop: Math.min(175, Math.round(m.stop * K.stop)), cap: 175, lv: Math.min(5, m.lv + 1), sw: 3, shake: up[m.shake] }; if (m.shape === 'circle' || m.shape === 'ring') M[k].r = m.r * K.r; if (m.ring) M[k].ring = { ...m.ring, r: m.ring.r * K.r, push: m.ring.push * K.push }; }
  for (const k of ['L3', '劈']) Object.assign(M[k], { breaks: 1, light: 0 });
}
// 結算能換的裝備：肩甲把完美格擋從 200 放寬到 230 毫秒
export const GEAR = { parry: 230, shield: { guard: .7 } };      // shield：左手拿盾，擋一下少掉三成架勢（gear.json 的 -30）
// 結算分數。人、時間（快 1 秒幾分）、連擊、招式種類、軍令、完美格擋／閃避、氣勢每秒、被打
export const SCORE = { man: 100, boss: 3000, par: 240, sec: 20, secMax: 2400, hit: 30, hitMax: 60, move: 300, order: 400, fast: 300, parry: 100, dodge: 80, most: 20, rank: [0, 5, 10, 20, 40], rankSec: 30, hurt: 100, grade: [8000, 13000, 18000] };
// 續關存檔裡每個數字最多多少（超過就當壞掉、壓回上限）；MEN 是敵將之前最多會有幾個人
export const RUNMAX = { sec: 36000, kills: 200, extra: 200, hits: 9999, parry: 9999, pdodge: 9999, order: 2, musou: 99, best: 9999, words: 999 };
// 重擊、終結、完美格擋要一眼分得出來（特效的框在 core/fx.js：橘色一層、紅黃兩層、青色四角星）
//   heavy 重擊：短短一頓，鏡頭往刀的方向頂一下，敵人貼著地滑出去
//   finish 終結：停最久、之後慢動作、鏡頭壓低靠近，敵人高高飛起來，旁邊的人嚇退一步
//   parry 完美格擋：鏡頭不晃，畫面往裡縮一下；全場停住，出手的人手被彈開，旁邊的人愣住
export const TIER = {
  of: { 掃: 'heavy', 劈: 'heavy', 沖天: 'heavy', 掄起: 'heavy', 反擊: 'heavy', L4: 'finish', 千軍: 'finish', 兩斷: 'finish', 以牙還牙: 'finish', 降: 'finish' },
  heavy: { kick: .2, punch: 0 }, finish: { slow: .22, sec: .32, gap: 1.6, awe: 5.5, back: .45 }, parry: { punch: -7, sec: .34, awe: 9, back: .6 },
};
export const RULE = {
  buffer: { L: .2, H: .2, D: .25, B: .25 }, tail: .12,                 // 緩衝；連段窗口開到總長再加這麼久
  turn: .08, stopAt: 1.4, snap: 2.5,                                    // 預備前 80 毫秒轉向；停在離目標 1.4；要走的路超過「位移×2.5」就不吸附
  stopMore: 10, stopKill: 30, stopCap: 120, stopArmor: 30, stopLate: 40, // 停格：多一人、擊殺、一般上限、霸體；同一揮後來才掃到的人
  charge: { pose: .15, full: .45, max: .9 },
  dodge: { dist: 3.6, inv: [.04, .30], perfect: [.04, .20], out: .30, dash: .20, lock: .35 },
  pd: { slow: .25, sec: .5, counter: .6 }, parry: { stop: 150, slow: .12, sec: .42, counter: .6, stun: .9 },
  guard: { max: 100, regen: 25, wait: 1, front: 75, slide: .4, stop: 60, broken: .9, walk: 2 },
  hurt: { stun: .32, inv: .4, dodgeAt: .16 }, recoil: .3,
  air: { fly: .12, hang: 1.2, up: 3, gap: 1.15, vy: 9 }, gravity: 20,
  target: { stick: 60, far: 6, front: 90, near: 4, lose: 5 },
  combo: 2, crowd: 4.5, crowdN: 4,
  rank: { idiom: [25, 10, 4], pd: 30, parry: 35, air: 8, light: 3, weak: 30, decay: 16 },
};
export const HERO = { hp: 1000, run: 5.6, accel: .12, turn: 720 };
export const FOE = {
  foot: { hp: 150, poise: 12, run: 3.2, walk: 2, cool: [2.5, 4], reach: 2, atk: { tell: .55, rec: .7, dmg: 60, guard: 15, range: 2.05, half: 50 } },
  shield: { hp: 260, poise: 60, run: 2.6, walk: 1.8, turn: 180, cool: [4, 6], reach: 3.1, shield: 1, front: 60, back: 1.3, atk: { tell: .65, rec: .9, dmg: 80, guard: 30, dash: 2.5, dashT: .22, knock: 2 } },
  // 第三波的盾兵隊長：盾要破兩次。撞完接一刀
  elite: { hp: 520, poise: 90, run: 2.6, walk: 1.8, turn: 180, cool: [3, 4.5], reach: 3.1, shield: 2, front: 60, back: 1.3, atk: { tell: .6, rec: .9, dmg: 100, guard: 30, dash: 2.5, dashT: .22, knock: 2 }, then: { tell: .45, rec: .8, dmg: 80, guard: 20, range: 2.2, half: 60 } },
  archer: { hp: 85, poise: 10, run: 3.5, walk: 2.4, cool: [1.5, 3], keep: [9, 14], fear: 5, warn: .42, last: 5, atk: { tell: 1.45, lock: .4, rec: 1.3, dmg: 50, guard: 10, speed: 28 } },
};
// ── 敵將程遠志 ──。kind：block 白光可以擋、red 紅光要閃。tell 預備；hit 判定多久；rec 收招；pose 動作停在第幾秒蓄勢；lock 出手前多久不再轉向
export const BOSS = {
  hp: 3200, posture: 200, regen: 15, regenWait: 3, scale: 1.1, r: .45, half: .5, keep: 4.4, walk: 2.3, run: 4.6, phase2: 1.15, fake: .35, wait: [[1.6, 2.4], [1, 1.6]], comboP: .25, armorStop: 30, bigStop: 70, breakT: 4, breakDmg: 1.5, backDmg: 1.3, lift: 1.6,
  cut: { 完美格擋: 50, 以牙還牙: 60, 兩斷: 40, 掄起: 35, 千軍: 30, 降: 45, L4: 20, 沖天: 20, 反擊: 20, 無雙: 20, 炸: 30, 合擊: 60, 劈: 12, 掃: 8, def: 3 },
  moves: {
    橫掃: { zh: '橫掃！', en: 'Sweep!', kind: 'block', clip: 'poleAtk3', pose: .12, tell: .8, second: .65, hit: .12, rec: .9, r: 3.4, deg: 240, dmg: 180, guard: 40, push: 2.2, lock: .2, turn: 4 },
    突刺: { zh: '突刺！', en: 'Thrust!', kind: 'block', clip: 'poleAtk4', pose: .08, tell: .7, hit: .2, rec: 1, dash: 7, w: 1.4, reach: 1.9, dmg: 200, guard: 45, push: 2.6, lock: .2, turn: 7 },
    跳劈: { zh: '跳劈！', en: 'Leap!', kind: 'red', clip: 'poleHeavy', pose: .2, tell: 1.1, up: .5, aim: .7, hit: .12, rec: 1.3, r: 3.5, h: 1.7, far: 9, dmg: 260, guard: 0, push: 2.4 },
  },
  pick: [[3, { 橫掃: 60, 跳劈: 40 }], [7, { 突刺: 45, 跳劈: 30, 橫掃: 25 }], [99, { 突刺: 50, 跳劈: 50 }]],
  men: 4, late: 9, more: 2, moreEvery: 20,
  soft: .8,      // 輸過才變簡單（不告訴玩家）：倒過一次，二階只來先進場的那兩個；倒過兩次以上，敵將傷害再乘這個，只到這裡
};
export const RING = { radii: [2.2, 4, 6.5], melee: 2, ranged: 1, gap: .45, breath: .7 };
export const MAX_FOES = 10;
// 鏡頭：設計稿是距 6.5、俯 22 度；實際看人太小、敵人被主角擋住，改近一點、高一點
// side：打鬥時鏡頭偏開幾度（主角在左、敵人在右，看得到他被打）；mid：畫面中心往敵人移幾公尺；word：成詞大字的中心在畫面上方幾成
// 打中時的漫畫大字（美式漫畫的 BAM!，畫的部分在 core/fx.js 的 boom）：一次一個，放在畫面上方空處，0.26 秒就消失
// tall：直式的大小和位置（乘在原本的數字上）。只有這幾種時候出，平常小刀不出：last 連斬最後一刀；fly 重擊真的把人打飛；parry 完美格擋；broke 破防；musou 無雙最後一下
export const COMIC = { on: true, sec: .26, tall: { k: .95, x: .8, y: 1.3 }, last: { L4: '斬' }, fly: { 劈: '砰', 沖天: '砰', 掄起: '砰', 千軍: '轟', 兩斷: '轟', 以牙還牙: '轟', 降: '轟' }, parry: '鏘', broke: '破', musou: '轟', kind: { 鏘: 'parry', 轟: 'finish', 斬: 'finish', 破: 'finish' } };
export const CAM = { dist: 5.2, pitch: 16, fov: 58, look: 1.4, left: .55, side: 26, mid: .7, tall: { dist: 6.2, pitch: 18, fov: 72, look: 1.2, left: .2 } };
// wide：4.5 公尺內圍了 n 人以上就退後一點，人少了等 hold 秒才靠回來（不會一直前後晃）
CAM.wide = { n: 3, dist: .6, pitch: 2, tall: 1, hold: .8 };
// low：終結技、橫掃打中 n 人以上時壓低靠近（構圖照定案圖：地平線在上面三分之一、敵人飛在天空前面）。in 進、dur 停、out 拉回，gap 兩次至少隔幾秒
CAM.low = { n: 3, dist: 3.15, pitch: 6, fov: 60, look: 1.2, in: .1, dur: .5, out: .42, gap: 1.6, tall: { dist: 6.1, pitch: 8, fov: 74, look: 1.3 }, on: ['千軍', '兩斷', 'L4', '以牙還牙', '掄起'] };
export const SEE = { keep: .38, r: .5, gap: .9 };      // 擋住主角的東西：留下幾成、圈多大（畫面高的倍數）、比主角近多少公尺才淡
CAM.boss = { dist: 6.6, pitch: 13, fov: 58, look: 1.4, left: .55, side: 30, open: 50, tall: { dist: 7.4, pitch: 16, fov: 72, look: 1.2, left: .15 } };
export const WORD = { 勢如破竹: 1, 一刀兩斷: 1, 橫掃千軍: 1, 一飛沖天: 1, 從天而降: 1, 以牙還牙: 1, 反擊: 1, 掄起: 1 };
// 場地：一段 20 公尺，往 −z 走。拒馬在兩段之間
export const FIELD = { x: 12, start: 27, gates: [7, -13], end: -30 };
// 每一波分幾組：when＝場上剩幾人時放下一組；list＝[兵種, 幾個, 從哪裡來（每人一個字母：f 前方、l 左、r 右、m 土坡）]
export const WAVES = {
  wave1: { zone: 0, sets: [{ when: 0, list: [['lead', 1, 'f'], ['foot', 2, 'f']] }, { when: 1, list: [['foot', 5, 'fflrf']] }] },
  wave2: { zone: 1, meat: 1, sets: [{ when: 0, list: [['shield', 1, 'f'], ['foot', 2, 'lr'], ['archer', 1, 'm']] }, { when: 2, list: [['foot', 2, 'lr'], ['shield', 1, 'f'], ['archer', 1, 'm']] }] },
  // 第三波「糧車」：①油罈＋站在糧車上的弓手 ②盾兵隊長、軍令 ③著火的糧車衝過來、無雙
  wave3: { zone: 2, meat: 1, sets: [{ when: 0, list: [['foot', 2, 'fl'], ['archer', 2, 'c']] }, { when: 1, ev: 'elite', list: [['elite', 1, 'f'], ['shield', 1, 'r'], ['foot', 2, 'lf']] }, { when: 1, ev: 'cart', list: [['foot', 4, 'flrf']] }] },
  more: { zone: 1, meat: 1, sets: [{ when: 0, list: [['foot', 4, 'fflr'], ['shield', 2, 'f'], ['archer', 1, 'm']] }, { when: 2, list: [['foot', 4, 'flrf'], ['archer', 1, 'm']] }] },
};
// 三波和程遠志之間的三段（mid.js）。cam：每段自己的鏡頭；rest：打完三段去找敵將時，血至少補到這麼多；quiet：破牆之後安靜幾秒才下戰書
export const MID = {
  rest: 750, quiet: 3.4,
  cam: { chase: { dist: 5.9, pitch: 15, fov: 64, look: 1.3, left: .35, tall: { dist: 6.8, pitch: 18, fov: 74, look: 1.2, left: .1 } }, ring: { dist: 6.5, pitch: 30, fov: 62, look: .9, left: 0, tall: { dist: 7.7, pitch: 34, fov: 74, look: .8, left: 0 } }, wall: { dist: 5.9, pitch: 17, fov: 60, look: 1.5, left: .5, tall: { dist: 7, pitch: 19, fov: 74, look: 1.3, left: .15 } } },
  // 車：hp 血；cut 砍到幾成停下來、guards 跳下來的兵；gap [離多遠以內, 每秒幾公尺]（主角跑 5.6；離太遠就停下來等，車永遠看得到）；衝鋒打中 ×dash；drag 被砍中時慢多少；guarded 護車的人還在時傷害剩幾成；jam 第一次跑了幾秒會自己卡住、卡多久（第一次一定追得到）；end 跑到哪裡會自己翻車
  chase: { hp: 900, cut: [.68, .34], guards: [['foot', 'foot', 'foot'], ['foot', 'shield', 'foot', 'foot']], pass: 11, gap: [[2.6, 5.4], [5, 4.9], [7.5, 3.6], [9.5, 1.4], [99, 0]], dash: 2, drag: .35, guarded: .45, stop: 9, jam: 6, jamT: 4.5, end: 22.5, jar: { every: 1.9, tell: 1.15, r: 1.7, dmg: 70 } },
  // 圈：n 幾個人、r 圈多大；calls 喊幾次，前 teach 次大字＋箭頭＋英文，之後只有大字，最後 ear 次只有聲音和一個小字（連錯兩次，箭頭會回來）；一半時間內砍到算秒懂；tell 從喊到砍下來幾秒（教的時候、之後、最後兩次）；gap 兩次之間；last 橫掃千軍等幾秒。人被打光了會一直補，喊完為止（補的人不算分）
  ring: { n: 8, r: 4.9, close: 3.1, intro: 3.3, calls: 10, teach: 3, ear: 2, fast: .5, tell: [2, 1.7, 1.6], gap: [.6, .45], dmg: 35, guard: 15, last: 7 },
  // 牆：words 依序要打的成語和牆上的字；out 每破一層飛走幾個（最後一層全部）；near 停在多近；every 隔多久推一次、tell 預備、dash 推幾公尺；open 被完美格擋後站不穩多久；help 卡多久關羽來幫忙
  wall: { men: 6, step: .95, words: [['勢如破竹', '破', 'orange'], ['一刀兩斷', '斷', 'cyan'], ['一飛沖天', '天', 'gold'], ['橫掃千軍', '掃', 'white']], out: [1, 1, 1], near: 2.5, turn: 1.3, first: 3.2, every: 3.6, tell: .8, dash: 2.6, dashT: .24, dmg: 80, guard: 30, open: 1.8, regroup: .95, help: 13 },
};
const MIDMEN = 3 + MID.chase.guards.flat().length + MID.ring.n * 2 + MID.wall.men;      // 被包圍時補進來的人算 extra，不在這裡面
export const MEN = MIDMEN + [WAVES.wave1, WAVES.wave2, WAVES.wave3].flatMap(w => w.sets).flatMap(q => q.list).reduce((a, l) => a + l[1], 0);
