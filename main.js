import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { SERVER_URL } from './config.js';
import { Net } from './net.js';

// =====================================================================
// Gorlas lobby: laboratory room with computer, message of the day, map voting
// =====================================================================

// ---------- Renderer / scene / rig ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e13);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 40);
camera.position.set(0, 1.6, 0);
const rig = new THREE.Group();           // move/turn this, not the camera
rig.position.set((Math.random() - 0.5) * 3, 0, 3.5); // random spot so players don't spawn inside each other
rig.add(camera);
scene.add(rig);

const ROOM = { w: 12, d: 12, h: 4 };

// ---------- Helpers ----------
const at = (m, x, y, z) => { m.position.set(x, y, z); return m; }; // (three.js position is read-only, so set it, don't assign it)
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1, ...o });
function box(w, h, d, mat, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// A flat screen/board you can redraw at any time.
function makePanel(wM, hM, pxW, draw) {
  const pxH = Math.round(pxW * hM / wM);
  const c = document.createElement('canvas'); c.width = pxW; c.height = pxH;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const p = { mesh, w: pxW, h: pxH, redraw() { draw(g, pxW, pxH); tex.needsUpdate = true; } };
  p.redraw(); return p;
}
function wrapText(g, text, x, y, maxW, lineH) {
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lineH; line = word; } else line = t;
    }
    g.fillText(line, x, y); y += lineH;
  }
  return y;
}

// ---------- Lighting ----------
scene.add(new THREE.HemisphereLight(0xe8fff4, 0x2a3a4a, 0.9));
for (const x of [-3, 3]) {
  const l = new THREE.PointLight(0xdfffee, 14, 12); l.position.set(x, 3.4, 0); scene.add(l);
}
const accent = new THREE.PointLight(0x44ffaa, 6, 7); accent.position.set(0, 1.5, -1); scene.add(accent);

// ---------- Room shell ----------
const floorTex = canvasTexture(1024, 1024, (g, w, h) => {
  g.fillStyle = '#c9d3d8'; g.fillRect(0, 0, w, h);
  const n = 12, s = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = (i + j) % 2 ? '#c2ccd2' : '#d0d9de'; g.fillRect(i * s, j * s, s, s);
  }
  g.strokeStyle = '#8fa1ab'; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
});
box(ROOM.w, 0.1, ROOM.d, new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.2 }), 0, -0.05, 0);

const wallTex = canvasTexture(1536, 512, (g, w, h) => {
  g.fillStyle = '#aebcc3'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#8196a1'; g.lineWidth = 4;
  for (let x = 0; x <= w; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.fillStyle = '#8196a1'; g.fillRect(0, h * 0.62, w, 6);          // chair rail
  g.fillStyle = '#9fb0b9'; g.fillRect(0, h * 0.62 + 6, w, h * 0.38); // lower panel
  for (let x = -60; x < w; x += 60) {                                // hazard stripe at the bottom
    g.fillStyle = '#f2c230';
    g.beginPath(); g.moveTo(x, h); g.lineTo(x + 30, h); g.lineTo(x + 60, h - 28); g.lineTo(x + 30, h - 28); g.fill();
  }
  g.fillStyle = '#1b2228'; g.fillRect(0, h - 28, w, 2);
});
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 });
box(ROOM.w, ROOM.h, 0.2, wallMat, 0, ROOM.h / 2, -ROOM.d / 2);
box(ROOM.w, ROOM.h, 0.2, wallMat, 0, ROOM.h / 2, ROOM.d / 2).rotation.y = Math.PI;
const wl = box(ROOM.d, ROOM.h, 0.2, wallMat, -ROOM.w / 2, ROOM.h / 2, 0); wl.rotation.y = Math.PI / 2;
const wr = box(ROOM.d, ROOM.h, 0.2, wallMat, ROOM.w / 2, ROOM.h / 2, 0); wr.rotation.y = -Math.PI / 2;
box(ROOM.w, 0.1, ROOM.d, std(0xe6ebee), 0, ROOM.h + 0.05, 0);            // ceiling

// ceiling light panels
const lightMat = new THREE.MeshBasicMaterial({ color: 0xf4fffa });
for (const x of [-3, 0, 3]) for (const z of [-3, 1.5]) box(1.6, 0.05, 0.5, lightMat, x, ROOM.h - 0.02, z);

// signs
const sign = makePanel(4.4, 0.7, 1024, (g, w, h) => {
  g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#44ffaa'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = '#44ffaa'; g.textAlign = 'center'; g.font = 'bold 110px sans-serif';
  g.fillText('GORLAS LABORATORY', w / 2, h / 2 + 38);
});
sign.mesh.position.set(0, 3.45, -ROOM.d / 2 + 0.13); scene.add(sign.mesh);

const exitDoor = new THREE.Group(); exitDoor.position.set(0, 0, ROOM.d / 2 - 0.11); exitDoor.rotation.y = Math.PI; scene.add(exitDoor);
box(1.6, 2.4, 0.08, std(0x37474f), 0, 1.2, 0, exitDoor);
box(1.3, 2.2, 0.1, std(0x546e7a), 0, 1.1, 0.02, exitDoor);
const exitSign = makePanel(0.8, 0.25, 256, (g, w, h) => { g.fillStyle = '#b71c1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 64px sans-serif'; g.fillText('EXIT', w / 2, h / 2 + 22); });
exitSign.mesh.position.set(0, 2.6, 0.01); exitDoor.add(exitSign.mesh);

// ---------- Lab benches + beakers (back wall) ----------
for (const x of [-3.8, 3.8]) {
  box(2.6, 0.9, 0.9, std(0x607d8b), x, 0.45, -5.4);
  box(2.7, 0.06, 1.0, std(0x263238), x, 0.93, -5.4);
  for (let i = 0; i < 3; i++) {
    const col = [0x66ffcc, 0xff6688, 0xffd54f][(i + (x > 0 ? 1 : 0)) % 3];
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.3, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 }));
    b.position.set(x - 0.8 + i * 0.8, 1.11, -5.4); scene.add(b);
  }
}

