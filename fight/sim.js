// 亂打英雄：2.5D 橫向格鬥的遊戲邏輯（伺服器和網頁共用）。60 格／秒，固定步進。
// 座標：x 左右（0..STAGE.W），z 前後深度（0 = 最裡面，STAGE.D = 最前面），y 離地高度（往上為正）。
export const FPS = 60;
export const STAGE = { W: 1700, D: 230 };
const GRAV = 0.6;
const BODY_W = 22, BODY_H = 84, Z_HIT = 17;

// ---------- 角色 ----------
// seq：H = 防 → 左右 → 攻，U = 防 → 上 → 攻，N = 防 → 下 → 攻
export const CHARS = {
  blaze: { name: '炎丸', title: '火拳少年', hp: 500, spd: 3.3, run: 7.4, jump: 11.5, pow: 1,
    sp: [{ seq: 'H', name: '爆炎彈', mp: 70 }, { seq: 'U', name: '昇龍炎拳', mp: 110 }, { seq: 'N', name: '烈焰陣', mp: 160 }] },
  frost: { name: '霜音', title: '冰之弓手', hp: 460, spd: 3.4, run: 7.6, jump: 12, pow: 0.9,
    sp: [{ seq: 'H', name: '寒冰箭', mp: 80 }, { seq: 'U', name: '冰柱陣', mp: 120 }, { seq: 'N', name: '霜華癒', mp: 160 }] },
  rock: { name: '岩虎', title: '鐵壁力士', hp: 600, spd: 2.8, run: 6.4, jump: 10.5, pow: 1.25,
    sp: [{ seq: 'H', name: '猛虎衝撞', mp: 80 }, { seq: 'U', name: '地裂震', mp: 120 }, { seq: 'N', name: '大車輪投', mp: 110 }] },
  gale: { name: '疾影', title: '疾風忍者', hp: 450, spd: 3.8, run: 8.4, jump: 12.5, pow: 0.9,
    sp: [{ seq: 'H', name: '三連手裏劍', mp: 60 }, { seq: 'U', name: '影步斬', mp: 100 }, { seq: 'N', name: '旋風腳', mp: 120 }] },
};
export const CHAR_KEYS = Object.keys(CHARS);
const MP_MAX = 500;

// 一般招式：len 總格數；hit 打擊判定的格數；rx 往前的範圍；ry 高度範圍
const MOVES = {
  a1:    { len: 15, hit: [4, 7],  rx: [6, 62],  ry: [38, 78], dmg: 17, kb: 1.6, stun: 16, stag: 1 },
  a2:    { len: 16, hit: [4, 7],  rx: [6, 64],  ry: [38, 78], dmg: 19, kb: 2,   stun: 17, stag: 1 },
  a3:    { len: 26, hit: [8, 12], rx: [6, 74],  ry: [20, 80], dmg: 32, kb: 6,   vy: 7, fall: true },
  ratk:  { len: 28, hit: [4, 15], rx: [0, 64],  ry: [20, 80], dmg: 40, kb: 8,   vy: 7, fall: true },
  jatk:  { len: 99, hit: [3, 16], rx: [0, 58],  ry: [-10, 60], dmg: 34, kb: 5,  vy: 6, fall: true },
  swing: { len: 26, hit: [8, 13], rx: [6, 100], ry: [20, 90], dmg: 42, kb: 6,   vy: 7, fall: true },
};
const COMBO = ['a1', 'a2', 'a3'];

export const ITEMS = {
  stick: { name: '木棍', dmg: 40 },
  stone: { name: '大石頭', dmg: 70, heavy: true },
  food:  { name: '飯糰', dmg: 10 },
  bomb:  { name: '炸彈', dmg: 75 },
};
const ITEM_KEYS = Object.keys(ITEMS);

export const blankInput = () => ({ mx: 0, mz: 0, atk: false, jmp: false, def: false, defH: false, run: false, sp: 0 });

// ---------- 世界 ----------
// players: [{ id, name, ch, team, bot }]；team 0 = 各自為戰
export function createWorld(players) {
  const w = { fs: [], proj: [], items: [], events: [], frame: 0, phase: 'intro', t: 0, winner: null, nextId: 1, dropT: 0 };
  const n = players.length;
  players.forEach((p, i) => {
    const c = CHARS[p.ch] ? p.ch : 'blaze', C = CHARS[c];
    const left = i % 2 === 0;
    w.fs.push({
      id: p.id, name: String(p.name || '玩家').slice(0, 10), ch: c, team: p.team | 0, bot: !!p.bot,
      x: STAGE.W / 2 + (left ? -1 : 1) * (240 + Math.floor(i / 2) * 110), z: 50 + ((i * 67) % (STAGE.D - 90)), y: 0,
      vx: 0, vz: 0, vy: 0, face: left ? 1 : -1,
      hp: C.hp, hpMax: C.hp, mp: 200,
      act: 'idle', t: 0, combo: 0, comboT: 0, buf: false, stun: 0, inv: 0, hs: 0, fr: 0,
      guard: 100, stag: 0, hold: null, seq: [], lastDir: '', runDir: 0, airAtk: false,
      sp: -1, spDir: 1, hit: {}, box: null, grab: null, grabBy: null, heal: 0, landed: false,
      dead: false, k: 0, dmg: 0,
    });
  });
  for (let i = 0; i < Math.min(4, 1 + Math.ceil(n / 2)); i++) spawnItem(w, null, true);
  return w;
}

const teamOf = f => f.team ? 't' + f.team : 'p' + f.id;
const enemies = (a, b) => a !== b && teamOf(a) !== teamOf(b);
const sign = v => v > 0 ? 1 : v < 0 ? -1 : 0;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FREE = new Set(['idle', 'walk', 'run']);

