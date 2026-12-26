// 纯数据表：平衡性数值都在这里改。
export const RARITY = [
  { n: '破旧', c: '#a8a294', m: 1.00, aff: 0 },
  { n: '改良', c: '#7fc063', m: 1.14, aff: 1 },
  { n: '精制', c: '#55a9ec', m: 1.30, aff: 2 },
  { n: '军用', c: '#b97af0', m: 1.50, aff: 3 },
  { n: '传奇', c: '#ff9c33', m: 1.75, aff: 3 },
];

export const MATS = {
  scrap: { n: '废铁', c: '#b9aa92' },
  cloth: { n: '布料', c: '#c98d5a' },
  elec:  { n: '电子件', c: '#58c7b4' },
  chem:  { n: '化学品', c: '#a7d048' },
  core:  { n: '能量核心', c: '#ff8a3c' },
};

export const AMMO = {
  light:  { n: '轻弹', max: 300, box: 36 },
  shell:  { n: '霰弹', max: 60, box: 9 },
  heavy:  { n: '重弹', max: 240, box: 26 },
  energy: { n: '燃料电池', max: 260, box: 34 },
  boom:   { n: '榴弹', max: 24, box: 4 },
};

// dmg 单发, rate 发/秒, spread 弧度, speed 米/秒, range 米
export const WEAPONS = {
  pistol:   { n: '生锈手枪', dmg: 15, rate: 4.6, mag: 12, reload: 1.0, spread: .035, speed: 38, range: 20, ammo: null, snd: 'pistol', d: '备用弹无限的老伙计' },
  revolver: { n: '左轮', dmg: 46, rate: 2.3, mag: 6, reload: 1.5, spread: .02, speed: 46, range: 24, ammo: 'light', use: 2, knock: 5, snd: 'heavy', d: '一枪一个，慢而重' },
  smg:      { n: '冲锋枪', dmg: 11, rate: 13, mag: 32, reload: 1.4, spread: .11, speed: 38, range: 16, ammo: 'light', snd: 'smg', d: '泼水一样的火力' },
  shotgun:  { n: '泵动霰弹枪', dmg: 13, rate: 1.5, mag: 6, reload: 1.9, spread: .26, pellets: 8, speed: 36, range: 11, ammo: 'shell', knock: 6, snd: 'shotgun', d: '贴脸时说一不二' },
  sawn:     { n: '双管短喷', dmg: 14, rate: 3.6, mag: 2, reload: 1.15, spread: .36, pellets: 11, speed: 34, range: 8.5, ammo: 'shell', knock: 9, snd: 'shotgun', d: '两发清场，然后祈祷' },
  rifle:    { n: '突击步枪', dmg: 20, rate: 8.2, mag: 30, reload: 1.7, spread: .05, speed: 44, range: 24, ammo: 'heavy', snd: 'rifle', d: '旧军队的标准答案' },
  sniper:   { n: '反器材步枪', dmg: 145, rate: 1.0, mag: 5, reload: 2.3, spread: .004, speed: 75, range: 40, pierce: 4, ammo: 'heavy', use: 4, knock: 9, snd: 'sniper', d: '穿透一整排目标' },
  lmg:      { n: '轻机枪', dmg: 18, rate: 11, mag: 90, reload: 3.4, spread: .1, speed: 42, range: 24, ammo: 'heavy', slow: .78, snd: 'rifle', d: '开火时移动变慢，但停不下来' },
  crossbow: { n: '钢筋弩', dmg: 78, rate: 1.5, mag: 1, reload: .75, spread: .01, speed: 36, range: 28, pierce: 2, ammo: null, knock: 7, snd: 'bow', d: '工地遍地是箭，弹药无限' },
  flamer:   { n: '火焰喷射器', dmg: 7, rate: 20, mag: 100, reload: 2.4, spread: .2, speed: 13, range: 7.5, pierce: 99, ammo: 'energy', burn: 1, kind: 'flame', snd: 'flame', d: '点燃一切挡路的东西' },
  launcher: { n: '榴弹发射器', dmg: 105, rate: 1.4, mag: 4, reload: 2.5, spread: .03, speed: 22, range: 18, ammo: 'boom', boom: 3.1, snd: 'launch', d: '大范围爆炸，别打脚下' },
  tesla:    { n: '特斯拉线圈', dmg: 24, rate: 5, mag: 40, reload: 2.0, spread: 0, range: 10, ammo: 'energy', use: 1, kind: 'tesla', chain: 3, snd: 'zap', d: '自动锁定前方目标并连锁' },
  laser:    { n: '脉冲激光枪', dmg: 27, rate: 6.4, mag: 28, reload: 1.6, spread: .012, speed: 70, range: 26, pierce: 1, ammo: 'energy', snd: 'laser', d: '从机器人身上拆下来的' },
};

