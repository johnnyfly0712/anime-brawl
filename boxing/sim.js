// 拳擊對打：遊戲邏輯（伺服器和網頁共用）。60 格／秒，固定步進。
export const FPS = 60;
export const RING = { L: 90, R: 910 };
export const ROUND_SEC = 99;
const MIN_GAP = 92;          // 兩人身體最近距離
const WALK = 4.2;            // 每格移動距離
const START_X = [380, 620];

// su 起手、ac 出拳、rc 收招（格數）；rng 拳頭搆得到的距離；hs 打中的硬直；bs 被擋的硬直
export const MOVES = {
  jab:   { su: 5,  ac: 3, rc: 9,  rng: 150, dmg: 5,  st: 6,  hs: 14, bs: 9,  push: 10, stop: 3 },
  hook:  { su: 12, ac: 4, rc: 18, rng: 160, dmg: 12, st: 15, hs: 22, bs: 14, push: 28, stop: 6 },
  upper: { su: 15, ac: 4, rc: 24, rng: 130, dmg: 16, st: 20, hs: 28, bs: 16, push: 22, stop: 7, antiDodge: true },
  super: { su: 16, ac: 5, rc: 30, rng: 185, dmg: 27, st: 0,  hs: 42, bs: 24, push: 70, stop: 12, guard: 0.45 },
};
const DODGE_LEN = 22, DODGE_INV = [2, 16], DODGE_ST = 8;
const COUNT_FRAMES = 54;     // 裁判數一下的時間

export const blankInput = () => ({ mx: 0, block: false, jab: false, hook: false, upper: false, super: false, dodge: false });
const PRESS_KEYS = ['super', 'upper', 'hook', 'jab', 'dodge'];

function mkFighter(side, name) {
  return {
    side, name: String(name || (side ? '藍角' : '紅角')).slice(0, 10),
    x: START_X[side], kb: 0, face: side ? -1 : 1,
    hp: 100, st: 100, meter: 0,
    act: 'idle', t: 0, mv: null, hitDone: false, weak: false, stun: 0,
    buf: null, bufT: 0, kd: 0, count: 0, mash: 0, need: 0, atk: 0,
    landed: 0, thrown: 0,
  };
}

export function createWorld(names = []) {
  return {
    f: [mkFighter(0, names[0]), mkFighter(1, names[1])],
    phase: 'intro', t: 0, time: ROUND_SEC * FPS, stop: 0,
    winner: -1, reason: '', events: [], frame: 0,
  };
}

const neutral = f => f.act === 'idle' || f.act === 'walk' || f.act === 'block';
const attacking = f => !!MOVES[f.act];

function toNeutral(f) { f.act = 'idle'; f.t = 0; f.mv = null; }

function startAct(w, f, key) {
  if (key === 'dodge') {
    if (f.st < DODGE_ST * 0.5) return false;
    f.st = Math.max(0, f.st - DODGE_ST);
    f.act = 'dodge'; f.t = 0; return true;
  }
  const m = MOVES[key];
  if (key === 'super') {
    if (f.meter < 100) return false;
    f.meter = 0;
    w.events.push({ type: 'super', side: f.side });
  } else if (f.st < m.st * 0.4) {
    w.events.push({ type: 'tired', side: f.side });
    return false;
  }
  f.weak = f.st < m.st;
  f.st = Math.max(0, f.st - m.st);
  f.act = key; f.mv = key; f.t = 0; f.hitDone = false; f.atk++; f.thrown++;
  return true;
}

function updateFighter(w, f, o, inp) {
  f.face = o.x >= f.x ? 1 : -1;
  for (const k of PRESS_KEYS) if (inp[k]) { f.buf = k; f.bufT = 9; }
  f.t++;

  if (attacking(f)) {
    const m = MOVES[f.act];
    if (f.t >= m.su + m.ac + m.rc) toNeutral(f);
  } else if (f.act === 'dodge') {
    if (f.t >= DODGE_LEN) toNeutral(f);
  } else if (f.act === 'hit' || f.act === 'bstun' || f.act === 'gbreak') {
    if (f.t >= f.stun) toNeutral(f);
  }

  let vx = 0;
  if (neutral(f)) {
    if (f.buf && startAct(w, f, f.buf)) { f.buf = null; f.bufT = 0; }
    else if (inp.block) { if (f.act !== 'block') { f.act = 'block'; f.t = 0; } }
    else {
      const mx = Math.max(-1, Math.min(1, +inp.mx || 0));
      vx = mx * WALK * (mx === f.face ? 1 : 0.85);
      const a = Math.abs(mx) > 0.2 ? 'walk' : 'idle';
      if (f.act !== a) { f.act = a; f.t = 0; }
    }
  }
  if (f.bufT > 0 && --f.bufT === 0) f.buf = null;

  if (!attacking(f) && f.act !== 'dodge') f.st = Math.min(100, f.st + (f.act === 'block' ? 0.12 : f.act === 'gbreak' ? 0 : 0.3));
  f.x += vx + f.kb;
  f.kb *= 0.82;
  if (Math.abs(f.kb) < 0.05) f.kb = 0;
}

