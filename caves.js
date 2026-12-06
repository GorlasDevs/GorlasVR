import * as THREE from 'three';
import { pondDepthAt } from './physics.js';

// The Caves map: a dark cavern lit by glowing crystals, with stone pillars, stalagmites and stalactites you can
// grab, rock ledges to climb, and an underground pool you can swim in.
// Everything is built at (ox, oz) so the map can sit far away from the lobby.

export const CAVES_SIZE = 70;                          // meters, side to side
const CEIL = 14;                                       // height of the cave roof
const POOL = { x: -15, z: -10, R: 8, depth: 2.2, surface: -0.12 };
const SPAWN_CENTER = { x: 15, z: 15 };
const BOULDERS = [[0, -18, 5, 3, 5], [-25, 15, 4, 4.5, 4], [20, -8, 6, 2, 4], [0, 22, 4, 3, 6], [-10, 14, 3, 2, 3]]; // x, z, width, height, depth
const LEDGES = [ // rock shelves and stepping stones: x, z, width, depth, top height
  [32.5, -20, 5, 14, 3.5], [32.5, 2, 5, 12, 7], [32.5, 22, 5, 10, 10.5],
  [-32.5, 18, 5, 12, 4], [-32.5, 0, 5, 10, 8], [-32.5, -22, 5, 12, 11],
  [-10, -32.5, 12, 5, 5], [12, -32.5, 10, 5, 9],
  [0, 0, 3.5, 3.5, 5.5], [-6, 7, 3.5, 3.5, 7.5], [8, -6, 3.5, 3.5, 6.5], [-4, -8, 3.5, 3.5, 9],
];
const LEDGE_T = 0.8;                                   // shelf thickness

