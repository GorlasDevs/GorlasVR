import * as THREE from 'three';
import { makeRng, generateLayout } from './maze.js';

// The Backrooms: endless-feeling yellow hallways and rooms. Dull wallpaper with stains, worn damp mustard carpet,
// low acoustic-tile ceiling with rows of harsh fluorescent lights, no windows, no furniture, nobody around.
// It is drawn with small, blocky textures and film grain, like an old security camera.
// Everything is built at (ox, oz) so the map can sit far away from the lobby.

export const BACKROOMS_SIZE = 80;                     // meters, side to side
const N = 20, CELL = BACKROOMS_SIZE / N;              // a 20 x 20 grid of 4 m cells
const H = 3.0;                                        // low ceiling
const T = 0.25;                                       // wall thickness
const SPAWN = { x: 14, y: 14, w: 3, h: 3 };           // the starting room is 3 x 3 cells, fully open

function pixelTexture(w, h, draw, repeatX = 1, repeatY = 1) { // small textures on purpose: blocky, low-resolution
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatX, repeatY); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function blotch(g, r, x, y, rad, color) { // a soft stain
  const grad = g.createRadialGradient(x, y, 0, x, y, rad); grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
}

const wallpaper = () => pixelTexture(128, 96, (g, w, h) => {
  const r = makeRng(5);
  g.fillStyle = 'hsl(51, 38%, 56%)'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) { g.fillStyle = 'hsla(48, 35%, 44%, 0.32)'; g.fillRect(x, 0, 2, h); }                // faint stripes
  for (let y = 6; y < h - 6; y += 12) for (let x = 8; x < w; x += 16) { g.fillStyle = 'hsla(48, 30%, 46%, 0.5)'; g.fillRect(x - 1, y, 2, 2); } // tiny repeating dots
  for (let i = 0; i < 9; i++) blotch(g, r, r() * w, h * (0.35 + r() * 0.65), 8 + r() * 16, `rgba(110, 80, 30, ${0.2 + r() * 0.2})`);       // stains
  for (let i = 0; i < 6; i++) { const x = r() * w, len = 20 + r() * 44, grad = g.createLinearGradient(0, 0, 0, len); grad.addColorStop(0, 'rgba(100,72,28,0.35)'); grad.addColorStop(1, 'rgba(100,72,28,0)'); g.fillStyle = grad; g.fillRect(x, 0, 3, len); } // water streaks
  g.fillStyle = 'hsl(36, 35%, 26%)'; g.fillRect(0, h - 6, w, 6);                                                       // baseboard
  g.fillStyle = 'rgba(70, 50, 20, 0.35)'; g.fillRect(0, 0, w, 3);                                                      // aged top edge
  for (let i = 0; i < 700; i++) { const v = Math.floor(r() * 255); g.fillStyle = `rgba(${v},${v},${v},0.07)`; g.fillRect(r() * w, r() * h, 1, 1); }
});
const carpet = () => pixelTexture(128, 128, (g, w, h) => {
  const r = makeRng(9);
  g.fillStyle = 'hsl(46, 58%, 38%)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const light = r() < 0.5; g.fillStyle = light ? 'rgba(220,175,70,0.18)' : 'rgba(60,40,10,0.22)'; g.fillRect(r() * w, r() * h, 1 + (r() < 0.2 ? 1 : 0), 1); }
  for (let i = 0; i < 4; i++) blotch(g, r, r() * w, r() * h, 18 + r() * 14, 'rgba(215,170,70,0.2)');               // worn patches
  for (let i = 0; i < 6; i++) blotch(g, r, r() * w, r() * h, 10 + r() * 18, 'rgba(50,34,8,0.38)');                 // damp, dirty patches
}, 40, 40);
const ceilingTiles = () => pixelTexture(128, 128, (g, w, h) => {
  const r = makeRng(13);
  g.fillStyle = 'hsl(48, 24%, 76%)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(95,88,62,0.5)'; g.fillRect(r() * w, r() * h, 1, 1); }          // the tiny holes
  g.fillStyle = 'rgba(130,95,40,0.28)'; g.fillRect(64, 0, 64, 64);                                                 // one stained tile
  g.strokeStyle = 'rgba(120,112,80,0.9)'; g.lineWidth = 2; g.strokeRect(1, 1, 62, 62); g.strokeRect(65, 1, 62, 62); g.strokeRect(1, 65, 62, 62); g.strokeRect(65, 65, 62, 62);
}, 80 / 1.2, 80 / 1.2);

