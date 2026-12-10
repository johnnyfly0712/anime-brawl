// 純遊戲邏輯（不依賴 Three.js），之後可直接搬到伺服器上跑，做伺服器權威的連線對戰。

export const ARENA_RADIUS = 12;
export const KILL_Y = -14;
export const KILL_DIST = 32;
const GRAVITY = -32;
const MOVE_SPEED = 7.5;
const AIR_ACCEL = 25;
const GROUND_ACCEL = 60;
const JUMP_VEL = 12;
const BODY_RADIUS = 0.55;


export const ATTACKS = {
  light: { startup: 0.07, active: 0.1, total: 0.28, dmg: 4, base: 3.5, growth: 0.07, reach: 1.2, radius: 0.85, lift: 0.35 },
  saber: { startup: 0.06, active: 0.12, total: 0.3, dmg: 8, base: 5, growth: 0.12, reach: 1.9, radius: 1.0, lift: 0.35 },
  hammer: { startup: 0.35, active: 0.15, total: 0.8, dmg: 20, base: 12, growth: 0.22, reach: 1.6, radius: 1.35, lift: 0.75 },
  bat: { startup: 0.12, active: 0.12, total: 0.45, dmg: 11, base: 8.5, growth: 0.17, reach: 1.7, radius: 1.15, lift: 0.5 },
  heavy: { startup: 0.28, active: 0.12, total: 0.65, dmg: 12, base: 7, growth: 0.14, reach: 1.45, radius: 1.05, lift: 0.55 },
};

// 道具：uses = 可用次數
export const ITEMS = {
  bat: { name: '球棒', uses: 8 },
  ball: { name: '球', uses: 1 },
  bomb: { name: '炸藥', uses: 1 },
  pistol: { name: '手槍', uses: 8 },
  rpg: { name: 'RPG', uses: 2 },
  saber: { name: '光劍', uses: 15 },
  hammer: { name: '大鐵鎚', uses: 4 },
  shotgun: { name: '霰彈槍', uses: 4 },
  mine: { name: '地雷', uses: 1 },
  boomerang: { name: '回力鏢', uses: 1 },
  potion: { name: '回復藥', uses: 1 },
};
export const MELEE = new Set(['bat', 'saber', 'hammer']);
const ITEM_TYPES = Object.keys(ITEMS);
const ITEM_WEIGHTS = { bat: 3, ball: 2.5, bomb: 2.5, pistol: 2, rpg: 1, saber: 2, hammer: 1.2, shotgun: 1.5, mine: 2, boomerang: 2, potion: 1.5 };
const ITEM_INTERVAL = 5;
const MAX_ITEMS = 4;

export function createWorld(opts = {}) {
  return { stocks: opts.stocks ?? 1, time: 0, players: [], items: [], projectiles: [], events: [], over: false, winner: null, nextId: 1, itemTimer: 3 };
}

function spawnPoint(i, n) {
  const a = (i / Math.max(n, 1)) * Math.PI * 2;
  return { x: Math.cos(a) * 6, y: 4, z: Math.sin(a) * 6 };
}

export function addPlayer(world, { id, name, color }) {
  const p = {
    id, name, color,
    pos: { x: 0, y: 4, z: 0 }, vel: { x: 0, y: 0, z: 0 },
    facing: 0, onGround: false, jumpsLeft: 2,
    damage: 0, stocks: world.stocks,
    attack: null, hitstun: 0, invuln: 1.5, dashCd: 0,
    respawn: 0, alive: true, eliminated: false, lastHitBy: null, kos: 0,
    held: null, useCd: 0, pickCd: 0,
  };
  world.players.push(p);
  resetSpawns(world);
  return p;
}

function resetSpawns(world) {
  world.players.forEach((p, i) => {
    const s = spawnPoint(i, world.players.length);
    p.pos = { ...s };
    p.facing = Math.atan2(-s.x, -s.z);
  });
}

