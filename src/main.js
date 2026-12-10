import { createWorld, addPlayer, step, resetWorld, ITEMS } from './sim.js';
import { createRenderer } from './render.js';
import { readInput, endFrame, wasPressed, onInputChange } from './input.js';
import { createBot, botInput } from './ai.js';
import { setupTouch } from './touch.js';

const COLORS = [0x3d8bff, 0xff4d4d, 0xffc928, 0x3ccf6e, 0xb86bff, 0xff8a3d];
const BOT_NAMES = ['紅', '黃', '綠', '紫', '橘'];
const $ = id => document.getElementById(id);
const hex = c => '#' + c.toString(16).padStart(6, '0');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const view = createRenderer($('game'));
const hud = $('hud');
const screens = ['menu', 'lobby', 'end'];
function show(name) {
  for (const s of screens) $(s).hidden = s !== name;
  if (!name) document.activeElement?.blur?.(); // 避免空白鍵按到隱藏的按鈕
}

// ---------- 名字 ----------
let myName = '';
try { myName = localStorage.getItem('brawl-name') || ''; } catch {}
if (!myName) myName = '玩家' + Math.floor(Math.random() * 900 + 100);
$('name').value = myName;
$('name').addEventListener('input', () => { myName = $('name').value.trim().slice(0, 10) || '玩家'; try { localStorage.setItem('brawl-name', myName); } catch {} });

// ---------- 狀態 ----------
let mode = null;          // 'offline' | 'online'
let world = null;         // 單機：真正的 world；連線：最新快照
let meId = 'p0';
let running = false;
let bots = new Map();
let lastBots = 1;

// ---------- HUD ----------
let hudKey = '';
function updateHud(w) {
  const key = w.players.map(p => p.id).join();
  if (key !== hudKey) {
    hudKey = key;
    hud.innerHTML = w.players.map(p => `
      <div class="card${p.id === meId ? ' me' : ''}" id="card-${esc(p.id)}" style="--c:${hex(p.color)}">
        <div class="name">${esc(p.id === meId ? p.name + '（你）' : p.name)}</div>
        <div class="pct">0%</div><div class="held"></div>
      </div>`).join('');
  }
  for (const p of w.players) {
    const el = document.getElementById('card-' + p.id); if (!el) continue;
    const pct = el.querySelector('.pct');
    pct.textContent = p.eliminated ? '淘汰' : Math.round(p.damage) + '%';
    const heat = Math.min(p.damage / 150, 1);
    pct.style.color = `hsl(${50 - heat * 50}, 100%, ${90 - heat * 40}%)`;
    el.classList.toggle('out', p.eliminated);
    el.querySelector('.held').textContent = p.held ? `${ITEMS[p.held.type].name}${p.held.uses > 1 ? ' ×' + p.held.uses : ''}` : '';
  }
}

function showResult(w) {
  const win = w.players.find(p => p.id === w.winner);
  $('winner').textContent = win ? (win.id === meId ? '你贏了！' : `${win.name} 獲勝`) : '平手';
  $('winner').style.color = win ? hex(win.color) : '#fff';
  const isHost = mode === 'offline' || net.host === meId;
  $('again').hidden = !isHost;
  $('wait-host').hidden = isHost;
  $('back').textContent = mode === 'online' ? '離開房間' : '回主選單';
  show('end');
}

// ---------- 單機 ----------
function startOffline(botCount) {
  mode = 'offline'; meId = 'p0'; lastBots = botCount;
  view.clear(); hudKey = '';
  world = createWorld({ stocks: 1 });
  bots = new Map();
  addPlayer(world, { id: 'p0', name: myName, color: COLORS[0] });
  for (let i = 1; i <= botCount; i++) {
    addPlayer(world, { id: 'p' + i, name: BOT_NAMES[i - 1], color: COLORS[i] });
    bots.set('p' + i, createBot());
  }
  show(null); running = true;
}
document.querySelectorAll('[data-bots]').forEach(b => b.addEventListener('click', () => startOffline(+b.dataset.bots)));

// ---------- 連線 ----------
const net = { ws: null, room: null, host: null, snap: null, snapAt: 0, pendingEvents: [], lastSent: '' };

function wsUrl() {
  if (!/^https?:$/.test(location.protocol)) return null;
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
}

function connect(first) {
  if (net.ws) return;
  const url = wsUrl();
  const fail = msg => { $('net-error').textContent = msg; show('menu'); };
  if (!url) return fail('這個頁面沒有連線伺服器。請用部署好的遊戲網址開啟才能連線對戰。');
  $('net-error').textContent = '連線中…';
  let ws;
  try { ws = new WebSocket(url); } catch { return fail('無法連線到伺服器。'); }
  const timer = setTimeout(() => { if (ws.readyState !== 1) { ws.close(); fail('連不上伺服器。這個頁面可能不支援連線，請用部署好的遊戲網址開啟。'); } }, 6000);
  ws.onopen = () => { clearTimeout(timer); $('net-error').textContent = ''; ws.send(JSON.stringify({ ...first, name: myName })); };
  ws.onerror = () => {};
  ws.onclose = () => {
    clearTimeout(timer);
    if (net.ws === ws) { net.ws = null; if (mode === 'online') { mode = null; running = false; fail('與伺服器的連線中斷了。'); } }
  };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'joined') {
      mode = 'online'; meId = m.you; net.room = m.room;
      history.replaceState(null, '', '?room=' + m.room);
    } else if (m.t === 'error') {
      fail(m.msg); ws.close();
    } else if (m.t === 'lobby') {
      net.host = m.host;
      if (!m.started) { running = false; world = null; view.clear(); hud.innerHTML = ''; hudKey = ''; renderLobby(m); show('lobby'); }
      else if (!running && !net.snap) { renderLobby(m); }
    } else if (m.t === 'state') {
      if (!running && !m.s.over) { view.clear(); hudKey = ''; show(null); running = true; }
      net.snap = m.s; net.snapAt = performance.now();
      net.pendingEvents.push(...m.s.events);
      world = m.s;
    }
  };
  net.ws = ws;
}

