// The math for posing the player model's arms and head, with no 3D library so it can be tested on its own.
// Quaternions are arrays [x, y, z, w] and vectors are arrays [x, y, z] (the same conventions as three.js).

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qconj = (a) => [-a[0], -a[1], -a[2], a[3]];
export function qrot(q, v) { // turn a vector by a quaternion
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
export function qFromUnitVectors(a, b) { // the shortest turn that takes direction a to direction b
  let r = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + 1, q;
  if (r < 1e-9) { // opposite directions: turn half way around any axis at right angles
    q = Math.abs(a[0]) > Math.abs(a[2]) ? [-a[1], a[0], 0, 0] : [0, -a[2], a[1], 0];
  } else q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], r];
  const n = Math.hypot(q[0], q[1], q[2], q[3]); return q.map((c) => c / n);
}
export function qFromEulerXYZ(x, y, z) { // three.js 'XYZ' order: first X, then Y, then Z (matrix = Rx * Ry * Rz)
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}

// Points one arm at `target`. Returns the shoulder bone's new local rotation `q` and how much to stretch the arm (`f`).
//   P: shoulder position, parentQ: the shoulder's parent's rotation, restQ: the shoulder's resting local rotation,
//   axisLocal: the arm's direction in the shoulder's own space, restLen: the arm's resting length (shoulder to hand)
export function solveArm({ P, parentQ, restQ, axisLocal, restLen, target, minF = 0.55, maxF = 3 }) {
  const qRest = qmul(parentQ, restQ), u0 = qrot(qRest, axisLocal);
  const dx = target[0] - P[0], dy = target[1] - P[1], dz = target[2] - P[2], d = Math.hypot(dx, dy, dz);
  const dir = d > 1e-6 ? [dx / d, dy / d, dz / d] : u0;
  const q = qmul(qconj(parentQ), qmul(qFromUnitVectors(u0, dir), qRest));
  return { q, f: Math.min(maxF, Math.max(minF, d / restLen)) };
}

// Tilts the head about its own center (not its neck). Returns the head bone's new local rotation and how far to move it.
//   cParent: the vector from the neck bone to the head's center, in the bone's parent space
export function headPose({ pitch, roll, restQ, cParent }) {
  const r = qFromEulerXYZ(pitch, 0, roll), rc = qrot(r, cParent);
  return { q: qmul(r, restQ), dp: [cParent[0] - rc[0], cParent[1] - rc[1], cParent[2] - rc[2]] };
}
