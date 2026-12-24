import { valid } from './geometry.js';

// Optional layout in glTF asset.extras. Import no entity or area IDs.
export function readPlan(doc) {
  const p = doc.asset?.extras?.woning3d_studio;
  if (!p || p.version !== 1) return null;
  const okName = (v) => typeof v === 'string' && v.trim() && v.length <= 100;
  const okNum = (v) => Number.isFinite(v) && Math.abs(v) <= 10000;
  if (
    !Array.isArray(p.levels) ||
    !p.levels.length ||
    p.levels.length > 32 ||
    !Array.isArray(p.rooms) ||
    p.rooms.length > 300
  )
    return null;
  const levels = [],
    rooms = [];
  for (const l of p.levels) {
    if (!okName(l?.name) || !okNum(l.y) || !okNum(l.cut) || l.cut < 0.1) return null;
    levels.push({ id: 'f' + levels.length, name: l.name, y: l.y, cut: l.cut });
  }
  for (const r of p.rooms) {
    if (
      !okName(r?.name) ||
      !Number.isInteger(r.level) ||
      !levels[r.level] ||
      !Array.isArray(r.poly) ||
      r.poly.length > 100 ||
      !r.poly.every((pt) => Array.isArray(pt) && pt.length === 2 && pt.every(okNum)) ||
      !valid(r.poly)
    )
      return null;
    rooms.push({
      id: 'r' + rooms.length,
      name: r.name,
      level: levels[r.level].id,
      poly: r.poly,
      area: '',
    });
  }
  return { levels, rooms };
}

export async function exportPlan(file, { levels, rooms }) {
  const head = new DataView(await file.slice(0, 20).arrayBuffer());
  const start = 20 + head.getUint32(12, true);
  const doc = JSON.parse(await file.slice(20, start).text());
  doc.asset.extras = {
    ...doc.asset.extras,
    woning3d_studio: {
      version: 1,
      levels: levels.map(({ name, y, cut }) => ({ name, y, cut })),
      rooms: rooms.map(({ name, level, poly }) => ({
        name,
        level: levels.findIndex((l) => l.id === level),
        poly,
      })),
    },
  };
  const body = new TextEncoder().encode(JSON.stringify(doc));
  const padding = ' '.repeat((4 - (body.length % 4)) % 4);
  const size = body.length + padding.length;
  if (20 + size + file.size - start > 64 * 1024 * 1024)
    throw Error('Adding this layout would exceed the 64 MiB model limit.');
  head.setUint32(8, 20 + size + file.size - start, true);
  head.setUint32(12, size, true);
  return new Blob([head, body, padding, file.slice(start)], { type: 'model/gltf-binary' });
}
