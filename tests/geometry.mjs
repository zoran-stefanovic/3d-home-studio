import assert from 'node:assert/strict';
import { valid, inside, center } from '../frontend/geometry.js';
import { readPlan } from '../frontend/plan.js';
const poly = [
  [0, 0],
  [6, 0],
  [6, 1],
  [1, 1],
  [1, 5],
  [0, 5],
];
assert(valid(poly));
assert(inside(center(poly), poly));
assert(inside([1, 4], poly));
assert(!inside([2, 4], poly));
assert(
  !valid([
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
  ]),
);
const plan = {
  version: 1,
  levels: [{ name: 'Ground floor', y: 0, cut: 1.55 }],
  rooms: [{ name: 'Example', poly, level: 0 }],
};
const read = () => readPlan({ asset: { extras: { woning3d_studio: plan } } });
assert.equal(read().rooms[0].level, 'f0');
plan.rooms[0].level = 1;
assert.equal(read(), null);
console.log('OK');