export function resetWorld(world) {
  world.time = 0; world.over = false; world.winner = null; world.events = [];
  world.items = []; world.projectiles = []; world.itemTimer = 3;
  for (const p of world.players) {
    Object.assign(p, {
      vel: { x: 0, y: 0, z: 0 }, onGround: false, jumpsLeft: 2, damage: 0, stocks: world.stocks,
      attack: null, hitstun: 0, invuln: 1.5, dashCd: 0, respawn: 0, alive: true, eliminated: false,
      lastHitBy: null, kos: 0, held: null, useCd: 0, pickCd: 0,
    });
  }
  resetSpawns(world);
}

const EMPTY = { mx: 0, mz: 0, jump: false, light: false, heavy: false, dash: false };

// inputs: { [playerId]: { mx, mz, jump, light, heavy, dash } }，按鍵類是「這一幀剛按下」
export function step(world, inputs, dt) {
  world.time += dt;
  if (world.over) return;
  const ps = world.players;

  for (const p of ps) {
    if (p.eliminated) continue;
    if (!p.alive) {
      p.respawn -= dt;
      if (p.respawn <= 0) {
        p.alive = true;
        p.pos = { x: 0, y: 7, z: 0 }; p.vel = { x: 0, y: 0, z: 0 };
        p.damage = 0; p.invuln = 2; p.jumpsLeft = 2; p.attack = null; p.hitstun = 0;
        world.events.push({ type: 'respawn', id: p.id });
      }
      continue;
    }
    const inp = inputs[p.id] || EMPTY;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.useCd = Math.max(0, p.useCd - dt);
    p.pickCd = Math.max(0, p.pickCd - dt);
    const canAct = p.hitstun <= 0 && !p.attack;

    // 移動
    let mx = inp.mx, mz = inp.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    if (p.hitstun > 0) {
      p.hitstun -= dt;
    } else {
      const slow = p.attack ? 0.25 : 1;
      const tx = mx * MOVE_SPEED * slow, tz = mz * MOVE_SPEED * slow;
      const acc = (p.onGround ? GROUND_ACCEL : AIR_ACCEL) * dt;
      p.vel.x += clamp(tx - p.vel.x, -acc, acc);
      p.vel.z += clamp(tz - p.vel.z, -acc, acc);
      if (len > 0.1 && !p.attack) p.facing = Math.atan2(mx, mz);
    }

    if (canAct && inp.jump && p.jumpsLeft > 0) {
      p.vel.y = JUMP_VEL * (p.jumpsLeft === 2 ? 1 : 0.9);
      p.jumpsLeft--; p.onGround = false;
      world.events.push({ type: 'jump', id: p.id });
    }
    if (canAct && inp.dash && p.dashCd <= 0) {
      const dx = len > 0.1 ? mx : Math.sin(p.facing), dz = len > 0.1 ? mz : Math.cos(p.facing);
      const d = Math.hypot(dx, dz) || 1;
      p.vel.x = dx / d * 16; p.vel.z = dz / d * 16;
      if (!p.onGround) p.vel.y = Math.max(p.vel.y, 3);
      p.dashCd = 0.9; p.invuln = Math.max(p.invuln, 0.18);
      world.events.push({ type: 'dash', id: p.id });
    }
    if (canAct && p.held && (inp.light || inp.heavy)) {
      if (inp.heavy) throwHeld(world, p); else if (p.useCd <= 0) useHeld(world, p);
    } else if (canAct && (inp.light || inp.heavy)) {
      p.attack = { type: inp.light ? 'light' : 'heavy', t: 0, hit: new Set() };
    }

    // 物理
    const prevY = p.pos.y;
    p.vel.y += GRAVITY * dt;
    if (p.hitstun > 0) { p.vel.x *= 1 - 0.6 * dt; p.vel.z *= 1 - 0.6 * dt; }
    p.pos.x += p.vel.x * dt; p.pos.y += p.vel.y * dt; p.pos.z += p.vel.z * dt;

    const r = Math.hypot(p.pos.x, p.pos.z);
    p.onGround = false;
    if (r < ARENA_RADIUS && p.pos.y <= 0 && prevY >= -0.05 && p.vel.y <= 0) {
      p.pos.y = 0; p.vel.y = 0; p.onGround = true; p.jumpsLeft = 2;
    }

    // 死亡判定
    if (p.pos.y < KILL_Y || r > KILL_DIST || p.pos.y > 40) {
      p.alive = false; p.stocks--; p.attack = null; p.held = null;
      const killer = ps.find(q => q.id === p.lastHitBy);
      if (killer && killer !== p) killer.kos++;
      world.events.push({ type: 'ko', id: p.id, by: p.lastHitBy, pos: { ...p.pos } });
      p.lastHitBy = null;
      if (p.stocks <= 0) p.eliminated = true; else p.respawn = 1.6;
    }
  }

  // 攻擊判定
  for (const p of ps) {
    if (!p.alive || !p.attack) continue;
    const a = p.attack, def = ATTACKS[a.type];
    a.t += dt;
    if (a.t >= def.startup && a.t <= def.startup + def.active) {
      const hx = p.pos.x + Math.sin(p.facing) * def.reach;
      const hz = p.pos.z + Math.cos(p.facing) * def.reach;
      const hy = p.pos.y + 0.9;
      for (const q of ps) {
        if (q === p || !q.alive || q.invuln > 0 || a.hit.has(q.id)) continue;
        const dx = q.pos.x - hx, dy = q.pos.y + 0.9 - hy, dz = q.pos.z - hz;
        if (dx * dx + dy * dy + dz * dz > (def.radius + BODY_RADIUS) ** 2) continue;
        a.hit.add(q.id);
        applyHit(world, q, p.id, def, q.pos.x - p.pos.x + Math.sin(p.facing) * 1.5, q.pos.z - p.pos.z + Math.cos(p.facing) * 1.5,
          a.type === 'light' ? 'light' : 'heavy', { x: hx, y: hy, z: hz });
      }
    }
    if (a.t >= def.total) p.attack = null;
  }

  updateProjectiles(world, dt);
  updateItems(world, dt);

  // 玩家互推
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j];
    if (!a.alive || !b.alive || Math.abs(a.pos.y - b.pos.y) > 1.6) continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    const min = BODY_RADIUS * 2;
    if (d < min && d > 1e-4) {
      const push = (min - d) / 2;
      a.pos.x -= dx / d * push; a.pos.z -= dz / d * push;
      b.pos.x += dx / d * push; b.pos.z += dz / d * push;
    }
  }

  const left = ps.filter(p => !p.eliminated);
  if (ps.length > 1 && left.length <= 1) {
    world.over = true; world.winner = left[0]?.id ?? null;
    world.events.push({ type: 'gameover', winner: world.winner });
  }
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// ---------- 命中與擊飛 ----------
function applyHit(world, q, byId, def, dirx, dirz, kind, pos) {
  q.damage += def.dmg;
  const kb = def.base + def.growth * q.damage;
  const kl = Math.hypot(dirx, dirz) || 1;
  q.vel.x = dirx / kl * kb; q.vel.z = dirz / kl * kb; q.vel.y = kb * def.lift + 3;
  q.pos.y = Math.max(q.pos.y, 0.01); q.onGround = false;
  q.hitstun = 0.12 + kb * 0.025;
  q.attack = null; q.lastHitBy = byId;
  world.events.push({ type: 'hit', id: q.id, by: byId, kind, kb, pos });
}