// ---------- Containment tanks ----------
function makeTank(x, z) {
  const tank = new THREE.Group(); tank.position.set(x, 0, z); scene.add(tank);
  const metal = std(0x263238, { metalness: 0.6, roughness: 0.4 });
  tank.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.25, 24), metal), 0, 0.125, 0));
  tank.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.2, 24), metal), 0, 2.7, 0));
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.4, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfffee, transparent: true, opacity: 0.18, roughness: 0.05, side: THREE.DoubleSide }));
  glass.position.y = 1.45; tank.add(glass);
  return tank;
}
const tankA = makeTank(-5.0, -3.6);
const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.2, 24), new THREE.MeshBasicMaterial({ color: 0x33ff99, transparent: true, opacity: 0.2, depthWrite: false }));
liquid.position.y = 1.4; tankA.add(liquid);
// the specimen
const gorilla = new THREE.Group(); gorilla.position.y = 1.35; tankA.add(gorilla);
const fur = std(0x2b2220, { roughness: 1 });
const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); gorilla.add(m); return m; };
part(new THREE.SphereGeometry(0.28, 16, 16), fur, 0, 0, 0).scale.set(1.2, 1.3, 0.9);
part(new THREE.SphereGeometry(0.17, 16, 16), fur, 0, 0.5, 0.05);
part(new THREE.SphereGeometry(0.08, 12, 12), std(0x6d5a4e), 0, 0.47, 0.17);
for (const s of [-1, 1]) {
  const arm = part(new THREE.CylinderGeometry(0.07, 0.06, 0.8, 10), fur, s * 0.42, -0.1, 0); arm.rotation.z = s * 0.25;
  part(new THREE.SphereGeometry(0.1, 10, 10), fur, s * 0.52, -0.5, 0);
  part(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffee88 }), s * 0.07, 0.53, 0.19);
}
const tankB = makeTank(5.0, -3.6);
const tankSign = makePanel(0.9, 0.35, 512, (g, w, h) => {
  g.fillStyle = '#b71c1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center';
  g.font = 'bold 48px sans-serif'; g.fillText('SPECIMEN 02', w / 2, 90); g.fillText('ESCAPED', w / 2, 160);
});
tankSign.mesh.position.set(0, 1.5, 0.67); tankB.add(tankSign.mesh);
// bubbles
const BUB = 40, bubPos = new Float32Array(BUB * 3);
for (let i = 0; i < BUB; i++) { bubPos[i * 3] = (Math.random() - 0.5) * 0.9; bubPos[i * 3 + 1] = Math.random() * 2.2 + 0.3; bubPos[i * 3 + 2] = (Math.random() - 0.5) * 0.9; }
const bubGeo = new THREE.BufferGeometry(); bubGeo.setAttribute('position', new THREE.BufferAttribute(bubPos, 3));
const bubbles = new THREE.Points(bubGeo, new THREE.PointsMaterial({ color: 0xccffee, size: 0.035, transparent: true, opacity: 0.7 }));
tankA.add(bubbles);

// ---------- Center hologram pad ----------
const pad = new THREE.Group(); pad.position.set(0, 0, -1); scene.add(pad);
pad.add(at(new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 0.08, 40), std(0x1b262d, { metalness: 0.5 })), 0, 0.04, 0));
const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.02, 8, 48), new THREE.MeshBasicMaterial({ color: 0x44ffaa }));
ring.rotation.x = Math.PI / 2; ring.position.y = 0.1; pad.add(ring);
const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), new THREE.MeshBasicMaterial({ color: 0x44ffaa, wireframe: true, transparent: true, opacity: 0.8 }));
holo.position.y = 1.3; pad.add(holo);
const holoRing = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.01, 8, 48), new THREE.MeshBasicMaterial({ color: 0x88ffdd }));
holoRing.position.y = 1.3; pad.add(holoRing);

// ---------- Station 1: Computer (left wall) ----------
const computer = new THREE.Group(); computer.position.set(-5.35, 0, 0); computer.rotation.y = Math.PI / 2; scene.add(computer);
box(2.0, 0.08, 0.85, std(0x263238), 0, 0.8, 0, computer);
box(0.06, 0.8, 0.8, std(0x455a64), -0.9, 0.4, 0, computer);
box(0.06, 0.8, 0.8, std(0x455a64), 0.9, 0.4, 0, computer);
box(0.5, 0.03, 0.18, std(0x111111), 0, 0.85, 0.2, computer);                     // keyboard
box(0.08, 0.25, 0.08, std(0x111111), 0, 0.97, -0.1, computer);                   // stand
box(1.2, 0.75, 0.06, std(0x111111), 0, 1.45, -0.12, computer);                   // monitor body
const HAND_COLORS = [['BROWN', 0x3a2d24], ['GREEN', 0x2e7d32], ['BLUE', 0x1e88e5], ['RED', 0xe53935], ['PURPLE', 0x8e24aa], ['ORANGE', 0xfb8c00]];
const TURN_MODES = ['SNAP', 'SMOOTH', 'OFF'];
let colorIdx = 0, turnIdx = 0, compPage = 'menu', compHover = '', compMsg = '', cursorOn = true;

// ---------- Online state (see net.js and the server/ folder) ----------
const net = new Net(SERVER_URL, (ev) => onNetEvent(ev));
let currentRoom = null;       // { code, public } while you are in a room
let privDraft = '';           // digits typed for a private room
let netBusy = false;          // true while waiting for the server
let lastSend = 0;
const remotes = new Map();    // other players: id -> avatar

// ---------- Player name (set once, then locked) ----------
const NAME_KEY = 'gorlas.playerName';
const NAME_MIN = 3, NAME_MAX = 12;
const RESERVED_NAMES = ['GORLAS', 'ADMIN', 'MOD', 'MODERATOR', 'OWNER', 'STAFF', 'SYSTEM', 'GUEST'];
let playerName = null, nameDraft = '';
try { playerName = localStorage.getItem(NAME_KEY); } catch (e) {}
function saveName(n) { playerName = n; try { if (n) localStorage.setItem(NAME_KEY, n); else localStorage.removeItem(NAME_KEY); } catch (e) { return false; } return true; }