function renderLobby(m) {
  const link = location.origin + location.pathname + '?room=' + m.room;
  $('room-code').textContent = m.room;
  $('invite').value = link;
  $('players').innerHTML = m.players.map(p =>
    `<li style="--c:${hex(p.color)}">${esc(p.name)}${p.id === m.host ? ' <small>房主</small>' : ''}${p.id === meId ? ' <small>你</small>' : ''}</li>`).join('');
  const isHost = m.host === meId;
  $('host-controls').hidden = !isHost;
  $('guest-wait').hidden = isHost;
  $('room-status').textContent = m.started ? '遊戲進行中，下一場就能加入' : `${m.players.length} / 8 人`;
}

$('create').addEventListener('click', () => connect({ t: 'create' }));
$('start').addEventListener('click', () => net.ws?.send(JSON.stringify({ t: 'start', bots: +$('lobby-bots').value, lives: 1 })));
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('invite').value); $('copy').textContent = '已複製！'; }
  catch { $('invite').select(); $('copy').textContent = '請手動複製'; }
  setTimeout(() => { $('copy').textContent = '複製邀請連結'; }, 1500);
});
$('again').addEventListener('click', () => {
  if (mode === 'offline') return startOffline(lastBots);
  net.snap = null; net.ws?.send(JSON.stringify({ t: 'lobby' }));
});
$('back').addEventListener('click', leave);
$('leave').addEventListener('click', leave);
function leave() {
  if (net.ws) { const ws = net.ws; net.ws = null; ws.close(); }
  mode = null; running = false; world = null; net.snap = null;
  view.clear(); hud.innerHTML = ''; hudKey = '';
  history.replaceState(null, '', location.pathname);
  show('menu');
}

// 從邀請連結進來：直接加入
const joinCode = new URLSearchParams(location.search).get('room');
if (joinCode) {
  $('join-hint').hidden = false;
  $('join-hint').querySelector('b').textContent = joinCode.toUpperCase();
  $('join').addEventListener('click', () => connect({ t: 'join', room: joinCode }));
}

// 連線模式：用速度推算位置，讓 30Hz 的畫面看起來順暢
function extrapolated(s) {
  const dt = Math.min((performance.now() - net.snapAt) / 1000, 0.1);
  const mv = o => ({ ...o, pos: { x: o.pos.x + o.vel.x * dt, y: Math.max(o.pos.y + o.vel.y * dt, o.onGround ? 0 : -99), z: o.pos.z + o.vel.z * dt } });
  return { ...s, time: s.time + dt, players: s.players.map(p => p.alive ? mv(p) : p), projectiles: s.projectiles.map(mv), events: net.pendingEvents };
}

// 連線模式：按鍵一變化就立刻送出（不依賴畫面更新，背景分頁也不會卡鍵）
onInputChange(() => {
  if (mode !== 'online' || !running || net.ws?.readyState !== 1) return;
  const i = readInput(); endFrame();
  const key = JSON.stringify(i);
  if (key !== net.lastSent) { net.ws.send(JSON.stringify({ t: 'input', i })); net.lastSent = key; }
});

setupTouch(() => running && screens.every(n => $(n).hidden));

// ---------- 主迴圈 ----------
const DT = 1 / 60;
let acc = 0, last = performance.now();
function frame(now) {
  const real = Math.min((now - last) / 1000, 0.1); last = now;
  if (mode === 'offline' && world) {
    if (running) {
      acc += real;
      let first = true;
      while (acc >= DT) {
        const mine = readInput();
        const inputs = { p0: first ? mine : { ...mine, jump: false, light: false, heavy: false, dash: false } };
        first = false;
        for (const [id, bot] of bots) inputs[id] = botInput(bot, world.players.find(p => p.id === id), world, DT);
        step(world, inputs, DT);
        acc -= DT;
      }
      if (!first) endFrame();
    }
    view.render(world, real, meId);
    world.events.length = 0;
    updateHud(world);
    if (world.over && running) { running = false; showResult(world); }
    if (wasPressed('KeyR') && world.over) startOffline(lastBots);
  } else if (mode === 'online' && net.snap) {
    view.render(extrapolated(net.snap), real, meId);
    net.pendingEvents = [];
    updateHud(net.snap);
    if (net.snap.over && running) { running = false; showResult(net.snap); }
  } else endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
