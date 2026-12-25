// 守糧寨所有數字。程式裡不寫死，調手感只改這裡。單位：公尺、秒、度。設計文件 design/b-survive.md。
export const T = {
  camp: { w: 40, d: 28, gate: 4, granary: { w: 5, d: 4, hp: 300 }, edge: .75 },
  gates: {                                                                  // zh.js 的方位代號
    east: { ch: '東', x: 20, z: 0, nx: 1, nz: 0, drum: 'drumE' }, west: { ch: '西', x: -20, z: 0, nx: -1, nz: 0, drum: 'drumW' },
    south: { ch: '南', x: 0, z: 14, nx: 0, nz: 1, drum: 'drumS' }, north: { ch: '北', x: 0, z: -14, nx: 0, nz: -1, drum: 'drumN' },
  },
  hero: { portrait: .75,
    hp: 100, x: 6, z: 0, move: 5.2, moveFire: 4.4, scale: 1.16,
    dodge: { sec: .38, dist: 4.5, inv: [.05, .30], cd: .9 },
    kick: { pre: .10, hitEnd: .20, sec: .42, cd: .6, arc: 100, range: 1.8, dmg: 15, knock: 3, fly: .25, bump: 20, wall: 25, down: .8 },
    hurtInv: .5,
  },
  repeater: { rate: 6.5, mag: 24, reload: 1.3, dmg: 11, range: 16, speed: 32, spread: 2, spreadMax: 5, spreadSec: 1, spreadBack: .3, knock: .12, slow: .15, slowSec: .2, recoil: 1.5 },
  // 十矢連弩：卡 #5 換上
  ten: { rate: 2.5, mag: 30, use: 10, arrows: 10, fan: 30, recoil: 5, knock: .2, dmg: .66, pierce: 1, through: .43 },          // dmg 每支箭的倍率；完美裝填後穿 1 個，第二個只吃 through
  // 散射弩（off_scatter，帶進來就換掉連弩）：一次三支小箭。貼著打三支全中（一下 30），三公尺內比連弩痛約一成、還會推開人；四公尺外多半只中一支，不到連弩的一半；超過 range 打不到
  scatter: { rate: 2.5, mag: 24, use: 3, arrows: 3, fan: 24, recoil: 4, knock: .5, dmg: .91, range: 8.5, speed: 28 },          // dmg 是連弩一支的倍率（＝10）
  bow: { min: .15, full: .8, good: [.8, 1], goodMul: 1.5, shake: 1.6, shakeDeg: 6, mag: 6, reload: 1.5, dmg: [30, 110], speed: [26, 44], range: 20, pierce: [1, 4], knock: [.6, 1.4], freeze: .07, swap: .25 },
  jar: { early: .4, max: 3, start: 2, cd: 1, min: 3, far: 11, tap: 6, sec: .6, r: 2.6, dmg: 60, pool: 4, dps: 14, airR: 3.4, push: 1.5, self: 6 },
  perfect: { at: .45, real: .2, bonus: .25, jam: .4 },
  aim: { assist: 9, turn: 240, touchR: .25, tapBolts: 4, tapRange: 10, tapHalf: 90 },
  // 血量是基本值；每波真正的血量寫在小隊表的 hp（人多一點、血少一點，整波的總血量照定案）
  foes: {
    inf: { hp: 30, speed: 3.2, reach: 1.4, wind: .45, dmg: 8, rec: .75, xp: 1 },
    shield: { hp: 80, shield: 60, speed: 1.9, reach: 1.5, wind: .6, dmg: 12, push: 2, rec: 1.0, xp: 2, turn: 2.6, front: 60, back: 60, show: 1.2, bare: 2.8 },
    archer: { hp: 25, speed: 3.0, flee: 3.6, near: 4, keep: [8.5, 12], see: 14, blind: 6.5, wind: 1, lock: .25, arrow: 14, dmg: 12, cd: 2.5, rec: .5, xp: 1 },
    bomber: { hp: 20, speed: 4.4, reach: 1.5, wind: .7, r: 2.5, dmg: 25, granary: 40, gspeed: 3.4, gwind: 1.6, foes: 60, fuse: .5, kick: 6, xp: 1 },
  },
  // packed：盾兵後方幾公尺內還有兩個以上的人，就先不畫繞背的線；hush：照那條線繞的時候和之後幾秒，弓手不會開始瞄
  weak: 2, cap: 24, slots: 6, packed: 4, hush: 2, ring: 3, stagger: .25,
  corpses: { max: 6, sec: .8, busy: 14, few: 2, sink: .4 },          // 場上活人超過 busy 時，倒地的最多留 few 個、沉得快一點（省面數）
  // 出兵時間差：喊話 2.0、圖示 0.8。over：名額差幾個以內就先喊，隊尾在門外等空位（場上永遠不超過 cap）
  lead: { call: 2, icon: .8, rest: .5, over: 4 },          // rest 清完一波，隔幾秒喊下一波（有寫 rest 的那一波照自己的）
  start: { first: 4.6, again: 3, dist: 21, zoom: 1.2 }, waveHeal: 12,
  // 鏡頭：[橫式, 直式]。橫式壓低到 42° 看得到臉和兵器；中心往南移一點，南邊才不會少看。直式左右窄，壓到 42° 會變難，所以只壓一半、視角放寬
  view: [12.4, 16.8], cam: { pitch: [42, 48.5], fov: [43, 48], look: [1, .9], ahead: [-.7, -.4], lock: { x: [7.6, 2.2], z: [5, 7.4] } },
  /* 小隊表：[門, 兵種, 人數, 'g' 衝糧倉]，同一門照順序進（盾在前）。
     gap 兩隊喊話最少隔幾秒；keep 場上剩這麼多人以下就叫下一隊；hp 這一波每種兵的血量。
     經驗：盾兵 2、其他 1，整波總數照定案（18／40／63／79）。test/table.mjs 會驗。 */
  waves: [
    { id: 'w1', ch: '一', parts: ['火', '木'], gap: 3, keep: 3, hp: {}, squads: [[['east', 'inf', 5]], [['west', 'inf', 5]], [['east', 'inf', 4], ['west', 'inf', 4]]] },
    { id: 'w2', ch: '二', parts: ['火', '木', '人'], gap: 3, keep: 12, hp: { inf: 20 }, squads: [
      [['south', 'inf', 9]], [['north', 'shield', 2], ['north', 'inf', 7]], [['east', 'archer', 3], ['east', 'inf', 4]], [['west', 'shield', 2], ['west', 'archer', 2], ['south', 'inf', 7]]] },
    { id: 'w3', ch: '三', parts: ['火', '木', '人'], gap: 3.4, keep: 14, hp: { inf: 16.2, shield: 100, archer: 31.25, bomber: 25 }, squads: [
      [['west', 'inf', 6]], [['north', 'shield', 3], ['north', 'archer', 4], ['north', 'inf', 4]], [['west', 'bomber', 2, 'g'], ['west', 'inf', 4]], [['east', 'inf', 5], ['east', 'bomber', 2], ['south', 'inf', 5]],
      [['west', 'bomber', 4, 'g'], ['east', 'archer', 4], ['east', 'inf', 4]], [['south', 'shield', 2], ['south', 'inf', 5], ['north', 'inf', 4]]] },          // 第一隊只有一排步兵：剛拿到弓，一箭就能穿一排
    { id: 'w4', ch: '四', parts: ['火', '木', '人'], rest: 1.5, gap: 2.6, keep: 23, over: 8, hp: { inf: 21.1, shield: 120, archer: 37.5, bomber: 30 }, squads: [
      [['east', 'shield', 2], ['east', 'inf', 8], ['south', 'inf', 4]], [['west', 'bomber', 3, 'g'], ['west', 'inf', 5]], [['east', 'inf', 3], ['west', 'inf', 3], ['south', 'archer', 2], ['south', 'inf', 3], ['north', 'archer', 2], ['north', 'inf', 3]],
      [['north', 'shield', 3], ['north', 'archer', 3], ['north', 'inf', 4]], [['south', 'bomber', 3, 'g'], ['east', 'bomber', 3], ['east', 'inf', 8]], [['west', 'shield', 2], ['west', 'archer', 2], ['south', 'inf', 6]]] },
  ],
  stages: ['一', '二', '三', '四', '將'],
  // 中場一：車停好 next 秒、或拿到弓，就喊第三波；sec 是最多等幾秒
  mid: { sec: 12, next: 1.6, speed: 6.5, stand: .6, r: 1.9, cart: [0, -9], spot: [0, -6.7], bun: 30 },
  // 中場二：力士護臂＋兩罐火油，同時挑戰吼。sec 是最短幾秒，ask 是最多等幾秒（不挑也會打過來）
  mid2: { wait: .8, knock: 1.1, sec: 5, ask: 12, speed: 6.5, jars: 2, heal: 30 },
  /* 敵將鄧茂。三招前 0.45 秒動作一樣，看得懂頭上那個字就先跑；第 0.45 秒才出地上的紅色範圍。
     open 是破綻（受傷 ×2）；gap 每階段兩招之間幾秒；wall 衝去撞到糧倉或木牆多卡幾秒。補兵照張飛喊話的規則走。 */
  boss: {
    hp: 4200, scale: 1.3, r: .55, speed: 3.4, sprint: 6.6, fast: 1.2, enter: 1.5, stages: [.66, .33], gap: [2.2, 2.2, 1.6], ground: .45, learn: .45, near: 9.5, ten: .55, armor: { rate: 75, full: 60, k: .22 }, weak: 2, kneel: 1.5, xp: 4,
    thrust: { wind: .9, lock: .2, len: 12, tip: 2.3, body: .35, w: 1.2, speed: 15, dmg: 28, push: 14, again: .6, open: 1.5, wall: .7, foe: 40, from: .2, tug: [.55, 1, 1.5] },          // tip 槍尖在身體前面幾公尺（槍尖停在 len）；body 主角半個身體；from 從下劈動作的第幾秒開始（.31 落地）；tug 第幾秒往後拔
    sweep: { wind: 1, r: 4.5, arc: 270, dmg: 24, push: 18, near: 3.6 },
    throw: { wind: 1.1, r: 2.2, lock: .55, dmg: 30, gone: 1 },
    adds: { first: 12, every: 14, gates: ['east', 'west', 'north', 'east'], squad: [['inf', 6], ['archer', 2]], max: 17 },
    dist: [14.1, 19.4], far: 16,
  },
  // 打倒以後：慢動作、天亮、追落荒而逃的人，第 15 秒結算
  end: { slow: .25, slowSec: .8, dist: [9.6, 12.2], sunrise: 6, result: 15, flee: 4.4, out: 7, stand: [6.6, 3.6, 215] },          // stand 結算時站哪裡、鏡頭朝幾度
  // 評等門檻：乙、甲、神
  ranks: [5500, 8000, 10500],
  xp: { need: n => 7 + 3 * n, magnet: 3, max: 90 },
  cards: { next: .3, fly: .2, spread: 5, feed: [10, 5], fireRun: 1.3, guard: .22, after: [.35, .5], fireDmg: .7, bigPool: [4, 1.4], ghost: 1, ghostRate: 2 },          // guard 剛打開幾秒內不能選（怕誤按）；after 選完慢動作接回來
  heard: { cone: 45, sec: .3, bonus: .3, bonusSec: 3 },
  combo: 2.5,
  parts: { rate: .06, max: 6, life: 20, blink: 4, sure: [8, 12], near: 3, grab: 2, pull: 13, fit: .75, hints: 3, buff: 10, fire: .5, burn: 10, burnSec: 3, shieldBurn: 3, wood: 8, rest: 40, restTick: 5, restSec: 3, hint: 4, calm: .45, shock: 6, guard: 1, scare: 15 },          // calm：照地上的藍線走（去拼字、繞到盾兵背後）的時候，弓手多瞄幾秒；拼成那一下：震掉 shock 公尺內的箭，guard 秒打不痛，scare 公尺內正在瞄準的弓手要重瞄，貼在身邊的人被推開
  oil: { r: 3, dmg: 80, pool: 4, dps: 14, hero: 25 },
  loot: { rate: .3, bun: 15 },
  ally: { dmg: 14, cd: 1.5, reach: 2.4, speed: 4.2, see: 7, home: 5 },
  // 場上的東西 [x, z, 轉角度]
  oilAt: [[17.1, -3.6], [-17.1, 3.6], [4.3, 11.4], [-4.3, -11.4], [9.4, -4.6], [-9.4, 4.6]],
  sacksAt: [[12.4, 4.2, 82], [-12.6, -4, 97], [3.4, 8.2, 8], [-4.2, -7.8, -6], [-11, 7.6, 40], [11.4, -8.4, -38]],
  boxesAt: [[[14.8, 9.6, 12], [-15, -9.4, 34], [-7.4, 10.6, 70]], [[8.2, 7.4, 20], [-8.4, -9.8, 50], [15.6, -9.2, 5]], [[-14.6, 9.2, 15], [9.6, 9.4, 60], [7.4, -9.8, 33]], [[-7.2, 8.2, 10], [14.6, 8.4, 44], [-15.2, -8.6, 70]], [[8.6, -9.4, 24], [-14.8, 8.8, 60], [12.6, 9.8, 5]]],
  fireAt: [[16.6, 4.6], [16.6, -6.2], [-16.6, 5.4], [-16.6, -4.8], [5.6, -10.8], [-5.8, 11], [4.1, -3.4], [-4.1, 3.4]],
};