// 职业武器。hold 架势；quiet 不惊动远处敌人
Object.assign(WEAPONS, {
  katana:   { n: '双持武士刀', dmg: 40, rate: 3.3, mag: 1, reload: .01, kind: 'melee', reach: 2.5, arc: 1.15, knock: 6, ammo: null, hold: 'dual', quiet: 1, snd: 'slash', d: '两刀一组，第三刀双刀交叉。能劈开飞来的子弹' },
  saber:    { n: '弯刀', dmg: 62, rate: 2.3, mag: 1, reload: .01, kind: 'melee', reach: 2.75, arc: 1.6, knock: 8, ammo: null, hold: 'dual', quiet: 1, snd: 'slash', d: '慢一些，但一刀扫过半圈' },
  knives:   { n: '飞刀', dmg: 27, rate: 4.4, mag: 9, reload: .8, spread: .02, speed: 34, range: 15, pierce: 1, ammo: null, hold: 'dual', quiet: 1, snd: 'throw', d: '安静、能穿透，用不完' },
  staff:    { n: '脉冲法杖', dmg: 24, rate: 4.6, mag: 22, reload: 1.2, spread: .05, speed: 21, range: 19, kind: 'orb', home: 1, ammo: null, hold: 'staff', snd: 'cast', c: 0x2ab8f4, d: '光弹会自己追上目标' },
  starstaff:{ n: '星爆法杖', dmg: 66, rate: 1.5, mag: 6, reload: 1.7, spread: .02, speed: 19, range: 17, kind: 'orb', home: 1, boom: 2.3, ammo: null, hold: 'staff', snd: 'cast', c: 0xff9a3a, d: '光弹命中后炸开一片' },
  prism:    { n: '棱镜法杖', dmg: 14, rate: 3.6, mag: 16, reload: 1.4, spread: .2, pellets: 4, speed: 26, range: 14, pierce: 1, kind: 'orb', ammo: null, hold: 'staff', snd: 'cast', c: 0xb07aff, d: '一次射出四道穿透的光棱' },
});

/** 职业：base 初始属性，grow 每升一级增加，start 开局武器，arms 会搜到的武器，skills 两个主动技能（第二个 3 级解锁） */
export const CLASSES = {
  soldier:  { n: '特种部队', d: '枪械专家，最能扛。', base: { hp: 125, sta: 100, mana: 50, armor: 10, staR: 22, manaR: 1.6 }, grow: { hp: 8, sta: 2, mana: 2, dmg: .01 }, start: ['rifle', 'pistol'], skills: ['frag', 'strike'],
    arms: ['revolver', 'smg', 'shotgun', 'sawn', 'rifle', 'rifle', 'sniper', 'lmg', 'crossbow', 'flamer', 'launcher', 'laser'] },
  assassin: { n: '冷兵器刺客', d: '跑得最快，贴身双刀。', base: { hp: 100, sta: 140, mana: 60, armor: 6, staR: 32, manaR: 2, spd: .1, crit: .1, leech: 1 }, grow: { hp: 6, sta: 5, mana: 2, crit: .005 }, start: ['katana', 'knives'], skills: ['blink', 'fan'],
    arms: ['katana', 'katana', 'saber', 'saber', 'knives', 'smg', 'revolver', 'crossbow', 'sawn'] },
  mage:     { n: '科技法师', d: '身板薄，法力深，范围控场。', base: { hp: 85, sta: 85, mana: 130, armor: 2, staR: 20, manaR: 5 }, grow: { hp: 6, sta: 2, mana: 8, skill: .04 }, start: ['staff', null], skills: ['nova', 'storm'],
    arms: ['staff', 'staff', 'starstaff', 'starstaff', 'prism', 'prism', 'laser', 'tesla', 'flamer'] },
};
export const SEX = { m: { n: 'Kai', t: '男' }, f: { n: 'Rin', t: '女' } };
/** 主动技能：cost 消耗 [精力或法力, 数量]，cd 冷却秒数 */
export const SKILLS = {
  frag:   { n: '手雷', cost: ['sta', 35], cd: 3.5, d: '向目标扔出破片手雷' },
  strike: { n: '空袭', cost: ['mana', 40], cd: 14, d: '呼叫一轮轰炸，沿瞄准方向犁过去' },
  blink:  { n: '影袭', cost: ['sta', 45], cd: 5, d: '瞬移连斩最近的 4 个敌人，期间无敌' },
  fan:    { n: '刀阵', cost: ['mana', 30], cd: 9, d: '向四周甩出两圈飞刀' },
  nova:   { n: '冰环', cost: ['mana', 32], cd: 5, d: '冻伤周围的敌人，定住 2 秒' },
  storm:  { n: '雷暴', cost: ['mana', 60], cd: 12, d: '在目标处撕开引力井，吸住敌人并不断落雷' },
};
export const SKILL2_LV = 3;