const BLAST = {
  bomb: { radius: 3.4, dmg: 20, base: 10, growth: 0.2, lift: 0.7 },
  rpg: { radius: 2.8, dmg: 18, base: 9, growth: 0.19, lift: 0.6 },
};
function explode(world, pos, kind, byId) {
  const b = BLAST[kind];
  for (const q of world.players) {
    if (!q.alive || q.invuln > 0) continue;
    const dx = q.pos.x - pos.x, dy = q.pos.y + 0.8 - pos.y, dz = q.pos.z - pos.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > b.radius + BODY_RADIUS) continue;
    const k = 1 - 0.5 * Math.min(d / b.radius, 1);
    applyHit(world, q, byId === q.id ? q.lastHitBy : byId,
      { dmg: b.dmg * k, base: b.base * k, growth: b.growth, lift: b.lift }, dx || 0.01, dz, 'heavy', { x: q.pos.x, y: q.pos.y + 0.9, z: q.pos.z });
  }
  world.events.push({ type: 'explode', kind, pos: { ...pos }, radius: b.radius });
}

// ---------- 道具使用 ----------
const PROJ = {
  ball: { speed: 19, up: 3, gravity: true, life: 3, hit: { dmg: 7, base: 6, growth: 0.1, lift: 0.4 } },
  bomb: { speed: 11, up: 7, gravity: true, life: 1.6 },
  bullet: { speed: 38, up: 0, gravity: false, life: 0.55, hit: { dmg: 3, base: 2.5, growth: 0.035, lift: 0.15 } },
  rocket: { speed: 17, up: 0, gravity: false, life: 2.5 },
  pellet: { speed: 34, up: 0, gravity: false, life: 0.28, hit: { dmg: 3, base: 3.2, growth: 0.05, lift: 0.2 } },
  mine: { speed: 0, up: 0, gravity: true, life: 25 },
  boomerang: { speed: 20, up: 0, gravity: false, life: 3, hit: { dmg: 6, base: 5, growth: 0.09, lift: 0.3 } },
  thrown: { speed: 17, up: 5, gravity: true, life: 4, hit: { dmg: 8, base: 6, growth: 0.11, lift: 0.4 } },
};
function fire(world, p, type, extra = {}) {
  const def = PROJ[type];
  const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
  world.projectiles.push({
    id: world.nextId++, type, owner: p.id, life: def.life, age: 0,
    pos: { x: p.pos.x + fx * 0.8, y: p.pos.y + 0.9, z: p.pos.z + fz * 0.8 },
    vel: { x: fx * def.speed + p.vel.x * 0.3, y: def.up, z: fz * def.speed + p.vel.z * 0.3 },
    ...extra,
  });
  world.events.push({ type: 'fire', kind: type, id: p.id });
}