function checkName(n) { // returns an error message, or '' if the name is fine
  if (n.length < NAME_MIN) return `at least ${NAME_MIN} characters`;
  if (!/^[A-Z0-9]+$/.test(n)) return 'letters and numbers only';
  if (RESERVED_NAMES.includes(n)) return 'that name is reserved';
  return '';
}
// With a server configured, the server decides whether a name is free and remembers it for good.
// Without one, the name is only checked on this device.
async function claimName(n) {
  if (playerName) return { ok: false, error: 'name is already locked' };
  const err = checkName(n); if (err) return { ok: false, error: err };
  let final = n;
  if (net.configured) {
    try { await net.connect(); } catch (e) { return { ok: false, error: 'cannot reach the server' }; }
    const r = await net.claimName(n);
    if (!r.ok && r.name) { saveName(r.name); return { ok: false, error: 'you already own ' + r.name }; }
    if (!r.ok) return { ok: false, error: r.error || 'could not claim that name' };
    final = r.name || n;
  }
  return { ok: true, error: saveName(final) ? '' : 'could not save on this browser' };
}

// ---------- Computer screen: buttons are rebuilt from the current page ----------
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
function keyRow(items, y) {
  const total = items.reduce((t, i) => t + i.w, 0) + (items.length - 1) * 6;
  let x = (1024 - total) / 2;
  return items.map((i) => { const r = { id: i.id, label: i.label, x, y, w: i.w, h: 60, small: true }; x += i.w + 6; return r; });
}
function compButtons() {
  const back = (y, h) => ({ id: 'back', label: 'BACK', x: 312, y, w: 400, h, small: true });
  if (compPage === 'room') {
    if (!net.configured || !playerName) return [back(470, 100)];
    if (currentRoom) return [
      { id: 'leave', label: 'LEAVE ROOM', x: 90, y: 470, w: 400, h: 100, small: true },
      { id: 'back', label: 'BACK', x: 534, y: 470, w: 400, h: 100, small: true }];
    return [
      { id: 'public', label: 'PUBLIC', sub: 'rooms 1-9', x: 40, y: 200, w: 450, h: 190 },
      { id: 'private', label: 'PRIVATE', sub: '4-digit code', x: 534, y: 200, w: 450, h: 190 },
      back(470, 100)];
  }
  if (compPage === 'private') {
    const keys = [];
    [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['DEL', '0', 'JOIN']].forEach((row, ri) => {
      keys.push(...keyRow(row.map((c) => ({ id: c === 'DEL' ? 'pdel' : c === 'JOIN' ? 'pjoin' : 'p:' + c, label: c, w: 170 })), 215 + ri * 68));
    });
    return [...keys, back(505, 80)];
  }
  if (compPage === 'confirm') return [
    { id: 'confirm', label: 'CONFIRM', x: 90, y: 470, w: 400, h: 100, small: true },
    { id: 'cancel', label: 'CANCEL', x: 534, y: 470, w: 400, h: 100, small: true }];
  if (compPage === 'account') {
    if (playerName) return [back(470, 100)];
    const keys = [];
    KEY_ROWS.forEach((row, ri) => {
      const items = [...row].map((c) => ({ id: 'k:' + c, label: c, w: 92 }));
      if (ri === 3) items.push({ id: 'del', label: 'DEL', w: 140 }, { id: 'ok', label: 'OK', w: 140 });
      keys.push(...keyRow(items, 212 + ri * 68));
    });
    return [...keys, back(505, 80)];
  }
  return [
    { id: 'room', label: 'ROOM', sub: currentRoom ? 'room ' + currentRoom.code : 'not in a room', x: 40, y: 150, w: 450, h: 190 },
    { id: 'account', label: 'ACCOUNT', sub: playerName || 'set your name', x: 534, y: 150, w: 450, h: 190 },
    { id: 'color', label: 'COLOR', sub: HAND_COLORS[colorIdx][0], x: 40, y: 370, w: 450, h: 190 },
    { id: 'turn', label: 'TURN', sub: TURN_MODES[turnIdx], x: 534, y: 370, w: 450, h: 190 }];
}
const screen = makePanel(1.1, 0.65, 1024, (g, w, h) => {
  g.fillStyle = '#04120c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#44ffaa'; g.font = 'bold 56px monospace'; g.textAlign = 'left';
  g.fillText('GORLAS TERMINAL' + (cursorOn ? '_' : ''), 40, 95);
  g.fillRect(40, 112, w - 80, 4);
  if (compMsg) { g.fillStyle = '#ff8a80'; g.font = 'bold 28px sans-serif'; g.textAlign = 'right'; g.fillText(compMsg, w - 40, 92); }
  g.textAlign = 'center';
  const title = (t, y = 190) => { g.fillStyle = '#a8d8c0'; g.font = '40px sans-serif'; g.fillText(t, w / 2, y); };
  const big = (t, y) => { g.fillStyle = '#fff'; g.font = 'bold 100px sans-serif'; g.fillText(t, w / 2, y); };
  const note = (t, y, col = '#ffe082', px = 38) => { g.fillStyle = col; g.font = `bold ${px}px sans-serif`; g.fillText(t, w / 2, y); };
  if (compPage === 'room') {
    if (!net.configured) { title('Online play is not set up yet.', 250); title('Add your server address in config.js.', 310); }
    else if (!playerName) { title('Set your name in ACCOUNT first.', 270); }
    else if (currentRoom) {
      big('ROOM ' + currentRoom.code, 270);
      const names = [playerName, ...[...remotes.values()].map((r) => r.name)];
      note(`${names.length} player${names.length === 1 ? '' : 's'}`, 335, '#9fe8c0');
      note(names.join(', ').slice(0, 52), 385, '#a8d8c0', 30);
      note(currentRoom.public ? 'public room' : 'private room', 430, '#5c8a74', 30);
    } else title('Choose a room type', 175);
  } else if (compPage === 'private') {
    for (let i = 0; i < 4; i++) {
      const x = 288 + i * 116;
      g.fillStyle = '#0a2218'; g.fillRect(x, 128, 100, 72); g.strokeStyle = '#44ffaa'; g.lineWidth = 3; g.strokeRect(x, 128, 100, 72);
      g.fillStyle = '#fff'; g.font = 'bold 56px monospace'; g.fillText(privDraft[i] || '', x + 50, 182);
    }
  } else if (compPage === 'confirm') {
    title('Your name will be'); big(nameDraft, 300);
    note('You can NEVER change it again.', 380, '#ffe082', 40);
    title('Is this the name you want?', 430);
  } else if (compPage === 'account' && playerName) {
    title('Your name'); big(playerName, 300); note('Locked. Names cannot be changed.', 380);
  } else if (compPage === 'account') {
    g.fillStyle = '#0a2218'; g.fillRect(22, 128, 980, 68); g.strokeStyle = '#44ffaa'; g.lineWidth = 3; g.strokeRect(22, 128, 980, 68);
    g.textAlign = 'left'; g.fillStyle = nameDraft ? '#fff' : '#5c8a74'; g.font = 'bold 46px monospace';
    g.fillText(nameDraft ? nameDraft + (cursorOn ? '_' : '') : 'type your name', 40, 177);
    g.textAlign = 'right'; g.fillStyle = '#5c8a74'; g.font = '26px sans-serif'; g.fillText(`${NAME_MIN}-${NAME_MAX} letters/numbers`, 990, 177);
    g.textAlign = 'center';
  }
  for (const b of compButtons()) {
    const hov = compHover === b.id;
    g.fillStyle = hov ? '#1c6b4c' : '#0f3a2a'; g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeStyle = hov ? '#ffffff' : '#44ffaa'; g.lineWidth = 5; g.strokeRect(b.x + 2.5, b.y + 2.5, b.w - 5, b.h - 5);
    g.fillStyle = '#ffffff';
    if (b.small) { g.font = 'bold 38px sans-serif'; g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 13); }
    else {
      g.font = 'bold 64px sans-serif'; g.fillText(b.label, b.x + b.w / 2, b.y + 88);
      g.font = 'bold 36px sans-serif'; g.fillStyle = '#9fe8c0'; g.fillText(b.sub, b.x + b.w / 2, b.y + 145);
      if (b.id === 'color') { g.fillStyle = '#' + HAND_COLORS[colorIdx][1].toString(16).padStart(6, '0'); g.fillRect(b.x + b.w - 70, b.y + 20, 44, 44); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(b.x + b.w - 70, b.y + 20, 44, 44); }
    }
  }
  g.fillStyle = 'rgba(0,0,0,0.15)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
});
screen.mesh.position.set(0, 1.45, -0.05); computer.add(screen.mesh); // faces +z, the room side

