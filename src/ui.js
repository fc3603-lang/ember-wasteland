// 界面：HUD、画布叠加层（飘字/血条/准星/指引）、全屏菜单
import { G, clamp, lerp, rand } from './state.js';
import { CLASSES, SEX, SKILLS, SKILL2_LV, RARITY, MATS, AMMO, WEAPONS, GEAR, SLOTS, AFFIX, LEGEND, PERKS, META, BIOMES, ROUTES, RECIPES, UPGRADE_MAX, CARRY, upgradeCost, salvageGain, xpNeed, FACTIONS, ENEMIES } from './data.js';
import { project, setHurt, auto, pixelRatio, shotOf } from './gfx.js';
import { gearMesh } from './models.js';
import { gear } from './gear.js';
import { skillsOf, skillState } from './skills.js';
import { wstats, dps, gearStats, itemDef, itemName, canPay, armorCut, worth } from './items.js';
import { texts } from './combat.js';
import { BAG, slotOf } from './loot.js';
import { nearLabel, DASH } from './player.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id), ov = $('ov'), x = ov.getContext('2d'), mm = $('mm').getContext('2d'), scr = $('scr');
let dpr = 1, mmT = 0, lag = 1, lastHud = {};
export function sizeOverlay() { dpr = Math.min(devicePixelRatio, 2); ov.width = innerWidth * dpr; ov.height = innerHeight * dpr; }
export function toast(s, c = '') { const d = document.createElement('div'); d.textContent = s; if (c) d.style.color = c; $('toasts').append(d); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); setTimeout(() => d.remove(), 2800); }
const set = (id, v) => { if (lastHud[id] !== v) { lastHud[id] = v; $(id).innerHTML = v; } };
const scaleX = (id, v) => $(id).style.transform = `scaleX(${clamp(v, 0, 1)})`;