function spawnItem(w, kind, ground) {
  kind = kind || ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
  const it = { id: w.nextId++, kind, x: 200 + Math.random() * (STAGE.W - 400), z: 20 + Math.random() * (STAGE.D - 40),
    y: ground ? 0 : 420, vx: 0, vz: 0, vy: 0, holder: null, by: null, team: null, fly: false, hit: {} };
  w.items.push(it);
  if (!ground) w.events.push({ type: 'drop', x: it.x, z: it.z });
  return it;
}

// ---------- 主步進 ----------
export function step(w, inputs) {
  w.frame++; w.t++;
  if (w.phase === 'intro') {
    if (w.t === 1) w.events.push({ type: 'ready' });
    if (w.t >= 100) { w.phase = 'fight'; w.t = 0; w.events.push({ type: 'go' }); }
    for (const f of w.fs) f.mp = Math.min(MP_MAX, f.mp);
    return;
  }
  for (const f of w.fs) {
    const inp = inputs[f.id] || blankInput();
    if (f.hs > 0) { f.hs--; continue; }
    updateFighter(w, f, w.phase === 'fight' ? inp : blankInput());
  }
  for (const f of w.fs) if (!f.hs) physics(w, f);
  for (const f of w.fs) if (f.box) attackHits(w, f);
  updateProj(w);
  updateItems(w);
  if (w.phase === 'fight') {
    if (++w.dropT >= FPS * 12) { w.dropT = 0; if (w.items.filter(i => !i.holder).length < 4) spawnItem(w); }
    const alive = new Set(w.fs.filter(f => !f.dead).map(teamOf));
    if (alive.size <= 1 && w.fs.length > 1) {
      w.phase = 'over'; w.t = 0;
      const t = [...alive][0] || null;
      w.winner = t;
      w.events.push({ type: 'over', winner: t, names: w.fs.filter(f => teamOf(f) === t).map(f => f.name) });
    }
  }
}

// ---------- 輸入序列（防 → 方向 → 攻） ----------
function readSeq(w, f, inp) {
  const push = c => { f.seq.push([c, w.frame]); if (f.seq.length > 6) f.seq.shift(); };
  if (inp.def) push('D');
  const d = inp.mz < 0 ? 'U' : inp.mz > 0 ? 'N' : inp.mx ? (inp.mx > 0 ? 'R' : 'L') : '';
  if (d && d !== f.lastDir) push(d);
  f.lastDir = d;
  if (inp.atk) push('A');
  if (inp.jmp) push('J');
}
function matchSeq(w, f) {
  const s = f.seq, n = s.length;
  if (n < 3 || s[n - 1][0] !== 'A') return null;
  const a = s[n - 3], b = s[n - 2];
  if (a[0] !== 'D' || w.frame - a[1] > 40 || s[n - 1][1] - b[1] > 24) return null;
  if (b[0] === 'U') return { seq: 'U', dir: f.face };
  if (b[0] === 'N') return { seq: 'N', dir: f.face };
  if (b[0] === 'R' || b[0] === 'L') return { seq: 'H', dir: b[0] === 'R' ? 1 : -1 };
  return null;
}

function setAct(f, a) { f.act = a; f.t = 0; f.hit = {}; f.box = null; }

