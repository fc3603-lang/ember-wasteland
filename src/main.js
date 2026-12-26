// 入口：流程状态机、输入、存档、主循环
import { beasts } from './beast.js';
import { G, after, shuffle, chance, freeze } from './state.js';
import { CLASSES, SEX, PERKS, META, ROUTES, RECIPES, LEVELS, AMMO, ENEMIES, WEAPONS, upgradeCost, salvageGain, UPGRADE_MAX, CARRY } from './data.js';
import { updateScarf } from './scarf.js';
import { startWeather, updateWeather, setWeather } from './weather.js';
import { initGfx, resize, setMood, pickGround, snapCam, view, updateCam, updateFx, clearFx, render, gfxInfo, scene, burst, shake, auto, autoRes, resetAuto, upload } from './gfx.js';
import { genWorld, buildWorld, updateFlow, reveal } from './world.js';
import { recalc, makeWeapon, makeGear, rollRarity, rollAffixes, canPay, pay, wstats, worth } from './items.js';
import { updateBullets, updateLobs, updateZones, texts, hurt, hurtPlayer } from './combat.js';
import { updatePickups, clearPickups, takeItem, slotOf, BAG, drop, dataGain } from './loot.js';
import { populate, updateEnemies, clearEnemies, reinforce, spawnEnemy } from './enemies.js';
import { makePlayer, updatePlayer, dash, reload, swap, useMed, holdWeapon } from './player.js';
import { castSkill } from './skills.js';
import { loadAssets, actors } from './assets.js';
import { initAudio, dropAudio, sfx, musicTick, setVol } from './audio.js';
import { touch, initTouch, readTouch, release, setTouch, nearest } from './touch.js';
import { mesh, propGeo, warmBody, makeRig } from './models.js';
import { people } from './human.js';
import { gear } from './gear.js';
import * as UI from './ui.js';

const KEY = 'wasteland_v1';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { v === null ? localStorage.removeItem(KEY + k) : localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* 隐私模式下不存档 */ } };
G.meta = { data: 0, up: {}, runs: 0, best: 0, wins: 0, ...load('_meta', {}) };
const saved = load('_opt', {}); if (saved.v !== 2) delete saved.quality; // 旧版“流畅”画质会糊，换成新的默认值
G.opt = { sfx: .8, music: .6, quality: 1, fps: false, shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, ...saved, v: 2 };
const saveMeta = () => store('_meta', G.meta);

