// 亂打英雄連線房間：輸入同一組房間密碼的人進同一間房（最多 4 人 + 電腦），伺服器跑遊戲邏輯（伺服器權威）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createWorld, step, snapshot, blankInput, createBot, botInput, CHAR_KEYS } from '../fight/sim.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fight');
const FILES = { '/fight/': ['index.html', 'text/html; charset=utf-8'], '/fight/sim.js': ['sim.js', 'text/javascript; charset=utf-8'] };
const MAX_HUMANS = 4, MAX_FIGHTERS = 6;
const BOT_NAMES = ['電腦甲', '電腦乙', '電腦丙', '電腦丁', '電腦戊'];
const PRESS = ['atk', 'jmp', 'def', 'run'];
const rooms = new Map();
const normPass = p => String(p || '').trim().toLowerCase().slice(0, 16);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(+v || 0)));

// 網頁：/fight/ 和 /fight/sim.js，有處理就回傳 true
export function handleFightHttp(url, res) {
  if (url === '/fight') { res.writeHead(301, { Location: '/fight/' }); res.end(); return true; }
  const f = FILES[url];
  if (!f) return false;
  fs.readFile(path.join(DIR, f[0]), (err, data) => {
    if (err) { res.writeHead(500); return res.end('找不到亂打英雄頁面'); }
    res.writeHead(200, { 'Content-Type': f[1], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
  return true;
}

function roomMsg(room) {
  return { t: 'room', room: room.code, host: room.host, playing: !!room.world, cfg: room.cfg,
    players: [...room.clients.values()].map(c => ({ id: c.id, name: c.name, ch: c.ch, team: c.team, spec: !!c.spec })) };
}
function broadcast(room, msg) {
  const s = JSON.stringify(msg);
  for (const ws of room.clients.keys()) if (ws.readyState === 1) ws.send(s);
}
function sendRoom(room) { for (const [ws, c] of room.clients) send(ws, { ...roomMsg(room), you: c.id }); }

function startMatch(room) {
  const cfg = room.cfg;
  const humans = [...room.clients.values()];
  const list = humans.map(c => ({ id: c.id, name: c.name, ch: c.ch, team: c.team }));
  const nb = Math.min(cfg.bots, MAX_FIGHTERS - list.length);
  room.bots = new Map();
  for (let i = 0; i < nb; i++) {
    const id = 'b' + i;
    list.push({ id, name: BOT_NAMES[i], ch: CHAR_KEYS[Math.floor(Math.random() * CHAR_KEYS.length)], team: cfg.botTeam ? 9 : 0, bot: true });
    room.bots.set(id, createBot(cfg.lvl));
  }
  const teams = new Set(list.map(p => p.team ? 't' + p.team : 'p' + p.id));
  if (teams.size < 2) return false;
  room.world = createWorld(list);
  room.events = []; room.tick = 0;
  for (const c of humans) { c.input = blankInput(); c.spec = false; }
  sendRoom(room);
  return true;
}

function tickRoom(room) {
  const w = room.world;
  if (!w) return;
  const inputs = {};
  for (const c of room.clients.values()) {
    if (c.spec) continue;
    inputs[c.id] = c.input;
    const next = { ...c.input, sp: 0 };
    for (const k of PRESS) next[k] = false;
    c.input = next;
  }
  for (const [id, bot] of room.bots) inputs[id] = botInput(bot, w, w.fs.find(f => f.id === id));
  step(w, inputs);
  room.events.push(...w.events); w.events.length = 0;
  if (++room.tick % 2 === 0) { // 30Hz 傳送
    broadcast(room, { t: 'state', s: snapshot(w), e: room.events });
    room.events = [];
  }
}

export function createFightServer() {
  const wss = new WebSocketServer({ noServer: true });
  setInterval(() => { for (const r of rooms.values()) tickRoom(r); }, 1000 / 60);

  wss.on('connection', ws => {
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const room = ws.room;
      if (m.t === 'enter' && !room) {
        const pass = normPass(m.pass);
        if (pass.length < 3) return send(ws, { t: 'error', msg: '房間密碼至少要 3 個字' });
        let r = rooms.get(pass);
        if (!r) {
          r = { code: pass, clients: new Map(), host: null, nextId: 1, world: null, bots: new Map(), events: [], tick: 0,
            cfg: { bots: 0, lvl: 1, botTeam: 1 } };
          rooms.set(pass, r);
        }
        if (r.clients.size >= MAX_HUMANS) return send(ws, { t: 'error', msg: '這間房已經滿了（最多 4 人），換一組密碼吧' });
        const id = 'u' + (r.nextId++);
        const ch = CHAR_KEYS.includes(m.ch) ? m.ch : CHAR_KEYS[(r.nextId - 2) % CHAR_KEYS.length];
        r.clients.set(ws, { id, name: String(m.name || '').trim().slice(0, 10) || '玩家', ch, team: 0, input: blankInput(), spec: !!r.world });
        ws.room = r;
        if (!r.host) r.host = id;
        sendRoom(r);
      } else if (!room) {
        return;
      } else if (m.t === 'in') {
        const c = room.clients.get(ws); if (!c) return;
        const i = c.input;
        i.mx = int(m.mx, -1, 1); i.mz = int(m.mz, -1, 1); i.defH = !!m.defH;
        for (const k of PRESS) i[k] = i[k] || !!m[k];
        if (m.sp) i.sp = int(m.sp, 0, 3);
      } else if (m.t === 'pick') {
        const c = room.clients.get(ws); if (!c || room.world) return;
        if (CHAR_KEYS.includes(m.ch)) c.ch = m.ch;
        if (m.team !== undefined) c.team = int(m.team, 0, 4);
        sendRoom(room);
      } else if (m.t === 'cfg') {
        const c = room.clients.get(ws); if (c?.id !== room.host || room.world) return;
        room.cfg = { bots: int(m.bots, 0, 5), lvl: int(m.lvl, 0, 2), botTeam: m.botTeam ? 1 : 0 };
        sendRoom(room);
      } else if (m.t === 'start') {
        const c = room.clients.get(ws); if (c?.id !== room.host) return;
        if (room.world && room.world.phase !== 'over') return;
        room.world = null;
        if (!startMatch(room)) send(ws, { t: 'error2', msg: '至少要有兩隊才能開打：加電腦，或讓大家選不同隊伍' });
      } else if (m.t === 'lobby') {
        const c = room.clients.get(ws); if (c?.id !== room.host) return;
        room.world = null; room.bots = new Map();
        for (const x of room.clients.values()) x.spec = false;
        sendRoom(room);
      }
    });
    ws.on('close', () => {
      const room = ws.room; if (!room) return;
      const c = room.clients.get(ws);
      room.clients.delete(ws);
      if (room.clients.size === 0) { rooms.delete(room.code); return; }
      if (room.world && c) {
        const f = room.world.fs.find(f => f.id === c.id);
        if (f && !f.dead) { f.dead = true; f.hp = 0; f.act = 'lie'; f.t = 0; }
        room.world.events.push({ type: 'leave', name: c.name });
      }
      if (room.host === c?.id) room.host = room.clients.values().next().value.id;
      sendRoom(room);
    });
  });
  // 保持連線，避免 Render 代理把閒置的 WebSocket 斷掉
  setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 25000);
  return wss;
}