function updateFighter(w, f, inp) {
  f.t++;
  if (f.inv > 0) f.inv--;
  f.stag = Math.max(0, f.stag - 0.6);
  f.guard = Math.min(100, f.guard + 0.35);
  if (!f.dead) f.mp = Math.min(MP_MAX, f.mp + 0.55);
  if (f.heal > 0 && !f.dead) { const h = Math.min(f.heal, 1.5); f.hp = Math.min(f.hpMax, f.hp + h); f.heal -= h; }
  if (f.comboT > 0) f.comboT--;
  f.box = null;
  readSeq(w, f, inp);

  const C = CHARS[f.ch];
  const grounded = f.y <= 0;
  switch (f.act) {
    case 'frozen':
      if (--f.fr <= 0) { setAct(f, 'idle'); w.events.push({ type: 'thaw', x: f.x, z: f.z }); }
      return;
    case 'grabbed': {
      const g = w.fs.find(o => o.id === f.grabBy);
      if (!g || g.act !== 'sp' || g.grab !== f.id) { f.grabBy = null; setAct(f, 'fall'); f.vy = 4; }
      return;
    }
    case 'hurt': case 'gstun':
      if (f.t >= f.stun) setAct(f, 'idle');
      return;
    case 'fall':
      return; // 落地在 physics 處理
    case 'lie':
      if (f.dead) return;
      if (f.t >= 42) { setAct(f, 'rise'); f.inv = 45; }
      return;
    case 'rise':
      if (f.t >= 14) setAct(f, 'idle');
      return;
    case 'pick':
      if (f.t >= 10) setAct(f, 'idle');
      return;
    case 'eat':
      if (f.t >= 30) setAct(f, 'idle');
      return;
    case 'throw':
      if (f.t === 6 && f.hold) throwItem(w, f, f.throwAir);
      if (f.t >= 18) setAct(f, f.y > 0 ? 'jump' : 'idle');
      return;
    case 'guard':
      if (!inp.defH) { setAct(f, 'idle'); break; }
      if (inp.atk) { const m = matchSeq(w, f); if (m && tryspecial(w, f, m, inp)) return; }
      if (inp.mx) f.face = sign(inp.mx);
      return;
    case 'sp':
      doSpecial(w, f);
      return;
    case 'jump': case 'djump':
      if (inp.atk && !f.airAtk) {
        f.airAtk = true;
        if (f.hold && f.hold.kind !== 'food') { f.throwAir = true; setAct(f, 'throw'); return; }
        f.act = 'jatk'; f.t = 0; f.hit = {};
      }
      return;
    case 'jatk': {
      const m = MOVES.jatk;
      if (f.t >= m.hit[0] && f.t <= m.hit[1]) setBox(f, m, f.act === 'jatk' && f.dj ? 1.25 : 1);
      return;
    }
  }

  if (MOVES[f.act]) { // 地上的攻擊
    const m = MOVES[f.act];
    if (f.act === 'ratk') f.vx *= 0.93;
    if (f.t >= m.hit[0] && f.t <= m.hit[1]) setBox(f, m, 1);
    if (inp.atk) f.buf = true;
    const chain = (f.act === 'a1' || f.act === 'a2') && f.buf && f.t > m.hit[1] + 1;
    if (chain) { startCombo(f, COMBO.indexOf(f.act) + 1); return; }
    if (f.t >= m.len) { setAct(f, 'idle'); f.buf = false; }
    else return;
  }

  if (!FREE.has(f.act) || !grounded) return;

  // 必殺技
  if (inp.sp) { const s = C.sp[inp.sp - 1]; if (s && tryspecial(w, f, { seq: s.seq, dir: inp.mx ? sign(inp.mx) : f.face }, inp)) return; }
  if (inp.atk) { const m = matchSeq(w, f); if (m && tryspecial(w, f, m, inp)) return; }

  const heavy = f.hold && ITEMS[f.hold.kind].heavy;
  if (inp.atk) {
    if (f.hold) {
      if (f.hold.kind === 'food') { eat(w, f); return; }
      if (f.hold.kind === 'stick' && f.act !== 'run') { if (inp.mx) f.face = sign(inp.mx); setAct(f, 'swing'); f.vx = 0; f.vz = 0; return; }
      if (inp.mx) f.face = sign(inp.mx);
      f.throwAir = false; setAct(f, 'throw'); f.vx *= 0.3; f.vz = 0; return;
    }
    const it = w.items.find(i => !i.holder && !i.fly && i.y <= 0 && Math.abs(i.x - f.x) < 34 && Math.abs(i.z - f.z) < 18);
    if (it) { it.holder = f.id; f.hold = it; setAct(f, 'pick'); f.vx = 0; f.vz = 0; w.events.push({ type: 'pick', x: f.x, z: f.z }); return; }
    if (f.act === 'run') { setAct(f, 'ratk'); f.vx = f.runDir * C.run * 1.1; f.vz = 0; w.events.push({ type: 'swish', x: f.x, z: f.z }); return; }
    if (inp.mx) f.face = sign(inp.mx);
    startCombo(f, f.comboT > 0 ? (f.combo + 1) % 3 : 0);
    return;
  }
  if (inp.jmp) {
    f.airAtk = false;
    if (f.act === 'run') { setAct(f, 'djump'); f.dj = true; f.vy = C.jump * 0.75; f.vx = f.runDir * C.run * 1.35; f.vz = inp.mz * 2; }
    else { setAct(f, 'jump'); f.dj = false; f.vy = C.jump * (heavy ? 0.8 : 1); f.vx = inp.mx * C.spd * 1.3; f.vz = inp.mz * C.spd * 0.8; }
    if (inp.mx) f.face = sign(inp.mx);
    w.events.push({ type: 'jump', x: f.x, z: f.z });
    return;
  }
  if (inp.defH) { setAct(f, 'guard'); f.vx = 0; f.vz = 0; if (inp.mx) f.face = sign(inp.mx); return; }
  if (inp.run && inp.mx && !heavy) { if (f.act !== 'run') setAct(f, 'run'); f.runDir = sign(inp.mx); f.face = f.runDir; }

  if (f.act === 'run') {
    if (sign(inp.mx) === -f.runDir) { setAct(f, 'idle'); f.vx = f.runDir * 2; return; }
    if (!inp.mx) { setAct(f, 'idle'); return; }
    f.vx = f.runDir * C.run; f.vz = inp.mz * C.spd * 0.55;
    return;
  }
  const sp = C.spd * (heavy ? 0.65 : 1);
  f.vx = inp.mx * sp; f.vz = inp.mz * sp * 0.72;
  if (inp.mx) f.face = sign(inp.mx);
  const moving = inp.mx || inp.mz;
  if (moving && f.act !== 'walk') setAct(f, 'walk');
  if (!moving && f.act !== 'idle') setAct(f, 'idle');
}

function startCombo(f, i) {
  setAct(f, COMBO[i]); f.combo = i; f.comboT = 34; f.buf = false; f.vx = 0; f.vz = 0;
}

function setBox(f, m, mul) {
  f.box = { rx: m.rx, ry: m.ry, dmg: m.dmg * mul * CHARS[f.ch].pow, kb: m.kb, vy: m.vy, fall: m.fall, stun: m.stun, every: 999 };
  if (f.act === 'swing') f.box.weapon = true;
}

function eat(w, f) {
  setAct(f, 'eat'); f.vx = 0; f.vz = 0;
  f.heal += 110; f.mp = Math.min(MP_MAX, f.mp + 80);
  removeItem(w, f.hold); f.hold = null;
  w.events.push({ type: 'eat', x: f.x, z: f.z });
}
function removeItem(w, it) { const i = w.items.indexOf(it); if (i >= 0) w.items.splice(i, 1); }

