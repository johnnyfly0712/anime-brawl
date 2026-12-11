// 拳擊對打連線房間：兩人輸入同一組房間密碼對打，伺服器跑遊戲邏輯（伺服器權威）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createWorld, step, snapshot, blankInput } from '../boxing/sim.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'boxing');
const FILES = { '/boxing/': ['index.html', 'text/html; charset=utf-8'], '/boxing/sim.js': ['sim.js', 'text/javascript; charset=utf-8'] };
const rooms = new Map();
const normPass = p => String(p || '').trim().toLowerCase().slice(0, 16);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const PRESS = ['jab', 'hook', 'upper', 'super', 'dodge'];

// 網頁：/boxing/ 和 /boxing/sim.js，有處理就回傳 true
export function handleBoxingHttp(url, res) {
  if (url === '/boxing') { res.writeHead(301, { Location: '/boxing/' }); res.end(); return true; }
  const f = FILES[url];
  if (!f) return false;
  fs.readFile(path.join(DIR, f[0]), (err, data) => {
    if (err) { res.writeHead(500); return res.end('找不到拳擊頁面'); }
    res.writeHead(200, { 'Content-Type': f[1], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
  return true;
}

function roomMsg(room) {
  return { t: 'room', room: room.code, playing: !!room.world, rematch: [...room.rematch],
    players: [...room.clients.values()].map(c => ({ name: c.name, side: c.side })) };
}
function broadcast(room, msg) {
  const s = JSON.stringify(msg);
  for (const ws of room.clients.keys()) if (ws.readyState === 1) ws.send(s);
}
function sendRoom(room) { for (const [ws, c] of room.clients) send(ws, { ...roomMsg(room), you: c.side }); }

function startMatch(room) {
  const names = [];
  for (const c of room.clients.values()) names[c.side] = c.name;
  room.world = createWorld(names);
  room.rematch = new Set();
  room.events = [];
  room.tick = 0;
  for (const c of room.clients.values()) c.input = blankInput();
  sendRoom(room);
}

function tickRoom(room) {
  const w = room.world;
  if (!w) return;
  const inputs = [blankInput(), blankInput()];
  for (const c of room.clients.values()) {
    inputs[c.side] = c.input;
    const next = { ...c.input };
    for (const k of PRESS) next[k] = false;
    c.input = next;
  }
  step(w, inputs);
  room.events.push(...w.events); w.events.length = 0;
  if (++room.tick % 2 === 0) { // 30Hz 傳送
    broadcast(room, { t: 'state', s: snapshot(w), e: room.events });
    room.events = [];
  }
}

export function createBoxingServer() {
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
        if (!r) { r = { code: pass, clients: new Map(), world: null, rematch: new Set(), events: [], tick: 0 }; rooms.set(pass, r); }
        if (r.clients.size >= 2) return send(ws, { t: 'error', msg: '這間房已經有兩個人在打了，換一組密碼吧' });
        const side = [...r.clients.values()].some(c => c.side === 0) ? 1 : 0;
        r.clients.set(ws, { name: String(m.name || '').trim().slice(0, 10) || '玩家', side, input: blankInput() });
        ws.room = r;
        if (r.clients.size === 2) startMatch(r); else sendRoom(r);
      } else if (!room) {
        return;
      } else if (m.t === 'in') {
        const c = room.clients.get(ws); if (!c) return;
        const i = c.input;
        i.mx = Math.max(-1, Math.min(1, +m.mx || 0));
        i.block = !!m.block;
        for (const k of PRESS) i[k] = i[k] || !!m[k];
      } else if (m.t === 'rematch') {
        const c = room.clients.get(ws);
        if (!c || !room.world || room.world.phase !== 'over') return;
        room.rematch.add(c.side);
        if (room.rematch.size >= 2 && room.clients.size === 2) startMatch(room);
        else sendRoom(room);
      }
    });
    ws.on('close', () => {
      const room = ws.room; if (!room) return;
      room.clients.delete(ws);
      if (room.clients.size === 0) { rooms.delete(room.code); return; }
      // 對手離開：留下的人回到等待，等新對手進房
      room.world = null; room.rematch = new Set();
      for (const w of room.clients.keys()) send(w, { t: 'left' });
      sendRoom(room);
    });
  });
  // 保持連線，避免 Render 代理把閒置的 WebSocket 斷掉
  setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 25000);
  return wss;
}
