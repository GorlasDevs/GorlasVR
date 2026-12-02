import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';

// ---------- Basic setup ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f14);
scene.fog = new THREE.Fog(0x0b0f14, 8, 25);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(0, 1.6, 0);

// The "rig" is what we move around; camera and hands are children of it.
const rig = new THREE.Group();
rig.position.set(0, 0, 3);
rig.add(camera);
scene.add(rig);

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0xdfffee, 0x223344, 1.0));
const lamp = new THREE.PointLight(0x9fe8c0, 25, 14);
lamp.position.set(0, 3.2, 0);
scene.add(lamp);

// ---------- Lab room ----------
const ROOM = { w: 12, d: 12, h: 4 };
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, ...o });

function box(w, h, d, color, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Floor, ceiling, walls (walls are drawn from the inside)
const floor = box(ROOM.w, 0.1, ROOM.d, 0xcfd8dc, 0, -0.05, 0);
box(ROOM.w, 0.1, ROOM.d, 0xeceff1, 0, ROOM.h, 0);
const wallColor = 0xb0bec5;
box(ROOM.w, ROOM.h, 0.2, wallColor, 0, ROOM.h / 2, -ROOM.d / 2);
box(ROOM.w, ROOM.h, 0.2, wallColor, 0, ROOM.h / 2, ROOM.d / 2);
box(0.2, ROOM.h, ROOM.d, wallColor, -ROOM.w / 2, ROOM.h / 2, 0);
box(0.2, ROOM.h, ROOM.d, wallColor, ROOM.w / 2, ROOM.h / 2, 0);

// A few lab-looking props (benches with beakers)
for (const x of [-4, 4]) {
  box(2.5, 0.9, 0.9, 0x78909c, x, 0.45, -4.5);
  box(0.15, 0.3, 0.15, 0x66ffcc, x - 0.6, 1.05, -4.5);
  box(0.15, 0.4, 0.15, 0xff6688, x + 0.2, 1.1, -4.5);
}

// Canvas-text helper for boards/screens
function textPanel(lines, w, h, bg = '#10202a', fg = '#9fe8c0') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round(1024 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.textAlign = 'center';
  lines.forEach(([text, size, y]) => {
    g.font = `bold ${size}px sans-serif`;
    g.fillText(text, c.width / 2, y);
  });
  const tex = new THREE.CanvasTexture(c);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
}

// ---------- Station 1: Computer (left wall) ----------
const computer = new THREE.Group();
computer.position.set(-5.4, 0, 0);
computer.rotation.y = Math.PI / 2;
box(1.8, 0.8, 0.8, 0x546e7a, 0, 0.4, 0, computer);          // desk
box(1.0, 0.65, 0.08, 0x263238, 0, 1.25, -0.1, computer);     // monitor
const screen = textPanel([['GORLAS', 90, 130], ['COMPUTER', 60, 230], ['(room codes & settings soon)', 40, 330]], 0.9, 0.55);
screen.position.set(0, 1.25, -0.055);
screen.rotation.y = Math.PI;
computer.add(screen);
const computerLabel = textPanel([['COMPUTER', 90, 110]], 1.2, 0.2, '#0b0f14');
computerLabel.position.set(0, 2.0, 0);
computer.add(computerLabel);
scene.add(computer);

// ---------- Station 2: Message of the Day board (back wall) ----------
const motd = textPanel(
  [['MESSAGE OF THE DAY', 80, 130], ['Welcome to Gorlas!', 70, 300], ['Tag your friends. Do not get tagged.', 44, 400]],
  3.2, 1.8, '#1b2a1b', '#ffe082');
motd.position.set(0, 2.1, -ROOM.d / 2 + 0.11);
scene.add(motd);
box(3.4, 2.0, 0.06, 0x5d4037, 0, 2.1, -ROOM.d / 2 + 0.08);

// ---------- Station 3: Map voting (right wall) ----------
// Five maps exist, but only 3 are offered each round.
const ALL_MAPS = ['Forest', 'Caves', 'Monk.co', 'Canyon', 'Beach'];
const MAPS_PER_ROUND = 3;
const ROUND_SECONDS = 60; // placeholder timer; the server will drive rounds later

const voteGroup = new THREE.Group();
voteGroup.position.set(ROOM.w / 2 - 0.2, 0, 0);
voteGroup.rotation.y = -Math.PI / 2;
scene.add(voteGroup);

let offered = [];          // the 3 maps for this round
let votes = {};            // map name -> vote count
let roundEndsAt = 0;
const voteButtons = [];
const voteSlots = [];      // one canvas/texture per button slot

function drawSlot(i) {
  const { canvas, tex } = voteSlots[i];
  const name = offered[i];
  const g = canvas.getContext('2d');
  g.fillStyle = '#1a2330'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#ffffff'; g.textAlign = 'center';
  g.font = `bold ${name.length > 6 ? 90 : 120}px sans-serif`;
  g.fillText(name, canvas.width / 2, 200);
  g.font = 'bold 180px sans-serif'; g.fillStyle = '#9fe8c0';
  g.fillText(String(votes[name]), canvas.width / 2, 420);
  tex.needsUpdate = true;
}

for (let i = 0; i < MAPS_PER_ROUND; i++) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const tex = new THREE.CanvasTexture(c);
  voteSlots.push({ canvas: c, tex });
  const btn = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.12), new THREE.MeshBasicMaterial({ map: tex }));
  btn.position.set((i - 1) * 1.3, 1.5, 0);
  btn.userData.slot = i;
  voteGroup.add(btn);
  voteButtons.push(btn);
}
const voteTitle = textPanel([['VOTE FOR A MAP', 90, 110]], 2.4, 0.3, '#0b0f14');
voteTitle.position.set(0, 2.5, 0);
voteGroup.add(voteTitle);
const winnerBoard = textPanel([['Leading: none yet', 60, 90]], 2.4, 0.2, '#0b0f14', '#ffe082');
winnerBoard.position.set(0, 0.6, 0);
voteGroup.add(winnerBoard);