function throwItem(w, f, air) {
  const it = f.hold; if (!it) return;
  f.hold = null; it.holder = null; it.by = f.id; it.team = teamOf(f); it.fly = true; it.hit = {};
  it.x = f.x + f.face * 24; it.z = f.z; it.y = f.y + 50;
  const heavy = ITEMS[it.kind].heavy;
  it.vx = f.face * (heavy ? 9 : 13); it.vz = 0; it.vy = air ? -2 : heavy ? 5 : 3.5;
  w.events.push({ type: 'throw', x: f.x, z: f.z });
}
function dropItem(w, f) {
  const it = f.hold; if (!it) return;
  f.hold = null; it.holder = null; it.fly = false; it.x = f.x; it.z = f.z; it.y = Math.max(0, f.y + 30);
  it.vx = (Math.random() - 0.5) * 4; it.vy = 4;
}

// ---------- 必殺技 ----------
function tryspecial(w, f, m, inp) {
  const C = CHARS[f.ch];
  const i = C.sp.findIndex(s => s.seq === m.seq);
  if (i < 0) return false;
  if (f.mp < C.sp[i].mp) { w.events.push({ type: 'nomp', id: f.id }); return false; }
  if (f.hold) dropItem(w, f);
  f.mp -= C.sp[i].mp;
  f.face = m.dir;
  setAct(f, 'sp'); f.sp = i; f.vx = 0; f.vz = 0; f.landed = false; f.grab = null; f.lt = 0;
  f.seq.length = 0;
  w.events.push({ type: 'sp', id: f.id, ch: f.ch, sp: i, name: C.sp[i].name, x: f.x, z: f.z });
  return true;
}

function proj(w, f, o) {
  w.proj.push({ id: w.nextId++, owner: f.id, team: teamOf(f), x: f.x + f.face * (o.dx ?? 40), z: f.z + (o.dz || 0), y: o.y ?? 52,
    vx: f.face * (o.vx || 0), vz: o.vz || 0, vy: o.vy || 0, g: o.g || 0, life: o.life || 90, delay: o.delay || 0,
    kind: o.kind, r: o.r || 18, dmg: o.dmg * CHARS[f.ch].pow, kb: o.kb ?? 4, hvy: o.hvy ?? 6, fall: o.fall ?? true,
    freeze: o.freeze || 0, stun: o.stun || 18, pierce: !!o.pierce, hit: {}, face: f.face });
}

function burst(w, f, o) {
  for (const t of w.fs) {
    if (!enemies(f, t) || t.dead) continue;
    const dx = t.x - (o.x ?? f.x), dz = (t.z - f.z) * 2.2;
    if (dx * dx + dz * dz > o.r * o.r || t.y > (o.h || 90)) continue;
    damage(w, f, t, { dmg: o.dmg * CHARS[f.ch].pow, kb: o.kb ?? 6, vy: o.vy ?? 8, fall: !o.freeze, freeze: o.freeze, unblock: o.unblock }, sign(dx) || f.face, t.x, t.z, t.y + 50);
  }
}