function computerButtonAt(uv) {
  const x = uv.x * screen.w, y = (1 - uv.y) * screen.h;
  const b = compButtons().find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  return b ? b.id : '';
}
function setCompHover(id) { if (id !== compHover) { compHover = id; screen.redraw(); } }

// Runs one server request at a time; the screen shows the result when it finishes.
function runBusy(fn) {
  if (netBusy) return;
  netBusy = true;
  fn().catch(() => { compMsg = 'something went wrong'; }).finally(() => { netBusy = false; compHover = ''; screen.redraw(); });
}
async function joinFlow(request) {
  compMsg = 'connecting...'; screen.redraw();
  try { await net.connect(); } catch (e) { compMsg = 'cannot reach the server'; return; }
  compMsg = 'joining...'; screen.redraw();
  const r = await request();
  if (!r.ok) { compMsg = r.error || 'could not join'; return; }
  currentRoom = { code: r.room, public: r.public };
  clearRemotes(); r.players.forEach(addRemote);
  compPage = 'room'; compMsg = ''; lastSend = 0;
}
function pressComputer(id) {
  compMsg = '';
  if (id.startsWith('k:')) { if (nameDraft.length < NAME_MAX) nameDraft += id.slice(2); }
  else if (id === 'del') nameDraft = nameDraft.slice(0, -1);
  else if (id === 'ok') { const err = checkName(nameDraft); if (err) compMsg = err; else compPage = 'confirm'; }
  else if (id === 'confirm') {
    runBusy(async () => { compMsg = 'checking name...'; screen.redraw(); const r = await claimName(nameDraft); compPage = 'account'; compMsg = r.error; });
  }
  else if (id === 'cancel') compPage = 'account';
  else if (id === 'room' || id === 'account') compPage = id;
  else if (id === 'public') runBusy(() => joinFlow(() => net.joinPublic()));
  else if (id === 'private') { privDraft = ''; compPage = 'private'; }
  else if (id.startsWith('p:')) { if (privDraft.length < 4) privDraft += id.slice(2); }
  else if (id === 'pdel') privDraft = privDraft.slice(0, -1);
  else if (id === 'pjoin') { if (privDraft.length === 4) runBusy(() => joinFlow(() => net.joinPrivate(privDraft))); else compMsg = 'type 4 digits'; }
  else if (id === 'leave') { net.leave(); currentRoom = null; clearRemotes(); }
  else if (id === 'back') compPage = compPage === 'private' ? 'room' : 'menu';
  else if (id === 'color') { colorIdx = (colorIdx + 1) % HAND_COLORS.length; for (const h of hands) h.baseColor = HAND_COLORS[colorIdx][1]; }
  else if (id === 'turn') turnIdx = (turnIdx + 1) % TURN_MODES.length;
  compHover = ''; screen.redraw();
}
const chair = new THREE.Group(); chair.position.set(0, 0, 0.9); computer.add(chair);
box(0.5, 0.08, 0.5, std(0x37474f), 0, 0.5, 0, chair);
box(0.5, 0.5, 0.07, std(0x37474f), 0, 0.8, 0.25, chair);
box(0.06, 0.5, 0.06, std(0x90a4ae), 0, 0.25, 0, chair);
const compLabel = makePanel(1.2, 0.2, 512, (g, w, h) => { g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.fillStyle = '#44ffaa'; g.textAlign = 'center'; g.font = 'bold 64px sans-serif'; g.fillText('COMPUTER', w / 2, h / 2 + 22); });
compLabel.mesh.position.set(0, 2.1, -0.1); computer.add(compLabel.mesh);

