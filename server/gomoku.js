// 五子棋連線房間：兩人輸入同一組房間密碼對戰，伺服器判斷落子與勝負
import { WebSocketServer } from 'ws';

const N = 15;
const rooms = new Map();
const normPass = p => String(p || '').trim().toLowerCase().slice(0, 16);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function newGame(room) {
  room.board = Array(N * N).fill(0);
  room.turn = 1;          // 1 = 黑, 2 = 白，黑先
  room.moves = [];
  room.winner = 0;        // 0 未分, 1 黑, 2 白, 3 和局
  room.line = null;
  room.rematch = new Set();
}

function winLine(b, x, y) {
  const c = b[y * N + x];
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const pts = [[x, y]];
    for (const s of [1, -1]) {
      let i = x + dx * s, j = y + dy * s;
      while (i >= 0 && j >= 0 && i < N && j < N && b[j * N + i] === c) { pts.push([i, j]); i += dx * s; j += dy * s; }
    }
    if (pts.length >= 5) return pts;
  }
  return null;
}

function stateMsg(room) {
  return {
    t: 'state', room: room.code, board: room.board, turn: room.turn, winner: room.winner, line: room.line,
    last: room.moves.at(-1) ?? null, count: room.moves.length,
    players: [...room.clients.values()].map(c => ({ name: c.name, color: c.color })),
    rematch: [...room.rematch],
  };
}

function broadcast(room) {
  for (const [ws, c] of room.clients) send(ws, { ...stateMsg(room), you: c.color });
}

export function createGomokuServer() {
  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', ws => {
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const room = ws.room;
      if (m.t === 'enter' && !room) {
        const pass = normPass(m.pass);
        if (pass.length < 3) return send(ws, { t: 'error', msg: '房間密碼至少要 3 個字' });
        let r = rooms.get(pass);
        if (!r) { r = { code: pass, clients: new Map() }; newGame(r); rooms.set(pass, r); }
        if (r.clients.size >= 2) return send(ws, { t: 'error', msg: '這間房已經有兩個人在下了，換一組密碼吧' });
        const taken = [...r.clients.values()].map(c => c.color);
        const color = taken.includes(1) ? 2 : 1;
        r.clients.set(ws, { name: String(m.name || '玩家').trim().slice(0, 10) || '玩家', color });
        ws.room = r;
        broadcast(r);
      } else if (!room) {
        return;
      } else if (m.t === 'move') {
        const c = room.clients.get(ws);
        const x = m.x | 0, y = m.y | 0;
        if (!c || room.winner || room.clients.size < 2 || c.color !== room.turn) return;
        if (x < 0 || y < 0 || x >= N || y >= N || room.board[y * N + x]) return;
        room.board[y * N + x] = c.color;
        room.moves.push([x, y]);
        const line = winLine(room.board, x, y);
        if (line) { room.winner = c.color; room.line = line; }
        else if (room.moves.length === N * N) room.winner = 3;
        else room.turn = 3 - room.turn;
        broadcast(room);
      } else if (m.t === 'rematch') {
        const c = room.clients.get(ws);
        if (!c || !room.winner) return;
        room.rematch.add(c.color);
        if (room.rematch.size >= room.clients.size) {
          // 再來一局：交換黑白
          for (const cl of room.clients.values()) cl.color = 3 - cl.color;
          newGame(room);
        }
        broadcast(room);
      } else if (m.t === 'chat') {
        const c = room.clients.get(ws);
        const text = String(m.text || '').slice(0, 20);
        if (c && text) for (const w of room.clients.keys()) send(w, { t: 'emote', from: c.color, text });
      }
    });
    ws.on('close', () => {
      const room = ws.room; if (!room) return;
      room.clients.delete(ws);
      if (room.clients.size === 0) { rooms.delete(room.code); return; }
      // 對手離開：重新開一盤等新對手，留下的人當黑棋
      for (const c of room.clients.values()) c.color = 1;
      newGame(room);
      for (const w of room.clients.keys()) send(w, { t: 'left' });
      broadcast(room);
    });
  });
  // 保持連線，避免 Render 代理把閒置的 WebSocket 斷掉
  setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 25000);
  return wss;
}
