import * as THREE from 'three';
import { pondDepthAt } from './physics.js';

// The Canyon map: a red-rock desert canyon with tall layered cliff walls, flat-topped mesas and mushroom-shaped
// hoodoos you can climb, a natural stone arch, rock ledges up the cliffs, cacti, and a small oasis you can swim in.
// Everything is built at (ox, oz) so the map can sit far away from the lobby.

export const CANYON_SIZE = 80;                         // meters, side to side
const CEIL = 16;                                       // cliff height (also an invisible ceiling)
const OASIS = { x: 18, z: 14, R: 7, depth: 2.0, surface: -0.12 };
const SPAWN_CENTER = { x: -16, z: -16 };
const ARCH = { x: 0, z: -4, span: 5, w: 3, d: 3, h: 9, top: 2 };   // two stone legs with a stone bridge across the top
const BOULDERS = [[10, -20, 4, 3, 4], [-26, 8, 5, 2.5, 4], [26, -14, 3, 5, 3]];  // x, z, width, height, depth
const LEDGES = [ // rock shelves up the cliffs: x, z, width, depth, top height
  [37.5, -24, 5, 12, 4], [37.5, -6, 5, 12, 8], [37.5, 12, 5, 12, 12],
  [-37.5, 20, 5, 12, 4.5], [-37.5, 2, 5, 12, 8.5], [-37.5, -16, 5, 12, 12.5],
  [-12, -37.5, 12, 5, 5], [14, -37.5, 12, 5, 9.5], [-6, 37.5, 12, 5, 6],
];
const LEDGE_T = 0.9;