// ---------- Station 2: Message of the Day (back wall) ----------
let motdText = 'Welcome to Gorlas!\nTag your friends. Do not get tagged.';
let motdDate = '';
const motd = makePanel(3.2, 1.8, 1024, (g, w, h) => {
  g.fillStyle = '#1f2a1c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffe082'; g.textAlign = 'center'; g.font = 'bold 70px sans-serif'; g.fillText('MESSAGE OF THE DAY', w / 2, 100);
  g.fillRect(120, 125, w - 240, 5);
  g.fillStyle = '#f5f5dc'; g.font = '46px sans-serif'; g.textAlign = 'left';
  wrapText(g, motdText, 70, 215, w - 140, 62);
  if (motdDate) { g.fillStyle = '#a5946a'; g.font = '30px sans-serif'; g.textAlign = 'right'; g.fillText(motdDate, w - 50, h - 30); }
});
motd.mesh.position.set(0, 2.05, -ROOM.d / 2 + 0.16); scene.add(motd.mesh);
box(3.4, 2.0, 0.05, std(0x5d4037), 0, 2.05, -ROOM.d / 2 + 0.09);
// Edit motd.txt in the repo to change this without touching the code.
// First line = date/label, the rest = the message.
fetch('./motd.txt?v=' + Date.now()).then((r) => (r.ok ? r.text() : Promise.reject()))
  .then((t) => { const [first, ...rest] = t.trim().split('\n'); motdDate = first; motdText = rest.join('\n').trim() || motdText; motd.redraw(); })
  .catch(() => {});

// ---------- Station 3: Map voting (right wall) ----------
const ALL_MAPS = ['Forest', 'Caves', 'Monk.co', 'Canyon', 'Beach'];
const MAP_COLORS = { Forest: ['#2e7d32', '#0f3a14'], Caves: ['#6d4c41', '#2a1c17'], 'Monk.co': ['#f9a825', '#5a3b00'], Canyon: ['#d84315', '#4a1608'], Beach: ['#29b6f6', '#0b3a52'] };
const MAPS_PER_ROUND = 3, ROUND_SECONDS = 60; // placeholder timer; the server will drive rounds later

const voteGroup = new THREE.Group(); voteGroup.position.set(ROOM.w / 2 - 0.2, 0, 0); voteGroup.rotation.y = -Math.PI / 2; scene.add(voteGroup);
box(4.6, 2.9, 0.05, std(0x263238), 0, 1.65, -0.08, voteGroup);
let offered = [], votes = {}, myVote = -1, hoverSlot = -1, roundEndsAt = 0, lastSecond = -1;
const voteButtons = [], slotPanels = [];

for (let i = 0; i < MAPS_PER_ROUND; i++) {
  const p = makePanel(1.2, 1.2, 512, (g, w, h) => {
    const name = offered[i]; if (!name) return;
    const [c1, c2] = MAP_COLORS[name];
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, c1); grad.addColorStop(1, c2);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.lineWidth = 18;
    if (myVote === i) { g.strokeStyle = '#44ffaa'; g.strokeRect(9, 9, w - 18, h - 18); }
    else if (hoverSlot === i) { g.strokeStyle = '#ffffff'; g.strokeRect(9, 9, w - 18, h - 18); }
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.font = `bold ${name.length > 6 ? 84 : 108}px sans-serif`; g.fillText(name, w / 2, 150);
    g.font = 'bold 190px sans-serif'; g.fillText(String(votes[name]), w / 2, 350);
    g.font = 'bold 40px sans-serif'; g.fillStyle = myVote === i ? '#44ffaa' : 'rgba(255,255,255,0.7)';
    g.fillText(myVote === i ? 'YOUR VOTE' : 'VOTE', w / 2, 450);
  });
  p.mesh.position.set((i - 1) * 1.4, 1.5, 0); p.mesh.userData.slot = i;
  voteGroup.add(p.mesh); voteButtons.push(p.mesh); slotPanels.push(p);
}
const voteTitle = makePanel(2.6, 0.3, 1024, (g, w, h) => {
  g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.fillStyle = '#44ffaa'; g.textAlign = 'center'; g.font = 'bold 84px sans-serif'; g.fillText('VOTE FOR A MAP', w / 2, h / 2 + 30);
});
voteTitle.mesh.position.set(0, 2.55, 0); voteGroup.add(voteTitle.mesh);
const statusBar = makePanel(3.6, 0.36, 1024, (g, w, h) => {
  g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h);
  const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  g.fillStyle = '#ffe082'; g.textAlign = 'center'; g.font = 'bold 54px sans-serif';
  g.fillText(best && best[1] > 0 ? `Leading: ${best[0]} (${best[1]})` : 'Leading: nobody yet', w / 2, 62);
  const left = Math.max(0, (roundEndsAt - performance.now()) / 1000);
  g.fillStyle = '#263238'; g.fillRect(40, 85, w - 80, 22);
  g.fillStyle = '#44ffaa'; g.fillRect(40, 85, (w - 80) * Math.min(1, left / ROUND_SECONDS), 22);
  g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.fillText(`next round in ${Math.ceil(left)}s`, w / 2, 148);
});
statusBar.mesh.position.set(0, 0.62, 0); voteGroup.add(statusBar.mesh);

function startNewRound(now) {
  const pool = [...ALL_MAPS]; offered = [];
  for (let i = 0; i < MAPS_PER_ROUND; i++) offered.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  votes = Object.fromEntries(offered.map((m) => [m, 0])); myVote = -1; hoverSlot = -1;
  roundEndsAt = now + ROUND_SECONDS * 1000; lastSecond = -1;
  slotPanels.forEach((p) => p.redraw());
}
function castVote(slot) {
  if (myVote === slot) return false;
  if (myVote >= 0) votes[offered[myVote]]--;
  votes[offered[slot]]++; myVote = slot;
  slotPanels.forEach((p) => p.redraw()); lastSecond = -1; return true;
}
function setHover(slot) { if (slot !== hoverSlot) { hoverSlot = slot; slotPanels.forEach((p) => p.redraw()); } }
startNewRound(performance.now());