function separate(w) {
  const [a, b] = w.f;
  for (const f of w.f) f.x = Math.max(RING.L, Math.min(RING.R, f.x));
  const d = b.x - a.x;
  if (Math.abs(d) < MIN_GAP) {
    const dir = d === 0 ? 1 : Math.sign(d), push = (MIN_GAP - Math.abs(d)) / 2;
    a.x -= dir * push; b.x += dir * push;
    // 被逼到繩邊：另一人往外推
    for (const [f, g, s] of [[a, b, -dir], [b, a, dir]]) {
      if (f.x < RING.L || f.x > RING.R) { const over = f.x < RING.L ? RING.L - f.x : RING.R - f.x; f.x += over; g.x += over; }
    }
  }
}

function inActive(f) {
  const m = MOVES[f.act];
  return m && !f.hitDone && f.t >= m.su && f.t < m.su + m.ac;
}

function resolveHit(w, f, o, mv) {
  const m = MOVES[mv];
  const d = Math.abs(o.x - f.x);
  if (d > m.rng) return;
  if (o.act === 'down' || o.act === 'getup') return;
  f.hitDone = true;
  const hy = mv === 'upper' ? 'chin' : 'head';
  if (o.act === 'dodge' && o.t >= DODGE_INV[0] && o.t <= DODGE_INV[1] && !m.antiDodge) {
    o.meter = Math.min(100, o.meter + 8);
    w.events.push({ type: 'dodge', side: o.side, by: f.side, mv, x: o.x });
    return;
  }
  const oAtk = MOVES[o.act];
  const counter = (oAtk && (o.t < oAtk.su || o.t >= oAtk.su + oAtk.ac)) || (o.act === 'dodge' && m.antiDodge);
  let dmg = m.dmg * (f.weak ? 0.6 : 1) * (counter ? 1.35 : 1);
  const blocked = (o.act === 'block' || o.act === 'bstun') && Math.sign(f.x - o.x) === o.face;
  const ev = { type: 'hit', side: o.side, by: f.side, mv, x: o.x, hy, counter, blocked, dmg: 0 };
  if (blocked) {
    const chip = dmg * (m.guard || 0.12);
    o.hp -= chip; ev.dmg = chip;
    o.st -= dmg * 1.1;
    o.kb = f.face * m.push * 0.11;
    if (o.st <= 0) {
      o.st = 15; o.act = 'gbreak'; o.t = 0; o.stun = 50; o.mv = null;
      w.events.push({ type: 'gbreak', side: o.side, x: o.x });
    } else { o.act = 'bstun'; o.t = 0; o.stun = m.bs; o.mv = null; }
    f.meter = Math.min(100, f.meter + dmg * 0.4);
    w.stop = Math.max(w.stop, 2);
  } else {
    o.hp -= dmg; ev.dmg = dmg;
    o.act = 'hit'; o.t = 0; o.mv = null; o.stun = Math.round(m.hs * (counter ? 1.25 : 1));
    o.kb = f.face * m.push * 0.18;
    o.buf = null;
    f.meter = Math.min(100, f.meter + (mv === 'super' ? 0 : dmg * 1.1));
    o.meter = Math.min(100, o.meter + dmg * 0.6);
    f.landed++;
    w.stop = Math.max(w.stop, m.stop + (counter ? 3 : 0));
  }
  w.events.push(ev);
  if (o.hp <= 0) knockdown(w, o, f);
}

