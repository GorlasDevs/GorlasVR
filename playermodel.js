import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { solveArm, headPose } from './armpose.js';

// The player model: a rigged gorilla from models/player.glb.
//  - Your head follows the headset (it tilts about its own center).
//  - Each arm turns toward a hand and stretches to reach it, so the arms always meet your controllers.
//  - The fur color can be changed (the COLOR button, infection...).
//  - Cosmetics (hats and so on) attach to the head, so they follow it.
// The model is scaled so its head is as big as the old procedural gorilla's head (HEAD_RADIUS).

const HEAD_RADIUS = 0.15;
const FUR_BOOST = 1.55; // the fur texture is mid-gray, so the color is brightened to look like the color you picked

const isBone = (o) => !!o && o.isBone;
const wpos = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
const wquat = (o) => { const q = new THREE.Quaternion(); o.matrixWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3()); return q; };

// Loads and prepares the model once. Returns null-safe data used to make a copy for every player.
export async function loadPlayerModel(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene; root.updateMatrixWorld(true);
  const skinned = []; root.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  if (!skinned.length) throw new Error('player model has no skinned meshes');
  // The file's saved "bind pose" is offset from the pose it is shown in, which would make it swing around the wrong points.
  // Rebuilding the bind pose from the shown pose fixes that.
  for (const m of skinned) m.skeleton.calculateInverses();
  const skeleton = skinned[0].skeleton, bones = skeleton.bones;

  // ----- find the head and the two arms by how the skeleton is built -----
  const hips = bones.find((b) => !isBone(b.parent));
  const kids = hips.children.filter(isBone);
  const headBone = kids.slice().sort((a, b) => wpos(b).y - wpos(a).y)[0];            // the highest child bone is the head
  const shoulders = kids.filter((b) => b !== headBone).sort((a, b) => wpos(b).x - wpos(a).x); // [right (+x), left (-x)]
  if (shoulders.length !== 2) throw new Error('expected two arms on the player model');
  const handOf = (s) => { let b = s; while (b.children.filter(isBone).length === 1) b = b.children.find(isBone); return b; }; // the wrist, where the fingers start

  // ----- the head's center and size, from the biggest mesh that is moved by the head bone -----
  const headIndex = bones.indexOf(headBone);
  let best = null;
  for (const m of skinned) {
    const idx = m.geometry.attributes.skinIndex, wgt = m.geometry.attributes.skinWeight, pos = m.geometry.attributes.position;
    let headCount = 0; for (let i = 0; i < idx.count; i++) if (idx.getX(i) === headIndex && wgt.getX(i) > 0.8) headCount++;
    if (headCount < idx.count * 0.8) continue;
    const box = new THREE.Box3(); const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
    const size = box.getSize(new THREE.Vector3()), vol = size.x * size.y * size.z;
    if (!best || vol > best.vol) best = { vol, center: box.getCenter(new THREE.Vector3()), radius: (size.x + size.y + size.z) / 6 };
  }
  const headCenter = best ? best.center : wpos(headBone).add(new THREE.Vector3(0, 0.44, 0));
  const K = HEAD_RADIUS / (best ? best.radius : 0.5);

  // ----- merge the 27 parts into a few meshes (one per material), so each player costs few draw calls -----
  let furMaterial = null;
  try {
    const groups = new Map();
    for (const m of skinned) {
      const mat = m.material, key = [mat.color.getHexString(), mat.map ? 'tex' : 'flat', mat.roughness].join('|');
      if (!groups.has(key)) groups.set(key, { material: mat, geos: [], verts: 0 });
      const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); // put every part where it stands, so they can share one set of bones
      const grp = groups.get(key); grp.geos.push(g); grp.verts += g.attributes.position.count;
    }
    const merged = [];
    for (const grp of groups.values()) {
      const sm = new THREE.SkinnedMesh(mergeGeometries(grp.geos), grp.material);
      sm.bind(skeleton, new THREE.Matrix4()); sm.frustumCulled = false; // the arms stretch, so the resting box would be wrong
      merged.push({ sm, grp });
    }
    // the fur is the biggest textured material (the model's body color)
    furMaterial = merged.filter((m) => m.grp.material.map).sort((a, b) => b.grp.verts - a.grp.verts)[0].grp.material;
    for (const m of skinned) m.parent.remove(m);
    for (const { sm } of merged) root.add(sm);
  } catch (e) {
    furMaterial = skinned.map((m) => m.material).filter((m) => m.map)[0] || skinned[0].material; // unmerged still works, just slower
    for (const m of skinned) m.frustumCulled = false;
  }
  root.updateMatrixWorld(true);

  // ----- resting data the posing needs (bones are remembered by their order in the skeleton, so copies can find them) -----
  const list = []; root.traverse((o) => { if (isBone(o)) list.push(o); });
  const armData = shoulders.map((s) => {
    const h = handOf(s), q = wquat(s), toHand = wpos(h).sub(wpos(s)), len = toHand.length();
    const axis = toHand.divideScalar(len).applyQuaternion(q.clone().invert());       // the arm's direction in the shoulder's own space
    return { s: list.indexOf(s), h: list.indexOf(h), restQ: s.quaternion.toArray().slice(0, 4), axisLocal: axis.toArray(), restLen: len };
  });
  const headRest = {
    bone: list.indexOf(headBone), restQ: headBone.quaternion.toArray().slice(0, 4), restPos: headBone.position.toArray(),
    cParent: headCenter.clone().sub(wpos(headBone)).applyQuaternion(wquat(headBone.parent).invert()).toArray(),   // neck to head center, in the neck's parent space
    cLocal: headCenter.clone().sub(wpos(headBone)).applyQuaternion(wquat(headBone).invert()).toArray(),           // the same, in the neck's own space
  };
  return { root, list, armData, headRest, K, headCenter, furMaterial };
}

