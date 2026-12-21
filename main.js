import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SERVER_URL } from './config.js';
import { Net } from './net.js';
import { Voice } from './voice.js';
import { Sound } from './sound.js';
import { startPortrait } from './loading.js';
import { loadPlayerModel, createGlbGorilla, poseGlbGorilla, setGlbColor } from './playermodel.js';
import { buildForest } from './forest.js';
import { buildCaves } from './caves.js';
import { buildCanyon } from './canyon.js';
import { buildBackrooms } from './backrooms.js';
import { pushOutOfPoly } from './physics.js';
import { CATALOG } from './catalog.js';
import * as economy from './economy.js';
import { getCosmetic } from './cosmetics.js';
import { buildShopArea } from './shop.js';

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
// Players with these names get a rainbow name (name tags, the computer screen).
const RAINBOW_NAMES = ['SILVERBERRY', 'TEST', 'NEONVR'];
const isRainbow = (n) => RAINBOW_NAMES.includes(String(n).toUpperCase());
const uiPanels = []; // every panel you can point at and press: { mesh, buttonAt(uv), press(id), setHover(id) }
// Draws text centered at cx. Set the font, size and textAlign = 'center' first. Rainbow names shift color over time.
function fillName(g, text, cx, y) {
  if (!isRainbow(text)) { g.fillText(text, cx, y); return; }
  const t = performance.now() / 1000, prev = g.textAlign; g.textAlign = 'left';
  let x = cx - g.measureText(text).width / 2;
  [...text].forEach((ch, i) => { g.fillStyle = `hsl(${(i * 40 + t * 120) % 360}, 90%, 60%)`; g.fillText(ch, x, y); x += g.measureText(ch).width; });
  g.textAlign = prev;
}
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
// back wall with a doorway (3.5 wide, 3 tall) leading to the corridor, hub and shop area
function wallPiece(x0, x1, y0, y1) {
  const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.2), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + 6) / 12 + uv.getX(i) * (x1 - x0) / 12, y0 / 4 + uv.getY(i) * (y1 - y0) / 4);
  const m = new THREE.Mesh(geo, wallMat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -ROOM.d / 2); scene.add(m);
}
wallPiece(-6, -1.75, 0, 4); wallPiece(1.75, 6, 0, 4); wallPiece(-1.75, 1.75, 3, 4);
const doorTrim = new THREE.MeshBasicMaterial({ color: 0x44ffaa });
box(0.08, 3, 0.26, doorTrim, -1.79, 1.5, -5.87); box(0.08, 3, 0.26, doorTrim, 1.79, 1.5, -5.87); box(3.66, 0.08, 0.26, doorTrim, 0, 3.04, -5.87);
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
const voice = new Voice((to, data) => net.send({ t: 'rtc', to, data })); // voice chat (see voice.js)
const micBtn = document.getElementById('micbtn'); // the button on the page, for allowing the microphone before you put the headset on
function updateMicButton() {
  if (!micBtn) return;
  micBtn.textContent = voice.blocked ? 'Microphone blocked: allow it in the browser' : voice.mode === 'OFF' ? 'Microphone is off. Click to turn it on' : `Microphone: ${voice.mode === 'OPEN' ? 'open mic' : 'push to talk'}. Click to change`;
}
if (micBtn) { if (!voice.supported) micBtn.style.display = 'none'; micBtn.onclick = () => { unlockAudio(); voice.cycleMode().then(updateMicButton); }; }
voice.autoStart().then(updateMicButton); updateMicButton();
// Sound effects (files in sounds/). Footsteps play when a hand touches grass or stone; the rest are for tagging and round ends.
const sound = new Sound({
  grass: './sounds/grass-step.mp3', stone: './sounds/stone-step.mp3',
  tagged: './sounds/tagged.wav', tagBonus: './sounds/tag-bonus.wav', roundEnd: './sounds/round-end.wav',
});
function unlockAudio() { voice.unlock(); sound.unlock(); } // browsers only allow sound after a click
addEventListener('pointerdown', unlockAudio);
let currentRoom = null;       // { code, public } while you are in a room
let privDraft = '';           // digits typed for a private room
let netBusy = false;          // true while waiting for the server
let lastSend = 0;
const remotes = new Map();    // other players: id -> avatar
let roomInfo = null;          // what the server says about your room: phase, map choices, countdown
let game = null;              // the game you are playing right now (null = you are in the lobby)
const maps = {};              // maps are built the first time they are needed
let activeMap = null;         // the map you are playing on right now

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
    { id: 'room', label: 'ROOM', sub: currentRoom ? 'room ' + currentRoom.code : 'not in a room', x: 40, y: 150, w: 300, h: 190 },
    { id: 'account', label: 'ACCOUNT', sub: playerName || 'set your name', x: 362, y: 150, w: 300, h: 190 },
    { id: 'color', label: 'COLOR', sub: HAND_COLORS[colorIdx][0] + ' ' + myColorHex(), x: 684, y: 150, w: 300, h: 190 },
    { id: 'turn', label: 'TURN', sub: TURN_MODES[turnIdx], x: 40, y: 370, w: 300, h: 190 },
    { id: 'mic', label: 'MIC', sub: voice.blocked ? 'BLOCKED' : voice.muted ? 'MUTED' : { OFF: 'OFF', OPEN: 'OPEN MIC', PUSH: 'PUSH TO TALK' }[voice.mode], x: 362, y: 370, w: 300, h: 190 }];
}
const screen = makePanel(1.1, 0.65, 1024, (g, w, h) => {
  g.fillStyle = '#04120c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#44ffaa'; g.font = 'bold 56px monospace'; g.textAlign = 'left';
  g.fillText('GORLAS TERMINAL' + (cursorOn ? '_' : ''), 40, 95);
  g.fillRect(40, 112, w - 80, 4);
  if (compMsg) { g.fillStyle = '#ff8a80'; g.font = 'bold 28px sans-serif'; g.textAlign = 'right'; g.fillText(compMsg, w - 40, 92); }
  g.textAlign = 'center';
  const title = (t, y = 190) => { g.fillStyle = '#a8d8c0'; g.font = '40px sans-serif'; g.fillText(t, w / 2, y); };
  const big = (t, y) => { g.fillStyle = '#fff'; g.font = 'bold 100px sans-serif'; fillName(g, t, w / 2, y); };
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
      g.font = 'bold 54px sans-serif'; g.fillText(b.label, b.x + b.w / 2, b.y + 88);
      g.font = 'bold 32px sans-serif'; g.fillStyle = '#9fe8c0'; fillName(g, b.sub, b.x + b.w / 2, b.y + 145);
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
uiPanels.push({ mesh: screen.mesh, buttonAt: computerButtonAt, press: pressComputer, setHover: setCompHover });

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
  sendMyColor();
  voice.closeAll(); voice.selfId = net.id; r.players.forEach((p) => voice.connectTo(p.id)); // start voice chat with everyone already here
  roomInfo = { phase: r.phase, at: performance.now(), total: 30, secs: null, players: 1, min: 2 };
  if (r.lobby) applyLobbyInfo(r.lobby);
  if (r.phase !== 'lobby') roomInfo.phase = r.phase;   // a game is already running: you join the next round
  setTimeout(() => Object.keys(MAP_BUILDERS).forEach(ensureMap), 0); // get the maps ready while you wait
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
  else if (id === 'leave') { net.leave(); leaveRoomLocal(''); }
  else if (id === 'back') compPage = compPage === 'private' ? 'room' : 'menu';
  else if (id === 'color') { colorIdx = (colorIdx + 1) % HAND_COLORS.length; for (const h of hands) h.baseColor = HAND_COLORS[colorIdx][1]; shopArea.refresh(); sendMyColor(); }
  else if (id === 'turn') turnIdx = (turnIdx + 1) % TURN_MODES.length;
  else if (id === 'mic') { // off -> open mic -> push to talk -> off
    unlockAudio();
    voice.cycleMode().then((ok) => { compMsg = ok || voice.mode === 'OFF' ? '' : 'microphone blocked: allow it in the browser'; screen.redraw(); updateMicButton(); });
  }
  compHover = ''; screen.redraw();
}
const chair = new THREE.Group(); chair.position.set(0, 0, 0.9); computer.add(chair);
box(0.5, 0.08, 0.5, std(0x37474f), 0, 0.5, 0, chair);
box(0.5, 0.5, 0.07, std(0x37474f), 0, 0.8, 0.25, chair);
box(0.06, 0.5, 0.06, std(0x90a4ae), 0, 0.25, 0, chair);
const compLabel = makePanel(1.2, 0.2, 512, (g, w, h) => { g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.fillStyle = '#44ffaa'; g.textAlign = 'center'; g.font = 'bold 64px sans-serif'; g.fillText('COMPUTER', w / 2, h / 2 + 22); });
compLabel.mesh.position.set(0, 2.1, -0.1); computer.add(compLabel.mesh);

// ---------- Mirror (left wall, just left of the computer as you face it) ----------
const mirrorGroup = new THREE.Group(); mirrorGroup.position.set(-ROOM.w / 2 + 0.1, 1.5, 3.3); mirrorGroup.rotation.y = Math.PI / 2; scene.add(mirrorGroup);
box(1.8, 2.4, 0.06, std(0x37474f, { metalness: 0.6, roughness: 0.4 }), 0, 0, 0.04, mirrorGroup);   // frame
try {
  const mirror = new Reflector(new THREE.PlaneGeometry(1.6, 2.2), { textureWidth: 384, textureHeight: 528, color: 0xcfd8dc, clipBias: 0.003 });
  mirror.position.z = 0.1; mirror.camera.layers.enable(3); // the mirror also shows layer 3: your own body (see updateSelfAvatar)
  mirrorGroup.add(mirror);
} catch (e) { /* if the mirror cannot be made here, the frame just stays as a dark panel */ }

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
motd.mesh.position.set(3.9, 2.05, -ROOM.d / 2 + 0.16); scene.add(motd.mesh);
box(3.4, 2.0, 0.05, std(0x5d4037), 3.9, 2.05, -ROOM.d / 2 + 0.09);
// Edit motd.txt in the repo to change this without touching the code.
// First line = date/label, the rest = the message.
fetch('./motd.txt?v=' + Date.now()).then((r) => (r.ok ? r.text() : Promise.reject()))
  .then((t) => { const [first, ...rest] = t.trim().split('\n'); motdDate = first; motdText = rest.join('\n').trim() || motdText; motd.redraw(); })
  .catch(() => {});

// ---------- Release info board (back wall, left of the message of the day) ----------
// Edit info.txt in the repo to change these dates without touching the code.
const info = { release: 'February 1st, 2027', update: 'November 30th, 2026' };
const infoBoard = makePanel(1.9, 1.1, 768, (g, w, h) => {
  g.fillStyle = '#10202a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#44ffaa'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
  g.textAlign = 'center';
  g.fillStyle = '#44ffaa'; g.font = 'bold 56px sans-serif'; g.fillText('GORLAS', w / 2, 90);
  g.fillStyle = '#a8d8c0'; g.font = '34px sans-serif'; g.fillText('RELEASE DATE', w / 2, 170);
  g.fillStyle = '#ffffff'; g.font = 'bold 52px sans-serif'; g.fillText(info.release, w / 2, 235);
  g.fillStyle = '#a8d8c0'; g.font = '34px sans-serif'; g.fillText('LATEST UPDATE', w / 2, 325);
  g.fillStyle = '#ffe082'; g.font = 'bold 52px sans-serif'; g.fillText(info.update, w / 2, 390);
});
infoBoard.mesh.position.set(-3.9, 2.1, -ROOM.d / 2 + 0.13); scene.add(infoBoard.mesh);
box(2.0, 1.2, 0.05, std(0x263238), -3.9, 2.1, -ROOM.d / 2 + 0.09);
fetch('./info.txt?v=' + Date.now()).then((r) => (r.ok ? r.text() : Promise.reject()))
  .then((t) => {
    for (const line of t.split('\n')) { const m = line.match(/^\s*(release|update)\s*:\s*(.+)$/i); if (m) info[m[1].toLowerCase()] = m[2].trim(); }
    infoBoard.redraw();
  }).catch(() => {});

// ---------- Station 3: Map voting (right wall) ----------
const ALL_MAPS = ['Forest', 'Caves', 'Monk.co', 'Canyon', 'Beach', 'Backrooms'];
const MAP_COLORS = { Forest: ['#2e7d32', '#0f3a14'], Caves: ['#6d4c41', '#2a1c17'], 'Monk.co': ['#f9a825', '#5a3b00'], Canyon: ['#d84315', '#4a1608'], Beach: ['#29b6f6', '#0b3a52'], Backrooms: ['#c9b458', '#4d4118'] };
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
  const best = Object.entries(votes).sort((x, y) => y[1] - x[1])[0], now = performance.now();
  let line1 = best && best[1] > 0 ? `Leading: ${best[0]} (${best[1]})` : 'Leading: nobody yet', line2, frac = 0;
  if (!currentRoom) {
    const left = Math.max(0, (roundEndsAt - now) / 1000); frac = Math.min(1, left / ROUND_SECONDS);
    line2 = `vote to practice a map alone, or join a room (new maps in ${Math.ceil(left)}s)`;
  } else if (!roomInfo || roomInfo.phase === 'lobby') {
    if (roomInfo && roomInfo.secs != null) { const left = Math.max(0, roomInfo.secs - (now - roomInfo.at) / 1000); frac = Math.min(1, left / (roomInfo.total || 30)); line2 = `game starts in ${Math.ceil(left)}s`; }
    else line2 = `waiting for players (${roomInfo ? roomInfo.players : 1}/${roomInfo ? roomInfo.min : 2})`;
  } else if (roomInfo.phase === 'playing') { line1 = 'Game in progress'; line2 = 'you join the next round'; }
  else { line1 = 'Game over'; line2 = 'back to the lobby soon...'; }
  g.fillStyle = '#ffe082'; g.textAlign = 'center'; g.font = 'bold 54px sans-serif'; g.fillText(line1, w / 2, 62);
  g.fillStyle = '#263238'; g.fillRect(40, 85, w - 80, 22);
  g.fillStyle = '#44ffaa'; g.fillRect(40, 85, (w - 80) * frac, 22);
  g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.fillText(line2, w / 2, 148);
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
  if (currentRoom) { // in a room the server counts the votes
    if (!roomInfo || roomInfo.phase !== 'lobby') return false;
    myVote = slot; net.send({ t: 'vote', slot });
    slotPanels.forEach((p) => p.redraw()); return true;
  }
  if (myVote >= 0) votes[offered[myVote]]--;
  votes[offered[slot]]++; myVote = slot;
  slotPanels.forEach((p) => p.redraw()); lastSecond = -1;
  startLocalGame(offered[slot]); // you are the only voter, so your pick wins and you go there to practice
  return true;
}
function setHover(slot) { if (slot !== hoverSlot) { hoverSlot = slot; slotPanels.forEach((p) => p.redraw()); } }
startNewRound(performance.now());