/* ---------- 流程 ---------- */
let calm = 0; // 上次开火的时间
let armed = false; // 菜单只认界面出现之后才按下的点击，防止松手误触
function setState(s) { G.state = s; armed = false; UI.setHud(s === 'play'); document.body.classList.toggle('play', s === 'play'); G.input.fire = false; G.input.interact = false; if (s !== 'perk' && s !== 'play') release(); /* 选升级前后都不打断按着的摇杆 */ if (s === 'play') UI.hide(); }
function blankRun() {
  return { cls: 'soldier', sex: 'm', level: 0, route: 'calm', lv: 1, xp: 0, perks: {}, mats: { scrap: 0, cloth: 0, elec: 0, chem: 0, core: 0 }, ammo: { light: 108, shell: 18, heavy: 80, energy: 100, boom: 8 }, med: 1, data: 0,
    weapons: [null, null], cur: 0, gear: { head: null, body: null, feet: null, gadget: null }, bag: [], hp: null, kills: 0, byFac: {}, looted: 0, saved: 0, time: 0, killer: null, next: [] };
}
/** 选中的主角，记在设置里 */
const hero = { cls: CLASSES[G.opt.cls] ? G.opt.cls : 'soldier', sex: SEX[G.opt.sex] ? G.opt.sex : 'm' };
function newRun() {
  G.meta.data += load('_run', null)?.data || 0; // 放弃旧存档时把未结算的数据入账
  store('_run', null); G.meta.runs++; saveMeta(); const r = G.run = { ...blankRun(), ...hero }, u = G.meta.up; recalc();
  r.weapons = CLASSES[r.cls].start.map(k => k && makeWeapon(k, 0, 1)); r.med += u.kit || 0; if (u.arm) { const w = makeWeapon(null, u.arm - 1, 1); r.weapons[1] ? r.bag.push(w) : r.weapons[1] = w; } UI.setTab('gear');
  startLevel(1, 'calm');
}
function cleanup() { clearEnemies(); clearPickups(); clearFx(); if (G.extra) scene.remove(G.extra); G.world?.dispose(); G.extra = null; G.bullets = []; G.zones = []; G.lobs = []; G.timers = []; G.hold = null; G.perkQ = 0; G.slowmo = 0; G.heat = 0; G.mark = null; freeze.t = 0; calm = 0; G.leaving = false; texts.length = 0; }
function enterWorld(level, route) {
  cleanup(); const r = G.run; r.level = level; r.route = route; recalc();
  const w = G.world = genWorld(level, route); buildWorld(w); setMood(w.bio, route); makePlayer(); snapCam(); startWeather();
  if (!w.boss) { w.beacon = mesh(propGeo('beacon')); w.beacon.position.set(w.goal.x, 0, w.goal.z); w.group.add(w.beacon); w.stale = true; }
  updateFlow(1); reveal();
}
function startLevel(level, route) {
  enterWorld(level, route); populate(); G.trickle = 22; G.trickles = 0; UI.resetHud(); setState('play');
  G.input.ax = G.p.x; G.input.az = G.p.z - 5; UI.toast(`第 ${level} 站：${G.world.bio.n}`, '#eba53a');
}
G.onBossWake = e => UI.toast(e.name, '#ff6a4a');
function openExit(x, z) { const w = G.world; w.exitOpen = true; w.exit = { x, z }; G.extra = mesh(propGeo('exit')); G.extra.position.set(x, 0, z); scene.add(G.extra); sfx('level'); UI.toast('撤离通道已开启', '#5affb8'); }
G.onBossDead = () => after(1.1, () => openExit(G.world.goal.x, G.world.goal.z));
G.onBeacon = () => { G.hold = { t: 24 + G.run.level * 1.5, cd: .5, far: false, on: true }; sfx('warn'); UI.toast('信标已启动，守住它！', '#ffcf5a'); };
function updateHold(dt) {
  const h = G.hold, w = G.world; if (!h?.on) return; h.far = Math.hypot(G.p.x - w.goal.x, G.p.z - w.goal.z) > 13;
  if ((h.cd -= dt) <= 0) { h.cd = 4.2; reinforce(4.5 + G.run.level * .9); } if (h.far) return;
  if ((h.t -= dt) <= 0) { h.on = false; openExit(w.goal.x, w.goal.z + 3.4); }
}
G.onExit = () => {
  const r = G.run; G.meta.best = Math.max(G.meta.best, r.level); sfx('level');
  // 自动回收地上剩余的材料与数据，避免逐个捡
  for (const o of G.pickups) { if (o.t === 'mat') r.mats[o.k] += o.n; if (o.t === 'data') r.data += dataGain(o.n); if (CARRY[o.t]) r[o.t] = Math.min(CARRY[o.t], r[o.t] + o.n); } clearPickups();
  // 未选的升级先补选完，再进安全屋
  G.leaving = true; if (!G.perkQ) leave();
};
function leave() {
  G.leaving = false; const r = G.run; r.hp = Math.min(G.S.hp, G.p.hp + G.S.hp * .5); r.next = ['calm', ...shuffle(Object.keys(ROUTES).filter(k => k !== 'calm')).slice(0, 2)];
  if (r.level === LEVELS) { G.meta.wins++; const b = bank(); store('_run', r); setState('win'); UI.over(true, b); } else enterSafe();
}
function enterSafe() { UI.setTab('gear'); store('_run', G.run); saveMeta(); setState('safe'); UI.safe(); }
function bank() { const n = G.run.data; G.meta.data += n; G.run.data = 0; G.meta.best = Math.max(G.meta.best, G.run.level); saveMeta(); return n; }
G.onDeath = () => { sfx('dead'); store('_run', null); const b = bank(), run = G.run; burst(G.p.x, 1, G.p.z, 30, 0x8a1a14, { spd: 6, s: .2 }); const rig = G.p.rig; rig.root.rotation.order = 'YXZ'; /* 顺着朝向往后倒 */ after(.15, () => rig.flash(false)); if (rig.die) rig.die(1.5); else { rig.root.rotation.x = -Math.PI / 2; rig.root.position.y = .3; } G.deadT = 1.8; G.onDeadShown = () => { if (G.run === run) { setState('dead'); UI.over(false, b); } }; };
G.onFull = () => { UI.toast('背包已满，先整理一下', '#ff8a6a'); togglePack(); };
G.onBench = () => { setState('pack'); G.bench = true; UI.pack(true); };
const togglePack = () => { if (G.state === 'play' && !G.p.dead) { setState('pack'); G.bench = false; UI.pack(false); } else if (G.state === 'pack') setState('play'); };
function openPerk() { const r = G.run, pool = Object.keys(PERKS).filter(k => (r.perks[k] || 0) < PERKS[k].max && (!PERKS[k].cls || PERKS[k].cls === r.cls) && !(PERKS[k].gun && r.cls === 'assassin')); if (!pool.length) { G.perkQ = 0; return; } G.offer = shuffle(pool).slice(0, 3); G.offerAt = performance.now(); setState('perk'); UI.perks(G.offer); }
function takePerk(k) { const r = G.run; if (G.state !== 'perk' || !G.offer.includes(k)) return; r.perks[k] = (r.perks[k] || 0) + 1; recalc(); if (k === 'hp') G.p.hp = Math.min(G.S.hp, G.p.hp + 22); sfx('upg'); G.perkQ--; G.p.inv = Math.max(G.p.inv, .6); setState('play'); }
function dressUp() { G.run = { ...blankRun(), ...hero }; recalc(); G.run.weapons[0] = makeWeapon(CLASSES[hero.cls].start[0], 0, 1); }
function toTitle() { view.show = false; dressUp(); enterWorld(1, 'calm'); setState('title'); UI.title(G.meta, load('_run', null)); }
/** 选人：镜头推近平视，直接看场景里的主角 */
function pickHero() { view.show = true; dressUp(); makePlayer(); G.p.face = 0; G.input.ax = G.p.x; G.input.az = G.p.z + 5; UI.hero(hero, !!load('_run', null)); }
function setHero(o) { Object.assign(hero, o); Object.assign(G.opt, hero); store('_opt', G.opt); sfx('ui'); pickHero(); }