function knockdown(w, o, f) {
  o.hp = 0; o.kd++; o.act = 'down'; o.t = 0; o.mv = null; o.kb = f.face * 7; o.buf = null;
  o.count = 0; o.mash = 0; o.need = 10 + 9 * (o.kd - 1);
  w.stop = 16;
  w.events.push({ type: 'down', side: o.side, kd: o.kd, x: o.x });
  if (o.kd >= 3) return finish(w, f.side, 'T.K.O.');
  w.phase = 'down'; w.t = 0;
  if (f.act !== 'idle') { f.act = 'idle'; f.t = 0; f.mv = null; }
}

function finish(w, winner, reason) {
  w.phase = 'over'; w.t = 0; w.winner = winner; w.reason = reason;
  for (const f of w.f) {
    if (f.side === winner) { f.act = 'win'; f.t = 0; f.mv = null; }
    else if (f.act !== 'down') { f.act = winner === 2 ? 'idle' : 'lose'; f.t = 0; f.mv = null; }
  }
  if (winner === 2) for (const f of w.f) { f.act = 'idle'; f.t = 0; }
  w.events.push({ type: 'over', winner, reason });
}

function decide(w) {
  const [a, b] = w.f;
  if (a.kd !== b.kd) return finish(w, a.kd < b.kd ? 0 : 1, '判定');
  if (Math.abs(a.hp - b.hp) >= 1) return finish(w, a.hp > b.hp ? 0 : 1, '判定');
  return finish(w, 2, '平手');
}

function resetPositions(w) {
  w.f.forEach((f, i) => { f.x = START_X[i]; f.kb = 0; toNeutral(f); f.buf = null; });
}

export function step(w, inputs) {
  w.frame++;
  const [a, b] = w.f;
  const ia = inputs[0] || blankInput(), ib = inputs[1] || blankInput();
  if (w.stop > 0) {          // 打擊停頓：畫面頓一下比較有力道
    w.stop--;
    // 停頓時按的鍵先記下來
    for (const [f, inp] of [[a, ia], [b, ib]]) for (const k of PRESS_KEYS) if (inp[k] && w.phase === 'fight') { f.buf = k; f.bufT = 9; }
    return;
  }
  w.t++;
  if (w.phase === 'intro') {
    for (const f of w.f) { f.t++; f.face = f.side ? -1 : 1; }
    if (w.t === 1) w.events.push({ type: 'ready' });
    if (w.t >= 110) { w.phase = 'fight'; w.t = 0; w.events.push({ type: 'bell' }); }
    return;
  }
  if (w.phase === 'fight') {
    updateFighter(w, a, b, ia);
    updateFighter(w, b, a, ib);
    separate(w);
    const ma = inActive(a) && a.act, mb = inActive(b) && b.act;   // 同一格互打就兩邊都中
    if (ma) resolveHit(w, a, b, ma);
    if (mb && w.phase === 'fight') resolveHit(w, b, a, mb);
    if (w.phase === 'fight' && --w.time <= 0) { w.time = 0; decide(w); }
    return;
  }
  if (w.phase === 'down') {
    const d = w.f.find(f => f.act === 'down' || f.act === 'getup'), u = w.f[1 - d.side];
    const di = d.side ? ib : ia;
    d.t++; u.t++;
    d.x += d.kb; d.kb *= 0.85; separate(w);
    // 站著的人退回自己那邊
    const home = START_X[u.side];
    if (Math.abs(u.x - home) > 6 && u.act !== 'hit') { u.x += Math.sign(home - u.x) * WALK * 0.8; u.face = d.x >= u.x ? 1 : -1; if (u.act !== 'walk') { u.act = 'walk'; u.t = 0; } }
    else if (u.act === 'walk') { u.act = 'idle'; u.t = 0; }
    if (u.act === 'hit' && u.t >= u.stun) toNeutral(u);
    u.st = Math.min(100, u.st + 0.3);
    if (d.act === 'down') {
      if (w.t > 30 && PRESS_KEYS.some(k => di[k])) { d.mash++; }
      if (w.t > 30 && (w.t - 30) % COUNT_FRAMES === 0) {
        d.count++;
        w.events.push({ type: 'count', n: d.count, side: d.side });
        if (d.count >= 10) return finish(w, u.side, 'K.O.');
      }
      if (d.mash >= d.need && d.count >= 1) {
        d.act = 'getup'; d.t = 0;
        d.hp = Math.max(25, 62 - 14 * d.kd);
        d.st = Math.max(d.st, 60);
        w.events.push({ type: 'getup', side: d.side });
      }
    } else if (d.act === 'getup' && d.t >= 50) {
      resetPositions(w);
      w.phase = 'intro'; w.t = 50;
    }
    return;
  }
  if (w.phase === 'over') { for (const f of w.f) f.t++; }
}