// The server decides the map choices, the votes and the countdown for a room.
function applyLobbyInfo(info) {
  const changed = info.offered.join() !== offered.join();
  offered = info.offered.slice(); votes = Object.fromEntries(offered.map((m, i) => [m, info.counts[i]]));
  if (changed || info.reset) myVote = -1;
  roomInfo = { ...(roomInfo || {}), phase: 'lobby', secs: info.secs, total: info.total, players: info.players, min: info.min, at: performance.now() };
  slotPanels.forEach((p) => p.redraw()); lastSecond = -1;
}
function leaveRoomLocal(msg) {
  currentRoom = null; roomInfo = null; clearRemotes(); voice.closeAll();
  if (game) returnToLobby();
  startNewRound(performance.now()); compMsg = msg;
}
// Each map is built far from the lobby (and from the other maps) so they never overlap.
const MAP_BUILDERS = { Forest: () => buildForest(300, 0), Caves: () => buildCaves(600, 0), Canyon: () => buildCanyon(900, 0), Backrooms: () => buildBackrooms(1200, 0) };
function myColorHex() { return '#' + HAND_COLORS[colorIdx][1].toString(16).padStart(6, '0').toUpperCase(); } // your color code
function sendMyColor() { if (currentRoom) net.send({ t: 'color', hex: myColorHex() }); }
function ensureMap(name) {
  if (!maps[name]) { maps[name] = MAP_BUILDERS[name](); maps[name].group.visible = false; scene.add(maps[name].group); }
  return maps[name];
}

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
  ctrl.addEventListener('selectstart', unlockAudio);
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
const MAX_SPEED = 8;       // m/s cap so you can't fling yourself through the map
const GROUND_FRICTION = 8; // slows you down when you slide along the floor with no hands touching
const WATER_GRIP = 0.6;    // how much of each hand stroke turns into swimming (per hand)
const WATER_DRAG = 3.0;    // water slows you down quickly
const WATER_SINK = 0.8;    // you sink slowly when you stop swimming