export function buildBackrooms(ox = 0, oz = 0) {
  const rand = makeRng(1973), half = BACKROOMS_SIZE / 2;
  const group = new THREE.Group(); group.position.set(ox, 0, oz);
  const colliders = [];
  const cx = (x) => (x + 0.5) * CELL - half, cz = (y) => (y + 0.5) * CELL - half; // cell centers

  group.add(new THREE.HemisphereLight(0xfff0b0, 0x6b5a2a, 1.05)); // one flat, warm, artificial light

  // ----- which fluorescent lights are on (a few cells are dark, so some areas are dim) -----
  const lit = Array.from({ length: N }, () => Array.from({ length: N }, () => rand() < 0.86));
  const lights = [];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (lit[x][y]) lights.push({ x: cx(x), z: cz(y) });
  const lightAt = (x, z) => { // how brightly the lights reach this spot, 0 to 1
    let sum = 0;
    for (const l of lights) { const d = Math.hypot(l.x - x, l.z - z); if (d < 7) sum += Math.pow(1 - d / 7, 1.4); }
    return Math.min(1, sum);
  };

  // ----- carpet: pools of brightness under the lights, dim between them -----
  const gg = new THREE.PlaneGeometry(BACKROOMS_SIZE, BACKROOMS_SIZE, 80, 80); gg.rotateX(-Math.PI / 2);
  const pos = gg.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const b = 0.34 + 0.66 * lightAt(pos.getX(i), pos.getZ(i)); col.set([b, b, b * 0.94], i * 3); }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  group.add(new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: carpet(), vertexColors: true, roughness: 1 })));

  // ----- ceiling tiles and the light panels -----
  const cg = new THREE.PlaneGeometry(BACKROOMS_SIZE, BACKROOMS_SIZE); cg.rotateX(Math.PI / 2);
  const ceiling = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: ceilingTiles(), roughness: 1 })); ceiling.position.y = H; group.add(ceiling);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), tmp = new THREE.Color();
  const FLICKERS = 7, flick = [];
  const pickable = lights.filter((l) => Math.hypot(l.x - cx(15), l.z - cz(15)) > 9);
  for (let i = 0; i < FLICKERS && pickable.length; i++) {                      // a few lights that buzz and flicker
    const l = pickable.splice(Math.floor(rand() * pickable.length), 1)[0], i2 = lights.indexOf(l); lights.splice(i2, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff1b5 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.5), mat); m.position.set(l.x, H - 0.03, l.z); group.add(m);
    flick.push({ mat, mode: 'on', until: 0 });
  }
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.06, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff1b5 }), lights.length);
  lights.forEach((l, i) => { m4.compose(v3.set(l.x, H - 0.03, l.z), q.identity(), s3.set(1, 1, 1)); panels.setMatrixAt(i, m4); });
  group.add(panels);

  // ----- walls: wallpaper, darker where the lights are out -----
  const wallMat = new THREE.MeshStandardMaterial({ map: wallpaper(), roughness: 1 });
  const layout = generateLayout(N, rand, SPAWN);
  const segs = []; // { x, z, w, d } in meters
  for (let x = 0; x < N - 1; x++) for (let y = 0; y < N; y++) if (layout.wallE[x][y]) segs.push({ x: (x + 1) * CELL - half, z: cz(y), w: T, d: CELL + T });
  for (let x = 0; x < N; x++) for (let y = 0; y < N - 1; y++) if (layout.wallS[x][y]) segs.push({ x: cx(x), z: (y + 1) * CELL - half, w: CELL + T, d: T });
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, segs.length);
  segs.forEach((s, i) => {
    m4.compose(v3.set(s.x, H / 2, s.z), q.identity(), s3.set(s.w, H, s.d)); walls.setMatrixAt(i, m4);
    const b = 0.45 + 0.55 * lightAt(s.x, s.z) * (0.9 + rand() * 0.1); walls.setColorAt(i, tmp.setRGB(b, b, b * 0.95));
    colliders.push(new THREE.Box3(new THREE.Vector3(ox + s.x - s.w / 2, 0, oz + s.z - s.d / 2), new THREE.Vector3(ox + s.x + s.w / 2, H, oz + s.z + s.d / 2)));
  });
  group.add(walls);

  // the outer walls
  const edge = wallpaper(); edge.repeat.set(1, 1);
  const edgeMat = new THREE.MeshStandardMaterial({ map: edge, roughness: 1, color: 0xa89a6a });
  const outer = (x, z, w, d) => {
    const geo = new THREE.BoxGeometry(w, H, d), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d) / CELL, uv.getY(i));
    const m = new THREE.Mesh(geo, edgeMat); m.position.set(x, H / 2, z); group.add(m);
  };
  outer(0, -half - 0.5, BACKROOMS_SIZE + 2, 1); outer(0, half + 0.5, BACKROOMS_SIZE + 2, 1);
  outer(-half - 0.5, 0, 1, BACKROOMS_SIZE + 2); outer(half + 0.5, 0, 1, BACKROOMS_SIZE + 2);

  // ----- a few bare columns in odd places -----
  const PILLARS = 22, pillars = [];
  for (let tries = 0; tries < 200 && pillars.length < PILLARS; tries++) {
    const i = 1 + Math.floor(rand() * (N - 1)), j = 1 + Math.floor(rand() * (N - 1));
    if (i >= SPAWN.x && i <= SPAWN.x + SPAWN.w && j >= SPAWN.y && j <= SPAWN.y + SPAWN.h) continue; // not in the starting room
    pillars.push({ x: i * CELL - half, z: j * CELL - half });
  }
  const pillarMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, H, 0.6), wallMat, pillars.length);
  pillars.forEach((p, i) => {
    m4.compose(v3.set(p.x, H / 2, p.z), q.identity(), s3.set(1, 1, 1)); pillarMesh.setMatrixAt(i, m4);
    colliders.push(new THREE.Box3(new THREE.Vector3(ox + p.x - 0.3, 0, oz + p.z - 0.3), new THREE.Vector3(ox + p.x + 0.3, H, oz + p.z + 0.3)));
  });
  group.add(pillarMesh);

  const sc = { x: cx(SPAWN.x + 1), z: cz(SPAWN.y + 1) };                          // center of the starting room
  const spawns = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return { x: ox + sc.x + Math.cos(a) * 4, z: oz + sc.z + Math.sin(a) * 4 };
  });

  const world = {
    name: 'Backrooms',
    bounds: { minX: ox - half, maxX: ox + half, minZ: oz - half, maxZ: oz + half, ceiling: H },
    groundY: () => 0,
    colliders, revolved: [], water: null,
    fog: { color: 0xb9a653, near: 4, far: 38 }, sky: 0xb9a653,
    sounds: {},          // the carpet is silent
    grain: true,         // film grain over the view, like an old security camera
  };
  return {
    name: 'Backrooms', group, world, spawns, center: { x: ox + sc.x, z: oz + sc.z },
    update(dt, now) { // the buzzing, flickering lights
      for (const f of flick) {
        if (now > f.until) { f.mode = f.mode === 'on' ? 'flicker' : 'on'; f.until = now + (f.mode === 'on' ? 1500 + Math.random() * 6000 : 250 + Math.random() * 350); }
        f.mat.color.setHex(f.mode === 'on' || Math.random() < 0.5 ? 0xfff1b5 : 0x4a4630);
      }
    },
  };
}
