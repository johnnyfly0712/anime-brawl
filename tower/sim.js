// 森林守衛：守塔遊戲邏輯（單人在瀏覽器跑，連線時在伺服器跑，兩邊共用這份）
export const COLS = 16, ROWS = 9;
export const WAVES = 20;
export const LIVES = 20;

// 敵人走的路線（格子座標），從左邊進、右邊出
const WP = [[-1, 2], [3, 2], [3, 6], [7, 6], [7, 1], [11, 1], [11, 7], [14, 7], [14, 4], [16.6, 4]];
export const PATH = WP.map(([x, y]) => [x + 0.5, y + 0.5]);
export const PATH_CELLS = new Set();
for (let i = 0; i < WP.length - 1; i++) {
  let [x, y] = WP[i]; const [tx, ty] = WP[i + 1];
  const dx = Math.sign(tx - x), dy = Math.sign(ty - y);
  for (;;) {
    if (x >= 0 && x < COLS && y >= 0 && y < ROWS) PATH_CELLS.add(x + ',' + y);
    if (Math.abs(x - tx) < 1 && Math.abs(y - ty) < 1) break;
    x += dx; y += dy;
  }
}
// 不能蓋塔的裝飾物
export const DECOR = [[0, 7, 'tree'], [1, 0, 'tree'], [5, 8, 'rock'], [9, 4, 'pond'], [9, 8, 'tree'], [13, 1, 'rock'], [15, 0, 'tree'], [15, 8, 'tree'], [5, 3, 'flower'], [12, 4, 'flower']];
const DECOR_CELLS = new Set(DECOR.map(([x, y]) => x + ',' + y));

const SEG = [];
let PATH_LEN = 0;
for (let i = 0; i < PATH.length - 1; i++) {
  const [ax, ay] = PATH[i], [bx, by] = PATH[i + 1];
  const len = Math.hypot(bx - ax, by - ay);
  SEG.push({ ax, ay, bx, by, len, d0: PATH_LEN });
  PATH_LEN += len;
}
export { PATH_LEN };
export function pathPos(d) {
  for (const s of SEG) if (d <= s.d0 + s.len) {
    const t = Math.max(0, (d - s.d0) / s.len);
    return [s.ax + (s.bx - s.ax) * t, s.ay + (s.by - s.ay) * t];
  }
  const s = SEG[SEG.length - 1];
  return [s.bx, s.by];
}

export const TOWERS = {
  arrow:  { name: '弓箭塔', desc: '射得快，打單一目標', cost: 50, up: [65, 120], dmg: [14, 26, 46], rate: [0.55, 0.45, 0.35], range: [2.6, 2.9, 3.3], speed: 12 },
  cannon: { name: '大砲', desc: '砲彈爆炸，打一群', cost: 85, up: [90, 160], dmg: [30, 56, 100], rate: [1.5, 1.4, 1.25], range: [2.4, 2.6, 2.9], splash: [0.95, 1.05, 1.2], speed: 6.5 },
  frost:  { name: '冰霜塔', desc: '周圍敵人全部變慢', cost: 70, up: [70, 120], dmg: [5, 10, 18], rate: [1.1, 1.0, 0.9], range: [2.0, 2.3, 2.6], slow: [0.55, 0.45, 0.35] },
  storm:  { name: '雷電塔', desc: '閃電連鎖跳好幾隻', cost: 130, up: [130, 220], dmg: [30, 52, 88], rate: [1.2, 1.05, 0.9], range: [2.8, 3.1, 3.4], chain: [3, 4, 6] },
};
export const TOWER_TYPES = Object.keys(TOWERS);

export const ENEMIES = {
  slime:  { name: '史萊姆', hp: 42, speed: 1.3, bounty: 4, lives: 1, r: 0.27 },
  runner: { name: '狐狸', hp: 30, speed: 2.3, bounty: 5, lives: 1, r: 0.24 },
  bat:    { name: '蝙蝠', hp: 20, speed: 1.9, bounty: 2, lives: 1, r: 0.2 },
  beetle: { name: '甲蟲', hp: 170, speed: 0.85, bounty: 11, lives: 2, armor: 5, r: 0.33 },
  boss:   { name: '岩石魔王', hp: 900, speed: 0.6, bounty: 80, lives: 10, armor: 8, r: 0.46 },
};
export const ENEMY_TYPES = Object.keys(ENEMIES);
export const DIFFS = { easy: { name: '簡單', hp: 0.72 }, normal: { name: '普通', hp: 1 }, hard: { name: '困難', hp: 1.5 } };