function useHeld(world, p) {
  const h = p.held;
  if (MELEE.has(h.type)) {
    p.attack = { type: h.type, t: 0, hit: new Set() };
    if (--h.uses <= 0) p.held = null;
    return;
  }
  if (h.type === 'potion') {
    p.damage = Math.max(0, p.damage - 40); p.held = null; p.useCd = 0.3;
    world.events.push({ type: 'heal', id: p.id });
    return;
  }
  if (h.type === 'mine') {
    world.projectiles.push({ id: world.nextId++, type: 'mine', owner: p.id, life: PROJ.mine.life, age: 0,
      pos: { x: p.pos.x - Math.sin(p.facing) * 0.6, y: p.pos.y + 0.3, z: p.pos.z - Math.cos(p.facing) * 0.6 }, vel: { x: 0, y: 0, z: 0 } });
    p.held = null; p.useCd = 0.3; p.pickCd = 0.5;
    return;
  }
  if (h.type === 'boomerang') { fire(world, p, 'boomerang', { hits: [] }); p.held = null; p.useCd = 0.3; p.pickCd = 0.3; return; }
  if (h.type === 'shotgun') {
    const f0 = p.facing;
    for (let k = -2; k <= 2; k++) { p.facing = f0 + k * 0.14; fire(world, p, 'pellet'); }
    p.facing = f0; p.useCd = 0.7;
    p.vel.x -= Math.sin(f0) * 4; p.vel.z -= Math.cos(f0) * 4;
  }
  if (h.type === 'ball' || h.type === 'bomb') { fire(world, p, h.type); p.held = null; p.useCd = 0.3; p.pickCd = 0.5; return; }
  if (h.type === 'pistol') { fire(world, p, 'bullet'); p.useCd = 0.22; }
  if (h.type === 'rpg') {
    fire(world, p, 'rocket'); p.useCd = 0.9;
    p.vel.x -= Math.sin(p.facing) * 7; p.vel.z -= Math.cos(p.facing) * 7; // 後座力
  }
  if (--h.uses <= 0) p.held = null;
}

