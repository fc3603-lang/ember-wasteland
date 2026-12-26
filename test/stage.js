// 摆拍：把指定怪物静止排在主角周围，用来检查模型与光照。
const { G, startLevel, start, spawnEnemy, draw } = __game;
export function stage(level, kinds, { route = 'calm', mv = 0, atk = 0, gap = 2.6, gun = null, t = .6 } = {}) {
  G.auto = true; start(); if (gun) G.run.weapons[0] = __game.makeWeapon(gun, 2, 1); startLevel(level, route); document.getElementById('hud').hidden = true;
  for (const e of G.enemies) { e.rig.free(); e.ring?.removeFromParent(); } G.enemies = []; G.boss = null; G.state = 'title'; const p = G.p, n = Math.min(kinds.length, 6);
  kinds.forEach((k, i) => { const r = i / 6 | 0; spawnEnemy(k, p.x + (i % 6 - (n - 1) / 2) * gap, p.z - 3 - r * 3.4); const e = G.enemies.at(-1); e.rig.root.rotation.y = (i % 3 - 1) * .7; for (let q = 0; q < t * 60; q++) e.rig.anim(1 / 60, mv); e.rig.atk = atk; e.rig.anim(1 / 60, mv); });
  p.rig.root.rotation.y = Math.PI * .8; for (let q = 0; q < t * 60; q++) p.rig.anim(1 / 60, mv); document.getElementById('scr').className = ''; document.body.classList.remove('play'); draw(.016); return __game.info();
}