export const SLOTS = { head: '头部', body: '护甲', feet: '鞋靴', gadget: '挂件' };
// base 属性：数值随物品等级、稀有度、升级提升
export const GEAR = {
  bucket:  { n: '铁桶头盔', slot: 'head', s: { armor: 6 } },
  goggles: { n: '焊工护目镜', slot: 'head', s: { armor: 3, crit: .04 } },
  gasmask: { n: '防毒面具', slot: 'head', s: { armor: 4, tox: .3 } },
  jacket:  { n: '皮夹克', slot: 'body', s: { armor: 6, hp: 10 } },
  plate:   { n: '车门胸甲', slot: 'body', s: { armor: 15, spd: -.04 } },
  vest:    { n: '战术背心', slot: 'body', s: { armor: 8, reload: .08 } },
  boots:   { n: '工装靴', slot: 'feet', s: { armor: 3, spd: .05 } },
  runners: { n: '破洞跑鞋', slot: 'feet', s: { spd: .09 } },
  greaves: { n: '钢板护腿', slot: 'feet', s: { armor: 9, hp: 8 } },
  magnet:  { n: '回收磁铁', slot: 'gadget', s: { magnet: .6, salvage: .12 } },
  scope:   { n: '破损瞄具', slot: 'gadget', s: { crit: .05, critd: .15 } },
  battery: { n: '过载电池', slot: 'gadget', s: { rate: .07 } },
  charm:   { n: '幸存者合影', slot: 'gadget', s: { hp: 18, luck: .3 } },
};

// 词条：[最小, 最大]；f 为显示方式 p=百分比 n=数字
export const AFFIX = {
  dmg:     { n: '伤害', r: [.08, .16], f: 'p', w: 1, g: 1 },
  rate:    { n: '射速', r: [.06, .12], f: 'p', w: 1 },
  crit:    { n: '暴击率', r: [.04, .09], f: 'p', w: 1, g: 1 },
  critd:   { n: '暴击伤害', r: [.15, .35], f: 'p', w: 1, g: 1 },
  mag:     { n: '弹匣容量', r: [.15, .35], f: 'p', w: 1 },
  reload:  { n: '换弹速度', r: [.1, .22], f: 'p', w: 1, g: 1 },
  burnc:   { n: '点燃几率', r: [.08, .18], f: 'p', w: 1 },
  pierce:  { n: '穿透', r: [1, 1], f: 'n', w: 1 },
  ric:     { n: '弹射', r: [1, 1], f: 'n', w: 1 },
  hp:      { n: '生命上限', r: [8, 20], f: 'n', g: 1 },
  armor:   { n: '护甲', r: [3, 8], f: 'n', g: 1 },
  spd:     { n: '移动速度', r: [.03, .07], f: 'p', g: 1 },
  regen:   { n: '每秒回复', r: [.3, .8], f: 'd', g: 1 },
  salvage: { n: '材料获取', r: [.1, .25], f: 'p', g: 1 },
  dash:    { n: '冲刺省力', r: [.08, .18], f: 'p', g: 1 },
  sta:     { n: '精力上限', r: [8, 18], f: 'n', g: 1 },
  mana:    { n: '法力上限', r: [8, 18], f: 'n', g: 1 },
  skill:   { n: '技能伤害', r: [.08, .18], f: 'p', g: 1 },
  // 只作为装备基础属性出现
  tox:     { n: '毒火抗性', f: 'p' }, luck: { n: '幸运', f: 'p' }, magnet: { n: '拾取范围', f: 'p' },
};
export const LEGEND = {
  boom:  { n: '爆裂弹芯', d: '命中时 20% 几率引发小型爆炸' },
  chain: { n: '导电弹头', d: '命中时 25% 几率向附近敌人放电' },
  frost: { n: '液氮弹', d: '命中使敌人减速 45%' },
  vamp:  { n: '嗜血扳机', d: '每次击杀回复 3 点生命' },
};