// A copy of the model for one player. Same shape as the procedural gorilla, so the rest of the game uses it the same way.
export function createGlbGorilla(template, color) {
  const model = cloneSkinned(template.root);
  const list = []; model.traverse((o) => { if (isBone(o)) list.push(o); });
  const fur = template.furMaterial.clone();                                   // each player gets their own fur color
  model.traverse((o) => { if (o.isSkinnedMesh) { o.frustumCulled = false; if (o.material === template.furMaterial) o.material = fur; } });

  const all = new THREE.Group(), root = new THREE.Group(), scaled = new THREE.Group();
  scaled.scale.setScalar(template.K); scaled.position.copy(template.headCenter).multiplyScalar(-template.K); // the head's center sits at the root's origin
  scaled.add(model); root.add(scaled); all.add(root);

  const headBone = list[template.headRest.bone];
  const head = new THREE.Object3D();                                          // hats attach here: at the head's center, real-world size
  head.position.fromArray(template.headRest.cLocal); head.scale.setScalar(1 / template.K);
  headBone.add(head);

  const g = {
    glb: true, all, root, head, fur, chest: fur, arms: [], fists: [], shoulders: [], cosmetics: [], layer: null,
    pose: {
      K: template.K, headBone, headRest: template.headRest, headRestPos: new THREE.Vector3().fromArray(template.headRest.restPos),
      arms: template.armData.map((a) => ({ S: list[a.s], H: list[a.h], ...a })),
    },
  };
  setGlbColor(g, color);
  return g;
}

export function setGlbColor(g, color) { g.fur.color.copy(color).multiplyScalar(FUR_BOOST); }

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _dp = new THREE.Vector3(), _ds = new THREE.Vector3();
const _pq = new THREE.Quaternion(), _right = new THREE.Vector3(), _t = new THREE.Vector3();

// Same job as updateGorilla for the procedural gorilla: head at `head`, facing `yaw`, arms reaching `pa` and `pb`.
export function poseGlbGorilla(g, head, yaw, pitch, roll, pa, pb) {
  const d = g.pose;
  g.root.position.copy(head); g.root.rotation.y = yaw;
  // the head turns about its own center
  const hp = headPose({ pitch, roll, restQ: d.headRest.restQ, cParent: d.headRest.cParent });
  d.headBone.quaternion.set(hp.q[0], hp.q[1], hp.q[2], hp.q[3]);
  d.headBone.position.set(d.headRestPos.x + hp.dp[0], d.headRestPos.y + hp.dp[1], d.headRestPos.z + hp.dp[2]);
  g.all.updateMatrixWorld(true);
  _inv.copy(g.all.matrixWorld).invert();                                     // do everything in the model's own space
  // the hand that is further to the gorilla's right uses its right arm
  _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const da = _t.copy(pa).sub(head).dot(_right), db = _t.copy(pb).sub(head).dot(_right);
  const targets = da >= db ? [pa, pb] : [pb, pa];
  d.arms.forEach((a, i) => {
    a.S.quaternion.fromArray(a.restQ); a.S.scale.set(1, 1, 1); a.H.scale.set(1, 1, 1);
    _m.multiplyMatrices(_inv, a.S.matrixWorld); _p.setFromMatrixPosition(_m);                 // shoulder position
    _m.multiplyMatrices(_inv, a.S.parent.matrixWorld); _m.decompose(_dp, _pq, _ds);           // its parent's rotation
    const t = targets[i];
    const r = solveArm({ P: [_p.x, _p.y, _p.z], parentQ: [_pq.x, _pq.y, _pq.z, _pq.w], restQ: a.restQ, axisLocal: a.axisLocal, restLen: a.restLen * d.K, target: [t.x, t.y, t.z] });
    a.S.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]);
    a.S.scale.set(1, 1, r.f); a.H.scale.set(1, 1, 1 / r.f);                                   // stretch the arm, but not the hand
  });
}
