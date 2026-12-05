import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The 20 shop cosmetics. Each one is a few colored shapes merged into a single mesh, so wearing several stays cheap.
// Shapes are placed in the gorilla's head space: the head is centered at (0,0,0), faces -z, and its top is about y=0.15.
// The Duck Floatie is the one exception: it is placed in body space (belly around y=-0.6).

const cone = (r, h) => new THREE.ConeGeometry(r, h, 12);
const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
const ball = (r) => new THREE.SphereGeometry(r, 10, 8);
const ring = (r, tube, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 8, 24, arc);
const cube = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const PI = Math.PI;

// Builds one merged geometry out of colored parts: { g: shape, c: color, p: [x,y,z], s: [sx,sy,sz], r: [rx,ry,rz] }
function mk(parts) {
  return mergeGeometries(parts.map(({ g, c, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0] }) => {
    const geo = g.clone();
    geo.scale(s[0], s[1], s[2]); geo.rotateX(r[0]); geo.rotateY(r[1]); geo.rotateZ(r[2]); geo.translate(p[0], p[1], p[2]);
    const col = new THREE.Color(c), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }));
}

const BUILD = {
  party_hat: () => mk([
    { g: cone(0.1, 0.3), c: 0xff4fa3, p: [0, 0.27, 0] },
    { g: ring(0.075, 0.012), c: 0xfff176, p: [0, 0.2, 0], r: [PI / 2, 0, 0] },
    { g: ball(0.035), c: 0xfff176, p: [0, 0.43, 0] }]),
  top_hat: () => mk([
    { g: cyl(0.105, 0.105, 0.22), c: 0x15151a, p: [0, 0.25, 0] },
    { g: cyl(0.2, 0.2, 0.02), c: 0x15151a, p: [0, 0.14, 0] },
    { g: cyl(0.108, 0.108, 0.04), c: 0xb71c1c, p: [0, 0.17, 0] }]),
  beanie: () => mk([
    { g: ball(1), c: 0x3d6fd1, p: [0, 0.1, 0], s: [0.165, 0.11, 0.175] },
    { g: cyl(0.172, 0.172, 0.05), c: 0x2b4fa0, p: [0, 0.055, 0], s: [1, 1, 1.06] },
    { g: ball(0.04), c: 0xf5f5f5, p: [0, 0.215, 0] }]),
  halo: () => mk([
    { g: ring(0.13, 0.013), c: 0xffd54f, p: [0, 0.36, 0], r: [PI / 2, 0, 0] },
    { g: ring(0.13, 0.006), c: 0xfff9c4, p: [0, 0.36, 0], r: [PI / 2, 0, 0], s: [1, 1, 1.3] }]),
  cowboy_hat: () => mk([
    { g: cyl(0.26, 0.26, 0.015, 20), c: 0xb5843b, p: [0, 0.135, 0], s: [1, 1, 0.82] },
    { g: cyl(0.08, 0.1, 0.13), c: 0xa8742a, p: [0, 0.2, 0] },
    { g: cyl(0.102, 0.102, 0.03), c: 0x4e342e, p: [0, 0.16, 0] },
    { g: cube(0.05, 0.02, 0.05), c: 0x8a5a1c, p: [0.22, 0.15, 0], r: [0, 0, 0.5] },
    { g: cube(0.05, 0.02, 0.05), c: 0x8a5a1c, p: [-0.22, 0.15, 0], r: [0, 0, -0.5] }]),
  bucket_hat: () => mk([
    { g: cyl(0.11, 0.15, 0.13), c: 0xd9c58a, p: [0, 0.18, 0] },
    { g: cyl(0.22, 0.22, 0.012, 20), c: 0xc7b274, p: [0, 0.125, 0] },
    { g: cyl(0.152, 0.152, 0.02), c: 0x8d6e3b, p: [0, 0.145, 0] }]),
  wizard_hat: () => mk([
    { g: cone(0.15, 0.45), c: 0x6a3fb5, p: [0.02, 0.355, 0], r: [0, 0, -0.12] },
    { g: cyl(0.26, 0.26, 0.015, 20), c: 0x56319a, p: [0, 0.125, 0] },
    { g: cyl(0.153, 0.153, 0.03), c: 0xffd54f, p: [0, 0.16, 0] },
    { g: ball(0.016), c: 0xfff176, p: [0.05, 0.28, -0.1] },
    { g: ball(0.016), c: 0xfff176, p: [-0.08, 0.21, -0.12] },
    { g: ball(0.016), c: 0xfff176, p: [0.1, 0.34, 0.03] }]),
  crown: () => {
    const parts = [{ g: cyl(0.115, 0.12, 0.06), c: 0xffca28, p: [0, 0.15, 0] }];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; parts.push({ g: cone(0.028, 0.1), c: 0xffca28, p: [Math.cos(a) * 0.105, 0.225, Math.sin(a) * 0.105] }); }
    parts.push({ g: ball(0.017), c: 0xe53935, p: [0, 0.15, -0.12] }, { g: ball(0.014), c: 0x1e88e5, p: [0.07, 0.15, -0.095] }, { g: ball(0.014), c: 0x43a047, p: [-0.07, 0.15, -0.095] });
    return mk(parts);
  },
  baseball_cap: () => mk([
    { g: ball(1), c: 0xd32f2f, p: [0, 0.1, 0], s: [0.165, 0.1, 0.17] },
    { g: cube(0.2, 0.014, 0.13), c: 0xb71c1c, p: [0, 0.105, -0.2], r: [0.15, 0, 0] },
    { g: ball(0.015), c: 0xf5f5f5, p: [0, 0.2, 0] }]),
  santa_hat: () => mk([
    { g: cone(0.135, 0.32), c: 0xd32f2f, p: [0, 0.28, 0], r: [0.4, 0, 0] },
    { g: cyl(0.15, 0.15, 0.05), c: 0xfafafa, p: [0, 0.125, 0] },
    { g: ball(0.045), c: 0xfafafa, p: [0, 0.427, 0.062] }]),
  chef_hat: () => mk([
    { g: cyl(0.12, 0.12, 0.07), c: 0xfafafa, p: [0, 0.16, 0] },
    { g: ball(1), c: 0xfafafa, p: [0, 0.3, 0], s: [0.17, 0.14, 0.17] },
    { g: ball(0.08), c: 0xf0f0f0, p: [0.1, 0.27, 0] }, { g: ball(0.08), c: 0xf0f0f0, p: [-0.1, 0.27, 0] }, { g: ball(0.08), c: 0xf0f0f0, p: [0, 0.27, -0.1] }]),
  pirate_hat: () => mk([
    { g: ball(1), c: 0x1a1a1a, p: [0, 0.17, 0], s: [0.27, 0.05, 0.18] },
    { g: ball(1), c: 0x242424, p: [0, 0.15, 0], s: [0.16, 0.08, 0.16] },
    { g: ball(0.03), c: 0xf5f5f5, p: [0, 0.17, -0.18] },
    { g: cube(0.1, 0.012, 0.012), c: 0xf5f5f5, p: [0, 0.14, -0.18], r: [0, 0, 0.6] },
    { g: cube(0.1, 0.012, 0.012), c: 0xf5f5f5, p: [0, 0.14, -0.18], r: [0, 0, -0.6] }]),
  viking_helmet: () => mk([
    { g: ball(1), c: 0x9aa3ab, p: [0, 0.09, 0], s: [0.17, 0.11, 0.18] },
    { g: cyl(0.17, 0.17, 0.035), c: 0x6b7280, p: [0, 0.045, 0], s: [1, 1, 1.05] },
    { g: cube(0.025, 0.09, 0.015), c: 0x6b7280, p: [0, -0.005, -0.18] },
    { g: cone(0.035, 0.2), c: 0xf5e6c8, p: [0.2, 0.19, 0], r: [0, 0, -0.9] },
    { g: cone(0.035, 0.2), c: 0xf5e6c8, p: [-0.2, 0.19, 0], r: [0, 0, 0.9] }]),
  headphones: () => mk([
    { g: ring(0.175, 0.013, PI), c: 0x263238, p: [0, -0.005, 0.01] },
    { g: cyl(0.06, 0.06, 0.04), c: 0x37474f, p: [0.17, -0.005, 0.02], r: [0, 0, PI / 2] },
    { g: cyl(0.06, 0.06, 0.04), c: 0x37474f, p: [-0.17, -0.005, 0.02], r: [0, 0, PI / 2] },
    { g: cyl(0.05, 0.05, 0.02), c: 0xff5252, p: [0.19, -0.005, 0.02], r: [0, 0, PI / 2] },
    { g: cyl(0.05, 0.05, 0.02), c: 0xff5252, p: [-0.19, -0.005, 0.02], r: [0, 0, PI / 2] }]),
  sunglasses: () => mk([
    { g: ball(1), c: 0x0a1a3a, p: [0.055, 0.012, -0.165], s: [0.05, 0.035, 0.008] },
    { g: ball(1), c: 0x0a1a3a, p: [-0.055, 0.012, -0.165], s: [0.05, 0.035, 0.008] },
    { g: cube(0.03, 0.008, 0.008), c: 0x111111, p: [0, 0.02, -0.163] },
    { g: cube(0.008, 0.008, 0.12), c: 0x111111, p: [0.105, 0.018, -0.1] },
    { g: cube(0.008, 0.008, 0.12), c: 0x111111, p: [-0.105, 0.018, -0.1] },
    { g: ball(0.008), c: 0xffffff, p: [0.07, 0.025, -0.172] }, { g: ball(0.008), c: 0xffffff, p: [-0.04, 0.025, -0.172] }]),
  bow: () => mk([
    { g: ball(0.024), c: 0xff4081, p: [-0.1, 0.15, -0.06] },
    { g: cone(0.055, 0.1), c: 0xff4081, p: [-0.05, 0.15, -0.06], r: [0, 0, PI / 2] },
    { g: cone(0.055, 0.1), c: 0xf50057, p: [-0.15, 0.15, -0.06], r: [0, 0, -PI / 2] }]),
  flower: () => {
    const parts = [{ g: ball(0.022), c: 0xffeb3b, p: [0.09, 0.172, -0.05] }];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; parts.push({ g: ball(0.024), c: 0xff80ab, p: [0.09 + Math.cos(a) * 0.04, 0.17, -0.05 + Math.sin(a) * 0.04] }); }
    parts.push({ g: cube(0.05, 0.006, 0.02), c: 0x43a047, p: [0.12, 0.155, -0.02], r: [0, 0.5, 0] });
    return mk(parts);
  },
  duck_floatie: () => mk([ // body space
    { g: ring(0.27, 0.075), c: 0xffd54f, p: [0, -0.6, 0], r: [PI / 2, 0, 0] },
    { g: ball(0.085), c: 0xffd54f, p: [0, -0.5, -0.3] },
    { g: cube(0.07, 0.025, 0.05), c: 0xff9800, p: [0, -0.5, -0.38] },
    { g: ball(0.012), c: 0x111111, p: [0.04, -0.48, -0.345] }, { g: ball(0.012), c: 0x111111, p: [-0.04, -0.48, -0.345] },
    { g: cone(0.04, 0.08), c: 0xffd54f, p: [0, -0.52, 0.3], r: [-PI / 2 - 0.4, 0, 0] }]),
  antenna: () => mk([
    { g: cyl(0.028, 0.032, 0.03), c: 0x90a4ae, p: [0, 0.145, 0] },
    { g: cyl(0.007, 0.007, 0.22), c: 0x90a4ae, p: [0, 0.26, 0] },
    { g: ball(0.03), c: 0xff1744, p: [0, 0.385, 0] }]),
  headband: () => mk([
    { g: ring(0.15, 0.014), c: 0x37d67a, p: [0, 0.075, 0], r: [PI / 2, 0, 0], s: [1, 1.1, 1] },
    { g: ball(0.02), c: 0xfff176, p: [0, 0.075, -0.17] }]),
};

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true });
const cache = {};

// Returns { geometry, material, attach: 'head' | 'body', center } for an item id. Shapes are built once and shared.
export function getCosmetic(id) {
  if (!BUILD[id]) return null;
  if (!cache[id]) {
    const geometry = BUILD[id]();
    geometry.computeBoundingBox();
    cache[id] = { geometry, material, attach: id === 'duck_floatie' ? 'body' : 'head', center: geometry.boundingBox.getCenter(new THREE.Vector3()) };
  }
  return cache[id];
}