function throwHeld(world, p) {
  const h = p.held;
  if (['ball', 'bomb', 'potion', 'mine', 'boomerang'].includes(h.type)) return useHeld(world, p);
  fire(world, p, 'thrown', { item: h.type, uses: h.uses });
  p.held = null; p.useCd = 0.3; p.pickCd = 0.5;
}

function updateProjectiles(world, dt) {
  const keep = [];
  for (const pr of world.projectiles) {
    const def = PROJ[pr.type];
    pr.age += dt; pr.life -= dt;
    if (def.gravity) pr.vel.y += GRAVITY * 0.8 * dt;
    if (pr.type === 'rocket') { pr.vel.x *= 1 + 1.2 * dt; pr.vel.z *= 1 + 1.2 * dt; } // 火箭加速
    if (pr.type === 'boomerang' && pr.age > 0.5) { // 回力鏢飛回主人
      const o = world.players.find(q => q.id === pr.owner);
      if (o && o.alive) {
        const dx = o.pos.x - pr.pos.x, dy = o.pos.y + 0.9 - pr.pos.y, dz = o.pos.z - pr.pos.z, d = Math.hypot(dx, dy, dz) || 1;
        pr.vel.x += (dx / d * 22 - pr.vel.x) * 4 * dt; pr.vel.y += (dy / d * 22 - pr.vel.y) * 4 * dt; pr.vel.z += (dz / d * 22 - pr.vel.z) * 4 * dt;
        if (d < 0.9) {
          if (!o.held) o.held = { type: 'boomerang', uses: 1 };
          pr.caught = true;
        }
      }
    }
    pr.pos.x += pr.vel.x * dt; pr.pos.y += pr.vel.y * dt; pr.pos.z += pr.vel.z * dt;
    const onArena = Math.hypot(pr.pos.x, pr.pos.z) < ARENA_RADIUS;
    let dead = false;

    // 地面
    if (onArena && pr.pos.y < 0.2 && pr.pos.y > -0.6 && pr.vel.y <= 0 && pr.type !== 'boomerang') {
      if (pr.type === 'rocket') { explode(world, pr.pos, 'rpg', pr.owner); dead = true; }
      else if (pr.type === 'thrown') { dropItem(world, pr.item, pr.uses, pr.pos); dead = true; }
      else if (def.gravity) {
        pr.pos.y = pr.type === 'mine' ? 0.05 : 0.2;
        pr.vel.y = pr.type === 'mine' ? 0 : -pr.vel.y * (pr.type === 'ball' ? 0.55 : 0.3);
        const f = pr.type === 'ball' ? 0.85 : 0.6; pr.vel.x *= f; pr.vel.z *= f;
      }
    }
    // 打到玩家
    if (pr.type === 'mine' && !dead) {
      if (pr.age > 1) for (const q of world.players) {
        if (!q.alive) continue;
        if (Math.hypot(q.pos.x - pr.pos.x, q.pos.z - pr.pos.z) < 1.1 && Math.abs(q.pos.y - pr.pos.y) < 1) {
          explode(world, { x: pr.pos.x, y: pr.pos.y + 0.3, z: pr.pos.z }, 'bomb', pr.owner); dead = true; break;
        }
      }
    } else if (pr.type === 'boomerang' && !dead) {
      for (const q of world.players) {
        if (!q.alive || q.invuln > 0 || q.id === pr.owner || pr.hits.includes(q.id)) continue;
        const dx = q.pos.x - pr.pos.x, dy = q.pos.y + 0.9 - pr.pos.y, dz = q.pos.z - pr.pos.z;
        if (dx * dx + dy * dy + dz * dz > (BODY_RADIUS + 0.45) ** 2) continue;
        pr.hits.push(q.id);
        applyHit(world, q, pr.owner, def.hit, pr.vel.x, pr.vel.z, 'heavy', { ...pr.pos });
      }
    } else if (!dead && def !== PROJ.bomb) {
      for (const q of world.players) {
        if (!q.alive || q.invuln > 0 || (q.id === pr.owner && pr.age < 0.4)) continue;
        const dx = q.pos.x - pr.pos.x, dy = q.pos.y + 0.9 - pr.pos.y, dz = q.pos.z - pr.pos.z;
        if (dx * dx + dy * dy + dz * dz > (BODY_RADIUS + 0.35) ** 2) continue;
        if (pr.type === 'rocket') explode(world, pr.pos, 'rpg', pr.owner);
        else applyHit(world, q, pr.owner, def.hit, pr.vel.x, pr.vel.z, pr.type === 'bullet' || pr.type === 'pellet' ? 'light' : 'heavy', { ...pr.pos });
        dead = true; break;
      }
    }
    if (pr.caught) dead = true;
    if (!dead && pr.life <= 0) {
      if (pr.type === 'bomb') explode(world, pr.pos, 'bomb', pr.owner);
      if (pr.type === 'rocket') explode(world, pr.pos, 'rpg', pr.owner);
      dead = true;
    }
    if (pr.pos.y < KILL_Y) dead = true;
    if (!dead) keep.push(pr);
  }
  world.projectiles = keep;
}

