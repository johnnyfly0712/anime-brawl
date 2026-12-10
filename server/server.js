// 連線伺服器：提供網頁 + WebSocket 房間，遊戲邏輯在伺服器上跑（伺服器權威）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createWorld, addPlayer, step, snapshot } from '../src/sim.js';
import { createBot, botInput } from '../src/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const PORT = process.env.PORT || 3000;
const COLORS = [0x3d8bff, 0xff4d4d, 0xffc928, 0x3ccf6e, 0xb86bff, 0xff8a3d, 0x2ee6e6, 0xff6ad5];
const BOT_NAMES = ['電腦A', '電腦B', '電腦C', '電腦D', '電腦E', '電腦F', '電腦G'];
const MAX_PLAYERS = 8;
const TICK = 1 / 60;

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200); return res.end('ok'); }
  const file = path.join(DIST, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(500); return res.end('請先執行 npm run build'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map();

function makeCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); } while (rooms.has(c));
  return c;
}
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (room, msg) => { const s = JSON.stringify(msg); for (const ws of room.clients.keys()) if (ws.readyState === 1) ws.send(s); };

function lobbyMsg(room) {
  return {
    t: 'lobby', room: room.code, host: room.host, started: !!room.world, lives: room.lives,
    players: [...room.clients.values()].map(c => ({ id: c.id, name: c.name, color: c.color })),
  };
}

function freeColor(room) {
  const used = new Set([...room.clients.values()].map(c => c.color));
  return COLORS.find(c => !used.has(c)) ?? COLORS[0];
}

function joinRoom(ws, room, name) {
  if (room.clients.size >= MAX_PLAYERS) return send(ws, { t: 'error', msg: '房間已滿（最多 8 人）' });
  const id = 'u' + (room.nextId++);
  room.clients.set(ws, { id, name: String(name || '玩家').slice(0, 10), color: freeColor(room), input: blankInput() });
  ws.room = room;
  if (!room.host) room.host = id;
  send(ws, { t: 'joined', room: room.code, you: id });
  broadcast(room, lobbyMsg(room));
}

function blankInput() { return { mx: 0, mz: 0, jump: false, light: false, heavy: false, dash: false }; }

function startGame(room, botCount) {
  const world = createWorld({ stocks: room.lives });
  room.bots = new Map();
  for (const c of room.clients.values()) addPlayer(world, { id: c.id, name: c.name, color: c.color });
  const n = Math.min(botCount, MAX_PLAYERS - room.clients.size);
  const used = new Set([...room.clients.values()].map(c => c.color));
  const botColors = COLORS.filter(c => !used.has(c));
  for (let i = 0; i < n; i++) {
    const id = 'b' + i;
    addPlayer(world, { id, name: BOT_NAMES[i], color: botColors[i % botColors.length] });
    room.bots.set(id, createBot());
  }
  room.world = world;
  room.events = [];
  room.tick = 0;
  broadcast(room, lobbyMsg(room));
}

function tickRoom(room) {
  const w = room.world;
  if (!w) return;
  const inputs = {};
  for (const c of room.clients.values()) {
    inputs[c.id] = c.input;
    c.input = { ...c.input, jump: false, light: false, heavy: false, dash: false };
  }
  for (const [id, bot] of room.bots) inputs[id] = botInput(bot, w.players.find(p => p.id === id), w, TICK);
  step(w, inputs, TICK);
  if (process.env.DBG) for (const e of w.events) if (e.type !== 'jump') console.log(w.time.toFixed(2), JSON.stringify(e));
  room.events.push(...w.events); w.events.length = 0;
  if (++room.tick % 2 === 0) { // 30Hz 傳送
    broadcast(room, { t: 'state', s: snapshot(w, room.events) });
    room.events = [];
  }
  if (w.over) {
    room.overTime = (room.overTime || 0) + TICK;
    if (room.overTime > 0.2 && !room.sentOver) { room.sentOver = true; broadcast(room, { t: 'state', s: snapshot(w, []) }); }
  }
}

setInterval(() => { for (const r of rooms.values()) tickRoom(r); }, 1000 / 60);

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const room = ws.room;
    if (m.t === 'create' && !room) {
      const r = { code: makeCode(), clients: new Map(), host: null, nextId: 1, world: null, bots: new Map(), lives: 1 };
      rooms.set(r.code, r);
      joinRoom(ws, r, m.name);
    } else if (m.t === 'join' && !room) {
      const r = rooms.get(String(m.room || '').toUpperCase());
      if (!r) return send(ws, { t: 'error', msg: '找不到這個房間，可能已經關閉了' });
      joinRoom(ws, r, m.name);
    } else if (!room) {
      return;
    } else if (m.t === 'input') { if (process.env.DBG) console.log('input', room.clients.get(ws)?.name, JSON.stringify(m.i));
      const c = room.clients.get(ws); if (!c || !m.i) return;
      const i = m.i;
      c.input = {
        mx: Math.max(-1, Math.min(1, +i.mx || 0)), mz: Math.max(-1, Math.min(1, +i.mz || 0)),
        jump: c.input.jump || !!i.jump, light: c.input.light || !!i.light,
        heavy: c.input.heavy || !!i.heavy, dash: c.input.dash || !!i.dash,
      };
    } else if (m.t === 'start') {
      const c = room.clients.get(ws);
      if (c?.id !== room.host || room.world) return;
      room.lives = Math.max(1, Math.min(3, +m.lives || 1));
      room.sentOver = false; room.overTime = 0;
      startGame(room, Math.max(0, Math.min(7, +m.bots || 0)));
    } else if (m.t === 'lobby') { // 回大廳
      const c = room.clients.get(ws);
      if (c?.id !== room.host) return;
      room.world = null;
      broadcast(room, lobbyMsg(room));
    }
  });
  ws.on('close', () => { if (process.env.DBG) console.log('close', ws.room?.clients.get(ws)?.name);
    const room = ws.room; if (!room) return;
    const c = room.clients.get(ws);
    room.clients.delete(ws);
    if (room.world && c) {
      const p = room.world.players.find(p => p.id === c.id);
      if (p && !p.eliminated) { p.alive = false; p.eliminated = true; p.stocks = 0; }
    }
    if (room.clients.size === 0) { rooms.delete(room.code); return; }
    if (room.host === c?.id) room.host = room.clients.values().next().value.id;
    broadcast(room, lobbyMsg(room));
  });
});

server.listen(PORT, () => console.log(`伺服器啟動：http://localhost:${PORT}`));