// ---------- Collision worlds (the lobby, and each map) ----------
const COLLIDERS = [];
const addCollider = (x0, y0, z0, x1, y1, z1) => COLLIDERS.push(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)));
addCollider(-5.15, 0, -5.85, -2.45, 0.96, -4.95);   // left bench
addCollider(2.45, 0, -5.85, 5.15, 0.96, -4.95);     // right bench
addCollider(-5.78, 0, -1.0, -4.92, 0.84, 1.0);      // computer desk
addCollider(-5.75, 0, -4.35, -4.25, 2.8, -2.85);    // tank A
addCollider(4.25, 0, -4.35, 5.75, 2.8, -2.85);      // tank B
// The lobby's walls are solid boxes (thick, so fast hands cannot slip through). The back wall has a doorway.
const DOOR_W = 3.5;
addCollider(-6.6, 0, -6.6, -5.9, ROOM.h, 6.6);                 // left wall
addCollider(5.9, 0, -6.6, 6.6, ROOM.h, 6.6);                   // right wall
addCollider(-6.6, 0, 5.9, 6.6, ROOM.h, 6.6);                   // front wall
addCollider(-6.6, 0, -6.6, -DOOR_W / 2, ROOM.h, -5.9);         // back wall, left of the doorway
addCollider(DOOR_W / 2, 0, -6.6, 6.6, ROOM.h, -5.9);           // back wall, right of the doorway
addCollider(-DOOR_W / 2, 3, -6.6, DOOR_W / 2, ROOM.h, -5.9);   // above the doorway
// A world says where the floor is, what is solid, and where the water is. The maps (forest.js, caves.js) have the same shape.
// obbs are boxes that can be turned (the shop wings); shop.js fills them in.
const lobbyWorld = { name: 'Lobby', bounds: { minX: -80, maxX: 80, minZ: -80, maxZ: 80, ceiling: ROOM.h }, groundY: () => 0, colliders: COLLIDERS, obbs: [], revolved: [], water: null, fog: null, sky: 0x0a0e13, sounds: {} };
let world = lobbyWorld;
const groundRigY = () => world.groundY(rig.position.x, rig.position.z) - BODY_DROP; // where your body rests

const _cp = new THREE.Vector3(), _cr = {}, _lc = new THREE.Vector3(), _bp = new THREE.Vector3();
// What kind of surface the last collide() touched: 'ground', 'wall', 'box' (blocks and stands), 'revolved' (trunks, cones, pillars) or 'none'.
// Maps say which sound each kind makes (world.sounds), so a hand can play the right footstep.
let hitKind = 'none';
function kind(k) { if (hitKind === 'none' || (hitKind === 'ground' && k !== 'ground')) hitKind = k; }
// Pushes a sphere (center cx,cy,cz) out of one box, adding the push to `out`. Returns true if they touched.
function pushOutOfBox(b, cx, cy, cz, r, out) {
  _lc.set(cx, cy, cz); b.clampPoint(_lc, _cp);
  const dx = cx - _cp.x, dy = cy - _cp.y, dz = cz - _cp.z, d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; out.x += dx * k; out.y += dy * k; out.z += dz * k; }
  else { // sphere center is inside the box: leave through the nearest face
    const f = [[cx - b.min.x, -1, 0, 0], [b.max.x - cx, 1, 0, 0], [cy - b.min.y, 0, -1, 0], [b.max.y - cy, 0, 1, 0], [cz - b.min.z, 0, 0, -1], [b.max.z - cz, 0, 0, 1]].sort((p, q) => p[0] - q[0])[0];
    out.x += f[1] * (f[0] + r); out.y += f[2] * (f[0] + r); out.z += f[3] * (f[0] + r);
  }
  return true;
}
// Tests a sphere against the floor, walls and props. If it overlaps, `out` becomes the push that moves it clear; returns true.
function collide(c, r, out) {
  out.set(0, 0, 0); let hit = false; hitKind = 'none';
  const B = world.bounds, gy = world.groundY(c.x, c.z);
  if (c.y < gy + r) { out.y += gy + r - c.y; hit = true; kind('ground'); } else if (c.y > B.ceiling - r) { out.y += B.ceiling - r - c.y; hit = true; kind('wall'); }
  if (c.x < B.minX + r) { out.x += B.minX + r - c.x; hit = true; kind('wall'); } else if (c.x > B.maxX - r) { out.x += B.maxX - r - c.x; hit = true; kind('wall'); }
  if (c.z < B.minZ + r) { out.z += B.minZ + r - c.z; hit = true; kind('wall'); } else if (c.z > B.maxZ - r) { out.z += B.maxZ - r - c.z; hit = true; kind('wall'); }
  for (const b of world.colliders) if (pushOutOfBox(b, c.x, c.y, c.z, r, out)) { hit = true; kind('box'); }
  for (const o of world.obbs || []) { // turned boxes: move the sphere into the box's own space, test, and turn the push back
    const dx = c.x - o.x, dz = c.z - o.z; _bp.set(0, 0, 0);
    if (pushOutOfBox(o.box, dx * o.cos - dz * o.sin, c.y, dx * o.sin + dz * o.cos, r, _bp)) {
      out.x += _bp.x * o.cos + _bp.z * o.sin; out.z += -_bp.x * o.sin + _bp.z * o.cos; out.y += _bp.y; hit = true; kind('box');
    }
  }
  for (const rc of world.revolved) { // trunks and cones: shapes spun around an upright center line
    const dx = c.x - rc.x, dz = c.z - rc.z, d = Math.hypot(dx, dz);
    if (d > rc.rmax + r || c.y > rc.ymax + r || c.y < rc.ymin - r) continue;
    const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
    for (const poly of rc.polys) {
      const p = pushOutOfPoly(poly, d, c.y, r, _cr);
      if (p) { out.x += ux * p[0]; out.z += uz * p[0]; out.y += p[1]; hit = true; kind('revolved'); }
    }
  }
  return hit;
}

// ---------- Movement ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3();
const vel = new THREE.Vector3();
const _virt = new THREE.Vector3(), _hw = new THREE.Vector3(), _hd = new THREE.Vector3(), _push = new THREE.Vector3(), _nrm = new THREE.Vector3(), _acc = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _swim = new THREE.Vector3(), _head = new THREE.Vector3();

// Sky, fog and the underwater look, depending on the map you are in and whether your head is under water.
let underwater = false;
function applyAtmosphere() {
  if (underwater) { scene.fog = new THREE.Fog(0x174a63, 0.2, 9); scene.background.setHex(0x174a63); }
  else if (world.fog) { scene.fog = new THREE.Fog(world.fog.color, world.fog.near, world.fog.far); scene.background.setHex(world.sky); }
  else { scene.fog = null; scene.background.setHex(world.sky); }
}
function setUnderwater(on) { if (on !== underwater) { underwater = on; applyAtmosphere(); } }

function turnRig(angle) { // turn around the player's head, not the rig origin
  camera.getWorldPosition(_a); _b.copy(_a);
  rig.rotation.y += angle; rig.updateMatrixWorld(true);
  camera.getWorldPosition(_a); rig.position.add(_b.sub(_a));
}
function headForward() { camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize(); _right.set(-_fwd.z, 0, _fwd.x); }