// 升级时三选一；f(S, n) 中 n 为层数。cls 只给该职业；gun 与弹匣、子弹有关，刺客抽不到
export const PERKS = {
  dmg:     { n: '致命改装', g: '伤', max: 5, d: '武器伤害 +12%', f: (S, n) => S.dmg += .12 * n },
  rate:    { n: '扳机指', g: '速', max: 5, d: '射速 +10%', f: (S, n) => S.rate += .1 * n },
  crit:    { n: '弱点直觉', g: '暴', max: 5, d: '暴击率 +7%', f: (S, n) => S.crit += .07 * n },
  critd:   { n: '处决', g: '决', max: 3, d: '暴击伤害 +40%', f: (S, n) => S.critd += .4 * n },
  hp:      { n: '厚皮', g: '命', max: 5, d: '生命上限 +22，并回复 22', f: (S, n) => S.hp += 22 * n },
  armor:   { n: '缝进钢片', g: '甲', max: 4, d: '护甲 +9', f: (S, n) => S.armor += 9 * n },
  spd:     { n: '荒野疾行', g: '行', max: 3, d: '移动速度 +8%', f: (S, n) => S.spd += .08 * n },
  reload:  { n: '肌肉记忆', g: '装', max: 3, gun: 1, d: '换弹速度 +20%', f: (S, n) => S.reload += .2 * n },
  mag:     { n: '加长弹匣', g: '匣', max: 3, gun: 1, d: '弹匣容量 +25%', f: (S, n) => S.mag += .25 * n },
  dash:    { n: '猫步', g: '冲', max: 3, d: '冲刺消耗的精力 -18%', f: (S, n) => S.dash += .18 * n },
  leech:   { n: '以战养战', g: '噬', max: 3, d: '每次击杀回复 1.5 生命', f: (S, n) => S.leech += 1.5 * n },
  salvage: { n: '拾荒大师', g: '拾', max: 3, d: '材料获取 +25%，拾取范围 +40%', f: (S, n) => { S.salvage += .25 * n; S.magnet += .4 * n; } },
  luck:    { n: '好运气', g: '运', max: 3, d: '更容易搜到高稀有度物品', f: (S, n) => S.luck += .5 * n },
  pierce:  { n: '穿甲弹头', g: '穿', max: 2, gun: 1, d: '子弹多穿透 1 个敌人', f: (S, n) => S.pierce += n },
  ric:     { n: '跳弹', g: '弹', max: 2, gun: 1, d: '子弹碰墙多弹射 1 次', f: (S, n) => S.ric += n },
  burn:    { n: '白磷涂层', g: '火', max: 3, d: '命中 12% 几率点燃敌人', f: (S, n) => S.burnc += .12 * n },
  blast:   { n: '尸爆', g: '爆', max: 3, d: '击杀时 18% 几率让敌人爆炸', f: (S, n) => S.blast += .18 * n },
  dashb:   { n: '震荡冲刺', g: '震', max: 2, d: '冲刺起点留下爆炸', f: (S, n) => S.dashb += n },
  last:    { n: '背水一战', g: '怒', max: 2, d: '生命低于 40% 时伤害 +35%', f: (S, n) => S.last += .35 * n },
  drone:   { n: '改装无人机', g: '机', max: 3, d: '一架友方无人机自动开火，可强化', f: (S, n) => S.drone += n },
  sta:     { n: '长跑者', g: '力', max: 3, d: '精力上限 +20，恢复 +20%', f: (S, n) => { S.sta += 20 * n; S.staR *= 1 + .2 * n; } },
  mana:    { n: '冥想', g: '法', max: 3, d: '法力上限 +25，恢复 +25%', f: (S, n) => { S.mana += 25 * n; S.manaR *= 1 + .25 * n; } },
  skill:   { n: '专精', g: '技', max: 4, d: '技能伤害 +20%', f: (S, n) => S.skill += .2 * n },
  free:    { n: '弹药专家', g: '省', max: 2, cls: 'soldier', d: '开火有 25% 几率不耗弹药', f: (S, n) => S.free += .25 * n },
  clust:   { n: '集束手雷', g: '集', max: 2, cls: 'soldier', d: '手雷炸开后再撒出 3 枚小雷', f: (S, n) => S.clust += 3 * n },
  melee:   { n: '磨刃', g: '刃', max: 4, cls: 'assassin', d: '近战伤害 +18%', f: (S, n) => S.melee += .18 * n },
  reach:   { n: '长臂', g: '长', max: 2, cls: 'assassin', d: '挥砍距离 +15%', f: (S, n) => S.reach += .15 * n },
  cut:     { n: '残影', g: '影', max: 2, cls: 'assassin', d: '冲刺时斩伤穿过的敌人', f: (S, n) => S.cut += n },
  ward:    { n: '法力护盾', g: '盾', max: 2, cls: 'mage', d: '受到的伤害有 25% 改由法力承担', f: (S, n) => S.ward += .25 * n },
  arc:     { n: '连锁飞弹', g: '链', max: 2, cls: 'mage', d: '法杖命中有 20% 几率向附近放电', f: (S, n) => S.arc += .2 * n },
  revive:  { n: '肾上腺素', g: '生', max: 1, d: '每一关可免死一次，回复 40% 生命', f: (S, n) => S.revive += n },
};

