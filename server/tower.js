// 森林守衛（守塔）連線房間：兩人輸入同一組房間密碼，一起守同一張地圖；遊戲邏輯在伺服器跑
import { WebSocketServer } from 'ws';
import { createWorld, addPlayer, removePlayer, step, command, snapshot } from '../tower/sim.js';

const rooms = new Map();
const normPass = p => String(p || '').trim().toLowerCase().slice(0, 16);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (room, msg) => { const s = JSON.stringify(msg); for (const ws of room.clients.keys()) if (ws.readyState === 1) ws.send(s); };
const TICK = 1 / 60;

function lobbyMsg(room) {
  return {
    t: 'lobby', room: room.code, started: !!room.world, diff: room.world?.diff ?? room.diff, speed: room.speed,
    players: [...room.clients.values()].map(c => ({ id: c.id, name: c.name, color: c.color })),
  };
}

function tickRoom(room) {
  const w = room.world;
  if (!w) return;
  for (let i = 0; i < room.speed; i++) {
    step(w, TICK);
    room.events.push(...w.events); w.events.length = 0;
  }
  if (++room.tick % 3 === 0) { // 每秒 20 次
    broadcast(room, { t: 'state', s: snapshot(w, room.events) });
    room.events = [];
  }
}

export function createTowerServer() {
  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', ws => {
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const room = ws.room;
      if (m.t === 'enter' && !room) {
        const pass = normPass(m.pass);
        if (pass.length < 3) return send(ws, { t: 'error', msg: '房間密碼至少要 3 個字' });
        let r = rooms.get(pass);
        if (!r) { r = { code: pass, clients: new Map(), world: null, diff: 'normal', speed: 1, nextId: 1, events: [], tick: 0 }; rooms.set(pass, r); }
        if (r.clients.size >= 2) return send(ws, { t: 'error', msg: '這間房已經有兩個人了，換一組密碼吧' });
        const name = String(m.name || '玩家').trim().slice(0, 10) || '玩家';
        // 斷線後用同一個名字回來，接回原本的金幣和塔
        const back = r.world?.players.find(p => !p.on && p.name === name);
        const usedColor = [...r.clients.values()].map(c => c.color);
        const color = usedColor.includes(0) ? 1 : 0;
        const c = { id: back ? back.id : 'p' + r.nextId++, name, color };
        r.clients.set(ws, c);
        ws.room = r;
        if (r.world) addPlayer(r.world, c);
        send(ws, { t: 'joined', you: c.id, room: r.code });
        broadcast(r, lobbyMsg(r));
      } else if (!room) {
        return;
      } else if (m.t === 'start') {
        if (room.world && room.world.phase !== 'won' && room.world.phase !== 'lost') return;
        room.diff = ['easy', 'normal', 'hard'].includes(m.diff) ? m.diff : 'normal';
        room.world = createWorld({ diff: room.diff });
        room.speed = 1; room.events = [];
        for (const c of room.clients.values()) addPlayer(room.world, c);
        broadcast(room, lobbyMsg(room));
        broadcast(room, { t: 'state', s: snapshot(room.world, []) });
      } else if (m.t === 'lobby') {
        if (room.world && room.world.phase !== 'won' && room.world.phase !== 'lost') return;
        room.world = null;
        broadcast(room, lobbyMsg(room));
      } else if (m.t === 'cmd') {
        const c = room.clients.get(ws);
        if (!c || !room.world) return;
        const err = command(room.world, c.id, m.c);
        if (err) send(ws, { t: 'err', msg: err });
      } else if (m.t === 'speed') {
        room.speed = room.speed === 1 ? 2 : 1;
        broadcast(room, lobbyMsg(room));
      } else if (m.t === 'sel') {
        // 讓隊友看到你正在看哪一格
        const c = room.clients.get(ws);
        const sel = m.x == null ? null : { x: m.x | 0, y: m.y | 0 };
        for (const w of room.clients.keys()) if (w !== ws) send(w, { t: 'sel', id: c?.id, sel });
      } else if (m.t === 'ping') {
        const c = room.clients.get(ws);
        for (const w of room.clients.keys()) if (w !== ws) send(w, { t: 'ping', id: c?.id, x: +m.x || 0, y: +m.y || 0 });
      }
    });
    ws.on('close', () => {
      const room = ws.room; if (!room) return;
      const c = room.clients.get(ws);
      room.clients.delete(ws);
      if (room.clients.size === 0) { rooms.delete(room.code); return; }
      if (room.world && c) removePlayer(room.world, c.id);
      for (const w of room.clients.keys()) send(w, { t: 'left', name: c?.name });
      broadcast(room, lobbyMsg(room));
    });
  });
  setInterval(() => { for (const r of rooms.values()) tickRoom(r); }, 1000 / 60);
  // 保持連線，避免 Render 代理把閒置的 WebSocket 斷掉
  setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 25000);
  return wss;
}