// ---------- Floating dust ----------
const DUST = 150, dustPos = new Float32Array(DUST * 3);
for (let i = 0; i < DUST; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 11; dustPos[i * 3 + 1] = Math.random() * 3.8; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 11; }
const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.02, transparent: true, opacity: 0.45 })));

// ---------- Hands, lasers ----------
const HAND_RADIUS = 0.07;
const hands = [];
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.visible = false; scene.add(dot);
for (let i = 0; i < 2; i++) {
  const ctrl = renderer.xr.getController(i);       // pointing ray (used for the voting laser)
  const grip = renderer.xr.getControllerGrip(i);   // where your palm really is (used for locomotion)
  rig.add(ctrl); rig.add(grip);
  const laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x44ffaa, transparent: true, opacity: 0.7 }));
  laser.scale.z = 1.5; ctrl.add(laser);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(HAND_RADIUS, 16, 16), std(HAND_COLORS[colorIdx][1], { roughness: 1 }));
  mesh.visible = false; rig.add(mesh);             // the visible "gorilla hand" (follows the virtual hand)
  const h = { ctrl, grip, laser, mesh, src: null, last: new THREE.Vector3(), hasLast: false, baseColor: HAND_COLORS[colorIdx][1], touching: false, wasTouching: false, trigWas: false, snapReady: true };
  ctrl.addEventListener('connected', (e) => { h.src = e.data; });
  ctrl.addEventListener('disconnected', () => { h.src = null; });
  hands.push(h);
}
function pulse(h, strength = 0.6, ms = 80) { try { h.src?.gamepad?.hapticActuators?.[0]?.pulse(strength, ms); } catch (e) {} }

// ---------- Locomotion tuning (change these to adjust the feel) ----------
const STICK_WALK = true;   // left-stick walking, handy while testing. Set false for pure arm-swing movement.
const ARM_SCALE = 2.0;     // your virtual arms are this many times longer than your real ones, so you can reach the floor
const GRAVITY = 5.5;       // m/s^2 while no hand is touching anything (lower = floatier)
const BODY_DROP = 0.4;     // how far (m) your body sits lower than your real height. Bigger = easier to reach the floor, you feel shorter
const GROUND_Y = -BODY_DROP; // the rig's resting height in VR
const MAX_SPEED = 8;       // m/s cap so you can't fling yourself through the map
const GROUND_FRICTION = 8; // slows you down when you slide along the floor with no hands touching

// ---------- Collision world (the room + solid props) ----------
const COLLIDERS = [];
const addCollider = (x0, y0, z0, x1, y1, z1) => COLLIDERS.push(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)));
addCollider(-5.15, 0, -5.85, -2.45, 0.96, -4.95);   // left bench
addCollider(2.45, 0, -5.85, 5.15, 0.96, -4.95);     // right bench
addCollider(-5.78, 0, -1.0, -4.92, 0.84, 1.0);      // computer desk
addCollider(-5.75, 0, -4.35, -4.25, 2.8, -2.85);    // tank A
addCollider(4.25, 0, -4.35, 5.75, 2.8, -2.85);      // tank B
const WALL = ROOM.w / 2 - 0.1;                       // inside face of the walls

const _cp = new THREE.Vector3();
// Tests a sphere against the room and props. If it overlaps, `out` becomes the push that moves it clear; returns true.
function collide(c, r, out) {
  out.set(0, 0, 0); let hit = false;
  const lo = -WALL + r, hi = WALL - r;
  if (c.y < r) { out.y += r - c.y; hit = true; } else if (c.y > ROOM.h - r) { out.y += ROOM.h - r - c.y; hit = true; }
  if (c.x < lo) { out.x += lo - c.x; hit = true; } else if (c.x > hi) { out.x += hi - c.x; hit = true; }
  if (c.z < lo) { out.z += lo - c.z; hit = true; } else if (c.z > hi) { out.z += hi - c.z; hit = true; }
  for (const b of COLLIDERS) {
    b.clampPoint(c, _cp);
    const dx = c.x - _cp.x, dy = c.y - _cp.y, dz = c.z - _cp.z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r) continue;
    hit = true;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; out.x += dx * k; out.y += dy * k; out.z += dz * k; }
    else { // sphere center is inside the box: leave through the nearest face
      const f = [[c.x - b.min.x, -1, 0, 0], [b.max.x - c.x, 1, 0, 0], [c.y - b.min.y, 0, -1, 0], [b.max.y - c.y, 0, 1, 0], [c.z - b.min.z, 0, 0, -1], [b.max.z - c.z, 0, 0, 1]].sort((p, q) => p[0] - q[0])[0];
      out.x += f[1] * (f[0] + r); out.y += f[2] * (f[0] + r); out.z += f[3] * (f[0] + r);
    }
  }
  return hit;
}

// ---------- Movement ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3();
const vel = new THREE.Vector3();
const _virt = new THREE.Vector3(), _hw = new THREE.Vector3(), _hd = new THREE.Vector3(), _push = new THREE.Vector3(), _nrm = new THREE.Vector3(), _acc = new THREE.Vector3(), _v2 = new THREE.Vector3();

function turnRig(angle) { // turn around the player's head, not the rig origin
  camera.getWorldPosition(_a); _b.copy(_a);
  rig.rotation.y += angle; rig.updateMatrixWorld(true);
  camera.getWorldPosition(_a); rig.position.add(_b.sub(_a));
}
function headForward() { camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize(); _right.set(-_fwd.z, 0, _fwd.x); }