// 避难所永久强化（花费旧世界数据）
export const META = {
  hp:      { n: '体能训练', d: '初始生命 +10', max: 5, cost: 20, f: (S, n) => S.hp += 10 * n },
  dmg:     { n: '枪械工坊', d: '武器伤害 +4%', max: 5, cost: 25, f: (S, n) => S.dmg += .04 * n },
  salvage: { n: '回收站', d: '材料获取 +8%', max: 5, cost: 20, f: (S, n) => S.salvage += .08 * n },
  luck:    { n: '侦察网络', d: '幸运 +20%', max: 5, cost: 30, f: (S, n) => S.luck += .2 * n },
  kit:     { n: '医疗储备', d: '开局多带 1 个医疗包', max: 3, cost: 30, f() {} },
  arm:     { n: '军械库', d: '开局自带一把随机武器，等级越高越稀有', max: 3, cost: 45, f() {} },
};

export const UPGRADE_MAX = 6, CARRY = { med: 5 }; // 消耗品携带上限
export const upgradeCost = it => {
  const n = it.up + 1, k = 1 + it.r * .25, c = {};
  if (it.kind === 'weapon') { c.scrap = Math.round(8 * n * k); c.elec = Math.round(3 * n * k); }
  else { c.cloth = Math.round(6 * n * k); c.chem = Math.round(3 * n * k); }
  if (n > 3) c.core = n - 3;
  return c;
};
export const salvageGain = it => {
  const k = (1 + it.r * .8) * (1 + it.up * .6), c = it.kind === 'weapon'
    ? { scrap: Math.round(7 * k), elec: Math.round(2 * k) } : { cloth: Math.round(6 * k), scrap: Math.round(3 * k) };
  if (it.r >= 3) c.core = it.r - 2;
  return c;
};
export const RECIPES = {
  med:    { n: '医疗包', d: '回复 45% 生命', c: { cloth: 6, chem: 5 } },
  ammo:   { n: '弹药补给', d: '所有弹药 +40%', c: { scrap: 8, chem: 8 } },
  weapon: { n: '武器零件箱', d: '拼出一把随机武器', c: { scrap: 34, elec: 14 } },
  gear:   { n: '缝制装备', d: '做出一件随机装备', c: { cloth: 28, scrap: 12 } },
};