export function waveSpawns(w) {
  const list = [];
  let t = 0;
  const add = (type, n, gap) => { for (let i = 0; i < n; i++) { list.push({ type, at: t }); t += gap; } t += 1; };
  if (w % 5 === 0) {
    add('slime', 4 + w / 2, 0.55);
    if (w >= 10) add('runner', w / 2, 0.4);
    add('boss', w >= 15 ? 2 : 1, 4);
    return list;
  }
  add('slime', 5 + Math.floor(w * 0.9), Math.max(0.35, 0.8 - w * 0.025));
  if (w >= 3) add('runner', 2 + Math.floor(w * 0.6), 0.45);
  if (w >= 4 && w % 2 === 0) add('beetle', 1 + Math.floor(w / 4), 1.6);
  if (w >= 6 && w % 3 === 0) add('bat', 6 + w, 0.28);
  if (w >= 12 && w % 2 === 1) add('beetle', Math.floor(w / 5), 1.2);
  return list;
}
export const waveHasBoss = w => w % 5 === 0;
export function waveHp(w) { return 1 + 0.13 * (w - 1) + 0.021 * (w - 1) ** 2; }

export function createWorld({ diff = 'normal' } = {}) {
  return {
    time: 0, diff: DIFFS[diff] ? diff : 'normal', lives: LIVES, wave: 0, phase: 'build', countdown: 20,
    queue: [], waveT: 0, enemies: [], towers: [], shots: [], events: [], nextId: 1,
    players: [], gold: {},
  };
}

const activeCount = w => Math.max(1, w.players.filter(p => p.on).length);
const startGold = w => (activeCount(w) >= 2 ? 180 : 230);

export function addPlayer(w, { id, name, color }) {
  let p = w.players.find(p => p.id === id);
  if (!p) { p = { id, name, color }; w.players.push(p); }
  p.on = true; p.name = name; p.color = color;
  if (w.gold[id] == null) w.gold[id] = w.wave === 0 ? (activeCount(w) >= 2 ? 180 : 230) : 150 + w.wave * 25;
  // 第二個人進來時，原本的人起始金也調成雙人版
  if (w.wave === 0 && w.towers.length === 0) for (const q of w.players) if (q.on) w.gold[q.id] = startGold(w);
}
export function removePlayer(w, id) { const p = w.players.find(p => p.id === id); if (p) p.on = false; }

function giveAll(w, amount) {
  const share = activeCount(w) >= 2 ? 0.7 : 1;
  for (const p of w.players) if (p.on) w.gold[p.id] = (w.gold[p.id] || 0) + Math.round(amount * share);
}

function startWave(w) {
  w.wave++;
  w.phase = 'wave';
  w.waveT = 0;
  w.queue = waveSpawns(w.wave);
  w.hpMul = waveHp(w.wave) * DIFFS[w.diff].hp * (activeCount(w) >= 2 ? 1.45 : 1);
  w.events.push({ k: 'wave', n: w.wave, boss: waveHasBoss(w.wave) });
}

function endWave(w) {
  if (w.wave >= WAVES) { w.phase = 'won'; w.events.push({ k: 'won' }); return; }
  w.phase = 'build';
  w.countdown = 14;
  const bonus = 20 + w.wave * 3;
  for (const p of w.players) if (p.on) w.gold[p.id] = (w.gold[p.id] || 0) + bonus;
  w.events.push({ k: 'clear', n: w.wave, bonus });
}

function spawn(w, s) {
  const def = ENEMIES[s.type];
  const hp = Math.round(def.hp * w.hpMul);
  w.enemies.push({ id: w.nextId++, type: s.type, hp, maxHp: hp, d: 0, x: PATH[0][0], y: PATH[0][1], slowT: 0, slowF: 1, wob: Math.random() * 6 });
}

function damage(w, e, dmg) {
  if (e.hp <= 0) return;
  const armor = ENEMIES[e.type].armor || 0;
  e.hp -= Math.max(dmg * 0.3, dmg - armor);
  if (e.hp <= 0) {
    const def = ENEMIES[e.type];
    giveAll(w, def.bounty);
    w.events.push({ k: 'kill', x: r2(e.x), y: r2(e.y), type: e.type, g: Math.round(def.bounty * (activeCount(w) >= 2 ? 0.7 : 1)) });
  }
}

