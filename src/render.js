import * as THREE from 'three';
import { ARENA_RADIUS, ATTACKS, MELEE } from './sim.js';

export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const mobile = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // 動漫天空漸層
  const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
  const sg = sky.getContext('2d'), lg = sg.createLinearGradient(0, 0, 0, 256);
  lg.addColorStop(0, '#3a7bff'); lg.addColorStop(0.55, '#8fd0ff'); lg.addColorStop(1, '#ffd6ec');
  sg.fillStyle = lg; sg.fillRect(0, 0, 4, 256);
  const skyTex = new THREE.CanvasTexture(sky); skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  scene.fog = new THREE.Fog(0xbfe2ff, 45, 100);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(0, 16, 22);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5577aa, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(10, 25, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
  scene.add(sun);

  // 卡通渲染：3 階明暗
  const grad = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1a1020, side: THREE.BackSide });
  // 描邊（反轉外殼法）
  function outlined(geo, mat, w = 0.06) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true;
    const o = new THREE.Mesh(geo, outlineMat);
    geo.computeBoundingSphere();
    o.scale.setScalar(1 + w / geo.boundingSphere.radius);
    m.add(o); return m;
  }
  // 浮空島場地
  const arena = new THREE.Group();
  const top = outlined(new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS, 0.6, 64), toon(0x7fdc6a), 0.15);
  top.castShadow = false;
  // 舞台花紋
  for (let k = 0; k < 3; k++) {
    const rr = new THREE.Mesh(new THREE.RingGeometry(3 + k * 3, 3.15 + k * 3, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
    rr.rotation.x = -Math.PI / 2; rr.position.y = 0.01; arena.add(rr);
  }
  top.position.y = -0.3; top.receiveShadow = true;
  const rock = new THREE.Mesh(new THREE.ConeGeometry(ARENA_RADIUS, 9, 64, 1, true),
    toon(0xa07850, { flatShading: true }));
  rock.rotation.x = Math.PI; rock.position.y = -5.1;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS, 0.12, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0xfff3a0 }));
  rim.rotation.x = Math.PI / 2;
  arena.add(top, rock, rim);
  scene.add(arena);

  // 背景雲朵
  const cloudMat = toon(0xffffff);
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(1.5 + Math.random() * 1.5, 12, 10), cloudMat);
      s.position.set(j * 2 - 3, Math.random(), Math.random() - 0.5);
      c.add(s);
    }
    const a = Math.random() * Math.PI * 2, d = 35 + Math.random() * 25;
    c.position.set(Math.cos(a) * d, -12 + Math.random() * 20, Math.sin(a) * d);
    scene.add(c);
  }

  const meshes = new Map();
  const effects = [];

  const SKIN = 0xffe0c8;
  const HAIR = [0x2b2b3a, 0xf5f0ff, 0xff7ab8, 0x3fd0c8, 0xffcc33, 0xe8452c];
  function makeFighter(p) {
    const idx = parseInt(String(p.id).replace(/\D/g, '')) || 0;
    const g = new THREE.Group();
    const mat = toon(p.color);
    const skin = toon(SKIN);
    const hairMat = toon(HAIR[idx % HAIR.length]);
    const body = outlined(new THREE.CapsuleGeometry(0.36, 0.5, 6, 16), mat);
    body.position.y = 0.62;
    // 腿
    for (const x of [-0.15, 0.15]) {
      const leg = outlined(new THREE.CapsuleGeometry(0.11, 0.25, 4, 8), toon(0x2a2a40), 0.04);
      leg.position.set(x, 0.18, 0); g.add(leg);
    }
    // 大頭（Q 版比例）
    const head = new THREE.Group(); head.position.y = 1.45;
    head.add(outlined(new THREE.SphereGeometry(0.52, 24, 18), skin));
    // 頭髮：每個角色不同髮型
    const hair = new THREE.Group(); head.add(hair);
    const cap = outlined(new THREE.SphereGeometry(0.56, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat, 0.04);
    cap.rotation.x = -0.35; hair.add(cap);
    const style = idx % 3;
    if (style === 0) { // 刺蝟頭
      for (let i = 0; i < 7; i++) {
        const sp = outlined(new THREE.ConeGeometry(0.16, 0.55, 6), hairMat, 0.03);
        const a = (i / 7) * Math.PI * 1.6 - Math.PI * 0.8 + Math.PI;
        sp.position.set(Math.sin(a) * 0.35, 0.3, Math.cos(a) * 0.35);
        sp.rotation.set(Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9); hair.add(sp);
      }
    } else if (style === 1) { // 雙馬尾
      for (const x of [-1, 1]) {
        const t = outlined(new THREE.CapsuleGeometry(0.13, 0.55, 4, 10), hairMat, 0.03);
        t.position.set(x * 0.58, -0.15, -0.1); t.rotation.z = x * 0.35; hair.add(t);
      }
    } else { // 長髮 + 呆毛
      const back = outlined(new THREE.CapsuleGeometry(0.42, 0.45, 6, 14), hairMat, 0.03);
      back.position.set(0, -0.2, -0.22); back.scale.z = 0.6; hair.add(back);
      const ahoge = outlined(new THREE.ConeGeometry(0.07, 0.4, 5), hairMat, 0.02);
      ahoge.position.set(0.05, 0.6, 0.05); ahoge.rotation.z = -0.5; hair.add(ahoge);
    }
    // 瀏海
    for (let i = -2; i <= 2; i++) {
      const b = outlined(new THREE.ConeGeometry(0.11, 0.3, 5), hairMat, 0.02);
      b.position.set(i * 0.15, 0.28, 0.42); b.rotation.x = Math.PI + 0.5; b.rotation.z = i * 0.15; hair.add(b);
    }
    // 動漫大眼
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const iris = new THREE.MeshBasicMaterial({ color: p.color });
    const dark = new THREE.MeshBasicMaterial({ color: 0x15101e });
    const eyes = [];
    for (const x of [-0.19, 0.19]) {
      const e = new THREE.Group(); e.position.set(x, -0.02, 0.47);
      const w = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), dark); w.scale.y = 1.35;
      const i1 = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), iris); i1.scale.y = 1.3; i1.position.z = 0.005;
      const pu = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), dark); pu.position.set(0, -0.01, 0.01);
      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), white); hl.position.set(-0.04, 0.06, 0.015);
      e.add(w, i1, pu, hl); e.rotation.x = -0.1; e.rotation.y = x * 0.6; head.add(e); eyes.push(e);
    }
    // 頭帶 / 圍巾（玩家顏色）
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 24), toon(p.color));
    band.rotation.x = Math.PI / 2; band.position.y = 1.0; g.add(band);
    const fist = outlined(new THREE.SphereGeometry(0.17, 12, 10), skin, 0.04);
    const fist2 = outlined(new THREE.SphereGeometry(0.15, 12, 10), skin, 0.04);
    fist2.position.set(-0.4, 0.65, 0.1);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.75, 32),
      new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
    g.add(body, head, fist, fist2, ring);
    scene.add(g);
    const hand = new THREE.Group(); fist.add(hand);
    const marker = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 4), new THREE.MeshBasicMaterial({ color: 0xfff27a }));
    marker.rotation.x = Math.PI; marker.position.y = 2.65; marker.visible = false; g.add(marker);
    return { g, body, head, fist, mat, ring, eyes, hand, marker, heldType: null };
  }

  // 星形衝擊特效
  function starShape(n, r1, r2) {
    const sh = new THREE.Shape();
    for (let k = 0; k <= n * 2; k++) {
      const a = (k / (n * 2)) * Math.PI * 2, r = k % 2 ? r2 : r1;
      k ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0);
    }
    return new THREE.ShapeGeometry(sh);
  }
  const starGeo = starShape(8, 1, 0.38);
  function spawnEffect(pos, color, size, life, kind = 'star') {
    const geo = kind === 'star' ? starGeo : new THREE.SphereGeometry(1, 16, 12);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, side: THREE.DoubleSide, depthTest: kind !== 'star' }));
    m.position.set(pos.x, pos.y, pos.z);
    m.renderOrder = 10;
    scene.add(m);
    effects.push({ m, t: 0, life, size, kind, spin: (Math.random() - 0.5) * 6, own: kind !== 'star' });
  }
  // KO 光柱
  function spawnBeam(pos, color) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 60, 24, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(pos.x, pos.y + 25, pos.z);
    scene.add(m);
    effects.push({ m, t: 0, life: 0.9, size: 1, kind: 'beam', own: true });
  }
  // ---------- 道具模型 ----------
  function makeItemMesh(type) {
    const g = new THREE.Group();
    if (type === 'bat') {
      const b = outlined(new THREE.CylinderGeometry(0.11, 0.05, 1.2, 10), toon(0xc8893f), 0.03);
      b.position.y = 0.6; g.add(b);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), toon(0x222222)); grip.position.y = 0.1; g.add(grip);
    } else if (type === 'ball') {
      g.add(outlined(new THREE.SphereGeometry(0.22, 16, 12), toon(0xffffff), 0.03));
      const seam = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 24), new THREE.MeshBasicMaterial({ color: 0xe8452c }));
      seam.rotation.y = Math.PI / 2; g.add(seam);
    } else if (type === 'bomb') {
      for (const [x, z] of [[-0.1, 0], [0.1, 0], [0, 0.15]]) {
        const st = outlined(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 10), toon(0xe0302a), 0.03);
        st.position.set(x, 0.25, z); g.add(st);
      }
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25), toon(0x333333)); fuse.position.y = 0.6; g.add(fuse);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffdd33 }));
      spark.position.y = 0.73; spark.name = 'spark'; g.add(spark);
    } else if (type === 'pistol') {
      const body = outlined(new THREE.BoxGeometry(0.12, 0.16, 0.5), toon(0x55596a), 0.03); body.position.set(0, 0.2, 0.05); g.add(body);
      const grip = outlined(new THREE.BoxGeometry(0.1, 0.28, 0.13), toon(0x3a2a20), 0.03); grip.position.set(0, 0.05, -0.12); grip.rotation.x = -0.25; g.add(grip);
    } else if (type === 'rpg') {
      const tube = outlined(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 12), toon(0x4f6b3a), 0.03);
      tube.rotation.x = Math.PI / 2; tube.position.y = 0.2; g.add(tube);
      const head = outlined(new THREE.ConeGeometry(0.16, 0.35, 12), toon(0x7a8a5a), 0.03);
      head.rotation.x = Math.PI / 2; head.position.set(0, 0.2, 0.75); g.add(head);
    } else if (type === 'saber') {
      const h = outlined(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), toon(0x888899), 0.03); h.position.y = 0.15; g.add(h);
      const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 10), new THREE.MeshBasicMaterial({ color: 0x7af0ff }));
      blade.position.y = 0.95; g.add(blade);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.35, 10), new THREE.MeshBasicMaterial({ color: 0x3ab8ff, transparent: true, opacity: 0.35 }));
      glow.position.y = 0.95; g.add(glow);
    } else if (type === 'hammer') {
      const h = outlined(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), toon(0x9a6a3a), 0.03); h.position.y = 0.55; g.add(h);
      const head = outlined(new THREE.BoxGeometry(0.7, 0.42, 0.42), toon(0x6f7480), 0.04); head.position.y = 1.15; g.add(head);
    } else if (type === 'shotgun') {
      for (const x of [-0.05, 0.05]) {
        const b = outlined(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), toon(0x3a3d48), 0.02);
        b.rotation.x = Math.PI / 2; b.position.set(x, 0.22, 0.3); g.add(b);
      }
      const stock = outlined(new THREE.BoxGeometry(0.14, 0.2, 0.45), toon(0x7a4a28), 0.03); stock.position.set(0, 0.17, -0.3); g.add(stock);
    } else if (type === 'mine') {
      g.add(outlined(new THREE.CylinderGeometry(0.32, 0.38, 0.14, 16), toon(0x4a5a3a), 0.03));
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
      led.position.y = 0.1; led.name = 'led'; g.add(led);
    } else if (type === 'boomerang') {
      for (const s2 of [-1, 1]) {
        const arm = outlined(new THREE.BoxGeometry(0.55, 0.06, 0.14), toon(0xff9a2a), 0.03);
        arm.position.set(s2 * 0.2, 0.1, 0.1); arm.rotation.y = s2 * 0.6; g.add(arm);
      }
    } else if (type === 'potion') {
      const b = outlined(new THREE.SphereGeometry(0.22, 14, 12), toon(0xff5aa8), 0.03); b.position.y = 0.22; g.add(b);
      const n = outlined(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 8), toon(0xe8f4ff), 0.02); n.position.y = 0.48; g.add(n);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 8), toon(0x9a6a3a)); c.position.y = 0.6; g.add(c);
    } else if (type === 'pellet') {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffe066 })));
    } else if (type === 'bullet') {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff27a })));
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.8, 6), new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.6 }));
      tr.rotation.x = Math.PI / 2; tr.position.z = -0.4; g.add(tr);
    } else if (type === 'rocket') {
      const b = outlined(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 10), toon(0x7a8a5a), 0.03); b.rotation.x = Math.PI / 2; g.add(b);
      const h = outlined(new THREE.ConeGeometry(0.1, 0.25, 10), toon(0xe0302a), 0.03); h.rotation.x = Math.PI / 2; h.position.z = 0.42; g.add(h);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 8), new THREE.MeshBasicMaterial({ color: 0xff8a1a, transparent: true, opacity: 0.85 }));
      fl.rotation.x = -Math.PI / 2; fl.position.z = -0.6; fl.name = 'flame'; g.add(fl);
    }
    return g;
  }
  const itemMeshes = new Map(), projMeshes = new Map();
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  function syncItems(world) {
    const seen = new Set();
    for (const it of world.items) {
      seen.add(it.id);
      let m = itemMeshes.get(it.id);
      if (!m) {
        m = new THREE.Group();
        const inner = makeItemMesh(it.type); inner.name = 'inner'; m.add(inner);
        const glow = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 24), glowMat); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; glow.name = 'glow';
        m.add(glow); scene.add(m); itemMeshes.set(it.id, m);
      }
      m.position.set(it.pos.x, it.pos.y, it.pos.z);
      const inner = m.getObjectByName('inner');
      inner.rotation.y = world.time * 2; inner.position.y = 0.25 + Math.sin(world.time * 4 + it.id) * 0.1;
      m.getObjectByName('glow').visible = it.pos.y < 0.1;
      m.visible = !(it.age > 16 && Math.floor(it.age * 8) % 2);
    }
    for (const [id, m] of itemMeshes) if (!seen.has(id)) { scene.remove(m); itemMeshes.delete(id); }

    const seenP = new Set();
    for (const pr of world.projectiles) {
      seenP.add(pr.id);
      let m = projMeshes.get(pr.id);
      if (!m) {
        m = makeItemMesh(pr.type === 'thrown' ? pr.item : pr.type);
        scene.add(m); projMeshes.set(pr.id, m);
      }
      m.position.set(pr.pos.x, pr.pos.y, pr.pos.z);
      if (pr.type === 'bullet' || pr.type === 'rocket' || pr.type === 'pellet') m.rotation.y = Math.atan2(pr.vel.x, pr.vel.z);
      else if (pr.type === 'mine') { const led = m.getObjectByName('led'); if (led) led.visible = pr.age < 1 || Math.floor(pr.age * 4) % 2 === 0; }
      else if (pr.type === 'boomerang') m.rotation.y += 0.5;
      else { m.rotation.x += 0.25; m.rotation.z += 0.15; }
      const fl = m.getObjectByName('flame'); if (fl) fl.scale.setScalar(0.8 + Math.random() * 0.5);
      const sp = m.getObjectByName('spark'); if (sp) { sp.scale.setScalar(1 + Math.random()); if (pr.life < 0.5) m.scale.setScalar(1 + Math.sin(pr.life * 40) * 0.15); }
    }
    for (const [id, m] of projMeshes) if (!seenP.has(id)) { scene.remove(m); projMeshes.delete(id); }
  }

  const koEl = document.getElementById('ko');
  function showKO(text, color) {
    if (!koEl) return;
    koEl.textContent = text; koEl.style.color = color;
    koEl.classList.remove('pop'); void koEl.offsetWidth; koEl.classList.add('pop');
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  const camTarget = new THREE.Vector3();
  let shake = 0;

  function render(world, dt, meId = null) {
    for (const e of world.events) {
      if (e.type === 'hit') {
        spawnEffect(e.pos, e.kind === 'heavy' ? 0xff7a1a : 0xfff27a, e.kind === 'heavy' ? 1.4 : 0.8, e.kind === 'heavy' ? 0.3 : 0.18);
        if (e.kind === 'heavy') spawnEffect(e.pos, 0xffffff, 0.8, 0.2);
        shake = Math.max(shake, e.kind === 'heavy' ? 0.5 : 0.15);
      } else if (e.type === 'heal') {
        const pl = world.players.find(p => p.id === e.id);
        if (pl) spawnEffect({ x: pl.pos.x, y: pl.pos.y + 1, z: pl.pos.z }, 0x7affa0, 1.4, 0.5, 'ball');
      } else if (e.type === 'explode') {
        spawnEffect(e.pos, 0xff7a1a, e.radius, 0.45, 'ball');
        spawnEffect(e.pos, 0xfff27a, e.radius * 0.6, 0.3, 'ball');
        spawnEffect({ x: e.pos.x, y: e.pos.y + 0.5, z: e.pos.z }, 0xffffff, e.radius * 0.8, 0.35);
        shake = Math.max(shake, 0.9);
      } else if (e.type === 'ko') {
        const pl = world.players.find(p => p.id === e.id);
        const c = pl?.color ?? 0xffffff;
        const r = Math.hypot(e.pos.x, e.pos.z) || 1, k = Math.min(r, ARENA_RADIUS + 4) / r;
        spawnBeam({ x: e.pos.x * k, y: Math.max(e.pos.y, -12), z: e.pos.z * k }, c);
        spawnEffect({ x: e.pos.x * k, y: Math.max(e.pos.y, -8), z: e.pos.z * k }, 0xffffff, 3, 0.5, 'ball');
        shake = 1;
        showKO(pl && pl.stocks <= 0 ? `${pl.name} 淘汰！` : 'K.O.!', '#' + c.toString(16).padStart(6, '0'));
      }
    }

    const alive = [];
    for (const p of world.players) {
      let m = meshes.get(p.id);
      if (!m) { m = makeFighter(p); meshes.set(p.id, m); }
      m.g.visible = p.alive;
      if (!p.alive) continue;
      alive.push(p);
      m.g.position.set(p.pos.x, p.pos.y, p.pos.z);
      m.marker.visible = p.id === meId;
      if (m.marker.visible) { m.marker.position.y = 2.65 + Math.sin(world.time * 5) * 0.08; m.marker.rotation.y = -p.facing + world.time * 2; }
      m.g.rotation.y = p.facing;
      // 攻擊時出拳
      let ext = 0;
      if (p.attack) {
        const d = ATTACKS[p.attack.type];
        const t = p.attack.t;
        ext = t < d.startup ? -0.3 * (t / d.startup) : t < d.startup + d.active ? 1 : Math.max(0, 1 - (t - d.startup - d.active) / (d.total - d.startup - d.active));
        if (p.attack.type === 'heavy' && t < d.startup) m.body.rotation.y = -0.6 * (t / d.startup);
        else m.body.rotation.y = 0;
      } else m.body.rotation.y = 0;
      const reach = p.attack?.type === 'heavy' ? 1.1 : 0.85;
      m.fist.position.set(0.38 - ext * 0.3, 0.72, 0.25 + ext * reach);
      m.fist.scale.setScalar(p.attack?.type === 'heavy' ? 1.4 : 1);
      // 手上的道具
      const ht = p.attack && MELEE.has(p.attack.type) ? p.attack.type : p.held?.type ?? null;
      if (ht !== m.heldType) {
        m.hand.clear(); m.heldType = ht;
        if (ht) { const im = makeItemMesh(ht); if (MELEE.has(ht)) { im.rotation.x = Math.PI / 2; im.position.z = -0.1; } m.hand.add(im); }
      }
      if (MELEE.has(ht)) {
        // 揮擊：從右後方掃到前方
        const d = ATTACKS[ht];
        const t = p.attack ? Math.min(p.attack.t / (d.startup + d.active), 1) : 0;
        if (ht === 'hammer') m.hand.rotation.set(p.attack ? -1.4 + t * 2.2 : -0.6, 0, 0);
        else m.hand.rotation.set(0, p.attack ? 1.6 - t * 3.2 : 0.6, 0);
      } else m.hand.rotation.set(0, 0, 0);
      // 受擊閃爍、無敵半透明
      m.mat.emissive.setHex(p.hitstun > 0 ? 0xff3300 : 0x000000);
      m.mat.emissiveIntensity = p.hitstun > 0 ? 0.6 : 0;
      const blink = p.invuln > 0 && Math.floor(world.time * 12) % 2 === 0;
      m.body.visible = m.head.visible = !blink;
      // 眨眼
      const bl = (world.time * 0.7 + parseInt(String(p.id).replace(/\D/g, '') || 0) * 0.37) % 3 < 0.08 || p.hitstun > 0;
      for (const e of m.eyes) e.scale.y = bl ? 0.15 : 1;
      // 地面陰影圈只在平台上方顯示
      m.ring.visible = p.onGround;
      const squash = p.onGround ? 1 : 1 + Math.min(Math.abs(p.vel.y) * 0.01, 0.15);
      m.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    }

    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i]; e.t += dt;
      const k = e.t / e.life;
      if (e.kind === 'beam') { e.m.scale.set(1.5 * (1 - k) + 0.1, 1, 1.5 * (1 - k) + 0.1); }
      else e.m.scale.setScalar(e.size * (0.4 + k * (e.kind === 'star' ? 0.8 : 1)));
      if (e.kind === 'star') { e.m.quaternion.copy(camera.quaternion); e.m.rotateZ(e.spin * e.t); }
      e.m.material.opacity = (1 - k);
      if (k >= 1) { scene.remove(e.m); if (e.own) e.m.geometry.dispose(); e.m.material.dispose(); effects.splice(i, 1); }
    }

    syncItems(world);

    // 鏡頭跟隨所有存活角色
    const focus = alive.length ? alive : [{ pos: { x: 0, y: 0, z: 0 } }];
    let cx = 0, cz = 0, cy = 0, spread = 0;
    for (const p of focus) { cx += p.pos.x; cz += p.pos.z; cy += Math.max(p.pos.y, -3); }
    cx /= focus.length; cz /= focus.length; cy /= focus.length;
    for (const p of focus) spread = Math.max(spread, Math.hypot(p.pos.x - cx, p.pos.z - cz));
    camTarget.lerp(new THREE.Vector3(cx * 0.6, cy * 0.5 + 1, cz * 0.6), 1 - Math.exp(-4 * dt));
    const narrow = camera.aspect < 1 ? 1.6 : 1; // 直立畫面拉遠
    const dist = (10 + spread * 1.0) * narrow;
    const want = new THREE.Vector3(camTarget.x, camTarget.y + dist * 0.42, camTarget.z + dist);
    camera.position.lerp(want, 1 - Math.exp(-3 * dt));
    shake = Math.max(0, shake - dt * 2);
    const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
    camera.position.x += sx; camera.position.y += sy;
    camera.lookAt(camTarget);
    renderer.render(scene, camera);
    camera.position.x -= sx; camera.position.y -= sy;
  }

  function clear() {
    for (const m of meshes.values()) scene.remove(m.g);
    meshes.clear();
    for (const m of itemMeshes.values()) scene.remove(m); itemMeshes.clear();
    for (const m of projMeshes.values()) scene.remove(m); projMeshes.clear();
  }

  return { render, clear };
}