export const BIOMES = [
  { n: '尸潮郊区', boss: 'butcher', look: 'B', dress: { tex: ['brown_mud_leaves_01', 'road_damaged', 'red_brick_plaster_patch_02'], brick: '#5e3d30', plaster: '#7f786c', pk: .43, stone: '#6e6a62', grass: 1, tall: 1, ivy: 1, blade: ['#5d6e30', '#75793a', '#8a8048', '#4b5f2c'], leaf: ['#3f5a26', '#51682c', '#2f4720'] },
    fog: [30, 62],
    ground: '#6b6459', road: '#474747', floor: '#85796a', bdens: 10,
    pool: { walker: 10, runner: 5, bloater: 2, spitter: 2 }, d: '通勤者还在这里徘徊，只是不再需要上班。' },
  { n: '变异沼泽', boss: 'mother', look: 'B', dress: { tex: ['brown_mud_leaves_01', 'damaged_concrete_floor', 'broken_brick_wall'], brick: '#57513c', plaster: '#6d7358', pk: .48, stone: '#5a5c4a', grass: 1.35, tall: 1.2, ivy: 1.5, blade: ['#45602a', '#5a6f2c', '#36502a', '#6d7434'], leaf: ['#36522a', '#48652a', '#2a4220'] },
    fog: [24, 52],
    ground: '#48503a', road: '#3c4033', floor: '#5f624d', bdens: 7, haz: 1,
    pool: { hound: 7, swarm: 4, brute: 2, spitter: 3, bloater: 1 }, d: '化工厂泄漏了二十年，活下来的东西都变了样。' },
  { n: '武装据点', boss: 'warlord', look: 'C', dress: { tex: ['mud_cracked_dry_03', 'road_damaged', 'broken_brick_wall'],  brick: '#7c6248', plaster: '#94805f', pk: .6, stone: '#7d6c54', grass: .3, tall: .8, ivy: .1, blade: ['#8a7a42', '#7a6a38', '#94844e'], leaf: ['#6a6232', '#5a5228'] },
    fog: [32, 66],
    ground: '#7a6c56', road: '#5b5145', floor: '#7d7160', bdens: 9, sand: 1,
    pool: { gunner: 8, rusher: 4, sniper: 2, bomber: 3, hound: 2 }, d: '“没有政府，没有法律，过路费一条命。”' },
  { n: '机械工厂', boss: 'omega', look: 'A', dress: { tex: ['rubble', 'damaged_concrete_floor', 'red_brick_plaster_patch_02'],  brick: '#4f4a48', plaster: '#6a7076', pk: .58, stone: '#5a5e62', grass: .22, tall: .8, ivy: .15, blade: ['#4a5638', '#5a5c40'], leaf: ['#2f4230', '#3a4c34'] },
    fog: [26, 56],
    ground: '#3d4149', road: '#2e3138', floor: '#4d525c', bdens: 10,
    pool: { drone: 6, crawler: 5, sentinel: 3, striker: 6 }, d: '流水线从未停过。它们在生产自己。' },
];

export const ROUTES = {
  calm:  { n: '寻常废墟', d: '没有特殊情况', r: '无额外奖励' },
  night: { n: '停电之夜', d: '一片漆黑，只有手电', r: '旧世界数据 +60%' },
  horde: { n: '兽潮警报', d: '敌人数量 +45%', r: '经验与材料 +35%' },
  storm: { n: '沙尘暴', d: '视野严重受限', r: '可搜刮容器 +50%' },
  hunt:  { n: '猎杀名单', d: '精英敌人大量出没', r: '物品稀有度提升' },
};
export const LEVELS = 8;