function updateWinner(secondsLeft = 0) {
  const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  const g = winnerBoard.material.map.image.getContext('2d');
  g.fillStyle = '#0b0f14'; g.fillRect(0, 0, 1024, 85);
  g.fillStyle = '#ffe082'; g.textAlign = 'center'; g.font = 'bold 48px sans-serif';
  const lead = best[1] > 0 ? `Leading: ${best[0]} (${best[1]})` : 'Leading: none yet';
  g.fillText(`${lead}  |  next round ${secondsLeft}s`, 512, 62);
  winnerBoard.material.map.needsUpdate = true;
}

// Pick 3 random maps out of the 5 and reset the votes.
function startNewRound(now) {
  const pool = [...ALL_MAPS];
  offered = [];
  for (let i = 0; i < MAPS_PER_ROUND; i++) {
    offered.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  votes = Object.fromEntries(offered.map((m) => [m, 0]));
  roundEndsAt = now + ROUND_SECONDS * 1000;
  for (let i = 0; i < MAPS_PER_ROUND; i++) drawSlot(i);
  updateWinner(ROUND_SECONDS);
}
startNewRound(performance.now());
let lastShownSecond = -1;

// ---------- Controllers ("gorilla hands") ----------
const hands = [];
for (let i = 0; i < 2; i++) {
  const ctrl = renderer.xr.getController(i);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 16), mat(0x4a3b2a));
  ctrl.add(hand);
  rig.add(ctrl);
  const state = { ctrl, gripping: false, last: new THREE.Vector3(), cool: 0 };
  ctrl.addEventListener('selectstart', () => { state.pressed = true; });
  ctrl.addEventListener('selectend', () => { state.pressed = false; });
  ctrl.addEventListener('squeezestart', () => { state.gripping = true; state.last.copy(ctrl.position); });
  ctrl.addEventListener('squeezeend', () => { state.gripping = false; });
  hands.push(state);
}

// ---------- Update loop ----------
const tmp = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const BOUND_X = ROOM.w / 2 - 0.5, BOUND_Z = ROOM.d / 2 - 0.5;

renderer.setAnimationLoop((time) => {
  // Round timer: when it runs out, a new set of 3 maps is offered.
  const now = performance.now();
  if (now >= roundEndsAt) { startNewRound(now); lastShownSecond = -1; }
  const secondsLeft = Math.ceil((roundEndsAt - now) / 1000);
  if (secondsLeft !== lastShownSecond) { lastShownSecond = secondsLeft; updateWinner(secondsLeft); }

  // Gorilla-Tag-style push: hold grip and pull your hand to move the world.
  // (Placeholder for real arm-swing locomotion. Replace later.)
  for (const h of hands) {
    if (h.gripping) {
      tmp.copy(h.ctrl.position).sub(h.last);
      rig.position.x -= tmp.x;
      rig.position.z -= tmp.z;
    }
    h.last.copy(h.ctrl.position);

    // Trigger on a vote button to vote
    if (h.pressed && time > h.cool) {
      const origin = new THREE.Vector3(); h.ctrl.getWorldPosition(origin);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(h.ctrl.getWorldQuaternion(new THREE.Quaternion()));
      raycaster.set(origin, dir);
      const hit = raycaster.intersectObjects(voteButtons)[0];
      if (hit && hit.distance < 5) {
        const slot = hit.object.userData.slot;
        votes[offered[slot]]++;
        drawSlot(slot);
        lastShownSecond = -1; // force the board to refresh
        h.cool = time + 400;
      }
    }
  }
  rig.position.x = THREE.MathUtils.clamp(rig.position.x, -BOUND_X, BOUND_X);
  rig.position.z = THREE.MathUtils.clamp(rig.position.z, -BOUND_Z, BOUND_Z);
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