export function snapshot(w) {
  return {
    phase: w.phase, t: w.t, time: w.time, stop: w.stop, winner: w.winner, reason: w.reason, frame: w.frame,
    f: w.f.map(f => ({
      side: f.side, name: f.name, x: Math.round(f.x * 10) / 10, face: f.face,
      hp: Math.round(f.hp * 10) / 10, st: Math.round(f.st), meter: Math.round(f.meter),
      act: f.act, t: f.t, kd: f.kd, count: f.count, mash: f.mash, need: f.need,
    })),
  };
}

// ---------- 電腦對手 ----------
const LEVELS = [
  { defend: 0.22, react: [10, 18], aggro: 0.025, mash: 0.11, punish: 0.25 },
  { defend: 0.5,  react: [6, 13],  aggro: 0.045, mash: 0.18, punish: 0.6 },
  { defend: 0.78, react: [3, 8],   aggro: 0.07,  mash: 0.26, punish: 0.9 },
];
export function createBot(level = 1) {
  return { L: LEVELS[Math.max(0, Math.min(2, level))], seen: -1, plan: null, planAt: 0, holdBlock: 0, cool: 30, drift: 0, driftT: 0 };
}
const rnd = (a, b) => a + Math.random() * (b - a);

export function botInput(bot, w, side) {
  const inp = blankInput();
  const me = w.f[side], op = w.f[1 - side];
  if (w.phase === 'down') {
    if (me.act === 'down' && Math.random() < bot.L.mash) inp.jab = true;
    return inp;
  }
  if (w.phase !== 'fight' || w.stop > 0) return inp;
  const dist = Math.abs(op.x - me.x), dir = Math.sign(op.x - me.x) || 1;
  const L = bot.L;

  // 看到對手出拳：決定要不要防
  if (MOVES[op.act] && op.t < MOVES[op.act].su) {
    if (bot.seen !== op.atk) {
      bot.seen = op.atk;
      bot.plan = null;
      if (dist < MOVES[op.act].rng + 30 && Math.random() < L.defend) {
        bot.plan = op.act === 'upper' || op.act === 'super' || Math.random() < 0.55 ? 'block' : 'dodge';
        bot.planAt = op.t + Math.round(rnd(L.react[0], L.react[1]));
      }
    }
    if (bot.plan && op.t >= bot.planAt) {
      if (bot.plan === 'dodge') { inp.dodge = true; bot.plan = null; return inp; }
      bot.holdBlock = MOVES[op.act].su - op.t + MOVES[op.act].ac + 4;
      bot.plan = null;
    }
  }
  if (bot.holdBlock > 0) { bot.holdBlock--; inp.block = true; return inp; }
  if (me.st < 18 && dist < 200) { inp.mx = -dir; return inp; }

  // 對手收招或被打到：趁機追打
  const opOpen = (MOVES[op.act] && op.t >= MOVES[op.act].su + MOVES[op.act].ac) || op.act === 'gbreak' || op.act === 'hit';
  if (neutral(me) && opOpen && dist < 160 && Math.random() < L.punish * 0.35) {
    inp[op.act === 'hit' ? (Math.random() < 0.6 ? 'jab' : 'hook') : 'hook'] = true;
    return inp;
  }
  if (bot.cool > 0) bot.cool--;
  if (neutral(me) && bot.cool === 0 && dist < 158 && Math.random() < L.aggro * 4) {
    const r = Math.random();
    if (me.meter >= 100 && r < 0.4) inp.super = true;
    else if (op.act === 'block' && r < 0.35) inp.upper = true;
    else if (r < 0.55) inp.jab = true;
    else if (r < 0.82) inp.hook = true;
    else inp.upper = true;
    bot.cool = Math.round(rnd(8, 40) * (1.2 - L.aggro * 6));
    return inp;
  }
  // 走位
  if (--bot.driftT <= 0) { bot.driftT = Math.round(rnd(15, 50)); bot.drift = Math.random(); }
  const want = me.st < 40 ? 190 : bot.drift < 0.25 ? 200 : 135;
  if (dist > want + 15) inp.mx = dir;
  else if (dist < want - 25) inp.mx = -dir;
  return inp;
}