// 敌人：hp 与 dmg 为第 1 关数值
export const ENEMIES = {
  walker:   { n: '行尸', fac: 'zombie', hp: 42, dmg: 11, spd: 2.3, r: .5, xp: 5, ai: 'melee', w: 1 },
  runner:   { n: '狂奔者', fac: 'zombie', hp: 28, dmg: 9, spd: 5.4, r: .45, xp: 6, ai: 'melee', w: 1.2 },
  bloater:  { n: '胀气尸', fac: 'zombie', hp: 85, dmg: 24, spd: 1.9, r: .7, xp: 11, ai: 'bloater', w: 2 },
  spitter:  { n: '喷吐者', fac: 'mutant', hp: 48, dmg: 13, spd: 2.8, r: .5, xp: 10, ai: 'spitter', w: 2 },
  hound:    { n: '剥皮犬', fac: 'mutant', hp: 44, dmg: 14, spd: 6.2, r: .5, xp: 9, ai: 'hound', w: 1.5 },
  brute:    { n: '巨力兽', fac: 'mutant', hp: 290, dmg: 27, spd: 2.8, r: .9, xp: 32, ai: 'brute', w: 5 },
  swarm:    { n: '巢虫', fac: 'mutant', hp: 13, dmg: 5, spd: 5.4, r: .3, xp: 2, ai: 'melee', w: .45 },
  gunner:   { n: '暴徒枪手', fac: 'raider', hp: 62, dmg: 8, spd: 3.5, r: .48, xp: 11, ai: 'gunner', w: 2 },
  rusher:   { n: '霰弹狂徒', fac: 'raider', hp: 95, dmg: 6, spd: 4.4, r: .52, xp: 14, ai: 'rusher', w: 2.4 },
  sniper:   { n: '屋顶猎手', fac: 'raider', hp: 50, dmg: 32, spd: 3.1, r: .48, xp: 15, ai: 'sniper', w: 2.6 },
  bomber:   { n: '燃烧瓶手', fac: 'raider', hp: 60, dmg: 13, spd: 3.5, r: .48, xp: 13, ai: 'bomber', w: 2.4 },
  drone:    { n: '猎杀无人机', fac: 'robot', hp: 40, dmg: 7, spd: 4.4, r: .5, xp: 11, ai: 'drone', w: 1.8, fly: 1 },
  crawler:  { n: '自爆爬虫', fac: 'robot', hp: 32, dmg: 28, spd: 6, r: .42, xp: 9, ai: 'crawler', w: 1.6 },
  sentinel: { n: '盾卫机', fac: 'robot', hp: 230, dmg: 22, spd: 2, r: .85, xp: 30, ai: 'sentinel', w: 5 },
  striker:  { n: '叛乱仿生人', fac: 'robot', hp: 78, dmg: 9, spd: 3.6, r: .5, xp: 13, ai: 'gunner', w: 2.2 },
  // 首领
  butcher:  { n: '屠夫 · 尸潮之王', fac: 'zombie', hp: 2100, dmg: 26, spd: 3.1, r: 1.15, xp: 160, ai: 'boss', boss: 1, moves: ['charge', 'slam', 'vomit', 'summon'], minion: ['walker', 'runner'] },
  mother:   { n: '母巢 · 千足之胎', fac: 'mutant', hp: 2500, dmg: 25, spd: 3.3, r: 1.2, xp: 220, ai: 'boss', boss: 1, moves: ['leap', 'ring', 'acid', 'summon', 'leap'], minion: ['swarm', 'swarm', 'hound'] },
  warlord:  { n: '铁颚 · 无政府军阀', fac: 'raider', hp: 2700, dmg: 24, spd: 3.5, r: 1.05, xp: 280, ai: 'boss', boss: 1, moves: ['minigun', 'barrage', 'charge', 'summon', 'minigun'], minion: ['gunner', 'rusher'] },
  omega:    { n: 'OMEGA · 主宰核心', fac: 'robot', hp: 3300, dmg: 27, spd: 2.7, r: 1.25, xp: 400, ai: 'boss', boss: 1, moves: ['beams', 'barrage', 'spiral', 'summon', 'slam'], minion: ['drone', 'crawler'] },
};
export const FACTIONS = { zombie: '僵尸', mutant: '变异兽', raider: '武装分子', robot: '叛乱机器人' };
export const ELITES = {
  fast:  { n: '狂暴', c: 0xffd23c }, armor: { n: '重甲', c: 0x7fb4ff }, boom: { n: '不稳定', c: 0xff5a2a }, regen: { n: '再生', c: 0x7dff6a },
};
export const hpMul = l => (1 + .3 * (l - 1) + .04 * (l - 1) ** 2) * (1 + .065 * (l - 1)); // 后一项抵消主角升级带来的成长
export const dmgMul = l => (1 + .13 * (l - 1)) * (1 + .14 * (l - 1));
export const xpNeed = l => Math.round(38 + l * 24 + l * l * 3.2);

// 容器：time 为搜索时长
export const CONTAINERS = {
  crate:  { n: '补给箱', time: .5, w: 6 },
  locker: { n: '储物柜', time: .8, w: 4 },
  fridge: { n: '旧冰箱', time: .7, w: 3 },
  arms:   { n: '军火箱', time: 1.1, w: 1.6 },
  safe:   { n: '保险箱', time: 2.0, w: .9 },
};