// Gorilla-Tag-style locomotion:
// a hand touching a surface "grabs" it, so moving the hand one way moves your body the other way.
// Under water your hand strokes push you instead. In the air you keep your momentum and fall with gravity.
function locomotion(dt) {
  _acc.set(0, 0, 0); _swim.set(0, 0, 0); let touching = 0, stroking = 0;
  _head.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position);
  const swimming = !!world.water && world.water.contains(_head.x, _head.y, _head.z); // is your head under water?
  setUnderwater(swimming);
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
    let surface = 'none';
    if (collide(_hw, HAND_RADIUS, _push)) {
      surface = hitKind; h.touching = true; touching++;
      _nrm.copy(_push).normalize();
      // sliding along the surface drags your body the opposite way; pressing into it pushes you out of it
      _v2.copy(_hd).addScaledVector(_nrm, -_hd.dot(_nrm)).negate().add(_push);
      _acc.add(_v2);
    } else if (swimming && world.water.contains(_hw.x, _hw.y, _hw.z)) { // a hand pulling through water pushes you the other way
      _swim.addScaledVector(_hd, -WATER_GRIP); stroking++;
    }
    h.mesh.material.color.setHex(h.touching ? 0x44ffaa : h.baseColor);
    if (h.touching && !h.wasTouching) {
      pulse(h, 0.25, 30);
      const step = !swimming && world.sounds && world.sounds[surface]; // grass, stone, or nothing for this kind of surface
      if (step) sound.play(step, { volume: 0.6, rate: 0.92 + Math.random() * 0.16, key: step + (h === hands[0] ? 'L' : 'R'), minGap: 110 });
    }
    h.wasTouching = h.touching;
  }
  const floorY = groundRigY();
  if (touching) {
    _acc.divideScalar(touching);
    rig.position.add(_acc);
    _v2.copy(_acc).divideScalar(Math.max(dt, 0.001));
    vel.lerp(_v2, 1 - Math.exp(-dt * 40)); // smoothed, so letting go flings you the way you were pushing
  } else if (swimming) {
    if (stroking) {
      rig.position.add(_swim);
      _v2.copy(_swim).divideScalar(Math.max(dt, 0.001));
      vel.lerp(_v2, 1 - Math.exp(-dt * 10));
    } else { vel.y -= WATER_SINK * dt; rig.position.addScaledVector(vel, dt); }
    vel.multiplyScalar(Math.exp(-WATER_DRAG * dt));
  } else {
    vel.y -= GRAVITY * dt;
    if (rig.position.y <= floorY + 0.001) { const f = Math.exp(-GROUND_FRICTION * dt); vel.x *= f; vel.z *= f; }
    rig.position.addScaledVector(vel, dt);
  }
  if (vel.length() > MAX_SPEED) vel.setLength(MAX_SPEED);
  if (rig.position.y < floorY) { rig.position.y = floorY; if (vel.y < 0) vel.y = 0; }
  // keep your head out of walls and props
  _hw.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position);
  if (collide(_hw, 0.15, _push)) {
    rig.position.add(_push); _nrm.copy(_push).normalize();
    const vn = vel.dot(_nrm); if (vn < 0) vel.addScaledVector(_nrm, -vn);
  }
}

// ---------- Desktop preview (Chromebook, no headset) ----------
const keys = {}; let yaw = 0, pitch = 0, dragging = false;
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyM' && !e.repeat) voice.toggleMute(); unlockAudio(); }); addEventListener('keyup', (e) => { keys[e.code] = false; });
renderer.domElement.addEventListener('pointerdown', () => { dragging = true; });
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => { if (dragging && !renderer.xr.isPresenting) { yaw -= e.movementX * 0.004; pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.004, -1.2, 1.2); } });
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
renderer.domElement.addEventListener('click', (e) => {
  if (renderer.xr.isPresenting) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  ray.far = 8; // you can only press things that are close
  const vHit = ray.intersectObjects(voteButtons)[0], uHit = ray.intersectObjects(uiMeshes)[0];
  if (uHit && (!vHit || uHit.distance < vHit.distance)) {
    const p = uiPanels.find((q) => q.mesh === uHit.object), id = p ? p.buttonAt(uHit.uv) : '';
    if (id) p.press(id);
  } else if (vHit) castVote(vHit.object.userData.slot);
});

// ---------- Player model ----------
// The player is the rigged gorilla in models/player.glb (see playermodel.js). If that file cannot be loaded,
// the game falls back to the simple gorilla below, built from basic shapes, so it never breaks.
if (window.gorlasLoading) window.gorlasLoading.set(0.3);
const playerTemplate = await loadPlayerModel('./models/player.glb').catch(() => null);

