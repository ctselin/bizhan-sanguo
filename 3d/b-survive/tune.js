// 守糧寨所有數字。程式裡不寫死，調手感只改這裡。單位：公尺、秒、度。設計文件 design/b-survive.md。
export const T = {
  camp: { w: 40, d: 28, gate: 4, granary: { w: 5, d: 4, hp: 300 }, edge: .75 },
  gates: {                                                                  // zh.js 的方位代號
    east: { ch: '東', x: 20, z: 0, nx: 1, nz: 0, drum: 'drumE' }, west: { ch: '西', x: -20, z: 0, nx: -1, nz: 0, drum: 'drumW' },
    south: { ch: '南', x: 0, z: 14, nx: 0, nz: 1, drum: 'drumS' }, north: { ch: '北', x: 0, z: -14, nx: 0, nz: -1, drum: 'drumN' },
  },
  hero: {
    hp: 100, x: 6, z: 0, move: 5.2, moveFire: 4.4,
    dodge: { sec: .38, dist: 4.5, inv: [.05, .30], cd: .9 },
    kick: { pre: .10, hitEnd: .20, sec: .42, cd: .6, arc: 100, range: 1.8, dmg: 15, knock: 3, fly: .25, bump: 20, wall: 25, down: .8 },
    hurtInv: .5,
  },
  repeater: { rate: 6.5, mag: 24, reload: 1.3, dmg: 11, range: 16, speed: 32, spread: 2, spreadMax: 5, spreadSec: 1, spreadBack: .3, knock: .12, slow: .15, slowSec: .2, recoil: 1.5 },
  // 十矢連弩：卡 #5 換上
  ten: { rate: 2.5, mag: 30, use: 10, arrows: 10, fan: 30, recoil: 5, knock: .2 },
  bow: { min: .15, full: .8, good: [.8, 1], goodMul: 1.5, shake: 1.6, shakeDeg: 6, mag: 6, reload: 1.5, dmg: [30, 110], speed: [26, 44], range: 20, pierce: [1, 4], knock: [.6, 1.4], freeze: .07, swap: .25 },
  jar: { max: 3, start: 2, cd: 1, min: 3, far: 11, tap: 6, sec: .6, r: 2.6, dmg: 60, pool: 4, dps: 14, airR: 3.4, push: 1.5, self: 6 },
  perfect: { at: .45, real: .2, bonus: .25, jam: .4 },
  aim: { assist: 9, turn: 240, touchR: .25, tapBolts: 4, tapRange: 10, tapHalf: 90 },
  // 血量是基本值；每波真正的血量寫在小隊表的 hp（人多一點、血少一點，整波的總血量照定案）
  foes: {
    inf: { hp: 30, speed: 3.2, reach: 1.4, wind: .45, dmg: 8, rec: .75, xp: 1 },
    shield: { hp: 80, shield: 60, speed: 1.9, reach: 1.5, wind: .6, dmg: 12, push: 2, rec: 1.0, xp: 2, turn: 2.6, front: 60, back: 60, show: 1.2, bare: 2.8 },
    archer: { hp: 25, speed: 3.0, flee: 3.6, near: 4, keep: [8.5, 12], see: 14, wind: 1, lock: .25, arrow: 14, dmg: 12, cd: 2.5, rec: .5, xp: 1 },
    bomber: { hp: 20, speed: 4.4, reach: 1.5, wind: .7, r: 2.5, dmg: 25, granary: 40, foes: 60, fuse: .5, kick: 6, xp: 1 },
  },
  weak: 2, cap: 24, slots: 6, ring: 3, stagger: .25,
  corpses: { max: 6, sec: .8 },
  // 出兵時間差：喊話 2.0、圖示 0.8。over：名額差幾個以內就先喊，隊尾在門外等空位（場上永遠不超過 cap）
  lead: { call: 2, icon: .8, rest: 2.5, over: 4 },
  start: { first: 6, again: 3, dist: 24, zoom: 1.2 },
  /* 小隊表：[門, 兵種, 人數, 'g' 衝糧倉]，同一門照順序進（盾在前）。
     gap 兩隊喊話最少隔幾秒；keep 場上剩這麼多人以下就叫下一隊；hp 這一波每種兵的血量。
     經驗：盾兵 2、其他 1，整波總數照定案（18／40／63／79）。test/table.mjs 會驗。 */
  waves: [
    { id: 'w1', ch: '一', parts: ['火', '木'], gap: 6, keep: 3, hp: {}, squads: [[['east', 'inf', 5]], [['west', 'inf', 5]], [['east', 'inf', 4], ['west', 'inf', 4]]] },
    { id: 'w2', ch: '二', parts: ['火', '木', '人'], gap: 3, keep: 12, hp: { inf: 20 }, squads: [
      [['south', 'inf', 9]], [['north', 'shield', 2], ['north', 'inf', 7]], [['east', 'archer', 3], ['east', 'inf', 4]], [['west', 'shield', 2], ['west', 'archer', 2], ['south', 'inf', 7]]] },
    { id: 'w3', ch: '三', parts: ['火', '木', '人'], gap: 3.4, keep: 14, hp: { inf: 16.2, shield: 100, archer: 31.25, bomber: 25 }, squads: [
      [['west', 'bomber', 2, 'g'], ['west', 'inf', 6]], [['north', 'shield', 3], ['north', 'archer', 4], ['north', 'inf', 4]], [['east', 'inf', 5], ['east', 'bomber', 2], ['south', 'inf', 5]],
      [['west', 'bomber', 4, 'g'], ['east', 'archer', 4], ['east', 'inf', 4]], [['south', 'shield', 2], ['south', 'inf', 8], ['north', 'inf', 5]]] },
    { id: 'w4', ch: '四', parts: ['火', '木', '人'], gap: 2.6, keep: 23, over: 8, hp: { inf: 21.1, shield: 120, archer: 37.5, bomber: 30 }, squads: [
      [['east', 'shield', 2], ['east', 'inf', 8], ['south', 'inf', 4]], [['west', 'bomber', 3, 'g'], ['west', 'inf', 5]], [['east', 'inf', 3], ['west', 'inf', 3], ['south', 'archer', 2], ['south', 'inf', 3], ['north', 'archer', 2], ['north', 'inf', 3]],
      [['north', 'shield', 3], ['north', 'archer', 3], ['north', 'inf', 4]], [['south', 'bomber', 3, 'g'], ['east', 'bomber', 3], ['east', 'inf', 8]], [['west', 'shield', 2], ['west', 'archer', 2], ['south', 'inf', 6]]] },
  ],
  stages: ['一', '二', '三', '四', '將'],
  mid: { sec: 12, stand: .6, r: 1.9, cart: [0, -9], spot: [0, -6.7], bun: 30 },
  xp: { need: n => 7 + 3 * n, magnet: 3, max: 90 },
  cards: { slow: .25, slowSec: 3, clear: 8, next: .5, fly: .2, spread: 5, feed: [10, 5], fireRun: 1.3 },
  heard: { cone: 45, sec: .3, bonus: .3, bonusSec: 3 },
  combo: 2.5,
  parts: { rate: .06, max: 6, life: 20, blink: 4, sure: [8, 12], near: 3, buff: 10, fire: .5, burn: 10, burnSec: 3, shieldBurn: 3, wood: 8, rest: 40, restTick: 5, restSec: 3, hint: 4 },
  oil: { r: 3, dmg: 80, pool: 4, dps: 14, hero: 25 },
  loot: { rate: .3, bun: 15 },
  ally: { dmg: 14, cd: 1.5, reach: 2.4, speed: 4.2, see: 7, home: 5 },
  // 場上的東西 [x, z, 轉角度]
  oilAt: [[17.1, -3.6], [-17.1, 3.6], [4.3, 11.4], [-4.3, -11.4], [9.4, -4.6], [-9.4, 4.6]],
  sacksAt: [[12.4, 4.2, 82], [-12.6, -4, 97], [3.4, 8.2, 8], [-4.2, -7.8, -6], [-11, 7.6, 40], [11.4, -8.4, -38]],
  boxesAt: [[[14.8, 9.6, 12], [-15, -9.4, 34], [-7.4, 10.6, 70]], [[8.2, 7.4, 20], [-8.4, -9.8, 50], [15.6, -9.2, 5]], [[-14.6, 9.2, 15], [9.6, 9.4, 60], [7.4, -9.8, 33]], [[-7.2, 8.2, 10], [14.6, 8.4, 44], [-15.2, -8.6, 70]]],
  fireAt: [[16.6, 4.6], [16.6, -6.2], [-16.6, 5.4], [-16.6, -4.8], [5.6, -10.8], [-5.8, 11], [4.1, -3.4], [-4.1, 3.4]],
};