function rng(seed) { // same seed = same canyon for every player
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function strataTexture() { // red rock in layers
  const r = rng(21), c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  for (let y = 0; y < 512;) {
    const h = 14 + Math.floor(r() * 34), hue = 8 + r() * 22, light = 30 + r() * 20;
    g.fillStyle = `hsl(${hue}, ${50 + r() * 18}%, ${light}%)`; g.fillRect(0, y, 256, h);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, y + h - 2, 256, 2);
    y += h;
  }
  for (let i = 0; i < 1400; i++) { const v = Math.floor(r() * 255); g.fillStyle = `rgba(${v},${v},${v},0.08)`; g.fillRect(r() * 256, r() * 512, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function tileUVs(geo, sx, sy) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildCanyon(ox = 0, oz = 0) {
  const rand = rng(777), vis = rng(31), half = CANYON_SIZE / 2;
  const group = new THREE.Group(); group.position.set(ox, 0, oz);
  const colliders = [], revolved = [];

  // ----- sun and sky -----
  group.add(new THREE.HemisphereLight(0xffeeb0, 0x8a4b2d, 1.0));
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.7); sun.position.set(-30, 60, 25); group.add(sun, sun.target);

  // ----- ground: sand with soft dunes, a darker dry riverbed, and an oasis pool -----
  const dunes = (x, z) => 0.28 * (1 + Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11)) * smooth(OASIS.R, OASIS.R + 5, Math.hypot(x - OASIS.x, z - OASIS.z));
  const groundLocal = (x, z) => pondDepthAt(Math.hypot(x - OASIS.x, z - OASIS.z), OASIS.R, OASIS.depth) + dunes(x, z);
  const gg = new THREE.PlaneGeometry(CANYON_SIZE, CANYON_SIZE, 80, 80); gg.rotateX(-Math.PI / 2);
  const pos = gg.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = groundLocal(x, z); pos.setY(i, y);
    const bed = Math.abs(z - (8 * Math.sin(x * 0.07) - 6)) < 3.2;                 // a winding dry riverbed
    if (y < -0.35) tmp.setHSL(0.06, 0.35, 0.22 + vis() * 0.04);                   // oasis bottom
    else if (y < -0.04) tmp.setHSL(0.08, 0.4, 0.34 + vis() * 0.04);               // wet sand
    else if (bed) tmp.setHSL(0.07, 0.3, 0.40 + vis() * 0.05);                     // riverbed
    else tmp.setHSL(0.09 + vis() * 0.02, 0.55, 0.52 + vis() * 0.06);              // sand
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.computeVertexNormals();
  group.add(new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  const water = new THREE.Mesh(new THREE.CircleGeometry(OASIS.R, 48), new THREE.MeshStandardMaterial({ color: 0x2aa9b8, transparent: true, opacity: 0.72, roughness: 0.15, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2; water.position.set(OASIS.x, OASIS.surface, OASIS.z); group.add(water);

  // ----- red rock: cliffs, ledges, arch, boulders -----
  const rock = new THREE.MeshStandardMaterial({ map: strataTexture(), roughness: 1, flatShading: true });
  const addRock = (x, y, z, w, h, d) => {
    const geo = new THREE.BoxGeometry(w, h, d); tileUVs(geo, Math.max(w, d) / 8, h / 8);
    const m = new THREE.Mesh(geo, rock); m.position.set(x, y, z); group.add(m);
  };
  const T = CANYON_SIZE + 2;
  addRock(0, CEIL / 2, -half - 0.5, T, CEIL, 1); addRock(0, CEIL / 2, half + 0.5, T, CEIL, 1);
  addRock(-half - 0.5, CEIL / 2, 0, 1, CEIL, T); addRock(half + 0.5, CEIL / 2, 0, 1, CEIL, T);
  const addSolid = (x, z, w, d, y0, y1) => {
    addRock(x, (y0 + y1) / 2, z, w, y1 - y0, d);
    colliders.push(new THREE.Box3(new THREE.Vector3(ox + x - w / 2, y0, oz + z - d / 2), new THREE.Vector3(ox + x + w / 2, y1, oz + z + d / 2)));
  };
  for (const [x, z, w, h, d] of BOULDERS) addSolid(x, z, w, d, 0, h);
  for (const [x, z, w, d, top] of LEDGES) addSolid(x, z, w, d, top - LEDGE_T, top);
  // the arch: two legs and a bridge you can walk under or climb over
  addSolid(ARCH.x - ARCH.span, ARCH.z, ARCH.w, ARCH.d, 0, ARCH.h);
  addSolid(ARCH.x + ARCH.span, ARCH.z, ARCH.w, ARCH.d, 0, ARCH.h);
  addSolid(ARCH.x, ARCH.z, ARCH.span * 2 + ARCH.w, ARCH.d, ARCH.h, ARCH.h + ARCH.top);

  // ----- where things may stand -----
  const placed = [];
  const free = (x, z, gap) => {
    if (Math.hypot(x - OASIS.x, z - OASIS.z) < OASIS.R + 2) return false;
    if (Math.hypot(x - SPAWN_CENTER.x, z - SPAWN_CENTER.z) < 8.5) return false;
    if (Math.abs(x - ARCH.x) < ARCH.span + 4 && Math.abs(z - ARCH.z) < 4.5) return false;
    if (BOULDERS.some(([bx, bz, bw, , bd]) => Math.abs(x - bx) < bw / 2 + 2.5 && Math.abs(z - bz) < bd / 2 + 2.5)) return false;
    if (LEDGES.some(([lx, lz, lw, ld]) => Math.abs(x - lx) < lw / 2 + 3 && Math.abs(z - lz) < ld / 2 + 3)) return false;
    return !placed.some((p) => Math.hypot(p.x - x, p.z - z) < gap + p.r);
  };
  const scatter = (count, r, make) => {
    const out = [];
    for (let tries = 0; tries < 900 && out.length < count; tries++) {
      const x = (rand() - 0.5) * (CANYON_SIZE - 10), z = (rand() - 0.5) * (CANYON_SIZE - 10);
      if (!free(x, z, r + 1.5)) continue;
      const item = make(x, z); placed.push({ x, z, r }); out.push(item);
    }
    return out;
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(0, 0, 1);

  // mesas: tall flat-topped rock towers
  const mesas = scatter(7, 4.2, (x, z) => ({ x, z, R: 2.5 + rand() * 2, h: 3 + rand() * 6 }));
  const mesaMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.12, 1, 12), rock, mesas.length);
  mesas.forEach((p, i) => {
    m4.compose(v3.set(p.x, p.h / 2, p.z), q.identity(), s3.set(p.R, p.h, p.R)); mesaMesh.setMatrixAt(i, m4);
    revolved.push({ x: ox + p.x, z: oz + p.z, rmax: p.R * 1.12, ymin: 0, ymax: p.h, polys: [[[0, 0], [p.R * 1.12, 0], [p.R, p.h], [0, p.h]]] });
  });
  group.add(mesaMesh);

  // hoodoos: a thin stone pillar with a wide cap on top, like a mushroom
  const hoodoos = scatter(13, 2.4, (x, z) => ({ x, z, r: 0.8 + rand() * 0.45, h: 4 + rand() * 4, cap: 1.8 + rand() * 0.7, t: 0.8 + rand() * 0.5 }));
  const stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.85, 1.15, 1, 9), rock, hoodoos.length);
  const capMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.7, 1, 10), rock, hoodoos.length);
  hoodoos.forEach((p, i) => {
    m4.compose(v3.set(p.x, p.h / 2, p.z), q.identity(), s3.set(p.r, p.h, p.r)); stemMesh.setMatrixAt(i, m4);
    m4.compose(v3.set(p.x, p.h + p.t / 2, p.z), q.identity(), s3.set(p.cap, p.t, p.cap)); capMesh.setMatrixAt(i, m4);
    revolved.push({ x: ox + p.x, z: oz + p.z, rmax: p.cap, ymin: 0, ymax: p.h + p.t, polys: [
      [[0, 0], [p.r * 1.15, 0], [p.r * 0.85, p.h], [0, p.h]],                                   // stem
      [[0, p.h], [p.cap * 0.7, p.h], [p.cap, p.h + p.t], [0, p.h + p.t]]] });                    // cap
  });
  group.add(stemMesh, capMesh);

  // cacti (decoration only, so hands never snag on them)
  const cacti = scatter(22, 1.0, (x, z) => ({ x, z, h: 1.8 + rand() * 1.8 }));
  const cactus = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.24, 1, 8), cactus, cacti.length);
  const armMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), cactus, cacti.length * 2);
  let ai = 0;
  cacti.forEach((p, i) => {
    const g = groundLocal(p.x, p.z);
    m4.compose(v3.set(p.x, g + p.h / 2, p.z), q.identity(), s3.set(1, p.h, 1)); trunkMesh.setMatrixAt(i, m4); trunkMesh.setColorAt(i, tmp.setHSL(0.30 + vis() * 0.05, 0.45, 0.3 + vis() * 0.06));
    for (const side of [-1, 1]) {
      m4.compose(v3.set(p.x + side * 0.34, g + p.h * 0.6, p.z), q.setFromAxisAngle(zAxis, -side * 0.7), s3.set(0.12, p.h * 0.3, 0.12)); armMesh.setMatrixAt(ai, m4);
      armMesh.setColorAt(ai++, tmp.setHSL(0.30 + vis() * 0.05, 0.45, 0.3 + vis() * 0.06));
    }
  });
  group.add(trunkMesh, armMesh);

  const spawns = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return { x: ox + SPAWN_CENTER.x + Math.cos(a) * 5, z: oz + SPAWN_CENTER.z + Math.sin(a) * 5 };
  });
  void up;

  const world = {
    name: 'Canyon',
    bounds: { minX: ox - half, maxX: ox + half, minZ: oz - half, maxZ: oz + half, ceiling: CEIL },
    groundY: (x, z) => groundLocal(x - ox, z - oz),
    colliders, revolved,
    water: { contains: (x, y, z) => y < OASIS.surface && (x - ox - OASIS.x) ** 2 + (z - oz - OASIS.z) ** 2 < (OASIS.R * 0.975) ** 2 },
    fog: { color: 0xf2d467, near: 35, far: 120 }, sky: 0xffd84a, // a yellow sky, and yellow haze in the distance
    sounds: { ground: 'stone', wall: 'stone', box: 'stone', revolved: 'stone' },
  };
  return { name: 'Canyon', group, world, spawns, center: { x: ox, z: oz } };
}