// Built from a few merged shapes (so many players stay cheap to draw). Used for other players and for your mirror image.
const _gShapes = {};
function gorillaShapes() { // the shapes are built once and shared by every player
  if (_gShapes.ready) return _gShapes;
  const sphere = new THREE.SphereGeometry(1, 12, 9), box = new THREE.BoxGeometry(1, 1, 1), leg = new THREE.CylinderGeometry(0.07, 0.06, 1, 8);
  const part = (geo, x, y, z, sx, sy, sz) => { const g = geo.clone(); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  _gShapes.headFur = mergeGeometries([part(sphere, 0, 0, 0.01, 0.15, 0.14, 0.16), part(sphere, 0, 0.12, 0.04, 0.10, 0.08, 0.12)]); // skull + crest
  _gShapes.headDark = mergeGeometries([part(box, 0, 0.045, -0.125, 0.26, 0.045, 0.07), // brow ridge
    part(sphere, -0.03, -0.035, -0.195, 0.015, 0.012, 0.012), part(sphere, 0.03, -0.035, -0.195, 0.015, 0.012, 0.012), // nostrils
    part(sphere, -0.055, 0.012, -0.148, 0.011, 0.011, 0.011), part(sphere, 0.055, 0.012, -0.148, 0.011, 0.011, 0.011)]); // pupils
  _gShapes.headSkin = mergeGeometries([part(sphere, 0, -0.045, -0.13, 0.095, 0.075, 0.075), part(sphere, -0.15, -0.01, 0.02, 0.03, 0.04, 0.02), part(sphere, 0.15, -0.01, 0.02, 0.03, 0.04, 0.02)]); // muzzle + ears
  _gShapes.headEyes = mergeGeometries([part(sphere, -0.055, 0.012, -0.13, 0.02, 0.02, 0.02), part(sphere, 0.055, 0.012, -0.13, 0.02, 0.02, 0.02)]);
  _gShapes.bodyFur = mergeGeometries([part(sphere, 0, -0.37, 0.03, 0.30, 0.30, 0.2), part(sphere, 0, -0.62, 0.02, 0.22, 0.2, 0.17), // chest + belly
    part(leg, -0.12, -0.84, 0, 1, 0.22, 1), part(leg, 0.12, -0.84, 0, 1, 0.22, 1)]);                                                // short legs
  _gShapes.bodyChest = part(sphere, 0, -0.35, -0.14, 0.19, 0.2, 0.09);                                                              // lighter chest patch
  _gShapes.bodyDark = mergeGeometries([part(sphere, -0.12, -0.97, -0.03, 0.07, 0.04, 0.09), part(sphere, 0.12, -0.97, -0.03, 0.07, 0.04, 0.09)]); // feet
  _gShapes.limb = new THREE.CylinderGeometry(0.075, 0.055, 1, 8); // arm: thick at the top (shoulder), thinner at the wrist
  _gShapes.ball = sphere; _gShapes.ready = true;
  return _gShapes;
}
const _gDark = std(0x1c1614, { roughness: 1 }), _gSkin = std(0x4b3a32, { roughness: 1 }), _gEye = new THREE.MeshBasicMaterial({ color: 0xfaf6ee });
function setGorillaColor(g, color) {
  if (g.glb) return setGlbColor(g, color);
  g.fur.color.copy(color); g.chest.color.copy(color).offsetHSL(0, -0.05, 0.1); }
function createGorilla(color) { return playerTemplate ? createGlbGorilla(playerTemplate, color) : createProceduralGorilla(color); }
function createProceduralGorilla(color) {
  const S = gorillaShapes();
  const fur = std(color.clone(), { roughness: 1 }), chest = std(color.clone(), { roughness: 1 });
  const all = new THREE.Group(), root = new THREE.Group(), head = new THREE.Group();
  head.add(new THREE.Mesh(S.headFur, fur), new THREE.Mesh(S.headDark, _gDark), new THREE.Mesh(S.headSkin, _gSkin), new THREE.Mesh(S.headEyes, _gEye));
  root.add(head, new THREE.Mesh(S.bodyFur, fur), new THREE.Mesh(S.bodyChest, chest), new THREE.Mesh(S.bodyDark, _gDark));
  all.add(root);
  const arms = [], fists = [], shoulders = [];
  for (let i = 0; i < 2; i++) {
    const arm = new THREE.Mesh(S.limb, fur), fist = new THREE.Mesh(S.ball, fur), shoulder = new THREE.Mesh(S.ball, fur);
    fist.scale.setScalar(0.085); shoulder.scale.setScalar(0.105);
    all.add(arm, fist, shoulder); arms.push(arm); fists.push(fist); shoulders.push(shoulder);
  }
  const g = { all, root, head, fur, chest, arms, fists, shoulders, cosmetics: [], layer: null };
  setGorillaColor(g, color);
  return g;
}
// Puts the cosmetics in `ids` (shop item ids) on a gorilla, replacing whatever it wore before.
function setGorillaOutfit(g, ids) {
  for (const m of g.cosmetics) if (m.parent) m.parent.remove(m);
  g.cosmetics = [];
  for (const id of ids || []) {
    const c = getCosmetic(id); if (!c) continue;
    const mesh = new THREE.Mesh(c.geometry, c.material);
    (c.attach === 'body' ? g.root : g.head).add(mesh);
    if (g.glb && c.attach === 'body') { mesh.scale.setScalar(0.6); mesh.position.y = 0.06; } // this model's body is smaller
    if (g.layer != null) mesh.layers.set(g.layer);
    g.cosmetics.push(mesh);
  }
}
const _gr = new THREE.Vector3(), _gs = new THREE.Vector3(), _gd = new THREE.Vector3();
// Puts the gorilla's head at `head`, turns it to face `yaw`, and stretches its arms out to the two hand positions.
function updateGorilla(g, head, yaw, pitch, roll, pa, pb) {
  if (g.glb) return poseGlbGorilla(g, head, yaw, pitch, roll, pa, pb);
  g.root.position.copy(head); g.root.rotation.y = yaw; g.head.rotation.set(pitch, 0, roll);
  _gr.set(Math.cos(yaw), 0, -Math.sin(yaw));                               // the gorilla's right-hand direction
  const da = _gd.copy(pa).sub(head).dot(_gr), db = _gd.copy(pb).sub(head).dot(_gr);
  const sides = da >= db ? [1, -1] : [-1, 1];                              // the hand further right uses the right shoulder
  [pa, pb].forEach((hand, i) => {
    _gs.set(head.x + _gr.x * 0.3 * sides[i], head.y - 0.22, head.z + _gr.z * 0.3 * sides[i]); // shoulder
    g.shoulders[i].position.copy(_gs);
    _gd.copy(_gs).sub(hand); const len = Math.max(_gd.length(), 0.01);       // from hand up to shoulder
    g.arms[i].position.copy(hand).addScaledVector(_gd, 0.5);
    g.arms[i].quaternion.setFromUnitVectors(UP, _gd.multiplyScalar(1 / len)); g.arms[i].scale.set(1, len, 1);
    g.fists[i].position.copy(hand);
  });
}

// ---------- Other players ----------
const UP = new THREE.Vector3(0, 1, 0);
const _rt = new THREE.Vector3(), _hp = new THREE.Vector3(), _hv = new THREE.Vector3(), _hq = new THREE.Quaternion(), _he = new THREE.Euler();
// A little microphone icon. color: its color; slash: draw a line through it.
function drawMic(g, cx, cy, s, color, slash) {
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = s * 0.12; g.lineCap = 'round';
  g.beginPath(); g.arc(cx, cy - s * 0.25, s * 0.26, Math.PI, 0); g.lineTo(cx + s * 0.26, cy + s * 0.1); g.arc(cx, cy + s * 0.1, s * 0.26, 0, Math.PI); g.closePath(); g.fill();
  g.beginPath(); g.arc(cx, cy + s * 0.1, s * 0.42, 0, Math.PI); g.stroke();
  g.beginPath(); g.moveTo(cx, cy + s * 0.52); g.lineTo(cx, cy + s * 0.7); g.moveTo(cx - s * 0.22, cy + s * 0.7); g.lineTo(cx + s * 0.22, cy + s * 0.7); g.stroke();
  if (slash) { g.strokeStyle = '#ff5252'; g.lineWidth = s * 0.1; g.beginPath(); g.moveTo(cx - s * 0.5, cy - s * 0.6); g.lineTo(cx + s * 0.5, cy + s * 0.75); g.stroke(); }
}
function makeMicIcon() { // shown over a player while they are talking
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); drawMic(g, 64, 60, 96, '#44ff88', false);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); sp.scale.set(0.13, 0.13, 1); return sp;
}
function makeTag(name, code) { // the floating name tag: the name, and the player's color code underneath
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  let codeText = code || '';
  const draw = () => {
    g.clearRect(0, 0, 512, 160); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; fillName(g, name || '?', 256, 82);
    if (codeText) { g.fillStyle = codeText; g.fillRect(150, 106, 28, 28); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(150, 106, 28, 28); g.fillStyle = '#cfd8dc'; g.font = 'bold 32px monospace'; g.textAlign = 'left'; g.fillText(codeText, 192, 132); }
    tex.needsUpdate = true;
  };
  draw();
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); sp.scale.set(0.5, 0.156, 1);
  sp.userData.setCode = (v) => { codeText = v; draw(); };
  if (isRainbow(name)) sp.userData.animate = draw; // rainbow tags are redrawn a few times a second
  return sp;
}
function addRemote(p) {
  if (remotes.has(p.id)) return;
  const base = /^#[0-9A-Fa-f]{6}$/.test(p.color || '') ? new THREE.Color(p.color) : new THREE.Color().setHSL((parseInt(p.id, 10) * 0.137) % 1, 0.6, 0.45); // the color they picked
  const model = createGorilla(base);
  setGorillaOutfit(model, p.outfit);
  const tag = makeTag(p.name, p.color); tag.position.set(0, 0.47, 0); model.root.add(tag);
  const mic = makeMicIcon(); mic.position.set(0, 0.68, 0); mic.visible = false; model.root.add(mic);
  model.all.visible = false; scene.add(model.all); // hidden until their first position arrives
  // head/hl/hr only hold their smoothed positions; the gorilla is drawn from them each frame
  remotes.set(p.id, { name: p.name, tag, mic, tagAt: 0, model, base, head: new THREE.Object3D(), hl: new THREE.Object3D(), hr: new THREE.Object3D(), tgt: null });
}
function removeRemote(id) {
  const r = remotes.get(id); if (!r) return;
  scene.remove(r.model.all); r.model.root.children.forEach((c) => c.material?.map?.dispose?.());
  remotes.delete(id);
}
function clearRemotes() { [...remotes.keys()].forEach(removeRemote); }
function setRemoteTarget(r, s) {
  if (!r.tgt) {
    r.head.position.set(s[0], s[1], s[2]); r.head.rotation.y = s[3]; r.hl.position.set(s[4], s[5], s[6]); r.hr.position.set(s[7], s[8], s[9]);
    r.model.all.visible = true;
  }
  r.tgt = s;
}
function updateRemotes(dt) {
  const k = 1 - Math.exp(-dt * 15);
  for (const [id, r] of remotes) {
    if (r.tag.userData.animate && performance.now() - r.tagAt > 120) { r.tagAt = performance.now(); r.tag.userData.animate(); }
    const t = r.tgt; if (!t) continue;
    r.head.position.lerp(_rt.set(t[0], t[1], t[2]), k);
    r.head.rotation.y += (((t[3] - r.head.rotation.y + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * k;
    r.hl.position.lerp(_rt.set(t[4], t[5], t[6]), k); r.hr.position.lerp(_rt.set(t[7], t[8], t[9]), k);
    updateGorilla(r.model, r.head.position, r.head.rotation.y, 0, 0, r.hl.position, r.hr.position);
    voice.setPos(id, r.head.position);                // their voice comes from their gorilla
    r.mic.visible = voice.isSpeaking(id);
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
  if (ev.t === 'peer_join') { addRemote(ev); refreshInfectionLooks(); }
  else if (ev.t === 'peer_leave') { removeRemote(ev.id); voice.drop(ev.id); if (game) { game.ids.delete(ev.id); game.infected.delete(ev.id); hud.redraw(); } }
  else if (ev.t === 'state') { const r = remotes.get(ev.id); if (r) setRemoteTarget(r, ev.s); return; }
  else if (ev.t === 'color') { const r = remotes.get(ev.id); if (r) { r.base.set(ev.hex); r.tag.userData.setCode(ev.hex); refreshInfectionLooks(); } return; }
  else if (ev.t === 'rtc') { voice.handle(ev.from, ev.data); return; }
  else if (ev.t === 'outfit') { const r = remotes.get(ev.id); if (r) setGorillaOutfit(r.model, ev.items); return; }
  else if (ev.t === 'lobby') { if (currentRoom) { applyLobbyInfo(ev); if (ev.reset) returnToLobby(); } }
  else if (ev.t === 'start') startGame(ev);
  else if (ev.t === 'infected') markInfected(ev);
  else if (ev.t === 'end') endGame(ev);
  else if ((ev.t === 'closed' || ev.t === 'kicked') && currentRoom) leaveRoomLocal(ev.t === 'kicked' ? 'signed in somewhere else' : 'lost connection');
  if (compPage === 'room' || compPage === 'menu') screen.redraw();
}
// On startup, connect (this also wakes a sleeping free server) and sync the locked name with the server.
(async function initOnline() {
  if (!net.configured) return;
  try { await net.connect(); } catch (e) { return; }
  if (net.wallet) setWallet(net.wallet);
  if (net.name) { if (playerName !== net.name) saveName(net.name); }
  else if (playerName) { const r = await net.claimName(playerName); if (!r.ok) { saveName(null); compMsg = 'your saved name was taken, pick another'; } }
  screen.redraw();
})();

// ---------- Your own body, visible only in the mirror ----------
const selfModel = createGorilla(new THREE.Color(0x3a2d24));
selfModel.layer = 3; // cosmetics you put on also go on layer 3
selfModel.all.traverse((o) => o.layers.set(3)); // layer 3 is only drawn by the mirror's camera, never by your own eyes
scene.add(selfModel.all);
const _ha = new THREE.Vector3(), _hb = new THREE.Vector3(), _selfColor = new THREE.Color();
function updateSelfAvatar() {
  selfModel.all.visible = !game; // only the lobby has a mirror
  if (game) return;
  camera.getWorldPosition(_hp); camera.getWorldQuaternion(_hq); _he.setFromQuaternion(_hq, 'YXZ');
  setGorillaColor(selfModel, _selfColor.setHex(hands[0].baseColor)); // your chosen hand color
  hands.forEach((h, i) => {
    const out = i ? _hb : _ha;
    if (h.mesh.visible) h.mesh.getWorldPosition(out);
    else out.set(i ? 0.25 : -0.25, -0.35, -0.25).applyAxisAngle(UP, _he.y).add(_hp); // computer preview: hands rest by your sides
  });
  updateGorilla(selfModel, _hp, _he.y, _he.x, _he.z, _ha, _hb);
}

// ---------- Loading screen (the page, index.html, shows it): the gorilla portrait, progress, and the PLAY button ----------
const loadingScreen = window.gorlasLoading || null;
let portrait = null;
if (loadingScreen) {
  // The loading screen now shows a picture (images/gorlas.png). The 3D portrait only starts if the page still has a #portrait canvas.
  const portraitCanvas = document.getElementById('portrait');
  if (portraitCanvas) { try { portrait = startPortrait({ canvas: portraitCanvas, createGorilla, updateGorilla, setGorillaColor, setGorillaOutfit }); } catch (e) { /* no portrait: the loading screen still works */ } }
  loadingScreen.set(0.55);
}

// ---------- Shiny Pebbles wallet, and the shop area ----------
// With a server, your Shiny Pebbles, cosmetics and daily claim are kept on the server (so they cannot be edited and they follow you).
// Without one, they are kept in this browser.
const WALLET_KEY = 'gorlas.wallet';
let wallet = economy.emptyWallet();
if (!net.configured) { try { wallet = economy.normalizeWallet(JSON.parse(localStorage.getItem(WALLET_KEY)), CATALOG); } catch (e) { /* first visit */ } }
const getWallet = () => wallet;
function setWallet(w) {
  wallet = economy.normalizeWallet(w, CATALOG);
  if (!net.configured) { try { localStorage.setItem(WALLET_KEY, JSON.stringify(wallet)); } catch (e) { /* storage blocked */ } }
  setGorillaOutfit(selfModel, wallet.equipped); // your mirror image wears what you equipped
  shopArea.refresh();
}
// Does one wallet action (claim, buy, equip). Online it asks the server; offline it uses the same rules locally.
async function walletAction(msg, local) {
  if (net.configured) {
    try { await net.connect(); } catch (e) { return { ok: false, error: 'cannot reach the server' }; }
    const r = await net.walletRequest(msg);
    if (r.wallet) setWallet(r.wallet);
    return r;
  }
  const w = economy.normalizeWallet(wallet, CATALOG), r = local(w);
  if (r.ok) setWallet(w);
  return r;
}
const shopActions = {
  claimDaily: () => walletAction({ t: 'claim_daily' }, (w) => economy.claimDaily(w, CATALOG, Date.now())),
  buyItem: (id) => walletAction({ t: 'buy', item: id }, (w) => economy.buyItem(w, CATALOG, id)),
  buyBundle: (id) => walletAction({ t: 'buy', bundle: id }, (w) => economy.buyBundle(w, CATALOG, id)),
  toggleEquip: (id) => { const items = economy.toggledEquipped(wallet, CATALOG, id); return walletAction({ t: 'equip', items }, (w) => economy.setEquipped(w, CATALOG, items)); },
};
const _skinColor = new THREE.Color();
const shopArea = buildShopArea({
  scene, std, makePanel, uiPanels, wallMat, CATALOG, economy, getWallet, actions: shopActions, getCosmetic,
  createGorilla, updateGorilla, setGorillaOutfit, setGorillaColor, getSkinColor: () => _skinColor.setHex(hands[0].baseColor),
});
lobbyWorld.obbs = shopArea.colliders;                  // the shop's walls and stands are solid
const uiMeshes = uiPanels.map((p) => p.mesh);          // everything the laser can press
setWallet(wallet);

// ---------- The infection game ----------
// The server runs the game: it picks who is infected, checks tags, and ends it when everyone is infected or after 5 minutes.
const INFECTED_COLOR = new THREE.Color(0xd32f2f);
let hudSec = -1, exitHold = 0;
const hud = makePanel(0.7, 0.2, 512, (g, w, h) => {
  g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, w, h);
  if (!game) return;
  g.textAlign = 'center';
  const me = game.infected.has(net.id), left = Math.max(0, Math.ceil((game.endsAt - performance.now()) / 1000));
  const healthy = [...game.ids].filter((id) => !game.infected.has(id)).length, clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  if (game.over) {
    g.fillStyle = '#ffe082'; g.font = 'bold 44px sans-serif'; g.fillText(game.result, w / 2, 70);
    g.fillStyle = '#fff'; g.font = '30px sans-serif'; g.fillText('returning to the lobby...', w / 2, 115);
  } else if (game.local) {
    g.fillStyle = '#9fe8c0'; g.font = 'bold 48px sans-serif'; g.fillText(`PRACTICE: ${game.map}`, w / 2, 58);
    g.fillStyle = '#fff'; g.font = 'bold 32px sans-serif'; g.fillText(clock, w / 2, 104);
    g.fillStyle = '#ffe082'; g.font = '24px sans-serif'; g.fillText('hold both grips to go back to the lobby', w / 2, 136);
  } else {
    g.fillStyle = me ? '#ff8a80' : '#9fe8c0'; g.font = 'bold 48px sans-serif'; g.fillText(me ? 'INFECTED: tag others!' : 'HEALTHY: run!', w / 2, 58);
    g.fillStyle = '#fff'; g.font = 'bold 32px sans-serif';
    g.fillText(`${healthy} healthy   ${game.infected.size} infected   ${clock}`, w / 2, 104);
    if (game.note) { g.fillStyle = '#ffe082'; g.font = '24px sans-serif'; g.fillText(game.note, w / 2, 136); }
  }
});
hud.mesh.material.depthTest = false; hud.mesh.renderOrder = 999; hud.mesh.position.set(0, 0.3, -0.9); hud.mesh.visible = false;
camera.add(hud.mesh); // stays in front of you
let micKey = '';
const micHud = makePanel(0.07, 0.07, 128, (g, w, h) => { // your microphone: green = talking, red = muted, gray = ready
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); g.fill();
  drawMic(g, w / 2, h / 2 - 6, w * 0.5, voice.muted ? '#ff5252' : voice.transmitting ? '#44ff88' : '#9fb0b9', voice.muted);
});
micHud.mesh.material.depthTest = false; micHud.mesh.renderOrder = 999; micHud.mesh.position.set(0.32, -0.26, -0.9); micHud.mesh.visible = false;
camera.add(micHud.mesh);

// ---------- Start countdown: a black screen for the first seconds of every game ----------
// You cannot see, move, or tag until it ends (the server also ignores tags during this time).
const COUNTDOWN_SECONDS = 5; // used for practice games; online games use the server's number
let countdownSec = -1;
const blackout = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, depthWrite: false }));
blackout.renderOrder = 1000; blackout.position.set(0, 0, -0.6); blackout.visible = false; camera.add(blackout); // covers everything, in both eyes
const countdownPanel = makePanel(0.9, 0.56, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  if (!game) return;
  const left = Math.max(0, Math.ceil((game.startsAt - performance.now()) / 1000));
  g.textAlign = 'center';
  g.fillStyle = '#9fb0b9'; g.font = 'bold 40px sans-serif'; g.fillText('GET READY', w / 2, 56);
  g.fillStyle = '#ffffff'; g.font = 'bold 190px sans-serif'; g.fillText(String(left), w / 2, 232);
  g.fillStyle = '#cfd8dc'; g.font = '34px sans-serif'; g.fillText(`you can see in ${left} second${left === 1 ? '' : 's'}`, w / 2, 292);
  if (game.local) { g.fillStyle = '#9fe8c0'; g.font = 'bold 38px sans-serif'; g.fillText('PRACTICE', w / 2, 352); }
  else if (game.infected.has(net.id)) { g.fillStyle = '#ff6e6e'; g.font = 'bold 42px sans-serif'; g.fillText('YOU ARE INFECTED', w / 2, 352); }
  else { g.fillStyle = '#7dff9f'; g.font = 'bold 42px sans-serif'; g.fillText('YOU ARE HEALTHY', w / 2, 352); }
  g.fillStyle = '#7c8a92'; g.font = '28px sans-serif'; g.fillText('no moving or tagging yet', w / 2, 400);
});
Object.assign(countdownPanel.mesh.material, { transparent: true, depthTest: false, depthWrite: false });
countdownPanel.mesh.renderOrder = 1001; countdownPanel.mesh.position.set(0, 0, -0.9); countdownPanel.mesh.visible = false;
camera.add(countdownPanel.mesh);
const _vf = new THREE.Vector3(), _vu = new THREE.Vector3();

