// Small collision helpers with no 3D library needed, so they are easy to test.

// Finds the closest point of a convex polygon to a point, in "radius, height" space.
// poly: corners [radius, height] in counter-clockwise order. res receives { cx, cy, dist, inside }.
// Spinning the polygon around the vertical axis gives a tree trunk (rectangle) or a cone (triangle).
export function closestInPoly(poly, px, py, res) {
  let inside = true;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]) < 0) { inside = false; break; }
  }
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (inside && a[0] === 0 && b[0] === 0) continue; // the center line is not a surface you can leave through
    const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
    const t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * ex + (py - a[1]) * ey) / l2)) : 0;
    const cx = a[0] + ex * t, cy = a[1] + ey * t, d2 = (px - cx) ** 2 + (py - cy) ** 2;
    if (d2 < best) { best = d2; res.cx = cx; res.cy = cy; }
  }
  res.dist = Math.sqrt(best); res.inside = inside;
  return res;
}

// How a sphere at (d, y) in radius/height space must move to get out of a polygon of revolution.
// Returns [pushRadius, pushY] or null if it does not touch.
export function pushOutOfPoly(poly, d, y, r, res = {}) {
  closestInPoly(poly, d, y, res);
  const L = Math.max(res.dist, 1e-6);
  if (res.inside) return [(res.cx - d) / L * (L + r), (res.cy - y) / L * (L + r)];
  if (res.dist < r) return [(d - res.cx) / L * (r - L), (y - res.cy) / L * (r - L)];
  return null;
}

// Pond depth profile: a smooth bowl, 0 at the rim.
export function pondDepthAt(d, radius, depth) {
  if (d >= radius) return 0;
  const t = d / radius;
  return -depth * (1 - t * t);
}