/* ---------- 界面操作 ---------- */
const refresh = () => G.state === 'safe' ? UI.safe() : UI.pack(G.bench);
const afterItems = () => { recalc(); G.run.weapons[G.run.cur] || (G.run.cur = G.run.weapons.findIndex(Boolean)); for (const w of G.run.weapons) if (w) w.m = Math.min(w.m, wstats(w).mag); holdWeapon(); if (G.state === 'safe') store('_run', G.run); refresh(); };
const gain = c => { for (const k in c) G.run.mats[k] += c[k]; };
const ACT = {
  new: () => { if (G.state !== 'title') toTitle(); pickHero(); }, go1: () => { view.show = false; newRun(); }, cls: cls => setHero({ cls }), sex: sex => setHero({ sex }), title: toTitle, shelter: () => UI.shelter(G.meta), opts: () => UI.options('title2'), title2: () => { view.show = false; UI.title(G.meta, load('_run', null)); }, opts2: () => UI.options('pause'), cred: () => UI.credits('opts'), cred2: () => UI.credits('opts2'), pause: () => UI.pause(),
  cont() { const r = load('_run', null); if (!r) return; G.run = { ...blankRun(), ...r }; recalc(); enterWorld(r.level, r.route); setState('safe'); UI.safe(); },
  close: () => setState('play'), pack: () => { setState('pack'); G.bench = false; UI.pack(false); }, leave: toTitle, quit: () => { bank(); store('_run', null); toTitle(); }, perk: takePerk,
  tab: v => { UI.setTab(v); refresh(); }, go: v => startLevel(G.run.level + 1, v), endless: () => enterSafe(),
  meta: k => { const n = G.meta.up[k] || 0, c = META[k].cost * (n + 1); if (n >= META[k].max || G.meta.data < c) return; G.meta.data -= c; G.meta.up[k] = n + 1; saveMeta(); sfx('upg'); UI.shelter(G.meta); },
  /** 点一下选中，再点一下直接换上（武器换掉较弱的那把） */
  sel: v => { const r = G.run, it = UI.selected(); if (it && it.id === +v && UI.picked() && r.bag.includes(it)) { if (it.kind === 'gear') return ACT.equip(); const w = r.weapons, i = w.findIndex(q => !q); return ACT.equip(i >= 0 ? i : worth(w[0]) <= worth(w[1]) ? 0 : 1); } UI.pickItem(v); sfx('ui'); refresh(); },
  equip(v) { const r = G.run, it = UI.selected(), i = r.bag.indexOf(it); if (i < 0) return; r.bag.splice(i, 1); let old; if (it.kind === 'weapon') { old = r.weapons[+v]; r.weapons[+v] = it; r.cur = +v; } else { const s = slotOf(it); old = r.gear[s]; r.gear[s] = it; } if (old) r.bag.splice(i, 0, old); sfx('reloaded'); afterItems(); },
  unequip() { const r = G.run, it = UI.selected(); if (r.bag.length >= BAG) return; const i = r.weapons.indexOf(it); if (i >= 0) { if (r.weapons.filter(Boolean).length < 2) return; r.weapons[i] = null; } else { const s = slotOf(it); if (r.gear[s] !== it) return; r.gear[s] = null; } r.bag.push(it); afterItems(); },
  upgrade() { const it = UI.selected(), c = upgradeCost(it); if (it.up >= UPGRADE_MAX || !canPay(c)) return; pay(c); it.up++; sfx('upg'); afterItems(); },
  reroll() { const it = UI.selected(); if (!canPay({ core: 1 })) return; pay({ core: 1 }); rollAffixes(it); sfx('upg'); afterItems(); },
  /** 换上最好的：武器取秒伤最高的两把，装备逐个部位比 */
  best() {
    const r = G.run, ws = [...r.weapons, ...r.bag.filter(i => i.kind === 'weapon')].filter(Boolean).sort((a, b) => worth(b) - worth(a)), top = ws.slice(0, 2), keep = r.weapons.map(w => top.includes(w) ? w : null); for (const w of top) if (!keep.includes(w)) keep[keep.indexOf(null)] = w;
    const all = [...r.weapons, ...r.bag].filter(Boolean); r.weapons = keep; r.bag = all.filter(i => !keep.includes(i)); if (!r.weapons[r.cur]) r.cur = r.weapons.findIndex(Boolean);
    for (const it of [...r.bag]) if (it.kind === 'gear') { const s = slotOf(it), old = r.gear[s]; if (!old || worth(it) > worth(old)) { r.bag.splice(r.bag.indexOf(it), 1); r.gear[s] = it; if (old) r.bag.push(old); } } sfx('reloaded'); afterItems();
  },
  scrap() { const r = G.run, it = UI.selected(), i = r.bag.indexOf(it); if (i < 0) return; r.bag.splice(i, 1); gain(salvageGain(it)); sfx('open'); afterItems(); },
  junk() { const r = G.run; const J = UI.junkOf(); for (const it of J) gain(salvageGain(it)); r.bag = r.bag.filter(it => !J.includes(it)); sfx('open'); afterItems(); },
  craft(k) {
    const r = G.run, c = RECIPES[k].c; if (!canPay(c) || UI.craftFull(k)) return; if ((k === 'weapon' || k === 'gear') && r.bag.length >= BAG) return UI.toast('背包已满');
    pay(c); sfx('upg'); if (k === 'med') r.med++; if (k === 'ammo') for (const a in AMMO) r.ammo[a] = Math.min(AMMO[a].max, r.ammo[a] + Math.round(AMMO[a].max * .4));
    if (k === 'weapon' || k === 'gear') { const R = rollRarity(G.S.luck + .3), it = k === 'weapon' ? makeWeapon(null, R, r.level + 1) : makeGear(null, R, r.level + 1); r.bag.push(it); UI.pickItem(it.id, false); UI.setTab('gear'); } afterItems();
  },
};
const scr = document.getElementById('scr');
scr.addEventListener('pointerdown', () => armed = true);
scr.addEventListener('pointerup', e => { if (!e.isPrimary && armed) e.target.click(); }); // 另一根手指还按着摇杆时，浏览器不会为第二指生成 click
scr.addEventListener('click', e => { const ok = armed || e.detail === 0; armed = false; if (!ok) return;  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (b.dataset.a === 'perk' && performance.now() - G.offerAt < 350) return; /* 防止连点射击误选 */ if (touch.on && (b.dataset.a === 'go1' || b.dataset.a === 'cont')) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); b.blur(); ACT[b.dataset.a]?.(b.dataset.v); });
scr.addEventListener('input', e => { const k = e.target.dataset.o; if (!k) return; G.opt[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; if (k === 'quality') delete G.opt.tier; store('_opt', G.opt); setVol(); if (k === 'quality') { resetAuto(); resize(); } });

/* ---------- 输入 ---------- */
const keys = {}, mouse = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('keydown', e => {
  if (e.target.matches?.('input,select')) return; const c = e.code; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(c)) e.preventDefault(); if (e.repeat) return; keys[c] = true; if (/^(Key[WASDEFGQR]|Arrow|Space)/.test(c)) setTouch(false);
  if (c === 'Tab' || c === 'KeyI') return togglePack();
  if (c === 'Escape') { if (G.state === 'play' && !G.p.dead) { setState('pause'); UI.pause(); } else if (G.state === 'pause' || G.state === 'pack') setState('play'); return; }
  if (G.state === 'perk') { const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(c); if (i >= 0 && G.offer[i] && performance.now() - G.offerAt > 350) takePerk(G.offer[i]); return; }
  if (G.state !== 'play') return;
  if (c === 'Space') { readKeys(); dash(); } if (c === 'KeyR') reload(); if (c === 'KeyQ') useMed(); if (c === 'KeyF') castSkill(0); if (c === 'KeyG') castSkill(1); if (c === 'Digit1') swap(0); if (c === 'Digit2') swap(1);
});
addEventListener('keyup', e => keys[e.code] = false);
const away = () => { for (const k in keys) keys[k] = false; G.input.fire = false; release(); if (G.state === 'play' && !G.p.dead && !G.auto) { setState('pause'); UI.pause(); } };
const gone = () => { away(); dropAudio(); };
addEventListener('blur', gone); document.addEventListener('visibilitychange', () => { if (document.hidden) gone(); });
for (const n of ['touchend', 'click', 'keydown']) addEventListener(n, () => { try { initAudio(); } catch (e) { console.warn('音频不可用', e); } }, true);
// 只认真正的鼠标：触屏点按会合成鼠标事件，否则每点一次按钮都会开枪
const mouseOn = (n, f) => addEventListener(n, e => { if (e.pointerType === 'mouse') f(e); });
// 指针事件在多键同按时只报第一次按下和最后一次松开，所以每次都按 buttons 判断左键
const trigger = e => { mouse.x = e.clientX; mouse.y = e.clientY; if (!G.auto) G.input.fire = G.state === 'play' && !!(e.buttons & 1); };
mouseOn('pointermove', e => { if (e.movementX || e.movementY) setTouch(false); if (!touch.on) trigger(e); }); mouseOn('pointerdown', trigger); mouseOn('pointerup', trigger);
const inPlay = f => () => { if (G.state === 'play' && !G.p.dead) f(); }; // 触屏按钮
initTouch({ dash: inPlay(() => { readTouch(G.input); dash(); }), s0: inPlay(() => { readTouch(G.input, true); castSkill(0); }), s1: inPlay(() => { readTouch(G.input, true); castSkill(1); }), swap: inPlay(() => swap(1 - G.run.cur)), pause: inPlay(() => { setState('pause'); UI.pause(); }) });
mouseOn('pointerup', e => { if (e.button === 0) G.input.fire = false; });
addEventListener('wheel', () => { if (G.state === 'play') swap(1 - G.run.cur); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
/** 触屏省掉的操作由系统代劳：残血自动包扎，停火且眼前没有敌人时自动换弹 */
function assist() {
  const p = G.p, r = G.run, w = r.weapons[r.cur], b = WEAPONS[w.base]; if (p.dead) return;
  if (p.hp < G.S.hp * .35 && r.med > 0) useMed(true);
  if (G.input.fire) calm = G.time; else if (G.time - calm > .8 && p.rl <= 0 && w.m < wstats(w).mag * .7 && (!b.ammo || r.ammo[b.ammo] >= (b.use || 1)) && !nearest(p)) { calm = G.time; reload(); }
}
function readKeys() {
  if (touch.on) { readTouch(G.input); return assist(); } const i = G.input, k = (...a) => a.some(c => keys[c]) ? 1 : 0;
  i.mx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); i.mz = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp'); i.interact = !!keys.KeyE;
  const g = pickGround(mouse.x, mouse.y); if (g) { i.ax = g.x; i.az = g.z; }
}

/* ---------- 主循环 ---------- */
function step(dt) {
  if (G.state !== 'play') return;
  if (G.slowmo > 0) { G.slowmo -= dt; dt *= .35; }
  G.time += dt; if (!G.p.dead) G.run.time += dt;
  const T = G.timers; G.timers = []; for (const t of T) if ((t.t -= dt) <= 0) t.f(); else G.timers.push(t);
  updateFlow(dt); updatePlayer(dt); updateCam(dt); if (G.state !== 'play') return;
  updateEnemies(dt); updateBullets(dt); updateLobs(dt); updateZones(dt); if (!G.p.dead) updatePickups(dt); reveal();
  if (G.p.dead) { if (G.p.rig.person) G.p.rig.anim(dt, 0); if ((G.deadT -= dt) <= 0) G.onDeadShown(); return; }
  updateHold(dt);
  if ((G.trickle -= dt) <= 0 && G.trickles < 8 && !G.world.exitOpen && !G.hold && !G.boss?.awake) { G.trickle = 24; G.trickles++; reinforce(2.5 + G.run.level * .5); }
  if (G.perkQ > 0 && G.state === 'play') openPerk(); else if (G.leaving) leave();
}
let prev = 0;
function frame(t) {
  requestAnimationFrame(frame); const c0 = performance.now(), raw = (t - prev) / 1000 || 0; let dt = Math.min(.05, raw); prev = t;
  if (G.state === 'play' && !document.hidden) { autoRes(raw); if (G.opt.tier !== auto.t) { G.opt.tier = auto.t; store('_opt', G.opt); } } /* 记住流畅度档位 */
  if (freeze.t > 0) { freeze.t -= raw; dt *= .08; }
  if (G.state === 'play') { if (!G.auto) readKeys(); const n = Math.ceil(dt / .021); for (let i = 0; i < n; i++) step(dt / n); }
  draw(dt); auto.cpu += (performance.now() - c0 - auto.cpu) * .05;
}
function draw(dt) {
  updateWeather(dt); // 开着菜单也继续，免得画面定在闪电最亮的一刻
  if (G.state === 'title') { updateCam(dt); if (view.show) { const R = G.p.rig; G.time += dt; R.hot = 1; R.root.rotation.y = G.p.face = Math.sin(performance.now() / 2600) * .45; R.anim(dt, 0); } }
  if (G.state === 'play' || G.state === 'title') { updateFx(dt); updateScarf(dt); for (const p of G.world.props) if (p.k === 'firebarrel' && chance(dt * 9) && Math.hypot(p.x - G.p.x, p.z - G.p.z) < 20) burst(p.x, 1.1, p.z, 1, 0xff9030, { spd: .6, s: .34, g: -3, k: 1.1, up: 1.5, life: .5 }); }
  if (G.state === 'play') UI.hud(dt); UI.overlay(dt, touch.on ? null : mouse); musicTick(); render();
}
resetAuto(G.opt.tier); initGfx(document.getElementById('gl')); UI.sizeOverlay(); addEventListener('resize', UI.sizeOverlay);
document.getElementById('scr').innerHTML = '<p class="dimt">载入中…</p>';
const loading = setInterval(() => { const mb = performance.getEntriesByType('resource').reduce((n, r) => n + (r.encodedBodySize || 0), 0) / 1e6; if (mb) document.querySelector('#scr p').textContent = `载入中… ${mb.toFixed(1)} MB（全部约 20 MB）`; }, 300);
await loadAssets(90000); clearInterval(loading); // 外网首次打开要下载全部素材，等久一点，免得退回内置模型
toTitle(); requestAnimationFrame(frame);
// 趁标题界面空闲，逐个生成角色模型
let pre = [makeRig('walker'), makeRig('hound'), makeRig('brute'), makeRig('walker'), makeRig('player', 1, hero)]; pre.forEach((r, i) => { r.root.position.set(G.p.x, -9, G.p.z); r.all.forEach(m => m.frustumCulled = false); if (i > 2) r.flash(true); scene.add(r.root); }); // 藏在地下画两帧，提前编译蒙皮着色器
const todo = [...Object.entries(actors).filter(([k]) => !['walker', 'spitter', 'gunner'].includes(k)).map(e => e[1]), ...['walker', 'soldier', 'hazmat', 'supersoldier', 'bloated', 'butcher'].map(k => people[k]).filter(Boolean), ...Object.values(beasts), ...Object.values(gear)].flatMap(o => [o.mat.map, o.mat.normalMap]).filter(Boolean), warm = setInterval(() => { if (G.state === 'play') return; pre.forEach(r => r.free()); pre = []; const m = todo.pop(); if (m) return upload(m); if (!warmBody(Object.keys(ENEMIES))) clearInterval(warm); }, 60);

// 调试与自动化测试入口：__game.step(dt) 可在页面不可见时确定性推进
window.__game = { G, step, draw, start: o => { view.show = false; Object.assign(hero, o); newRun(); }, startLevel, ACT, takePerk, openPerk, makeWeapon, makeGear, takeItem, spawnEnemy, hurt, hurtPlayer, info: gfxInfo, recalc, enterSafe, drop, setWeather, castSkill, view };