const r2 = v => Math.round(v * 100) / 100;
const inRange = (t, e, r) => (e.x - t.x - 0.5) ** 2 + (e.y - t.y - 0.5) ** 2 <= r * r;

export function step(w, dt) {
  if (w.phase === 'won' || w.phase === 'lost') return;
  w.time += dt;
  if (w.phase === 'build') {
    w.countdown -= dt;
    if (w.countdown <= 0) startWave(w);
  } else {
    w.waveT += dt;
    while (w.queue.length && w.queue[0].at <= w.waveT) spawn(w, w.queue.shift());
  }

  // 敵人前進
  for (const e of w.enemies) {
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowF = 1; }
    e.d += ENEMIES[e.type].speed * e.slowF * dt;
    [e.x, e.y] = pathPos(e.d);
    if (e.d >= PATH_LEN && e.hp > 0) {
      const lost = ENEMIES[e.type].lives;
      w.lives = Math.max(0, w.lives - lost);
      e.hp = 0; e.leaked = true;
      w.events.push({ k: 'leak', n: lost });
      if (w.lives <= 0 && w.phase !== 'lost') { w.phase = 'lost'; w.events.push({ k: 'lost' }); }
    }
  }

  // 塔開火
  for (const t of w.towers) {
    t.cd -= dt;
    if (t.cd > 0) continue;
    const def = TOWERS[t.type], L = t.lvl, range = def.range[L];
    let target = null;
    for (const e of w.enemies) if (e.hp > 0 && inRange(t, e, range) && (!target || e.d > target.d)) target = e;
    if (!target) continue;
    t.cd = def.rate[L];
    const cx = t.x + 0.5, cy = t.y + 0.5;
    t.ang = Math.atan2(target.y - cy, target.x - cx);
    if (t.type === 'arrow' || t.type === 'cannon') {
      w.shots.push({ id: w.nextId++, kind: t.type, x: cx, y: cy, tid: target.id, tx: target.x, ty: target.y, dmg: def.dmg[L], splash: def.splash?.[L] || 0, speed: def.speed });
    } else if (t.type === 'frost') {
      for (const e of w.enemies) if (e.hp > 0 && inRange(t, e, range)) {
        damage(w, e, def.dmg[L]);
        e.slowF = Math.min(e.slowF === 1 ? 1 : e.slowF, def.slow[L]); e.slowT = 1.6;
      }
      w.events.push({ k: 'pulse', x: cx, y: cy, r: range, tid: t.id });
    } else if (t.type === 'storm') {
      const pts = [[cx, cy - 0.3]], hit = new Set();
      let cur = target, dmg = def.dmg[L];
      for (let n = 0; n < def.chain[L] && cur; n++) {
        hit.add(cur.id); pts.push([r2(cur.x), r2(cur.y)]);
        damage(w, cur, dmg); dmg *= 0.85;
        let next = null, best = 1.8 * 1.8;
        for (const e of w.enemies) {
          if (e.hp <= 0 || hit.has(e.id)) continue;
          const dd = (e.x - cur.x) ** 2 + (e.y - cur.y) ** 2;
          if (dd < best) { best = dd; next = e; }
        }
        cur = next;
      }
      w.events.push({ k: 'zap', pts, tid: t.id });
    }
    w.events.push({ k: 'fire', tid: t.id });
  }

  // 子彈飛行
  for (const s of w.shots) {
    const tg = w.enemies.find(e => e.id === s.tid && e.hp > 0);
    if (tg) { s.tx = tg.x; s.ty = tg.y; }
    const dx = s.tx - s.x, dy = s.ty - s.y, dist = Math.hypot(dx, dy), mv = s.speed * dt;
    if (dist <= mv) {
      s.done = true;
      if (s.kind === 'cannon') {
        for (const e of w.enemies) if (e.hp > 0 && (e.x - s.tx) ** 2 + (e.y - s.ty) ** 2 <= s.splash * s.splash) damage(w, e, s.dmg);
        w.events.push({ k: 'boom', x: r2(s.tx), y: r2(s.ty), r: s.splash });
      } else if (tg) {
        damage(w, tg, s.dmg);
        w.events.push({ k: 'hit', x: r2(s.tx), y: r2(s.ty) });
      }
    } else { s.x += dx / dist * mv; s.y += dy / dist * mv; }
  }
  w.shots = w.shots.filter(s => !s.done);
  w.enemies = w.enemies.filter(e => e.hp > 0);

  if (w.phase === 'wave' && !w.queue.length && !w.enemies.length) endWave(w);
}