function nearestEnemy(w, f, maxDz = 999) {
  let best = null, bd = 1e9;
  for (const t of w.fs) {
    if (!enemies(f, t) || t.dead || Math.abs(t.z - f.z) > maxDz) continue;
    const d = Math.abs(t.x - f.x) + Math.abs(t.z - f.z) * 2;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

function doSpecial(w, f) {
  const t = f.t, k = f.ch + f.sp;
  const end = len => { if (t >= len && f.y <= 0) { setAct(f, 'idle'); f.sp = -1; } };
  switch (k) {
    // 炎丸
    case 'blaze0':
      if (t === 10) { proj(w, f, { kind: 'fire', vx: 9.5, dmg: 55, life: 100, r: 20, kb: 6, hvy: 7 }); w.events.push({ type: 'fire', x: f.x, z: f.z }); }
      return end(30);
    case 'blaze1':
      if (t === 5) { f.vy = 13; f.vx = f.face * 2.4; }
      if (t >= 5 && t <= 30) f.box = { rx: [-8, 50], ry: [0, 115], dmg: 20, kb: 2, vy: 10, fall: true, every: 7, fx: 'fire', unblock: true };
      if (t > 8 && f.y <= 0) { setAct(f, 'idle'); f.sp = -1; }
      return;
    case 'blaze2':
      if (t === 14) { burst(w, f, { r: 125, dmg: 72, vy: 10, kb: 7 }); w.events.push({ type: 'ring', x: f.x, z: f.z, c: 'fire' }); }
      return end(44);
    // 霜音
    case 'frost0':
      if (t === 12) { proj(w, f, { kind: 'ice', vx: 11, dmg: 35, life: 90, r: 16, freeze: 110, fall: false, stun: 20 }); w.events.push({ type: 'icecast', x: f.x, z: f.z }); }
      return end(30);
    case 'frost1':
      if (t === 10) for (let i = 0; i < 4; i++) proj(w, f, { kind: 'pillar', dx: 70 + i * 62, y: 0, vx: 0, delay: i * 6, life: 26, r: 26, dmg: 40, hvy: 11, kb: 2, pierce: true });
      return end(40);
    case 'frost2':
      if (t === 10) {
        for (const o of w.fs) if (!o.dead && !enemies(f, o) && Math.abs(o.x - f.x) < 260 && Math.abs(o.z - f.z) < 120) { o.heal += o === f ? 120 : 90; w.events.push({ type: 'heal', x: o.x, z: o.z }); }
        burst(w, f, { r: 90, dmg: 20, kb: 3, vy: 4, freeze: 70 });
        w.events.push({ type: 'ring', x: f.x, z: f.z, c: 'ice' });
      }
      return end(36);
    // 岩虎
    case 'rock0':
      if (t >= 8 && t <= 38) { f.vx = f.face * 10.5; f.box = { rx: [-10, 46], ry: [0, 90], dmg: 52, kb: 10, vy: 8, fall: true, every: 999 }; if (t % 5 === 0) w.events.push({ type: 'dust', x: f.x, z: f.z }); }
      if (t > 38) f.vx *= 0.8;
      return end(48);
    case 'rock1':
      if (t === 6) { f.vy = 12; f.vx = f.face * 3.5; }
      if (t > 10 && f.y <= 0 && !f.landed) {
        f.landed = true; f.vx = 0;
        burst(w, f, { r: 160, dmg: 66, vy: 11, kb: 5, h: 30, unblock: true });
        w.events.push({ type: 'quake', x: f.x, z: f.z });
      }
      if (f.landed && f.y <= 0 && (f.lt = (f.lt || 0) + 1) > 16) { f.lt = 0; setAct(f, 'idle'); f.sp = -1; }
      if (t > 120) { setAct(f, 'idle'); f.sp = -1; }
      return;
    case 'rock2': {
      if (t >= 6 && t <= 12 && !f.grab) {
        const o = w.fs.find(o => enemies(f, o) && !o.dead && o.inv <= 0 && o.y < 30 && !['lie', 'fall', 'rise', 'grabbed'].includes(o.act)
          && Math.abs(o.z - f.z) < 22 && (o.x - f.x) * f.face > -5 && (o.x - f.x) * f.face < 70);
        if (o) { f.grab = o.id; o.grabBy = f.id; if (o.hold) dropItem(w, o); setAct(o, 'grabbed'); o.vx = o.vz = o.vy = 0; w.events.push({ type: 'grab', x: f.x, z: f.z }); }
      }
      const g = f.grab && w.fs.find(o => o.id === f.grab);
      if (g) {
        const a = Math.min(1, (t - 12) / 22) * Math.PI;
        g.x = f.x + f.face * Math.cos(a) * 36; g.z = f.z; g.y = 20 + Math.sin(a) * 70;
        if (t >= 36) {
          f.grab = null; g.grabBy = null;
          g.x = f.x - f.face * 30;
          damage(w, f, g, { dmg: 85 * CHARS[f.ch].pow, kb: 7, vy: 7, fall: true, unblock: true, force: true }, -f.face, g.x, g.z, 30);
          w.events.push({ type: 'quake', x: g.x, z: g.z, small: true });
        }
      }
      return end(g ? 99 : 42);
    }
    // 疾影
    case 'gale0':
      if (t === 8) { for (const dz of [-1.4, 0, 1.4]) proj(w, f, { kind: 'star', vx: 12, vz: dz, dmg: 22, life: 70, r: 12, fall: false, stun: 18, kb: 2.5 }); w.events.push({ type: 'swish', x: f.x, z: f.z }); }
      return end(24);
    case 'gale1': {
      if (t === 6) {
        const e = nearestEnemy(w, f);
        w.events.push({ type: 'smoke', x: f.x, z: f.z });
        if (e) { f.x = clamp(e.x - e.face * 52, 20, STAGE.W - 20); f.z = e.z; f.face = sign(e.x - f.x) || f.face; }
        else f.x = clamp(f.x + f.face * 180, 20, STAGE.W - 20);
        w.events.push({ type: 'smoke', x: f.x, z: f.z });
      }
      if (t >= 12 && t <= 18) f.box = { rx: [-6, 72], ry: [10, 95], dmg: 48, kb: 6, vy: 8, fall: true, every: 999, unblock: true };
      return end(32);
    }
    case 'gale2':
      if (t >= 6 && t <= 42) { f.vx = f.face * 5; f.box = { rx: [-44, 44], ry: [10, 80], dmg: 13, kb: 2, stun: 14, every: 7, fall: t > 34, vy: 8 }; if (t % 6 === 0) w.events.push({ type: 'swish', x: f.x, z: f.z }); }
      if (t > 42) f.vx *= 0.7;
      return end(50);
  }
  end(30);
}

// ---------- 打擊 ----------
function attackHits(w, f) {
  const b = f.box;
  const x0 = f.x + f.face * b.rx[0], x1 = f.x + f.face * b.rx[1];
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  for (const t of w.fs) {
    if (!enemies(f, t) || t.dead) continue;
    if (t.x + BODY_W < lo || t.x - BODY_W > hi) continue;
    if (Math.abs(t.z - f.z) > Z_HIT) continue;
    if (f.y + b.ry[1] < t.y || f.y + b.ry[0] > t.y + BODY_H) continue;
    const last = f.hit[t.id];
    if (last !== undefined && f.t - last < b.every) continue;
    if (damage(w, f, t, b, f.face, (Math.max(lo, t.x - BODY_W) + Math.min(hi, t.x + BODY_W)) / 2, t.z, f.y + (b.ry[0] + b.ry[1]) / 2)) {
      f.hit[t.id] = f.t;
      if (f.act !== 'sp' || b.every > 100) { f.hs = b.fall ? 5 : 3; t.hs = f.hs; }
    } else f.hit[t.id] = f.t;
  }
}

// 傷害處理；回傳 true 代表打中（擋住也算）
function damage(w, a, t, m, dir, hx, hz, hy) {
  if (t.dead || (t.inv > 0 && !m.force) || t.act === 'lie' || t.act === 'rise') return false;
  if (t.act === 'grabbed' && !m.force) return false;
  if (t.act === 'guard' && t.face === -dir && !m.unblock && t.y <= 0) {
    const d = m.dmg * 0.12;
    t.hp = Math.max(1, t.hp - d);
    t.guard -= m.dmg * 0.9;
    t.vx = dir * Math.min(5, 1.5 + m.kb * 0.4);
    w.events.push({ type: 'block', x: hx, z: hz, y: hy });
    if (t.guard <= 0) { t.guard = 100; setAct(t, 'hurt'); t.stun = 46; w.events.push({ type: 'gbreak', x: t.x, z: t.z }); }
    else { setAct(t, 'gstun'); t.stun = 10; }
    return true;
  }
  const dmg = Math.round(m.dmg);
  t.hp -= dmg; a.dmg += dmg;
  a.mp = Math.min(MP_MAX, a.mp + dmg * 0.25);
  t.mp = Math.min(MP_MAX, t.mp + dmg * 0.2);
  t.stag += dmg;
  if (t.grab) { const g = w.fs.find(o => o.id === t.grab); t.grab = null; if (g) { g.grabBy = null; setAct(g, 'fall'); g.vy = 3; } }
  const wasFrozen = t.act === 'frozen';
  const big = m.fall || dmg >= 40;
  w.events.push({ type: 'hit', x: hx, z: hz, y: hy, big, fx: m.fx || (m.freeze ? 'ice' : null), dmg, id: t.id, weapon: !!m.weapon });
  if (t.hp <= 0) {
    t.hp = 0; t.dead = true; a.k++;
    if (t.hold) dropItem(w, t);
    setAct(t, 'fall'); t.vy = Math.max(7, m.vy || 0); t.vx = dir * Math.max(4, m.kb); t.face = -dir;
    w.events.push({ type: 'ko', id: t.id, by: a.id, name: t.name });
    return true;
  }
  if (m.freeze && !wasFrozen && t.y <= 0 && !m.fall) {
    setAct(t, 'frozen'); t.fr = m.freeze; t.vx = 0; t.vz = 0; t.stag = 0;
    w.events.push({ type: 'freeze', x: t.x, z: t.z });
    return true;
  }
  if (m.fall || wasFrozen || t.stag >= 62 || t.y > 0) {
    if (t.hold) dropItem(w, t);
    setAct(t, 'fall'); t.vy = m.vy || 5; t.vx = dir * Math.max(2.5, m.kb || 3); t.vz = 0; t.face = -dir; t.stag = 0;
    if (t.y <= 0) t.y = 1;
    if (wasFrozen) w.events.push({ type: 'shatter', x: t.x, z: t.z });
  } else {
    setAct(t, 'hurt'); t.stun = m.stun || 16; t.vx = dir * (m.kb || 2); t.vz = 0;
    t.face = -dir;
  }
  return true;
}

// ---------- 物理 ----------
function physics(w, f) {
  if (f.act === 'grabbed') return;
  f.x += f.vx; f.z += f.vz;
  const air = f.y > 0 || f.vy !== 0;
  if (air) {
    f.y += f.vy; f.vy -= GRAV;
    if (f.y <= 0) {
      f.y = 0; f.vy = 0;
      if (f.act === 'fall') {
        setAct(f, 'lie'); f.vx *= 0.35; f.vz = 0;
        w.events.push({ type: 'land', x: f.x, z: f.z, hard: true });
      } else if (['jump', 'djump', 'jatk'].includes(f.act) || (f.act === 'throw' && f.t > 12)) {
        setAct(f, 'idle'); f.vx = 0; f.vz = 0;
        w.events.push({ type: 'land', x: f.x, z: f.z });
      }
    }
  } else if (!FREE.has(f.act) && f.act !== 'ratk' && !(f.act === 'sp')) {
    f.vx *= 0.82; f.vz *= 0.82;
  }
  if (f.act === 'lie') { f.vx *= 0.85; }
  if (['hurt', 'gstun'].includes(f.act)) f.vx *= 0.85;
  f.x = clamp(f.x, 20, STAGE.W - 20);
  f.z = clamp(f.z, 0, STAGE.D);
  if (f.hold) { f.hold.x = f.x; f.hold.z = f.z; f.hold.y = f.y; }
}

function updateProj(w) {
  for (const p of w.proj) {
    if (p.delay > 0) { p.delay--; continue; }
    if (p.kind === 'pillar' && p.life === 26) w.events.push({ type: 'pillar', x: p.x, z: p.z });
    p.x += p.vx; p.z += p.vz; p.y += p.vy; p.vy -= p.g;
    p.life--;
    if (p.x < -60 || p.x > STAGE.W + 60 || p.z < -30 || p.z > STAGE.D + 30) p.life = 0;
    if (p.life <= 0) continue;
    const active = p.kind !== 'pillar' || p.life > 10;
    if (!active) continue;
    for (const t of w.fs) {
      if (t.dead || teamOf(t) === p.team || p.hit[t.id]) continue;
      if (Math.abs(t.x - p.x) > p.r + BODY_W || Math.abs(t.z - p.z) > Z_HIT + 4) continue;
      const top = p.kind === 'pillar' ? 110 : p.y + p.r, bot = p.kind === 'pillar' ? 0 : p.y - p.r;
      if (top < t.y || bot > t.y + BODY_H) continue;
      const a = w.fs.find(o => o.id === p.owner) || { dmg: 0, mp: 0, k: 0, id: p.owner, team: 0 };
      p.hit[t.id] = 1;
      damage(w, a, t, { dmg: p.dmg, kb: p.kb, vy: p.hvy, fall: p.fall, freeze: p.freeze, stun: p.stun, fx: p.kind === 'fire' ? 'fire' : p.kind === 'star' ? null : 'ice' }, sign(p.vx) || p.face, p.x, p.z, p.kind === 'pillar' ? t.y + 40 : p.y);
      if (!p.pierce) { p.life = 0; break; }
    }
  }
  // 不同隊的飛行道具互相抵消
  for (let i = 0; i < w.proj.length; i++) for (let j = i + 1; j < w.proj.length; j++) {
    const a = w.proj[i], b = w.proj[j];
    if (a.life <= 0 || b.life <= 0 || a.team === b.team || a.kind === 'pillar' || b.kind === 'pillar' || a.delay || b.delay) continue;
    if (Math.abs(a.x - b.x) < a.r + b.r && Math.abs(a.z - b.z) < 16) {
      a.life = 0; b.life = 0;
      w.events.push({ type: 'clash', x: (a.x + b.x) / 2, z: a.z, y: a.y });
    }
  }
  for (const p of w.proj) if (p.life <= 0 && p.kind !== 'pillar' && p.kind !== 'star' && !p.gone) { p.gone = 1; w.events.push({ type: 'pop', x: p.x, z: p.z, y: p.y, k: p.kind }); }
  w.proj = w.proj.filter(p => p.life > 0);
}

function explode(w, it) {
  w.events.push({ type: 'boom', x: it.x, z: it.z, y: it.y });
  const a = w.fs.find(o => o.id === it.by) || { id: it.by, dmg: 0, mp: 0, k: 0, team: 0 };
  for (const t of w.fs) {
    if (t.dead) continue;
    if (it.team && teamOf(t) === it.team) continue;
    const dx = t.x - it.x, dz = (t.z - it.z) * 2.2;
    if (dx * dx + dz * dz > 120 * 120) continue;
    damage(w, a, t, { dmg: ITEMS.bomb.dmg, kb: 7, vy: 10, fall: true, unblock: true, fx: 'fire' }, sign(dx) || 1, t.x, t.z, t.y + 40);
  }
  removeItem(w, it);
}

function updateItems(w) {
  for (const it of [...w.items]) {
    if (it.holder) {
      const h = w.fs.find(f => f.id === it.holder);
      if (!h || h.dead) { it.holder = null; if (h) h.hold = null; }
      continue;
    }
    if (it.y > 0 || it.vy) {
      it.x += it.vx; it.z += it.vz; it.y += it.vy; it.vy -= 0.45;
      if (it.x < 10 || it.x > STAGE.W - 10) { it.vx = -it.vx * 0.4; it.x = clamp(it.x, 10, STAGE.W - 10); }
      if (it.fly) {
        for (const t of w.fs) {
          if (t.dead || teamOf(t) === it.team || it.hit[t.id]) continue;
          if (Math.abs(t.x - it.x) > 30 || Math.abs(t.z - it.z) > Z_HIT + 2 || it.y < t.y - 10 || it.y > t.y + BODY_H + 10) continue;
          it.hit[t.id] = 1;
          if (it.kind === 'bomb') { explode(w, it); break; }
          const a = w.fs.find(o => o.id === it.by) || { id: it.by, dmg: 0, mp: 0, k: 0, team: 0 };
          const heavy = ITEMS[it.kind].heavy;
          damage(w, a, t, { dmg: ITEMS[it.kind].dmg, kb: heavy ? 8 : 5, vy: heavy ? 8 : 6, fall: it.kind !== 'food', weapon: true, stun: 20 }, sign(it.vx) || 1, it.x, it.z, it.y);
          it.vx = -it.vx * 0.3; it.vy = 4; it.fly = false;
          break;
        }
        if (!w.items.includes(it)) continue;
      }
      if (it.y <= 0) {
        if (it.kind === 'bomb' && (it.fly || it.by)) { explode(w, it); continue; }
        it.y = 0;
        if (Math.abs(it.vy) > 3 && it.kind === 'stick') { it.vy = -it.vy * 0.35; it.vx *= 0.5; }
        else { it.vy = 0; it.vx = 0; it.vz = 0; it.fly = false; if (it.kind !== 'bomb') it.by = null; }
        w.events.push({ type: 'thud', x: it.x, z: it.z, k: it.kind });
      }
      it.z = clamp(it.z, 0, STAGE.D);
    }
  }
}

// ---------- 快照（網路傳送與畫面共用） ----------
const r1 = v => Math.round(v * 10) / 10;
export function snapshot(w) {
  return {
    ph: w.phase, pt: w.t, win: w.winner,
    f: w.fs.map(f => ({ id: f.id, n: f.name, ch: f.ch, tm: f.team, x: r1(f.x), z: r1(f.z), y: r1(f.y), fc: f.face,
      hp: Math.ceil(f.hp), hm: f.hpMax, mp: Math.floor(f.mp), a: f.act, t: f.t, sp: f.sp, h: f.hold ? f.hold.kind : null,
      inv: f.inv > 0 ? 1 : 0, d: f.dead ? 1 : 0, k: f.k, dm: f.dmg, cb: f.combo, vx: r1(f.vx), bot: f.bot ? 1 : 0, fr: f.fr })),
    p: w.proj.filter(p => !p.delay).map(p => ({ id: p.id, k: p.kind, x: r1(p.x), z: r1(p.z), y: r1(p.y), fc: sign(p.vx) || p.face, l: p.life })),
    it: w.items.filter(i => !i.holder).map(i => ({ id: i.id, k: i.kind, x: r1(i.x), z: r1(i.z), y: r1(i.y), fl: i.fly ? 1 : 0 })),
  };
}

// ---------- 電腦對手 ----------
// lvl 0 簡單、1 普通、2 困難
export function createBot(lvl = 1) {
  return { lvl, wait: 0, hold: blankInput(), atkCd: 0, plan: null };
}
const ATTACKING = new Set(['a1', 'a2', 'a3', 'ratk', 'jatk', 'swing', 'sp']);
export function botInput(bot, w, f) {
  const inp = blankInput();
  if (!f || f.dead || w.phase !== 'fight') return inp;
  const L = bot.lvl;
  if (bot.atkCd > 0) bot.atkCd--;
  // 空中：有機會出跳踢
  if ((f.act === 'jump' || f.act === 'djump') && !f.airAtk) {
    const e = nearestEnemy(w, f);
    if (e && Math.abs(e.x - f.x) < 80 && Math.random() < 0.2) inp.atk = true;
    return inp;
  }
  if (--bot.wait > 0) {
    const h = bot.hold;
    return { ...inp, mx: h.mx, mz: h.mz, defH: h.defH };
  }
  bot.wait = [16, 9, 4][L] + Math.floor(Math.random() * [14, 8, 4][L]);
  const e = nearestEnemy(w, f);
  bot.hold = blankInput();
  if (!e) return inp;
  const dx = e.x - f.x, dz = e.z - f.z, adx = Math.abs(dx), adz = Math.abs(dz);
  const C = CHARS[f.ch];
  const free = FREE.has(f.act) || f.act === 'guard';
  if (!free) return inp;

  // 被攻擊時防禦
  if (ATTACKING.has(e.act) && adx < 110 && adz < 26 && Math.random() < [0.12, 0.35, 0.6][L]) {
    bot.hold.defH = true; inp.defH = true; inp.mx = sign(dx); bot.wait = 14; return inp;
  }
  // 吃東西
  if (f.hold?.kind === 'food' && f.hp < f.hpMax * 0.8) { inp.atk = true; return inp; }
  // 拿著道具：對準就丟或揮
  if (f.hold && adz < 16 && ((f.hold.kind === 'stick' && adx < 90) || (f.hold.kind !== 'stick' && adx < 380 && adx > 60))) {
    inp.mx = sign(dx); inp.atk = true; return inp;
  }
  // 撿附近的道具
  if (!f.hold && adx > 160) {
    const it = w.items.find(i => !i.holder && !i.fly && i.y <= 0 && Math.abs(i.x - f.x) < 220 && Math.abs(i.z - f.z) < 90);
    if (it && Math.random() < 0.6) {
      if (Math.abs(it.x - f.x) < 26 && Math.abs(it.z - f.z) < 14) { inp.atk = true; return inp; }
      bot.hold.mx = Math.abs(it.x - f.x) > 10 ? sign(it.x - f.x) : 0; bot.hold.mz = Math.abs(it.z - f.z) > 6 ? sign(it.z - f.z) : 0;
      return { ...inp, mx: bot.hold.mx, mz: bot.hold.mz };
    }
  }
  // 必殺技
  const r = Math.random(), spOK = r < [0.06, 0.16, 0.28][L];
  if (spOK && adz < 14) {
    if (f.mp >= C.sp[0].mp && adx > 120 && adx < 520 && f.ch !== 'rock') { inp.sp = 1; inp.mx = sign(dx); return inp; }
    if (f.ch === 'rock' && f.mp >= C.sp[0].mp && adx > 90 && adx < 360) { inp.sp = 1; inp.mx = sign(dx); return inp; }
  }
  if (spOK && adx < 80 && adz < 18) {
    const order = f.ch === 'frost' ? [2] : f.ch === 'rock' ? [3, 2] : [2, 3];
    for (const i of order) {
      if (f.ch === 'frost' && i === 2 && f.hp > f.hpMax * 0.6) continue;
      if (f.mp >= C.sp[i - 1].mp) { inp.sp = i; inp.mx = sign(dx); return inp; }
    }
  }
  if (f.ch === 'frost' && f.hp < f.hpMax * 0.5 && f.mp >= C.sp[2].mp && Math.random() < 0.05 * (L + 1)) { inp.sp = 3; return inp; }
  if (f.ch === 'gale' && spOK && f.mp >= C.sp[1].mp && adx > 200 && Math.random() < 0.4) { inp.sp = 2; return inp; }
  // 近身攻擊
  if (adz < 14 && adx < 66 && adx > 18) {
    if (bot.atkCd <= 0) {
      inp.mx = Math.random() < 0.5 ? sign(dx) : 0; if (f.face !== sign(dx)) inp.mx = sign(dx);
      inp.atk = true; bot.atkCd = [26, 14, 7][L]; bot.wait = [10, 6, 3][L];
    }
    return inp;
  }
  // 跳踢
  if (adz < 14 && adx > 90 && adx < 140 && Math.random() < [0.05, 0.12, 0.2][L]) { inp.jmp = true; inp.mx = sign(dx); return inp; }
  // 靠近：先對齊深度再靠過去
  bot.hold.mz = adz > 8 ? sign(dz) : 0;
  bot.hold.mx = adx > 50 ? sign(dx) : adx < 24 ? -sign(dx) || 1 : 0;
  if (adx > 340 && adz < 40 && Math.random() < 0.5 && !f.hold) { inp.run = true; }
  if (f.act === 'run' && adx < 120 && adz < 14 && !f.hold) inp.atk = true;
  inp.mx = bot.hold.mx || (f.act === 'run' ? f.runDir : 0); inp.mz = bot.hold.mz;
  if (f.act === 'run') bot.hold.mx = inp.mx;
  return inp;
}