function rng(seed) { // same seed = same cave for every player
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function rockTexture() {
  const r = rng(11), c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#3e3a36'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) { // blotches
    const v = 40 + Math.floor(r() * 45); g.fillStyle = `rgba(${v + 8},${v + 4},${v},0.55)`;
    g.beginPath(); g.ellipse(r() * 256, r() * 256, 10 + r() * 38, 8 + r() * 26, r() * 3, 0, 6.3); g.fill();
  }
  for (let i = 0; i < 1200; i++) { const v = Math.floor(r() * 255); g.fillStyle = `rgba(${v},${v},${v},0.09)`; g.fillRect(r() * 256, r() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function tileUVs(geo, sx, sy) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); }

export function buildCaves(ox = 0, oz = 0) {
  const rand = rng(2024), vis = rng(5), half = CAVES_SIZE / 2;
  const group = new THREE.Group(); group.position.set(ox, 0, oz);
  const colliders = [], revolved = [];

  // ----- light: dim, with colored glows from the crystals -----
  group.add(new THREE.HemisphereLight(0x8899bb, 0x221a14, 0.9));
  for (const [x, y, z, color] of [[POOL.x, 1.5, POOL.z, 0x2fe6ff], [22, 3, -20, 0xff3fd0], [-22, 3, 22, 0x4dff7a], [SPAWN_CENTER.x, 4, SPAWN_CENTER.z, 0xffb347]]) {
    const l = new THREE.PointLight(color, 70, 32); l.position.set(x, y, z); group.add(l);
  }

  // ----- floor with an underground pool -----
  const groundLocal = (x, z) => pondDepthAt(Math.hypot(x - POOL.x, z - POOL.z), POOL.R, POOL.depth);
  const gg = new THREE.PlaneGeometry(CAVES_SIZE, CAVES_SIZE, 70, 70); gg.rotateX(-Math.PI / 2);
  const pos = gg.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = groundLocal(pos.getX(i), pos.getZ(i)); pos.setY(i, y);
    tmp.setHSL(0.07, 0.18, (y < -0.04 ? 0.1 : 0.17) + vis() * 0.06);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.computeVertexNormals();
  group.add(new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  const water = new THREE.Mesh(new THREE.CircleGeometry(POOL.R, 48), new THREE.MeshStandardMaterial({ color: 0x1d6f8a, transparent: true, opacity: 0.72, roughness: 0.1, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2; water.position.set(POOL.x, POOL.surface, POOL.z); group.add(water);

  // ----- rock: walls, roof, boulders and ledges -----
  const rock = new THREE.MeshStandardMaterial({ map: rockTexture(), roughness: 1, flatShading: true });
  const addRock = (x, y, z, w, h, d) => {
    const geo = new THREE.BoxGeometry(w, h, d); tileUVs(geo, Math.max(w, d) / 4, h / 4);
    const m = new THREE.Mesh(geo, rock); m.position.set(x, y, z); group.add(m);
  };
  const T = CAVES_SIZE + 2;
  addRock(0, CEIL / 2, -half - 0.5, T, CEIL, 1); addRock(0, CEIL / 2, half + 0.5, T, CEIL, 1);
  addRock(-half - 0.5, CEIL / 2, 0, 1, CEIL, T); addRock(half + 0.5, CEIL / 2, 0, 1, CEIL, T);
  addRock(0, CEIL + 0.5, 0, T, 1, T);                                                   // the roof
  const addSolid = (x, z, w, d, y0, y1) => { // a rock block you can touch
    addRock(x, (y0 + y1) / 2, z, w, y1 - y0, d);
    colliders.push(new THREE.Box3(new THREE.Vector3(ox + x - w / 2, y0, oz + z - d / 2), new THREE.Vector3(ox + x + w / 2, y1, oz + z + d / 2)));
  };
  for (const [x, z, w, h, d] of BOULDERS) addSolid(x, z, w, d, 0, h);
  for (const [x, z, w, d, top] of LEDGES) addSolid(x, z, w, d, top - LEDGE_T, top);

  // ----- places where trees would not fit: keep clear of the pool, the spawn clearing, boulders and the shelves -----
  const placed = [];
  const free = (x, z, gap, isRoof) => {
    if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.R + 1.5) return false;
    if (Math.hypot(x - SPAWN_CENTER.x, z - SPAWN_CENTER.z) < 8) return false;
    if (BOULDERS.some(([bx, bz, bw, , bd]) => Math.abs(x - bx) < bw / 2 + 2 && Math.abs(z - bz) < bd / 2 + 2)) return false;
    if (LEDGES.some(([lx, lz, lw, ld]) => Math.abs(x - lx) < lw / 2 + 2.2 && Math.abs(z - lz) < ld / 2 + 2.2)) return false;
    if (isRoof !== true && placed.some((p) => Math.hypot(p.x - x, p.z - z) < gap)) return false;
    return true;
  };
  const scatter = (count, gap, isRoof, make) => {
    const out = [];
    for (let tries = 0; tries < 900 && out.length < count; tries++) {
      const x = (rand() - 0.5) * (CAVES_SIZE - 12), z = (rand() - 0.5) * (CAVES_SIZE - 12);
      if (!free(x, z, gap, isRoof)) continue;
      const item = make(x, z); out.push(item); if (!isRoof) placed.push({ x, z });
    }
    return out;
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), xAxis = new THREE.Vector3(1, 0, 0);
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true });

  // pillars: floor to roof columns
  const pillars = scatter(10, 7, false, (x, z) => ({ x, z, R: 1 + rand() * 0.6 }));
  const pillarMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), rock, pillars.length);
  pillars.forEach((p, i) => {
    m4.compose(v3.set(p.x, CEIL / 2, p.z), q.identity(), s3.set(p.R, CEIL, p.R)); pillarMesh.setMatrixAt(i, m4);
    revolved.push({ x: ox + p.x, z: oz + p.z, rmax: p.R, ymin: 0, ymax: CEIL, polys: [[[0, 0], [p.R, 0], [p.R, CEIL], [0, CEIL]]] });
  });
  group.add(pillarMesh);

  // stalagmites (point up from the floor)
  const mites = scatter(30, 3.2, false, (x, z) => ({ x, z, R: 0.8 + rand() * 1.0, h: 2 + rand() * 4 }));
  const miteMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), mat(0x5b524a), mites.length);
  mites.forEach((p, i) => {
    m4.compose(v3.set(p.x, p.h / 2, p.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), s3.set(p.R, p.h, p.R)); miteMesh.setMatrixAt(i, m4);
    revolved.push({ x: ox + p.x, z: oz + p.z, rmax: p.R, ymin: 0, ymax: p.h, polys: [[[0, 0], [p.R, 0], [0, p.h]]] });
  });
  group.add(miteMesh);

  // stalactites (hang down from the roof)
  const tites = scatter(34, 0, true, (x, z) => ({ x, z, R: 0.7 + rand() * 0.8, h: 2.5 + rand() * 2.5 }));
  const titeMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), mat(0x6a5f55), tites.length);
  tites.forEach((p, i) => {
    m4.compose(v3.set(p.x, CEIL - p.h / 2, p.z), q.setFromAxisAngle(xAxis, Math.PI), s3.set(p.R, p.h, p.R)); titeMesh.setMatrixAt(i, m4);
    revolved.push({ x: ox + p.x, z: oz + p.z, rmax: p.R, ymin: CEIL - p.h, ymax: CEIL, polys: [[[0, CEIL - p.h], [p.R, CEIL], [0, CEIL]]] });
  });
  group.add(titeMesh);

  // glowing crystals (decoration only)
  const CRYSTALS = 34, glow = [0x2fe6ff, 0xff3fd0, 0x4dff7a, 0xffb347];
  const crystalMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }), CRYSTALS);
  for (let i = 0; i < CRYSTALS; i++) {
    const x = (rand() - 0.5) * (CAVES_SIZE - 6), z = (rand() - 0.5) * (CAVES_SIZE - 6), h = 0.8 + rand() * 1.4, r = 0.18 + rand() * 0.25;
    const gy = Math.max(groundLocal(x, z), -0.5);
    m4.compose(v3.set(x, gy + h / 2, z), q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.5, rand() * 6, (rand() - 0.5) * 0.5)), s3.set(r, h, r)); crystalMesh.setMatrixAt(i, m4);
    crystalMesh.setColorAt(i, tmp.setHex(glow[i % glow.length]));
  }
  group.add(crystalMesh);

  const spawns = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return { x: ox + SPAWN_CENTER.x + Math.cos(a) * 4.5, z: oz + SPAWN_CENTER.z + Math.sin(a) * 4.5 };
  });

  const world = {
    name: 'Caves',
    bounds: { minX: ox - half, maxX: ox + half, minZ: oz - half, maxZ: oz + half, ceiling: CEIL },
    groundY: (x, z) => groundLocal(x - ox, z - oz),
    colliders, revolved,
    water: { contains: (x, y, z) => y < POOL.surface && (x - ox - POOL.x) ** 2 + (z - oz - POOL.z) ** 2 < (POOL.R * 0.975) ** 2 },
    fog: { color: 0x0b0e13, near: 6, far: 50 }, sky: 0x0b0e13,
    sounds: { ground: 'stone', wall: 'stone', box: 'stone', revolved: 'stone' },
  };
  return { name: 'Caves', group, world, spawns, center: { x: ox, z: oz } };
}
