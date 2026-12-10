import { ARENA_RADIUS } from './sim.js';

// 簡單電腦對手：靠近最近的敵人攻擊，掉出場地時試著跳回來
export function createBot(level = 1) {
  return { level, think: 0, cur: { mx: 0, mz: 0 }, wantAttack: null };
}

export function botInput(bot, me, world, dt) {
  const out = { mx: 0, mz: 0, jump: false, light: false, heavy: false, dash: false };
  if (!me.alive) return out;
  const r = Math.hypot(me.pos.x, me.pos.z);

  // 復原：離開平台就往中心飛
  if (r > ARENA_RADIUS - 0.8 || me.pos.y < -0.5) {
    out.mx = -me.pos.x / (r || 1); out.mz = -me.pos.z / (r || 1);
    if (!me.onGround && me.vel.y < 0 && me.jumpsLeft > 0) out.jump = true;
    else if (!me.onGround && me.vel.y < -4 && Math.random() < 0.1) out.dash = true;
    return out;
  }

  bot.think -= dt;
  let target = null, best = Infinity;
  for (const q of world.players) {
    if (q === me || !q.alive) continue;
    const d = Math.hypot(q.pos.x - me.pos.x, q.pos.z - me.pos.z) + Math.abs(q.pos.y - me.pos.y);
    if (d < best) { best = d; target = q; }
  }
  if (!target) return out;

  const dx = target.pos.x - me.pos.x, dz = target.pos.z - me.pos.z;
  const d = Math.hypot(dx, dz) || 1;

  // 沒拿道具時，附近有道具就去撿
  if (!me.held && world.items) {
    let it = null, bd = Infinity;
    for (const i of world.items) {
      if (i.pos.y > 1) continue;
      const di = Math.hypot(i.pos.x - me.pos.x, i.pos.z - me.pos.z);
      if (di < bd) { bd = di; it = i; }
    }
    if (it && bd < 9 && bd < d * 0.8) {
      out.mx = (it.pos.x - me.pos.x) / (bd || 1); out.mz = (it.pos.z - me.pos.z) / (bd || 1);
      return out;
    }
  }
  // 遠距離道具：保持距離、面向對手開火
  if (me.held?.type === 'potion' && me.damage > 35 && !me.attack) { out.light = true; return out; }
  if (me.held?.type === 'mine' && d < 5 && !me.attack && Math.random() < 0.05) { out.light = true; }
  const RANGE = { pistol: [2, 11], rpg: [3.5, 13], ball: [2, 9], bomb: [3, 8], shotgun: [1.2, 5], boomerang: [2, 9] };
  const rg = me.held && RANGE[me.held.type];
  if (rg) {
    if (d > rg[1]) { out.mx = dx / d; out.mz = dz / d; }
    else if (d < rg[0]) { out.mx = -dx / d; out.mz = -dz / d; }
    else {
      out.mx = dx / d * 0.2; out.mz = dz / d * 0.2;
      const aligned = Math.abs(angleDiff(me.facing, Math.atan2(dx, dz))) < 0.25;
      if (aligned && !me.attack && Math.random() < (me.held.type === 'pistol' ? 0.25 : 0.05)) out.light = true;
    }
    return out;
  }
  if (bot.think <= 0) {
    bot.think = 0.15 + Math.random() * 0.25;
    const jitter = (Math.random() - 0.5) * 0.8;
    const c = Math.cos(jitter), s = Math.sin(jitter);
    const nx = dx / d, nz = dz / d;
    bot.cur = { mx: nx * c - nz * s, mz: nx * s + nz * c };
    if (Math.random() < 0.08) out.jump = true;
  }
  if (d > 1.4) { out.mx = bot.cur.mx; out.mz = bot.cur.mz; }
  else {
    out.mx = dx / d * 0.2; out.mz = dz / d * 0.2; // 轉向對手
    if (!me.attack && Math.random() < 0.06) {
      if (!me.held && Math.random() < 0.3 + target.damage / 300) out.heavy = true; else out.light = true;
    }
  }
  if (target.pos.y > me.pos.y + 1.5 && me.onGround && Math.random() < 0.05) out.jump = true;
  return out;
}

function angleDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