export const towerAt = (w, x, y) => w.towers.find(t => t.x === x && t.y === y);
export function canBuildAt(w, x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS && !PATH_CELLS.has(x + ',' + y) && !DECOR_CELLS.has(x + ',' + y) && !towerAt(w, x, y);
}
export const sellValue = t => Math.floor(t.spent * 0.7);

// 玩家指令，回傳錯誤訊息（成功回傳 null）
export function command(w, pid, c) {
  if (!c || w.phase === 'won' || w.phase === 'lost') return '遊戲已經結束';
  const gold = w.gold[pid] ?? 0;
  if (c.a === 'build') {
    const x = c.x | 0, y = c.y | 0, def = TOWERS[c.type];
    if (!def) return '沒有這種塔';
    if (!canBuildAt(w, x, y)) return '這裡不能蓋';
    if (gold < def.cost) return '金幣不夠';
    w.gold[pid] = gold - def.cost;
    const t = { id: w.nextId++, x, y, type: c.type, lvl: 0, owner: pid, cd: 0.2, spent: def.cost, ang: -Math.PI / 2 };
    w.towers.push(t);
    w.events.push({ k: 'build', tid: t.id, x, y, by: pid });
  } else if (c.a === 'upgrade') {
    const t = w.towers.find(t => t.id === c.id);
    if (!t) return '塔不見了';
    if (t.lvl >= 2) return '已經是最高等級';
    const cost = TOWERS[t.type].up[t.lvl];
    if (gold < cost) return '金幣不夠';
    w.gold[pid] = gold - cost; t.lvl++; t.spent += cost;
    w.events.push({ k: 'up', tid: t.id, x: t.x, y: t.y, by: pid });
  } else if (c.a === 'sell') {
    const t = w.towers.find(t => t.id === c.id);
    if (!t) return '塔不見了';
    const owner = w.players.find(p => p.id === t.owner);
    if (t.owner !== pid && owner?.on) return '這是隊友的塔，只有他能賣';
    w.gold[pid] = gold + sellValue(t);
    w.towers = w.towers.filter(x => x !== t);
    w.events.push({ k: 'sell', x: t.x, y: t.y, g: sellValue(t), by: pid });
  } else if (c.a === 'next') {
    if (w.phase !== 'build') return '這一波還沒打完';
    const bonus = Math.floor(w.countdown);
    if (bonus > 0 && w.wave > 0) giveAll(w, bonus);
    startWave(w);
  } else return '不明指令';
  return null;
}

// 連線用的精簡狀態
const TI = Object.fromEntries(TOWER_TYPES.map((k, i) => [k, i]));
const EI = Object.fromEntries(ENEMY_TYPES.map((k, i) => [k, i]));
export function snapshot(w, events) {
  return {
    time: r2(w.time), lives: w.lives, wave: w.wave, phase: w.phase, cd: r2(w.countdown), diff: w.diff,
    gold: w.gold,
    en: w.enemies.map(e => [e.id, EI[e.type], r2(e.x), r2(e.y), r2(e.hp / e.maxHp), e.slowT > 0 ? 1 : 0]),
    sh: w.shots.map(s => [s.id, s.kind === 'cannon' ? 1 : 0, r2(s.x), r2(s.y)]),
    tw: w.towers.map(t => [t.id, t.x, t.y, TI[t.type], t.lvl, t.owner, r2(t.ang), t.spent]),
    ev: events,
  };
}
export function unpack(s) {
  return {
    time: s.time, lives: s.lives, wave: s.wave, phase: s.phase, countdown: s.cd, diff: s.diff, gold: s.gold,
    enemies: s.en.map(([id, ti, x, y, hp, sl]) => ({ id, type: ENEMY_TYPES[ti], x, y, hpf: hp, slowed: !!sl })),
    shots: s.sh.map(([id, k, x, y]) => ({ id, kind: k ? 'cannon' : 'arrow', x, y })),
    towers: s.tw.map(([id, x, y, ti, lvl, owner, ang, spent]) => ({ id, x, y, type: TOWER_TYPES[ti], lvl, owner, ang, spent })),
  };
}