const ammoOf = (it, r) => { const b = WEAPONS[it.base]; return b.kind === 'melee' ? '' : `${it.m}<small> / ${b.ammo ? Math.floor(r.ammo[b.ammo] / (b.use || 1)) : '∞'}</small>`; };
/* ---------- HUD ---------- */
export function hud(dt) {
  const { p, run: r, S, world: w } = G, hp = p.hp / S.hp; lag = Math.max(hp, lerp(lag, hp, 1 - Math.exp(-3 * dt)));
  set('o-zone', `第 ${r.level} 站 · ${w.bio.n}${r.route !== 'calm' ? '（' + ROUTES[r.route].n + '）' : ''}`);
  const h = G.hold; set('o-text', w.exitOpen ? '前往撤离通道' : w.boss ? (G.boss?.awake ? '击败首领' : '找到并击败盘踞此地的首领') : h ? (h.far ? '回到信标附近！' : `守住信标：${Math.ceil(h.t)} 秒`) : '搜刮物资，准备好后启动撤离信标');
  scaleX('v-hp', hp); scaleX('v-lag', lag); scaleX('v-xp', r.xp / xpNeed(r.lv)); set('v-num', `${Math.ceil(p.hp)} / ${S.hp}` + (document.body.classList.contains('touch') ? `　医疗包 ${r.med}` : ''));
  scaleX('v-sta', p.sta / S.sta); scaleX('v-mana', p.mana / S.mana); set('v-snum', `${p.sta | 0}`); set('v-mnum', `${p.mana | 0}`);
  set('v-lv', `等级 ${r.lv}`); touchHud(p, r); set('v-med', `<kbd>Q</kbd>医疗包 ${r.med}`); set('v-skill', skillsOf(r).map((k, i) => { const t = skillState(i); return `<span class="${t === 'ready' ? '' : 'off'}"><kbd>${'FG'[i]}</kbd>${SKILLS[k].n}${t === 'cd' ? ' ' + Math.ceil(p.skCd[i]) : t === 'locked' ? `（${SKILL2_LV} 级）` : ''}</span>`; }).join(''));
  set('mats', Object.entries(MATS).map(([k, m]) => `<span><i style="color:${m.c};font-style:normal">${m.n}</i>${r.mats[k]}</span>`).join('') + `<span><i style="color:#6ad0ff;font-style:normal">数据</i>${r.data}</span>`);
  set('guns', r.weapons.map((it, i) => { if (!it) return `<div class="gun" style="--c:#665a4a"><b style="color:#a5977f"><kbd>${i + 1}</kbd>空武器位</b></div>`; const b = WEAPONS[it.base]; return `<div class="gun ${i === r.cur ? 'on' : ''}" style="--c:${RARITY[it.r].c}"><b><kbd>${i + 1}</kbd>${itemName(it)}</b><span>${ammoOf(it, r)}</span>${i === r.cur ? '<u id="rl"></u>' : ''}</div>`; }).reverse().join(''));
  if ($('rl')) scaleX('rl', p.rl > 0 ? 1 - p.rl / p.rlMax : 0);
  const b = G.boss; $('boss').hidden = !b?.awake; if (b?.awake) { set('b-name', b.name); scaleX('b-bar', b.hp / b.max); }
  const n = p.near; $('prompt').hidden = !n; $('prompt').className = n?.k === 'item' ? 'item' : ''; if (n) set('prompt', `<kbd>E</kbd>${nearLabel(n)}` + (n.k === 'item' ? card(n.o.item, rival(n.o.item)) : ''));
  setHurt(Math.min(.85, Math.max(0, p.hurtT) * 2.2 + (hp < .3 ? .3 + Math.sin(G.time * 5) * .12 : 0)));
  if ((mmT -= dt) <= 0) { mmT = .1; minimap(); }
}
/** 触屏：战斗中才出现冲刺和技能，靠近可互动的东西才出现互动键 */
let fightT = 0;
function touchHud(p, r) {
  if (G.heat || G.boss?.awake || G.hold?.on) fightT = G.time + 2; const f = fightT > G.time, n = p.near, w = r.weapons[r.cur], b = WEAPONS[w.base];
  $('t-dash').hidden = !f; $('t-dash').classList.toggle('off', p.sta < DASH * (1 - G.S.dash));
  skillsOf(r).forEach((k, i) => { const el = $('t-s' + i), t = skillState(i); el.hidden = !f || t === 'locked'; if (el.hidden) return; el.className = SKILLS[k].cost[0] + (t === 'ready' ? '' : ' off'); set('t-s' + i, t === 'cd' ? Math.ceil(p.skCd[i]) : SKILLS[k].n); });
  $('t-use').hidden = !n; if (n) { set('t-use', `<u></u><span>${nearLabel(n)}</span>`); $('t-use').firstChild.style.transform = `scaleX(${n && p.use?.time ? clamp(p.useT / p.use.time, 0, 1) : 0})`; }
  set('t-swap', `<u></u><b style="color:${RARITY[w.r].c}">${itemName(w)}</b> ${ammoOf(w, r)}`); $('t-swap').firstChild.style.transform = `scaleX(${p.rl > 0 ? 1 - p.rl / p.rlMax : 0})`;
}
function minimap() {
  const w = G.world, N = w.N, c = w.map.getContext('2d'), im = c.createImageData(N, N), d = im.data;
  for (let i = 0; i < N * N; i++) { if (!w.seen[i]) continue; const t = w.g[i], v = t === 1 ? [178, 160, 130] : t ? [96, 84, 66] : w.haz[i] ? [92, 122, 34] : w.indoor[i] ? [66, 57, 45] : [44, 38, 31]; d.set([...v, 235], i * 4); }
  c.putImageData(im, 0, 0); const S = 184, V = 34, q = S / V, k = 1.6, ox = clamp(G.p.x / k - V / 2, 0, N - V), oy = clamp(G.p.z / k - V / 2, 0, N - V);
  mm.imageSmoothingEnabled = false; mm.clearRect(0, 0, S, S); mm.drawImage(w.map, ox, oy, V, V, 0, 0, S, S);
  const dot = (X, Z, col, r) => { mm.fillStyle = col; mm.beginPath(); mm.arc((X / k - ox) * q, (Z / k - oy) * q, r, 0, 7); mm.fill(); }, seen = (X, Z) => w.seen[Math.floor(Z / k) * N + Math.floor(X / k)];
  for (const o of w.conts) if (!o.open && seen(o.x, o.z)) dot(o.x, o.z, o.k === 'survivor' ? '#7dffd0' : o.k === 'bench' ? '#6ad0ff' : '#eba53a', 2.6);
  for (const o of G.pickups) if (o.item) dot(o.x, o.z, RARITY[o.item.r].c, 2.4);
  for (const e of G.enemies) if (e.awake && seen(e.x, e.z)) dot(e.x, e.z, e.boss ? '#ff2a1a' : '#ff5a44', e.boss ? 5 : e.elite ? 3.6 : 2.3);
  const g = w.exitOpen ? w.exit : w.goal, gx = clamp((g.x / k - ox) * q, 7, S - 7), gy = clamp((g.z / k - oy) * q, 7, S - 7); mm.strokeStyle = w.exitOpen ? '#5affb8' : '#ffcf5a'; mm.lineWidth = 2; mm.strokeRect(gx - 5, gy - 5, 10, 10);
  mm.save(); mm.translate((G.p.x / k - ox) * q, (G.p.z / k - oy) * q); mm.rotate(-G.p.face + Math.PI); mm.fillStyle = '#fff'; mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 5); mm.lineTo(-4, 5); mm.fill(); mm.restore();
}
/** 每帧叠加层 */
export function overlay(dt, mouse) {
  x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, innerWidth, innerHeight);
  if (G.state === 'title' || !G.p) return; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const e of G.enemies) if (e.awake && !e.boss && (e.barT > 0 || e.elite)) { const s = project(e.x, e.y + (e.fly ? 2.6 : e.r * 1.6 + 1.5), e.z); if (!s.on) continue; const W = e.elite ? 56 : 34; x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(s.x - W / 2 - 1, s.y - 1, W + 2, 6); x.fillStyle = e.elite ? '#ffb03a' : '#e2553a'; x.fillRect(s.x - W / 2, s.y, W * clamp(e.hp / e.max, 0, 1), 4); if (e.elite) txt(e.name, s.x, s.y - 11, 13, '#ffd08a'); }
  let j = 0; for (const t of texts) { t.t -= dt; if (t.t <= 0) continue; t.y += dt * 1.7; const s = project(t.x, t.y, t.z); if (s.on) { x.globalAlpha = Math.min(1, t.t / t.max * 2); txt(t.s, s.x, s.y, Math.round(t.size * (1 + (t.big ? .9 : .35) * Math.max(0, 1 - (t.max - t.t) / .11))), t.c); x.globalAlpha = 1; } texts[j++] = t; } texts.length = j;
  if (G.opt.fps) { x.textAlign = 'left'; txt(`${Math.round(auto.fps)} 帧 · ${pixelRatio().toFixed(2)} 倍 · ${auto.t} 档 · 脚本 ${auto.cpu.toFixed(1)} 毫秒`, 12, innerHeight - 14, 12, '#bfe8a0'); x.textAlign = 'center'; }
  if (G.state !== 'play') return;
  const m = G.mark; if (m && (m.t -= dt) > 0) { const s = project(m.x, m.y, m.z), a = 6 + m.t * 30, b = a + 7; x.lineCap = 'round'; for (const [c, l] of [['rgba(0,0,0,.6)', 5], [m.c, 2.5]]) { x.strokeStyle = c; x.lineWidth = l; x.beginPath(); for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.moveTo(s.x + i * a, s.y + j * a); x.lineTo(s.x + i * b, s.y + j * b); } x.stroke(); } x.lineCap = 'butt'; } // 命中标记
  const w = G.world, g = w.exitOpen ? w.exit : w.goal, s = project(g.x, 1, g.z), cxx = innerWidth / 2, cyy = innerHeight / 2;
  if (!(s.x > 60 && s.x < innerWidth - 60 && s.y > 60 && s.y < innerHeight - 60 && s.on)) { // 屏外目标箭头：用世界方向，避免背面投影翻转
    const a = Math.atan2(g.z - G.p.z, g.x - G.p.x), R = Math.min(innerWidth, innerHeight) * .36, ax = cxx + Math.cos(a) * R, ay = cyy + Math.sin(a) * R; x.save(); x.translate(ax, ay); x.rotate(a); x.fillStyle = w.exitOpen ? '#5affb8' : '#ffcf5a'; x.globalAlpha = .85; x.beginPath(); x.moveTo(13, 0); x.lineTo(-7, 9); x.lineTo(-3, 0); x.lineTo(-7, -9); x.fill(); x.restore(); txt(Math.round(Math.hypot(g.x - G.p.x, g.z - G.p.z)) + ' 米', ax - Math.cos(a) * 26, ay - Math.sin(a) * 22, 13, '#e8dcc4');
  }
  const p = G.p; if (p.use && p.use.time) { const q = project(p.x, 2.7, p.z); x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,.6)'; x.beginPath(); x.arc(q.x, q.y, 15, 0, 7); x.stroke(); x.strokeStyle = '#eba53a'; x.beginPath(); x.arc(q.x, q.y, 15, -1.57, -1.57 + 6.283 * p.useT / p.use.time); x.stroke(); }
  let ch = mouse; if (!ch) { if (!G.input.fire) return; ch = project(G.input.ax, 1, G.input.az); } // 触屏把准星画在瞄准点上
  const sp = 8 + p.rig.recoil * 7, X = ch.x, Y = ch.y; x.lineWidth = 2; for (const [c, o] of [['rgba(0,0,0,.65)', 1], [p.rl > 0 ? '#eba53a' : '#fff', 0]]) { x.strokeStyle = c; x.lineWidth = 2 + o * 2; x.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(X + a * sp, Y + b * sp); x.lineTo(X + a * (sp + 8), Y + b * (sp + 8)); } x.stroke(); } x.fillStyle = '#fff'; x.fillRect(X - 1, Y - 1, 2, 2);
}
function txt(s, X, Y, size, c) { x.font = `700 ${size}px "PingFang SC","Microsoft YaHei",sans-serif`; x.lineWidth = 3.5; x.strokeStyle = 'rgba(0,0,0,.75)'; x.lineJoin = 'round'; x.strokeText(s, X, Y); x.fillStyle = c; x.fillText(s, X, Y); }

