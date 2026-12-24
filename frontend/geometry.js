export function inside([x, z], p) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[j],
      [c, d] = p[i];
    if (
      Math.abs((x - a) * (d - b) - (z - b) * (c - a)) < 1e-8 &&
      x >= Math.min(a, c) &&
      x <= Math.max(a, c) &&
      z >= Math.min(b, d) &&
      z <= Math.max(b, d)
    )
      return true;
    if (b > z !== d > z && x < a + ((z - b) * (c - a)) / (d - b)) hit = !hit;
  }
  return hit;
}
const cross = ([x, y], [a, b], [c, d]) => (a - x) * (d - y) - (b - y) * (c - x);
function intersect(a, b, c, d) {
  const test = (a, b, c) =>
    cross(a, b, c) === 0 &&
    c[0] >= Math.min(a[0], b[0]) &&
    c[0] <= Math.max(a[0], b[0]) &&
    c[1] >= Math.min(a[1], b[1]) &&
    c[1] <= Math.max(a[1], b[1]);
  return (
    test(a, b, c) ||
    test(a, b, d) ||
    test(c, d, a) ||
    test(c, d, b) ||
    (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0)
  );
}
export function valid(poly) {
  const n = poly.length;
  if (n < 3 || n > 100) return false;
  let size = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001) return false;
    size += a[0] * b[1] - a[1] * b[0];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (intersect(a, b, poly[j], poly[(j + 1) % n])) return false;
    }
  }
  return Math.abs(size) > 0.0001;
}
export function center(p) {
  const avg = [0, 1].map((i) => p.reduce((s, v) => s + v[i], 0) / p.length);
  if (inside(avg, p)) return avg;
  // Find the midpoint between two horizontal intersections in an L-shaped room.
  const z = (Math.min(...p.map((a) => a[1])) + Math.max(...p.map((a) => a[1]))) / 2,
    xs = [];
  p.forEach(([a, b], i) => {
    const [c, d] = p[(i + 1) % p.length];
    if (b > z !== d > z) xs.push(a + ((c - a) * (z - b)) / (d - b));
  });
  xs.sort((a, b) => a - b);
  return xs.length >= 2 ? [(xs[0] + xs[1]) / 2, z] : p[0];
}