// Gorilla-Tag-style locomotion:
// a hand touching a surface "grabs" it, so moving the hand one way moves your body the other way.
// When no hand touches anything you keep your momentum and fall with gravity.
function locomotion(dt) {
  _acc.set(0, 0, 0); let touching = 0;
  for (const h of hands) {
    h.touching = false;
    if (!h.grip.visible) { h.hasLast = false; h.mesh.visible = false; continue; }
    // virtual hand = your hand's offset from your head, scaled up (rig-local space)
    _virt.copy(h.grip.position).sub(camera.position).multiplyScalar(ARM_SCALE).add(camera.position);
    h.mesh.visible = true; h.mesh.position.copy(_virt);
    if (!h.hasLast) { h.last.copy(_virt); h.hasLast = true; }
    _hd.copy(_virt).sub(h.last).applyQuaternion(rig.quaternion); // how far the hand moved relative to your body, in world axes
    h.last.copy(_virt);
    _hw.copy(_virt).applyQuaternion(rig.quaternion).add(rig.position); // hand position in the world
    if (collide(_hw, HAND_RADIUS, _push)) {
      h.touching = true; touching++;
      _nrm.copy(_push).normalize();
      // sliding along the surface drags your body the opposite way; pressing into it pushes you out of it
      _v2.copy(_hd).addScaledVector(_nrm, -_hd.dot(_nrm)).negate().add(_push);
      _acc.add(_v2);
    }
    h.mesh.material.color.setHex(h.touching ? 0x44ffaa : h.baseColor);
    if (h.touching && !h.wasTouching) pulse(h, 0.25, 30);
    h.wasTouching = h.touching;
  }
  if (touching) {
    _acc.divideScalar(touching);
    rig.position.add(_acc);
    _v2.copy(_acc).divideScalar(Math.max(dt, 0.001));
    vel.lerp(_v2, 1 - Math.exp(-dt * 40)); // smoothed, so letting go flings you the way you were pushing
  } else {
    vel.y -= GRAVITY * dt;
    if (rig.position.y <= GROUND_Y + 0.001) { const f = Math.exp(-GROUND_FRICTION * dt); vel.x *= f; vel.z *= f; }
    rig.position.addScaledVector(vel, dt);
  }
  if (vel.length() > MAX_SPEED) vel.setLength(MAX_SPEED);
  if (rig.position.y < GROUND_Y) { rig.position.y = GROUND_Y; if (vel.y < 0) vel.y = 0; }
  // keep your head out of walls and props
  _hw.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position);
  if (collide(_hw, 0.15, _push)) {
    rig.position.add(_push); _nrm.copy(_push).normalize();
    const vn = vel.dot(_nrm); if (vn < 0) vel.addScaledVector(_nrm, -vn);
  }
}

// ---------- Desktop preview (Chromebook, no headset) ----------
const keys = {}; let yaw = 0, pitch = 0, dragging = false;
addEventListener('keydown', (e) => { keys[e.code] = true; }); addEventListener('keyup', (e) => { keys[e.code] = false; });
renderer.domElement.addEventListener('pointerdown', () => { dragging = true; });
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => { if (dragging && !renderer.xr.isPresenting) { yaw -= e.movementX * 0.004; pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.004, -1.2, 1.2); } });
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
renderer.domElement.addEventListener('click', (e) => {
  if (renderer.xr.isPresenting) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const vHit = ray.intersectObjects(voteButtons)[0], sHit = ray.intersectObject(screen.mesh)[0];
  if (sHit && (!vHit || sHit.distance < vHit.distance)) { const id = computerButtonAt(sHit.uv); if (id) pressComputer(id); }
  else if (vHit) castVote(vHit.object.userData.slot);
});

