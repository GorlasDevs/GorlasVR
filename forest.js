import * as THREE from 'three';
import { pondDepthAt } from './physics.js';

// The Forest map: a walled stone arena with cone-shaped pine trees you can climb and a pond you can swim in.
// Everything is built at (ox, oz) so the map can sit far away from the lobby.

export const FOREST_SIZE = 80;                         // meters, side to side
const WALL_H = 12;                                     // wall height (also an invisible ceiling)
const POND = { x: -14, z: 12, R: 9, depth: 2.2, surface: -0.12 };
const SPAWN_CENTER = { x: 10, z: -8 };
const BLOCKS = [ // stone platforms: x, z, width, height, depth
  [-4, -14, 4, 2, 4], [-8, -30, 3, 3.5, 3], [20, 8, 5, 1.2, 5], [-28, -8, 3, 4.5, 3], [4, 22, 6, 1.5, 3], [26, -26, 4, 2.8, 4], [30, -6, 3, 2, 6],
];

function rng(seed) { // same seed = same forest for every player
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function stoneTexture() {
  const r = rng(7), c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#3d4043'; g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    let x = (row % 2) * -32;
    while (x < 256) {
      const w = 56 + Math.floor(r() * 40), v = 105 + Math.floor(r() * 55);
      g.fillStyle = `rgb(${v},${v + 3},${v + 7})`; g.fillRect(x + 2, row * 64 + 2, w - 4, 60);
      x += w;
    }
  }
  for (let i = 0; i < 900; i++) { const v = Math.floor(r() * 255); g.fillStyle = `rgba(${v},${v},${v},0.10)`; g.fillRect(r() * 256, r() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function tileUVs(geo, sx, sy) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); }

export function buildForest(ox = 0, oz = 0) {
  const rand = rng(1337), vis = rng(99), half = FOREST_SIZE / 2;
  const group = new THREE.Group(); group.position.set(ox, 0, oz);
  const colliders = [], revolved = [];

  // ----- light and sky -----
  group.add(new THREE.HemisphereLight(0xdcefff, 0x3b4a2c, 1.0));
  const sun = new THREE.DirectionalLight(0xfff0cc, 1.5); sun.position.set(30, 50, 20); group.add(sun, sun.target);

  // ----- ground: grass with a bowl-shaped pond -----
  const groundLocal = (x, z) => pondDepthAt(Math.hypot(x - POND.x, z - POND.z), POND.R, POND.depth);
  const gg = new THREE.PlaneGeometry(FOREST_SIZE, FOREST_SIZE, 80, 80); gg.rotateX(-Math.PI / 2);
  const pos = gg.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = groundLocal(pos.getX(i), pos.getZ(i)); pos.setY(i, y);
    if (y < -0.35) tmp.setHSL(0.1, 0.3, 0.2 + vis() * 0.05);          // pond bed
    else if (y < -0.04) tmp.setHSL(0.12, 0.35, 0.3 + vis() * 0.05);   // muddy shore
    else tmp.setHSL(0.29 + vis() * 0.04, 0.5, 0.24 + vis() * 0.07);   // grass
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.computeVertexNormals();
  group.add(new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));

  // ----- pond water -----
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND.R, 48), new THREE.MeshStandardMaterial({ color: 0x2b93c4, transparent: true, opacity: 0.7, roughness: 0.15, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2; water.position.set(POND.x, POND.surface, POND.z); group.add(water);

  // ----- stone walls and stone platforms -----
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.95 });
  const addStone = (x, z, w, h, d, base = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d); tileUVs(geo, Math.max(w, d) / 3, h / 3);
    const m = new THREE.Mesh(geo, stoneMat); m.position.set(x, base + h / 2, z); group.add(m);
    return m;
  };
  addStone(0, -half - 0.5, FOREST_SIZE + 2, WALL_H, 1); addStone(0, half + 0.5, FOREST_SIZE + 2, WALL_H, 1);
  addStone(-half - 0.5, 0, 1, WALL_H, FOREST_SIZE + 2); addStone(half + 0.5, 0, 1, WALL_H, FOREST_SIZE + 2);
  for (const [x, z, w, h, d] of BLOCKS) {
    addStone(x, z, w, h, d);
    colliders.push(new THREE.Box3(new THREE.Vector3(ox + x - w / 2, 0, oz + z - d / 2), new THREE.Vector3(ox + x + w / 2, h, oz + z + d / 2)));
  }

  // ----- pine trees: a trunk plus four stacked cones, all solid so you can climb them -----
  const trees = [];
  for (let tries = 0; tries < 700 && trees.length < 58; tries++) {
    const x = (rand() - 0.5) * (FOREST_SIZE - 8), z = (rand() - 0.5) * (FOREST_SIZE - 8), s = 0.75 + rand() * 0.4;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.R + 2.5) continue;
    if (Math.hypot(x - SPAWN_CENTER.x, z - SPAWN_CENTER.z) < 9) continue;
    if (BLOCKS.some(([bx, bz, bw, , bd]) => Math.abs(x - bx) < bw / 2 + 2.5 && Math.abs(z - bz) < bd / 2 + 2.5)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.2)) continue;
    trees.push({ x, z, s, yaw: rand() * 6.28 });
  }
  const TIERS = 4;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 7), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1, flatShading: true }), trees.length);
  const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), trees.length * TIERS);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let ci = 0;
  trees.forEach((t, ti) => {
    const s = t.s, trunkH = 6.4 * s, rt = 0.3 * s;
    m4.compose(v3.set(t.x, trunkH / 2, t.z), q.identity(), s3.set(rt, trunkH, rt)); trunks.setMatrixAt(ti, m4);
    const polys = [[[0, 0], [rt, 0], [rt, trunkH], [0, trunkH]]];
    let top = trunkH;
    for (let i = 0; i < TIERS; i++) {
      const y0 = (1.4 + i * 1.6) * s, h = 2.6 * s, R = (2.2 - 0.4 * i) * s;
      m4.compose(v3.set(t.x, y0 + h / 2, t.z), q.setFromAxisAngle(up, t.yaw + i), s3.set(R, h, R)); cones.setMatrixAt(ci, m4);
      cones.setColorAt(ci++, tmp.setHSL(0.33 + vis() * 0.04, 0.5, 0.17 + i * 0.03 + vis() * 0.04));
      polys.push([[0, y0], [R, y0], [0, y0 + h]]); top = Math.max(top, y0 + h);
    }
    revolved.push({ x: ox + t.x, z: oz + t.z, rmax: 2.2 * s, ymin: 0, ymax: top, polys });
  });
  group.add(trunks, cones);

  // ----- where players start: a ring in the clearing -----
  const spawns = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return { x: ox + SPAWN_CENTER.x + Math.cos(a) * 5, z: oz + SPAWN_CENTER.z + Math.sin(a) * 5 };
  });

  const world = {
    name: 'Forest',
    bounds: { minX: ox - half, maxX: ox + half, minZ: oz - half, maxZ: oz + half, ceiling: WALL_H },
    groundY: (x, z) => groundLocal(x - ox, z - oz),
    colliders, revolved,
    water: { contains: (x, y, z) => y < POND.surface && (x - ox - POND.x) ** 2 + (z - oz - POND.z) ** 2 < (POND.R * 0.975) ** 2 },
    fog: { color: 0xb7d3e6, near: 25, far: 85 }, sky: 0x9ec9ea,
    sounds: { ground: 'grass', wall: 'stone', box: 'stone' }, // trees make no step sound
  };
  return { name: 'Forest', group, world, spawns, center: { x: ox, z: oz } };
}
