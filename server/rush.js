// 小兵大衝鋒（跑道小兵）連線房間：兩人輸入同一組房間密碼，在同一條賽道並排比賽。
// 每個人的跑道在自己的瀏覽器上跑（同一組亂數種子，所以賽道一樣），伺服器只負責配房、開局、轉送位置和突襲、比成績。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'rush');
const rooms = new Map();
const normPass = p => String(p || '').trim().toLowerCase().slice(0, 16);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const others = (room, ws) => [...room.clients.keys()].filter(w => w !== ws);

// 網頁：/rush/，有處理就回傳 true
export function handleRushHttp(url, res) {
  if (url === '/rush') { res.writeHead(301, { Location: '/rush/' }); res.end(); return true; }
  if (url !== '/rush/') return false;
  fs.readFile(path.join(DIR, 'index.html'), (err, data) => {
    if (err) { res.writeHead(500); return res.end('找不到小兵大衝鋒頁面'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
  return true;
}

function roomMsg(room) {
  return { t: 'room', room: room.code, playing: room.playing, again: room.again.size,
    players: [...room.clients.values()].map(c => ({ id: c.id, name: c.name })) };
}
function sendRoom(room) { for (const [ws, c] of room.clients) send(ws, { ...roomMsg(room), you: c.id }); }

function startRace(room) {
  room.round++;
  room.playing = true;
  room.again = new Set();
  room.fin = new Map();
  const seed = (Math.random() * 2 ** 31) | 0;
  sendRoom(room);
  for (const ws of room.clients.keys()) send(ws, { t: 'start', seed, level: Math.min(10, 2 + room.round) });
}

export function createRushServer() {
  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', ws => {
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const room = ws.room;
      if (m.t === 'enter' && !room) {
        const pass = normPass(m.pass);
        if (pass.length < 3) return send(ws, { t: 'error', msg: '房間密碼至少要 3 個字' });
        let r = rooms.get(pass);
        if (!r) { r = { code: pass, clients: new Map(), playing: false, again: new Set(), fin: new Map(), round: 0, nextId: 1 }; rooms.set(pass, r); }
        if (r.clients.size >= 2) return send(ws, { t: 'error', msg: '這間房已經有兩個人了，換一組密碼吧' });
        r.clients.set(ws, { id: 'p' + r.nextId++, name: String(m.name || '').trim().slice(0, 10) || '玩家' });
        ws.room = r;
        if (r.clients.size === 2) startRace(r); else sendRoom(r);
      } else if (!room) {
        return;
      } else if (m.t === 'st') { // 自己的位置、人數 → 轉給對手
        if (!room.playing) return;
        const s = { t: 'op', z: +m.z || 0, x: +m.x || 0, n: Math.max(0, Math.min(99999, m.n | 0)), ph: String(m.ph || '').slice(0, 8), w: String(m.w || '').slice(0, 8) };
        for (const w of others(room, ws)) send(w, s);
      } else if (m.t === 'raid') { // 突襲門：送一隊敵兵到對手的跑道
        if (!room.playing) return;
        const n = Math.max(1, Math.min(5000, m.n | 0));
        const c = room.clients.get(ws);
        for (const w of others(room, ws)) send(w, { t: 'raid', n, from: c?.name });
      } else if (m.t === 'fin') {
        const c = room.clients.get(ws);
        if (!room.playing || !c || room.fin.has(c.id)) return;
        room.fin.set(c.id, { id: c.id, name: c.name, won: !!m.won, n: Math.max(0, m.n | 0), dmg: Math.max(0, m.dmg | 0), z: +m.z || 0 });
        for (const w of others(room, ws)) send(w, { t: 'opfin', won: !!m.won, n: m.n | 0 });
        if (room.fin.size >= room.clients.size) {
          room.playing = false;
          const res = [...room.fin.values()];
          for (const w of room.clients.keys()) send(w, { t: 'result', res });
          sendRoom(room);
        }
      } else if (m.t === 'again') {
        const c = room.clients.get(ws);
        if (room.playing || !c) return;
        room.again.add(c.id);
        if (room.again.size >= 2 && room.clients.size === 2) startRace(room); else sendRoom(room);
      }
    });
    ws.on('close', () => {
      const room = ws.room; if (!room) return;
      room.clients.delete(ws);
      if (room.clients.size === 0) { rooms.delete(room.code); return; }
      // 對手離開：留下的人可以自己跑完，之後等新對手進房
      room.playing = false; room.again = new Set(); room.fin = new Map();
      for (const w of room.clients.keys()) send(w, { t: 'left' });
      sendRoom(room);
    });
  });
  // 保持連線，避免 Render 代理把閒置的 WebSocket 斷掉
  setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 25000);
  return wss;
}