// Film grain: a thin layer of moving noise in front of your eyes, for maps that ask for it (world.grain), like an old security camera.
const grainTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), d = g.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.repeat.set(2, 2);
  return t;
})();
const grain = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: grainTex, transparent: true, opacity: 0.11, depthTest: false, depthWrite: false }));
grain.renderOrder = 990; grain.position.set(0, 0, -0.62); grain.visible = false; camera.add(grain);

function refreshInfectionLooks() { // infected players (and your own hands) turn red
  const me = !!game && game.infected.has(net.id);
  for (const h of hands) h.baseColor = me ? 0xd32f2f : HAND_COLORS[colorIdx][1];
  for (const [id, r] of remotes) setGorillaColor(r.model, game && game.infected.has(id) ? INFECTED_COLOR : r.base);
}
// While you cannot move, your head is held at one spot, even if you walk around your real room.
const _lockAt = new THREE.Vector3(); let lockSet = false;
function holdStill() {
  camera.getWorldPosition(_hp);
  if (!lockSet) { _lockAt.copy(_hp); lockSet = true; }
  rig.position.x += _lockAt.x - _hp.x; rig.position.z += _lockAt.z - _hp.z; vel.set(0, 0, 0);
  for (const h of hands) h.hasLast = false; // so there is no jump when movement comes back
}
function teleport(x, z, face) {
  rig.position.set(x, world.groundY(x, z) - BODY_DROP, z); vel.set(0, 0, 0);
  if (face) { rig.rotation.y = Math.atan2(-(face.x - x), -(face.z - z)); yaw = rig.rotation.y; }
  for (const h of hands) h.hasLast = false;
  lastSend = 0; lockSet = false;
}
// Moves you onto a map. A map that is not built yet plays the Forest instead.
function enterMap(name, spotIndex, extra) {
  const real = MAP_BUILDERS[name] ? name : 'Forest', m = ensureMap(real);
  m.group.visible = true; activeMap = m; world = m.world; applyAtmosphere();
  const spot = m.spawns[spotIndex % m.spawns.length]; teleport(spot.x, spot.z, m.center);
  game = { map: real, over: false, result: '', lastTry: new Map(), note: real === name ? '' : `${name} is not built yet, playing ${real}`, ...extra };
  hud.mesh.visible = true; hudSec = -1; refreshInfectionLooks(); hud.redraw();
}
function startGame(ev) {
  if (!currentRoom) return;
  roomInfo = { ...(roomInfo || {}), phase: 'playing', at: performance.now() };
  slotPanels.forEach((p) => p.redraw()); lastSecond = -1;
  if (!ev.players.includes(net.id)) return;               // you joined late: wait in the lobby for the next round
  const startsAt = performance.now() + (ev.countdown || 0) * 1000; // the black screen lasts until then
  enterMap(ev.map, ev.players.indexOf(net.id), { ids: new Set(ev.players), infected: new Set(ev.infected), startsAt, endsAt: startsAt + ev.secs * 1000 });
  if (game.infected.has(net.id)) for (const h of hands) pulse(h, 1, 300);
}
// Voting while you are not in a room sends you to that map alone, to practice.
function startLocalGame(name) {
  if (game) return;
  const startsAt = performance.now() + COUNTDOWN_SECONDS * 1000;
  enterMap(name, 0, { local: true, ids: new Set(['me']), infected: new Set(), startsAt, endsAt: startsAt + 300000 });
}
function markInfected(ev) {
  if (!game) return;
  game.infected.add(ev.id); refreshInfectionLooks(); hud.redraw();
  if (ev.id === net.id) { for (const h of hands) pulse(h, 1, 300); sound.play('tagged'); }      // you got tagged
  else if (ev.by === net.id) sound.play('tagBonus');                                             // you tagged someone
}
function endGame(ev) {
  if (roomInfo) { roomInfo.phase = 'ended'; lastSecond = -1; }
  if (!game) return;
  game.over = true; sound.play('roundEnd');
  game.result = ev.winner === 'survivors' ? 'TIME UP: SURVIVORS WIN!' : ev.winner === 'infected' ? 'EVERYONE IS INFECTED!' : 'GAME OVER';
  hud.redraw();
}
function returnToLobby() {
  if (!game) return;
  game = null; hud.mesh.visible = false;
  world = lobbyWorld; applyAtmosphere(); if (activeMap) activeMap.group.visible = false; activeMap = null;
  teleport((Math.random() - 0.5) * 3, 3.5, { x: 0, z: 0 });
  refreshInfectionLooks();
}
// If you are infected, touching a healthy player with a hand tags them (the server double-checks).
function checkTags(now) {
  if (game.over || now < game.startsAt || !game.infected.has(net.id)) return;
  const tryTag = (id, p, r) => {
    if (p.distanceTo(r.head.position) < 0.45 || p.distanceTo(r.hl.position) < 0.3 || p.distanceTo(r.hr.position) < 0.3) {
      if (now - (game.lastTry.get(id) || 0) > 400) { game.lastTry.set(id, now); net.send({ t: 'tag', target: id }); }
    }
  };
  for (const [id, r] of remotes) {
    if (!r.tgt || !game.ids.has(id) || game.infected.has(id)) continue;
    if (renderer.xr.isPresenting) { for (const h of hands) if (h.mesh.visible) { h.mesh.getWorldPosition(_hv); tryTag(id, _hv, r); } }
    else { camera.getWorldPosition(_hv); if (_hv.distanceTo(r.head.position) < 1.0) tryTag(id, _hv, { head: r.head, hl: r.head, hr: r.head }); }
  }
}