/* ---------- 物品 ---------- */
const fmt = (k, v) => { const f = AFFIX[k]?.f, s = v >= 0 ? '+' : ''; return f === 'p' ? s + Math.round(v * 100) + '%' : f === 'd' ? s + v.toFixed(1) : s + Math.round(v); };
const costStr = c => Object.entries(c).map(([k, v]) => `<i class="${G.run.mats[k] < v ? 'lack' : ''}">${MATS[k].n} ${v}</i>`).join(' ');
const shots = {}, SVG = { head: 'M12 3a8 8 0 0 0-8 8v6h4v-4h8v4h4v-6a8 8 0 0 0-8-8zM9 19h6v2H9z', body: 'M8 3 4 5v6l2 2v8h12v-8l2-2V5l-4-2a4 4 0 0 1-8 0zM9 12h6v2H9zm0 4h6v2H9z', feet: 'M7 3h6v9l6 3a3 3 0 0 1 2 3v2H7zM7 21h14v1H7z', gadget: 'M12 2 9 8l-6 1 4 5-1 7 6-3 6 3-1-7 4-5-6-1z' };
/** 图标：武器是实物小图，装备按部位画剪影 */
const icon = it => it.kind === 'weapon' ? `<img src="${gear[it.base] ? shots[it.base] ||= shotOf(gearMesh(it.base)) : shotOf(gearMesh(it.base))}" alt="">` : `<svg viewBox="0 0 24 24"><path d="${SVG[GEAR[it.base].slot]}"/></svg>`;
/** 身上同类里最弱的一件，用来比较；空位返回 null */
const rival = it => { const r = G.run; if (it.kind === 'gear') return r.gear[slotOf(it)]; const w = r.weapons; return w.every(Boolean) ? worth(w[0]) <= worth(w[1]) ? w[0] : w[1] : null; };
/** 属性对照表：[名称, 数值, 与 o 相比的变化] */
function rowsOf(it, o) {
  const d = itemDef(it);
  if (it.kind === 'weapon') {
    const s = wstats(it), q = o && wstats(o), D = f => q ? f(s, it) - f(q, o) : 0, m = d.kind === 'melee', L = [['秒伤', Math.round(dps(it)), D((_, i) => dps(i))], ['单发', Math.round(s.dmg) + (d.pellets ? '×' + d.pellets : ''), 0], [m ? '攻速' : '射速', s.rate.toFixed(1) + '/秒', D(a => a.rate)]];
    return m ? [...L, ['距离', (d.reach * G.S.reach).toFixed(1) + ' 米', 0]] : [...L, ['弹匣', s.mag, 0], ['换弹', s.reload.toFixed(1) + ' 秒', 0], ['弹药', d.ammo ? AMMO[d.ammo].n : '无限', 0]];
  }
  const s = gearStats(it), q = o ? gearStats(o) : {}; return [...new Set([...Object.keys(s), ...Object.keys(q)])].map(k => [AFFIX[k].n, s[k] ? fmt(k, s[k]) : '无', o ? (s[k] || 0) - (q[k] || 0) : 0]);
}
/** 物品详情；o 为对比对象 */
function card(it, o) {
  const r = RARITY[it.r], d = itemDef(it), mark = v => Math.abs(v) < .005 ? '' : v > 0 ? '<i class="up">▲</i>' : '<i class="dn">▼</i>';
  return `<div class="card" style="--c:${r.c}"><b>${itemName(it)}</b><small>${r.n} · ${it.kind === 'weapon' ? '武器' : SLOTS[d.slot]} · ${it.lv} 级${o ? ` · 对比 ${itemName(o)}` : ''}</small><div class="rows">${rowsOf(it, o).map(([n, v, q]) => `<span><u>${n}</u>${v}${mark(q)}</span>`).join('')}</div>${it.kind === 'weapon' && it.aff.length ? `<p class="aff">${it.aff.map(([k, v]) => `${AFFIX[k].n} ${fmt(k, v)}`).join('　')}</p>` : ''}${it.leg ? `<p class="leg">${LEGEND[it.leg].n}：${LEGEND[it.leg].d}</p>` : ''}${d.d ? `<p class="dimt">${d.d}</p>` : ''}</div>`;
}