// ---------- Other players ----------
const UP = new THREE.Vector3(0, 1, 0);
const _rt = new THREE.Vector3(), _hp = new THREE.Vector3(), _hv = new THREE.Vector3(), _hq = new THREE.Quaternion(), _he = new THREE.Euler();
function makeTag(name) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.fillText(name || '?', 256, 90);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); sp.scale.set(0.5, 0.125, 1); return sp;
}
function addRemote(p) {
  if (remotes.has(p.id)) return;
  const mat = std(new THREE.Color().setHSL((parseInt(p.id, 10) * 0.137) % 1, 0.6, 0.55), { roughness: 0.9 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), mat);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.08), std(0x222222)); nose.position.set(0, -0.02, -0.15); head.add(nose);
  const tag = makeTag(p.name); tag.position.y = 0.32; head.add(tag);
  const hl = new THREE.Mesh(new THREE.SphereGeometry(HAND_RADIUS, 12, 10), mat), hr = hl.clone();
  head.visible = hl.visible = hr.visible = false; // hidden until their first position arrives
  scene.add(head, hl, hr);
  remotes.set(p.id, { name: p.name, head, hl, hr, tgt: null });
}
function removeRemote(id) {
  const r = remotes.get(id); if (!r) return;
  scene.remove(r.head, r.hl, r.hr); r.head.children.forEach((c) => c.material?.map?.dispose?.());
  remotes.delete(id);
}
function clearRemotes() { [...remotes.keys()].forEach(removeRemote); }
function setRemoteTarget(r, s) {
  if (!r.tgt) {
    r.head.position.set(s[0], s[1], s[2]); r.head.rotation.y = s[3]; r.hl.position.set(s[4], s[5], s[6]); r.hr.position.set(s[7], s[8], s[9]);
    r.head.visible = r.hl.visible = r.hr.visible = true;
  }
  r.tgt = s;
}
function updateRemotes(dt) {
  const k = 1 - Math.exp(-dt * 15);
  for (const r of remotes.values()) {
    const t = r.tgt; if (!t) continue;
    r.head.position.lerp(_rt.set(t[0], t[1], t[2]), k);
    r.head.rotation.y += (((t[3] - r.head.rotation.y + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * k;
    r.hl.position.lerp(_rt.set(t[4], t[5], t[6]), k); r.hr.position.lerp(_rt.set(t[7], t[8], t[9]), k);
  }
}
function sendMyState() { // head position, which way you face, and both hands
  camera.getWorldPosition(_hp); camera.getWorldQuaternion(_hq); _he.setFromQuaternion(_hq, 'YXZ');
  const out = [_hp.x, _hp.y, _hp.z, _he.y];
  hands.forEach((h, i) => {
    if (h.mesh.visible) h.mesh.getWorldPosition(_hv);
    else _hv.set(i ? 0.25 : -0.25, -0.35, -0.25).applyAxisAngle(UP, _he.y).add(_hp); // computer preview: hands rest by your sides
    out.push(_hv.x, _hv.y, _hv.z);
  });
  net.sendState(out.map((v) => Math.round(v * 100) / 100));
}
function onNetEvent(ev) {
  if (ev.t === 'peer_join') addRemote(ev);
  else if (ev.t === 'peer_leave') removeRemote(ev.id);
  else if (ev.t === 'state') { const r = remotes.get(ev.id); if (r) setRemoteTarget(r, ev.s); return; }
  else if ((ev.t === 'closed' || ev.t === 'kicked') && currentRoom) {
    currentRoom = null; clearRemotes(); compMsg = ev.t === 'kicked' ? 'signed in somewhere else' : 'lost connection';
  }
  if (compPage === 'room' || compPage === 'menu') screen.redraw();
}
// On startup, connect (this also wakes a sleeping free server) and sync the locked name with the server.
(async function initOnline() {
  if (!net.configured) return;
  try { await net.connect(); } catch (e) { return; }
  if (net.name) { if (playerName !== net.name) saveName(net.name); }
  else if (playerName) { const r = await net.claimName(playerName); if (!r.ok) { saveName(null); compMsg = 'your saved name was taken, pick another'; } }
  screen.redraw();
})();

// Entering VR drops your body by BODY_DROP; leaving VR restores the normal desktop height.
renderer.xr.addEventListener('sessionstart', () => { rig.position.y = GROUND_Y; vel.set(0, 0, 0); });
renderer.xr.addEventListener('sessionend', () => { rig.position.y = 0; });

// ---------- Main loop ----------
const clock = new THREE.Clock(), _pos = new THREE.Vector3(), _dir = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Vector3();
renderer.setAnimationLoop((time) => {
  const dt = Math.min(clock.getDelta(), 0.1), t = time / 1000;

  // round timer + status bar (once per second)
  const now = performance.now();
  if (now >= roundEndsAt) startNewRound(now);
  const sec = Math.ceil((roundEndsAt - now) / 1000);
  if (sec !== lastSecond) { lastSecond = sec; statusBar.redraw(); }
  const blink = Math.floor(t * 2) % 2 === 0;
  if (blink !== cursorOn) { cursorOn = blink; screen.redraw(); }

  // ambient animation
  holo.rotation.y = t * 0.8; holo.rotation.x = t * 0.3; holoRing.rotation.x = t * 0.9; holoRing.rotation.y = t * 0.5;
  ring.material.color.setHSL(0.42, 1, 0.55 + Math.sin(t * 2) * 0.1);
  gorilla.position.y = 1.35 + Math.sin(t * 0.8) * 0.12; gorilla.rotation.y = Math.sin(t * 0.3) * 0.5;
  for (let i = 0; i < BUB; i++) { bubPos[i * 3 + 1] += dt * 0.25; if (bubPos[i * 3 + 1] > 2.5) bubPos[i * 3 + 1] = 0.3; }
  bubGeo.attributes.position.needsUpdate = true;
  for (let i = 0; i < DUST; i++) { dustPos[i * 3 + 1] += dt * 0.03; if (dustPos[i * 3 + 1] > 3.9) dustPos[i * 3 + 1] = 0.1; }
  dustGeo.attributes.position.needsUpdate = true;

  if (renderer.xr.isPresenting) {
    let anyHover = -1, anyScreen = '', dotShown = false;
    for (const h of hands) {
      const gp = h.src?.gamepad;
      // Thumbsticks: left = walk (optional), right = snap turn
      if (gp && gp.axes.length >= 4) {
        const ax = gp.axes[2], ay = gp.axes[3];
        if (STICK_WALK && h.src.handedness === 'left' && Math.hypot(ax, ay) > 0.15) {
          headForward();
          rig.position.addScaledVector(_fwd, -ay * 2.5 * dt).addScaledVector(_right, ax * 2.5 * dt);
        }
        if (h.src.handedness === 'right') {
          const mode = TURN_MODES[turnIdx];
          if (mode === 'SNAP') {
            if (Math.abs(ax) > 0.7 && h.snapReady) { turnRig(ax > 0 ? -Math.PI / 6 : Math.PI / 6); h.snapReady = false; }
            if (Math.abs(ax) < 0.3) h.snapReady = true;
          } else if (mode === 'SMOOTH' && Math.abs(ax) > 0.15) turnRig(-ax * 2.0 * dt);
        }
      }
      // Laser + trigger voting
      h.ctrl.getWorldPosition(_pos); h.ctrl.getWorldQuaternion(_q);
      _dir.set(0, 0, -1).applyQuaternion(_q); ray.set(_pos, _dir);
      const vHit = ray.intersectObjects(voteButtons)[0], sHit = ray.intersectObject(screen.mesh)[0];
      const useScreen = !!sHit && (!vHit || sHit.distance < vHit.distance);
      const hit = useScreen ? sHit : vHit;
      h.laser.scale.z = hit ? hit.distance : 1.5;
      if (hit) { dotShown = true; dot.position.copy(hit.point); }
      const screenId = useScreen ? computerButtonAt(sHit.uv) : '';
      if (screenId) anyScreen = screenId; else if (!useScreen && vHit) anyHover = vHit.object.userData.slot;
      const trig = !!gp?.buttons[0]?.pressed;
      if (trig && !h.trigWas) {
        if (screenId) { pressComputer(screenId); pulse(h); }
        else if (!useScreen && vHit && castVote(vHit.object.userData.slot)) pulse(h);
      }
      h.trigWas = trig;
    }
    dot.visible = dotShown;
    setHover(anyHover); setCompHover(anyScreen);
    locomotion(dt);
  } else {
    // desktop preview: WASD + drag to look
    rig.position.y = 0;
    rig.rotation.y = yaw; camera.rotation.x = pitch;
    headForward();
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    rig.position.addScaledVector(_fwd, f * 2.5 * dt).addScaledVector(_right, s * 2.5 * dt);
  }
  if (!renderer.xr.isPresenting) { rig.position.x = THREE.MathUtils.clamp(rig.position.x, -5.3, 5.3); rig.position.z = THREE.MathUtils.clamp(rig.position.z, -5.3, 5.3); }
  updateRemotes(dt);
  if (currentRoom && now - lastSend > 66) { lastSend = now; sendMyState(); }
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