// Entering VR drops your body by BODY_DROP; leaving VR restores the normal desktop height.
renderer.xr.addEventListener('sessionstart', () => { rig.position.y = groundRigY(); vel.set(0, 0, 0); unlockAudio(); });
renderer.xr.addEventListener('sessionend', () => { rig.position.y = world.groundY(rig.position.x, rig.position.z); });

// Everything is built: wait for the sound files, then let the loading screen show its PLAY button.
// Pressing PLAY is a click, so it also unlocks the sound and removes the portrait.
if (loadingScreen) {
  loadingScreen.set(0.8);
  Promise.race([sound.ready, new Promise((resolve) => setTimeout(resolve, 8000))]).then(() => loadingScreen.ready(() => { unlockAudio(); if (portrait) portrait.stop(); }));
}

// ---------- Main loop ----------
const clock = new THREE.Clock(), _pos = new THREE.Vector3(), _dir = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Vector3();
renderer.setAnimationLoop((time) => {
  const dt = Math.min(clock.getDelta(), 0.1), t = time / 1000;

  // round timer + status bar (once per second)
  const now = performance.now();
  if (!currentRoom && now >= roundEndsAt) startNewRound(now);
  const sec = currentRoom ? (roomInfo && roomInfo.secs != null ? Math.ceil(roomInfo.secs - (now - roomInfo.at) / 1000) : -1) : Math.ceil((roundEndsAt - now) / 1000);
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

  const frozen = !!game && !game.over && now < game.startsAt; // black screen: no moving, turning or tagging
  if (renderer.xr.isPresenting) {
    let anyHover = -1, anyUi = null, anyUiId = '', dotShown = false, pttHeld = false;
    for (const h of hands) {
      const gp = h.src?.gamepad;
      const stick = !!gp?.buttons[3]?.pressed; if (stick && !h.stickWas) voice.toggleMute(); h.stickWas = stick; // click a thumbstick to mute or unmute
      if (gp?.buttons[4]?.pressed) pttHeld = true;                                                                // hold A or X to talk (push-to-talk mode)
      // Thumbsticks: left = walk (optional), right = snap turn
      if (gp && gp.axes.length >= 4) {
        const ax = gp.axes[2], ay = gp.axes[3];
        if (!frozen && STICK_WALK && h.src.handedness === 'left' && Math.hypot(ax, ay) > 0.15) {
          headForward();
          rig.position.addScaledVector(_fwd, -ay * 2.5 * dt).addScaledVector(_right, ax * 2.5 * dt);
        }
        if (!frozen && h.src.handedness === 'right') {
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
      ray.far = 8; // you can only press things that are close
      const vHit = ray.intersectObjects(voteButtons)[0], uHit = ray.intersectObjects(uiMeshes)[0];
      const useUi = !!uHit && (!vHit || uHit.distance < vHit.distance);
      const hit = useUi ? uHit : vHit;
      h.laser.scale.z = hit ? hit.distance : 1.5;
      if (hit) { dotShown = true; dot.position.copy(hit.point); }
      const uiPanel = useUi ? uiPanels.find((p) => p.mesh === uHit.object) : null, uiId = uiPanel ? uiPanel.buttonAt(uHit.uv) : '';
      if (uiId) { anyUi = uiPanel; anyUiId = uiId; } else if (!useUi && vHit) anyHover = vHit.object.userData.slot;
      const trig = !!gp?.buttons[0]?.pressed;
      if (trig && !h.trigWas) {
        if (uiId) { uiPanel.press(uiId); pulse(h); }
        else if (!useUi && vHit && castVote(vHit.object.userData.slot)) pulse(h);
      }
      h.trigWas = trig;
    }
    dot.visible = dotShown; voice.setPtt(pttHeld);
    setHover(anyHover); for (const p of uiPanels) p.setHover(p === anyUi ? anyUiId : '');
    if (frozen) holdStill(); else { lockSet = false; locomotion(dt); }
  } else {
    // desktop preview: WASD + drag to look
    voice.setPtt(!!keys.KeyV); // computer preview: hold V to talk, press M to mute
    rig.position.y = world.groundY(rig.position.x, rig.position.z);
    rig.rotation.y = yaw; camera.rotation.x = pitch;
    headForward();
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (!frozen) rig.position.addScaledVector(_fwd, f * 2.5 * dt).addScaledVector(_right, s * 2.5 * dt);
  }
  if (!renderer.xr.isPresenting) { // computer preview: a body-sized sphere keeps you out of walls and props
    _hw.set(rig.position.x, rig.position.y + 1.0, rig.position.z);
    for (let i = 0; i < 2; i++) if (collide(_hw, 0.35, _push)) { rig.position.x += _push.x; rig.position.z += _push.z; _hw.x += _push.x; _hw.z += _push.z; }
  }
  if (game && game.local) {
    const both = renderer.xr.isPresenting ? hands.every((h) => h.src?.gamepad?.buttons[1]?.pressed) : !!keys.Escape;
    exitHold = both ? exitHold + dt : 0;
    const timedOut = now >= game.endsAt;
    if (exitHold > 1.2 || timedOut) { exitHold = 0; if (timedOut) sound.play('roundEnd'); returnToLobby(); }
  }
  blackout.visible = countdownPanel.mesh.visible = frozen;
  grain.visible = !!world.grain && !frozen; if (grain.visible) grainTex.offset.set(Math.random(), Math.random()); // new noise every frame
  if (frozen) { const cs = Math.ceil((game.startsAt - now) / 1000); if (cs !== countdownSec) { countdownSec = cs; countdownPanel.redraw(); } } else countdownSec = -1;
  if (game) { checkTags(now); const hs = Math.ceil((game.endsAt - now) / 1000); if (hs !== hudSec) { hudSec = hs; hud.redraw(); } }
  voice.update(now);
  if (voice.ctx) { camera.getWorldPosition(_hp); camera.getWorldQuaternion(_hq); voice.setListener(_hp, _vf.set(0, 0, -1).applyQuaternion(_hq), _vu.set(0, 1, 0).applyQuaternion(_hq)); }
  const mk = voice.mode + voice.muted + voice.transmitting;
  if (mk !== micKey) { micKey = mk; micHud.mesh.visible = voice.mode !== 'OFF'; micHud.redraw(); screen.redraw(); }
  updateRemotes(dt);
  updateSelfAvatar();
  shopArea.tick(dt, Date.now());
  if (activeMap && activeMap.update) activeMap.update(dt, now); // maps can animate (the Backrooms' flickering lights)
  if (currentRoom && now - lastSend > 66) { lastSend = now; sendMyState(); }
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