/* ---------- 全屏界面 ---------- */
let sel = null, tab = 'gear', byHand = false;
export function show(html, dim = true) { scr.className = 'on' + (dim ? ' dim' : ''); scr.innerHTML = html; scr.scrollTop = 0; }
export function hide() { scr.className = ''; scr.innerHTML = ''; byHand = false; }
export const allItems = () => [...G.run.weapons, ...Object.values(G.run.gear), ...G.run.bag].filter(Boolean);
export const pickItem = (id, hand = true) => { sel = allItems().find(i => i.id === +id) || sel; byHand = hand; };
export const selected = () => sel;
export const picked = () => byHand;
const better = it => { const o = rival(it); return !o || worth(it) > worth(o) * 1.01; };
/** 可以放心拆的：低级，并且不比身上的好 */
export const junkOf = () => G.run.bag.filter(i => i.r <= 1 && !better(i));
const cell = (it, tag, nil) => { if (!it) return `<div class="cell nil">${nil ? `<small>${nil}</small>` : ''}</div>`; const q = !tag && better(it); return `<button class="cell ${sel === it ? 'sel' : ''}" style="--c:${RARITY[it.r].c}" data-a="sel" data-v="${it.id}" aria-label="${itemName(it)}">${icon(it)}${it.up ? `<em>+${it.up}</em>` : ''}${q ? '<i class="up">▲</i>' : ''}${tag ? `<small>${tag}</small>` : ''}</button>`; };
const matsRow = () => `<div class="matrow">${Object.entries(MATS).map(([k, m]) => `<span style="color:${m.c}">${m.n} <b>${G.run.mats[k]}</b></span>`).join('')}</div>`;
/** 一屏装备面板：身上六件、背包十四格、详情和操作同时可见，不用上下翻 */
function gearHtml(bench) {
  const r = G.run; if (sel && !allItems().includes(sel)) { sel = null; byHand = false; } sel ||= r.weapons[r.cur];
  const eq = r.weapons.includes(sel) || Object.values(r.gear).includes(sel), uc = upgradeCost(sel), maxed = sel.up >= UPGRADE_MAX, only = sel.kind === 'weapon' && eq && r.weapons.filter(Boolean).length < 2; let b = '';
  if (sel.kind === 'weapon' && !eq) b += r.weapons.map((w, i) => `<button class="pri" data-a="equip" data-v="${i}">${w ? `换下 ${itemName(w)}` : `装到 ${i + 1} 号位`}</button>`).join('');
  if (sel.kind === 'gear' && !eq) b += '<button class="pri" data-a="equip">装备</button>';
  if (bench) { b += `<button class="${eq ? 'pri' : ''}" data-a="upgrade" ${maxed || !canPay(uc) ? 'disabled' : ''}>${maxed ? '已满级' : `升级 +${sel.up + 1}<span class="cost">${costStr(uc)}</span>`}</button>`; if (sel.aff.length) b += `<button data-a="reroll" ${canPay({ core: 1 }) ? '' : 'disabled'}>重铸词条<span class="cost">${costStr({ core: 1 })}</span></button>`; }
  if (eq) b += `<button data-a="unequip" ${only || r.bag.length >= BAG ? 'disabled' : ''}>卸下</button>`; else b += `<button data-a="scrap">拆解<span class="cost">${Object.entries(salvageGain(sel)).map(([k, v]) => `${MATS[k].n}+${v}`).join(' ')}</span></button>`;
  const junk = junkOf().length;
  return `<div class="pk"><div class="own"><div class="eq">${r.weapons.map((w, i) => cell(w, `${i + 1} 号位`, `${i + 1} 号位`)).join('')}${Object.keys(SLOTS).map(s => cell(r.gear[s], SLOTS[s], SLOTS[s])).join('')}</div>
  <div class="bagbar"><span>背包 ${r.bag.length} / ${BAG}</span><button data-a="best" ${r.bag.length ? '' : 'disabled'}>换上最好的</button><button data-a="junk" ${junk ? '' : 'disabled'}>拆掉低级的 ${junk || ''}</button></div>
  <div class="grid">${Array.from({ length: BAG }, (_, i) => cell(r.bag[i])).join('')}</div></div>
  <div class="det">${card(sel, eq ? null : rival(sel))}<div class="act">${b}</div>${bench ? '' : '<p class="dimt hint">升级和重铸要在工作台或安全屋进行</p>'}</div></div>`;
}
const statRow = (n, v) => `<span><i class="dimt">${n}</i>${v}</span>`;
function statHtml() {
  const S = G.S, r = G.run, C = CLASSES[r.cls], pc = v => Math.round(v * 100) + '%', hp = Math.ceil(G.state === 'safe' ? Math.min(r.hp, S.hp) : G.p.hp);
  return `<div class="two"><div class="box"><h3>${SEX[r.sex].n} · ${C.n} · ${r.lv} 级</h3><div class="stats">${statRow('生命', `${hp} / ${S.hp}`)}${statRow('精力', `${S.sta}，每秒 +${S.staR.toFixed(0)}`)}${statRow('法力', `${S.mana}，每秒 +${S.manaR.toFixed(1)}`)}${statRow('护甲', `${Math.round(S.armor)}（减伤 ${pc(armorCut(S.armor))}）`)}${statRow('武器伤害', pc(S.dmg))}${statRow('技能伤害', pc(S.skill))}${statRow('射速 / 攻速', pc(S.rate))}${statRow('暴击', `${pc(S.crit)} / ${pc(S.critd)}`)}${statRow('移动速度', pc(S.spd))}</div></div>
  <div class="box"><h3>技能</h3>${skillRows(r.cls, r.lv)}<h3 style="margin-top:12px">特质</h3>${Object.keys(r.perks).length ? `<div class="tags">${Object.entries(r.perks).map(([k, n]) => `<span title="${PERKS[k].d}">${PERKS[k].n}${n > 1 ? ' ×' + n : ''}</span>`).join('')}</div>` : '<p class="dimt">升级后可以选择</p>'}</div></div>`;
}
const RES = { sta: '精力', mana: '法力' };
const skillRows = (cls, lv = 1) => CLASSES[cls].skills.map((k, i) => { const s = SKILLS[k]; return `<div class="sk ${s.cost[0]}"><b>${s.n}</b><span>${s.d}<small>${RES[s.cost[0]]} ${s.cost[1]} · 冷却 ${s.cd} 秒${i && lv < SKILL2_LV ? ` · ${SKILL2_LV} 级解锁` : ''}</small></span></div>`; }).join('');
/** 顶栏：标题、分页、材料、关闭 */
const frame = (name, tabs, body, close) => show(`<div class="page"><header><h2>${name}</h2><nav>${tabs.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${n}</button>`).join('')}</nav>${close ? '<button class="x" data-a="close" aria-label="关闭">✕</button>' : ''}</header>${matsRow()}<main>${body}</main></div>`);
export function pack(bench) { if (tab !== 'gear' && tab !== 'stat') tab = 'gear'; frame(bench ? '工作台' : '背包', [['gear', '装备'], ['stat', '角色']], tab === 'stat' ? statHtml() : gearHtml(bench), true); }
/** 选人界面：场景里的主角就是预览 */
export function hero({ cls, sex }, hasRun) {
  const C = CLASSES[cls], b = C.base, g = C.grow, bar = (k, n, max) => `<div class="bar ${k}"><span>${n}</span><i><u style="width:${b[k] / max * 100}%"></u></i><b>${b[k]}</b><small>每级 +${g[k]}</small></div>`;
  show(`<div id="pick"><div class="top"><button data-a="title2">返回</button><div class="seg">${Object.entries(SEX).map(([k, s]) => `<button class="${k === sex ? 'on' : ''}" data-a="sex" data-v="${k}">${s.t} · ${s.n}</button>`).join('')}</div></div>
  <div class="panel"><div class="seg">${Object.entries(CLASSES).map(([k, c]) => `<button class="${k === cls ? 'on' : ''}" data-a="cls" data-v="${k}">${c.n}</button>`).join('')}</div><p>${C.d}开局武器：${C.start.filter(Boolean).map(k => WEAPONS[k].n).join('、')}。</p>${bar('hp', '生命', 140)}${bar('sta', '精力', 140)}${bar('mana', '法力', 140)}${skillRows(cls)}<button class="pri go" data-a="go1">${hasRun ? '出发（会放弃上次的进度）' : '出发'}</button></div></div>`, false);
}

const TIPS = ['冲刺的瞬间可以穿过子弹。', '盾卫机正面几乎打不穿，绕到背后或用爆炸。', '爆炸桶不分敌我，引敌人过去。', '巨力兽冲撞撞墙后会眩晕，那是输出的时机。', '精英敌人必掉物品和能量核心。', '多余的装备拆掉，材料用来升级主力武器。', '敌人的火焰也会点燃它们自己人。'];
export function title(meta, hasSave) {
  show(`<div id="title"><div class="wrap"><h1>余烬荒原</h1><p>旧世界倒下的第二十三年，活着的人已经不多。你是其中之一。穿过八片废墟，把能用的一切都捡起来，打到最后那台机器面前。</p>
  <div class="btns">${hasSave ? `<button class="pri" data-a="cont">继续（第 ${hasSave.level + 1} 站前）</button><button data-a="new">重新开始</button>` : '<button class="pri" data-a="new">开始</button>'}<button data-a="shelter">避难所</button><button data-a="opts">设置</button></div>
  <div class="tkeys">按住左半边屏幕移动。按住右半边射击，会自动瞄准最近的敌人；按住拖动可以手动瞄准。物品自动拾取，点武器名换武器。战斗时右侧会出现冲刺和职业技能。</div><div class="keys"><span><kbd>W A S D</kbd>移动</span><span><kbd>鼠标</kbd>瞄准与射击</span><span><kbd>空格</kbd>冲刺</span><span><kbd>E</kbd>按住搜刮</span><span><kbd>R</kbd>换弹</span><span><kbd>1 2 / 滚轮</kbd>切换武器</span><span><kbd>Q</kbd>医疗包</span><span><kbd>F G</kbd>职业技能</span><span><kbd>Tab</kbd>背包与装备</span><span><kbd>Esc</kbd>暂停</span></div>
  ${meta.runs ? `<p class="dimt">出发 ${meta.runs} 次 · 最远第 ${meta.best} 站 · 通关 ${meta.wins} 次</p>` : ''}</div></div>`, false);
}
export function shelter(meta) {
  show(`<div class="wrap"><div class="btns" style="justify-content:space-between"><h2>避难所</h2><button data-a="title">返回</button></div><p>带回来的旧世界数据能让后来的人走得更远。强化永久生效。</p><div class="matrow"><span style="color:#6ad0ff">旧世界数据 <b style="color:var(--bone)">${meta.data}</b></span></div>
  <div class="list box">${Object.entries(META).map(([k, m]) => { const n = meta.up[k] || 0, c = m.cost * (n + 1); return `<button data-a="meta" data-v="${k}" ${n >= m.max || meta.data < c ? 'disabled' : ''}><span>${m.n}　${n} / ${m.max}<small>${m.d}</small></span><span>${n >= m.max ? '已满级' : `数据 ${c}`}</span></button>`; }).join('')}</div></div>`);
}
/** 模型署名（CC BY 4.0 要求）：用途、原名、作者、页面 */
const CREDITS = [
  ['行尸', 'Zombie (Rigged & Animated)', 'Aiden Studios', 'zombie-rigged-animated-131688807ad444609ed9b2ed572dc4aa'],
  ['喷吐者', 'Zombie Hazmat', 'LxNazarov', 'zombie-hazmat-49b3b4307f6a4d2386fdb02354158d04'],
  ['巨力兽', 'Three-Head Baby Mutant', 'LxNazarov', 'three-head-baby-mutant-a769a92a263d47488b8fb2136c2759fb'],
  ['武装分子', 'Soldier fully rigged character', 'Bad boy for life', 'soldier-fully-rigged-character-d5ee1b51099741d2b5e4010f4f781263'],
  ['盾卫机', 'Medium Mech Striker', 'MSGDI', 'medium-mech-striker-27ba717c173a40b7841d2f2c6a89d823'],
  ['猎杀无人机', 'Industrial Drone - Rigged and Animated', 'HighPolyDensity（文件内署名 Greeble3d）', 'industrial-drone-rigged-and-animated-7ce7efc6c061403087a783ee84d34bef'],
  ['友方无人机', 'Military Drone - Rigged and Animated', 'HighPolyDensity（文件内署名 Greeble3d）', 'military-drone-rigged-and-animated-c89889fc1fdf49a280cd546c1e3b7de9'],
  ['废弃轿车', 'Abandoned Generic Sedan 1 - Game Ready', 'Rashad Ibrahimli', 'abandoned-generic-sedan-1-game-ready-6a2169dafc254f399387a679305bb1bf'],
  ['特种兵 男', 'S.W.A.T. Operator', 'Mateusz Woliński', 'swat-operator-9e82fabf26194896b5ad4a364d864eab'],
  ['特种兵 女', 'female specops', 'DJMaesen', 'female-specops-367a37bf5c0b48e688195d915c5496a2'],
  ['刺客 男', 'Hooded Assassin', 'kanyewest', 'hooded-assassin-ee784668436143bc865bf5d320f3d80c'],
  ['刺客 女', 'Female Assassin', 'aaaadi', 'female-assassin-7f34c090813942b4be66653b2492c029'],
  ['法师 男、叛乱仿生人', 'SCI-FI SuperSoldier - Game-ready [ANIMATED]', 'Sihgames', 'sci-fi-supersoldier-game-ready-animated-09e0bd9c9715463584cd847d9b30a140'],
  ['法师 女', 'Sader 4k ver', 'sader', 'sader-4k-ver-5f7b7f18ed32471ca56ae5f3be1a5490'],
  ['生锈手枪、废铁', 'G19 Pistol, Game Ready, Free version', 'Rotuma', 'g19-pistol-game-ready-free-version-e3412d9803f04bdaa97ad9b68ed665d7'],
  ['左轮', '357 Python Revolver (Rigged/Game Ready)', 'Erai', '357-python-revolver-riggedgame-ready-3b81c991e9c84236a5c03895f9ca0aa3'],
  ['冲锋枪', 'MAC-11', 'SK3D', 'mac-11-9f0dbab63c6c4ab2bee9b141ed58383e'],
  ['泵动霰弹枪', 'Remington 870 POLICE MAGNUM', 'Jamie McFarlane', 'remington-870-police-magnum-3dd0ec6a4d8a4347a528f7840694581b'],
  ['双管短喷', 'Sawed-off Shotgun', 'Matthew-David', 'sawed-off-shotgun-955a7d1a195848b990bd8362396375bd'],
  ['突击步枪', 'Ar15', 'wburton', 'ar15-924e1cc70ce34c8887c3031f7658889b'],
  ['反器材步枪', 'Heavy Sniper Rifle', 'tnnv', 'heavy-sniper-rifle-ff516fd86b334cb2b73882f78ff3234d'],
  ['轻机枪', 'LMG', 'DJMaesen', 'lmg-8c24d7374ea64bdab1c30f49c69d5ed8'],
  ['钢筋弩', 'Battlefield Crossbow', 'Chellew', 'battlefield-crossbow-5db52fba190d469ba33fdc87298c197e'],
  ['火焰喷射器', 'Flamethrower', 'DJMaesen', 'flamethrower-e7c1cdba89454ec291e8a5bcaff446ee'],
  ['榴弹发射器', 'M79 Grenade Launcher', 'denis1.eremin', 'm79-grenade-launcher-f1309916894a45e3ae6eb24f17f728d4'],
  ['特斯拉线圈', 'Z-1V High-Voltage Pistol', 'valterjherson1', 'z-1v-high-voltage-pistol-725d65cfd7b045f89ccf178127e16c05'],
  ['脉冲激光枪', 'AR-H470', 'Frostoise', 'ar-h470-4b38c160243743d681d6fdaf3bd77ddb'],
  ['武士刀', 'Katana', 'Joan LP', 'katana-bee6931856084cd4886b2901226bca6a'],
  ['弯刀', 'Machete', 'Belonosoff', 'machete-340a3bed238f48b0aa169c38e1e75066'],
  ['飞刀', 'Combat Knife', 'OverLord', 'combat-knife-48e00da7aeb94530a5d0e0c3d58ca274'],
  ['三种法杖', 'Sci Fi Staff', 'zenkuri', 'sci-fi-staff-1fb307f8f1444f02bea30edefee3cc48'],
  ['医疗包', 'Medkit_low', '3dmodelsst', 'medkit-low-d7ef295b68684fa39c1477b79879e890'],
  ['弹药', 'Ammo Box', 'murilojones', 'ammo-box-7769cee68de94d56ab1f15065091e917'],
  ['电子件', 'Circuit Board', 'Philip Osborne', 'circuit-board-7d667eb9648d48bb9a91cd7d2ca456c8'],
  ['化学品', 'Jerry Can - Game Ready PBR', 'Billy Jackman', 'jerry-can-game-ready-pbr-612cdbbed93242c0b158c01fe2b5ea34'],
  ['装备掉落', 'Tactical Explorer Backpack', 'yronthal', 'tactical-explorer-backpack-adc0e037e7ce458ebd5418ba8f30d22b'],
  ['屠夫', 'zombie Butcher', 'antx', 'zombie-butcher-c3066d1fded84c9997d5d95492710cf6'],
  ['胀气尸', 'The Bloated One', 'SAVA', 'the-bloated-one-012916b79a7f424cbf4bee5d7d380143'],
  ['剥皮犬', 'Skinless Hound - Exposed Muscle Beast', 'Pigcraft', 'skinless-hound-exposed-muscle-beast-571d10257011423fa4c4d450e36b350c'],
  ['母巢', 'Vampirical Blight Queen', 'HighPolyDensity', 'vampirical-blight-queen-943c5865b9f94ce48ccea253382c0d77'],
  ['巢虫', 'Vampirical Blight Drone', 'HighPolyDensity', 'vampirical-blight-drone-b214751af77b4609be858399923eea41'],
  ['自爆爬虫', 'Sci-Fi Spider Drone', 'zaina', 'sci-fi-spider-drone-19e86f42c8604d27983841a89f6507fc'],
  ['OMEGA', 'Spider Tank – Sci-Fi Combat Mech', 'dg.flavio.israel', 'spider-tank-sci-fi-combat-mech-784b14ee5f694bb2ab08b0f6ef8872a0'],
  ['能量核心、能量电池', 'Sci Fi Power Cell', 'roger.soucy', 'sci-fi-power-cell-814eedf8b7b345948d733f4f923cbecf'],
  ['数据', 'SSD Flash Drive', 'theohatkeindor', 'ssd-flash-drive-5675e223c0664a12b39ed38d8f091109'],
  ['布料', 'Folded Towel', 'Nicothin', 'folded-towel-c5f9e72edf7d4b5eaa2ec9b95c3b099d'],
];
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
export const credits = back => show(`<div class="wrap"><div class="btns" style="justify-content:space-between"><h2>素材署名</h2><button data-a="${back}">返回</button></div><div class="box"><h3>角色与道具模型</h3><p>以下模型来自 Sketchfab，按 ${link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')} 授权使用。均经过修改：减面、合并贴图、调色，部分重新摆放姿势并改绑骨骼。</p><ul class="cred">${CREDITS.map(([c, t, a, u]) => `<li>${c}：${link('https://sketchfab.com/3d-models/' + u, t)}，作者 ${a}</li>`).join('')}</ul></div><div class="box"><h3>其他素材</h3><p>材质与部分道具来自 ${link('https://polyhaven.com/', 'Poly Haven')}，动作曲线来自 ${link('https://quaternius.itch.io/', 'Quaternius')}，枪声来自 ${link('https://f8studios.itch.io/', 'SnakeF8')}。</p></div></div>`);
export function options(back) {
  const o = G.opt; show(`<div class="wrap" style="align-items:center"><h2>设置</h2><div class="box list" style="gap:14px"><label class="opt">音效<input type="range" min="0" max="1" step=".05" value="${o.sfx}" data-o="sfx"></label><label class="opt">音乐<input type="range" min="0" max="1" step=".05" value="${o.music}" data-o="music"></label><label class="opt">画质<select data-o="quality">${['流畅', '均衡', '精细'].map((n, i) => `<option value="${i}" ${i === o.quality ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="opt">震动与顿帧<input type="checkbox" data-o="shake" ${o.shake ? 'checked' : ''}></label><label class="opt">显示帧率<input type="checkbox" data-o="fps" ${o.fps ? 'checked' : ''}></label></div><div class="btns"><button data-a="${back === 'pause' ? 'cred2' : 'cred'}">素材署名</button><button data-a="${back}">返回</button></div></div>`);
}
export const pause = () => show(`<div class="wrap" style="align-items:center"><h2>已暂停</h2><div class="list" style="width:280px"><button class="pri" data-a="close">继续</button><button data-a="pack">背包与装备</button><button data-a="opts2">设置</button><button data-a="leave">${G.run.level > 1 ? '回标题（从上个安全屋继续）' : '回标题（本关进度不保留）'}</button><button data-a="quit">放弃本局并结算数据</button></div><p class="dimt">${TIPS[rand(0, TIPS.length) | 0]}</p></div>`);
export function perks(ks) { const g = CLASSES[G.run.cls].grow; show(`<div class="wrap"><h2>等级 ${G.run.lv - G.perkQ + 1}：选择一项</h2><p class="dimt">生命 +${g.hp}　精力 +${g.sta}　法力 +${g.mana}${G.run.lv - G.perkQ + 1 === SKILL2_LV ? `　<b style="color:var(--haz)">新技能：${SKILLS[skillsOf(G.run)[1]].n}</b>` : ''}</p><div class="cards">${ks.map((k, i) => { const p = PERKS[k], n = G.run.perks[k] || 0; return `<button class="pick" data-a="perk" data-v="${k}"><span class="g">${p.g}</span><b>${p.n}</b><span>${p.d}</span><em><kbd>${i + 1}</kbd>${p.max > 1 ? `${n} / ${p.max} 层` : '唯一'}</em></button>`; }).join('')}</div></div>`); }
export function safe() {
  const r = G.run, nx = BIOMES[Math.floor(r.level / 2) % 4], boss = (r.level + 1) % 2 === 0;
  const body = tab === 'gear' ? gearHtml(true) : tab === 'stat' ? statHtml() : tab === 'craft' ? `<div class="list box">${Object.entries(RECIPES).map(([k, c]) => `<button data-a="craft" data-v="${k}" ${canPay(c.c) && !craftFull(k) ? '' : 'disabled'}><span>${c.n}<small>${c.d}</small></span><span class="cost">${costStr(c.c)}</span></button>`).join('')}</div><p class="dimt">背包 ${r.bag.length} / ${BAG}　医疗包 ${r.med} / ${CARRY.med}　${Object.entries(AMMO).map(([k, a]) => `${a.n} ${r.ammo[k]}`).join('　')}</p>`
    : `<p>第 ${r.level} 站已通过，伤口包扎好了，进度已保存。下一站：${nx.d}${boss ? `<br><b style="color:#ff8a5a">首领：${ENEMIES[nx.boss].n}</b>` : ''}</p><div class="cards">${r.next.map(k => `<button class="pick" data-a="go" data-v="${k}"><b>${nx.n}</b><span>${ROUTES[k].n}：${ROUTES[k].d}</span><em>${ROUTES[k].r}</em></button>`).join('')}</div>`;
  frame('安全屋', [['gear', '装备'], ['stat', '角色'], ['craft', '制作'], ['route', '出发']], body, false);
}
/** 已到上限、制作会浪费材料 */
export const craftFull = k => k === 'ammo' ? Object.entries(AMMO).every(([a, d]) => G.run.ammo[a] >= d.max) : k === 'weapon' || k === 'gear' ? G.run.bag.length >= BAG : G.run[k] >= CARRY[k];
export const setTab = t => tab = t;
export function over(win, banked) {
  const r = G.run; show(`<div class="wrap" style="align-items:center;text-align:center"><h2 style="font-size:44px;color:${win ? 'var(--haz)' : '#e8664a'}">${win ? '主宰核心已熄灭' : '你倒在了第 ' + r.level + ' 站'}</h2><p>${win ? '工厂第一次安静下来。远处有人点起了篝火，一堆，两堆，然后是一整片。' : `死因：${r.killer || '未知'}。总会有下一个人捡起你的背包。`}</p>
  <div class="box" style="width:min(560px,100%);text-align:left"><div class="stats">${statRow('等级', r.lv)}${statRow('用时', `${Math.floor(r.time / 60)} 分 ${Math.floor(r.time % 60)} 秒`)}${statRow('击杀', r.kills)}${Object.entries(r.byFac).map(([k, n]) => statRow(FACTIONS[k], n)).join('')}${statRow('搜刮容器', r.looted)}${statRow('救出幸存者', r.saved)}${statRow('带回数据', banked)}</div></div>
  <div class="btns">${win ? '<button class="pri" data-a="endless">继续深入（无尽）</button>' : '<button class="pri" data-a="new">再来一局</button>'}<button data-a="shelter">避难所</button><button data-a="title">标题</button></div></div>`);
}
export const setHud = on => { $('hud').hidden = !on; };
export const resetHud = () => { fightT = 0; lag = 1; $('toasts').innerHTML = ''; };
scr.addEventListener('mouseover', e => { const b = e.target.closest('button'); if (b && b !== resetHud.b) sfx('ui'); resetHud.b = b; });