// ---------- 道具掉落與撿取 ----------
function dropItem(world, type, uses, pos) {
  world.items.push({ id: world.nextId++, type, uses: uses ?? ITEMS[type].uses, pos: { x: pos.x, y: Math.max(pos.y, 0), z: pos.z }, vy: 0, age: 0 });
}

function randomItemType() {
  let total = 0; for (const t of ITEM_TYPES) total += ITEM_WEIGHTS[t];
  let r = Math.random() * total;
  for (const t of ITEM_TYPES) { r -= ITEM_WEIGHTS[t]; if (r <= 0) return t; }
  return 'ball';
}

function updateItems(world, dt) {
  world.itemTimer -= dt;
  if (world.itemTimer <= 0) {
    world.itemTimer = ITEM_INTERVAL * (0.6 + Math.random() * 0.8);
    if (world.items.length < MAX_ITEMS) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * (ARENA_RADIUS - 2);
      dropItem(world, randomItemType(), undefined, { x: Math.cos(a) * r, y: 14, z: Math.sin(a) * r });
      world.events.push({ type: 'itemspawn' });
    }
  }
  const keep = [];
  for (const it of world.items) {
    it.age += dt;
    if (it.pos.y > 0) { it.vy += GRAVITY * 0.5 * dt; it.pos.y = Math.max(0, it.pos.y + it.vy * dt); }
    let taken = false;
    if (it.pos.y < 1.5) {
      for (const p of world.players) {
        if (!p.alive || p.held || p.pickCd > 0) continue;
        const dx = p.pos.x - it.pos.x, dz = p.pos.z - it.pos.z;
        if (dx * dx + dz * dz < 1.0 && Math.abs(p.pos.y - it.pos.y) < 1.4) {
          p.held = { type: it.type, uses: it.uses };
          world.events.push({ type: 'pickup', id: p.id, item: it.type });
          taken = true; break;
        }
      }
    }
    if (!taken && it.age < 20) keep.push(it);
  }
  world.items = keep;
}

// 給網路傳送用的精簡狀態
const r2 = v => Math.round(v * 100) / 100;
const v3 = v => ({ x: r2(v.x), y: r2(v.y), z: r2(v.z) });
export function snapshot(world, events) {
  return {
    time: r2(world.time), over: world.over, winner: world.winner,
    players: world.players.map(p => ({
      id: p.id, name: p.name, color: p.color, pos: v3(p.pos), vel: v3(p.vel), facing: r2(p.facing),
      onGround: p.onGround, damage: Math.round(p.damage), stocks: p.stocks, alive: p.alive, eliminated: p.eliminated,
      hitstun: r2(p.hitstun), invuln: r2(p.invuln), held: p.held, attack: p.attack && { type: p.attack.type, t: r2(p.attack.t) },
    })),
    items: world.items.map(i => ({ id: i.id, type: i.type, uses: i.uses, pos: v3(i.pos), age: r2(i.age) })),
    projectiles: world.projectiles.map(q => ({ id: q.id, type: q.type, item: q.item, pos: v3(q.pos), vel: v3(q.vel), life: r2(q.life), age: r2(q.age) })),
    events,
  };
}
