import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeSnapshot, encodeSnapshot, isRoute } from '../src/route.js';
import { composeStrokes, followsSketch, joinTraceSections, sampleStroke, sketchRoute, traceSections } from '../src/trace.js';

test('stroke sampling keeps endpoints and gives a corner an editable waypoint', () => {
  assert.equal(sampleStroke([{ x: 1, y: 1 }, { x: 2, y: 2 }]), null);
  const trace = sampleStroke([{ x: 0, y: 0 }, { x: 96, y: 0 }, { x: 96, y: 96 }]);
  assert.deepEqual(trace.samples[0], { x: 0, y: 0 });
  assert.deepEqual(trace.samples.at(-1), { x: 96, y: 96 });
  assert.ok(trace.waypoints.some(index => trace.samples[index].x === 96 && trace.samples[index].y === 0));
});

test('matching sections overlap by one point and retain ordered waypoint selections', () => {
  const points = Array.from({ length: 20 }, (_, n) => [0, n]);
  const sections = traceSections(points, [0, 8, 14, 19]);
  assert.ok(sections.every(section => section.points.length <= 8));
  assert.deepEqual(sections[0].points.at(-1), sections[1].points[0]);
  assert.deepEqual(sections[1].waypoints, [0, 1, 7]);
  assert.equal(sections[1].keepStart, false);
  assert.equal(sections[2].keepStart, true);
});

function match(start, end, keepStart) {
  return {
    keepStart,
    stops: [start, end].map(point => ({ point })),
    route: { legs: [[start, end]], distance: 50, duration: 10 },
  };
}

test('joining removes temporary boundary pins and rejects disconnected roads', () => {
  const a = [37.7, -122.41];
  const b = [37.71, -122.41];
  const c = [37.72, -122.41];
  const d = [37.73, -122.41];
  const result = joinTraceSections([match(a, b, true), match(b, c, false), match(c, d, true)]);
  assert.deepEqual(result.stops.map(stop => stop.point), [a, c, d]);
  assert.deepEqual(result.route.legs[0], [a, b, b, c]);
  assert.equal(result.route.distance, 150);
  assert.ok(isRoute(result.route, 3));
  assert.throws(() => joinTraceSections([match(a, b, true), match(c, d, false)]), /didn’t connect/);
});

test('keeping the sketch preserves its original bends, waypoints, and null drive time in a share link', async () => {
  const stroke = [{ x: 0, y: 0 }, { x: 45, y: 0 }, { x: 45, y: 63 }, { x: 90, y: 63 }];
  const toPoint = ({ x, y }) => [37.8 + y / 50000, -122.42 + x / 50000];
  const trace = sampleStroke(stroke);
  const raw = stroke.map(toPoint);
  const { stops, route } = sketchRoute(raw, trace.samples.map(toPoint), trace);
  assert.equal(route.kind, 'sketch');
  assert.equal(route.duration, null);
  assert.ok(route.distance > 100);
  assert.ok(isRoute(route, stops.length));
  const allVertices = route.legs.flat().map(point => point.join(','));
  assert.ok(raw.every(point => allVertices.includes(point.join(','))));
  assert.deepEqual(await decodeSnapshot(await encodeSnapshot(stops, route)), { version: 1, stops, route });
});

test('a suggested driving route is rejected when it detours away from the pen line', () => {
  const start = [37.8, -122.42];
  const end = [37.802, -122.42];
  const sketch = { legs: [[start, end]], distance: 223 };
  assert.equal(followsSketch({ legs: [[start, [37.801, -122.42004], end]], distance: 224 }, sketch, 16), true);
  assert.equal(followsSketch({ legs: [[start, [37.801, -122.421], end]], distance: 281 }, sketch, 16), false);
});

test('strokes at different zoom levels keep their join and every original vertex', () => {
  const a = [17.35, 78.54];
  const b = [17.354, 78.545];
  const c = [17.35, 78.55];
  const d = [17.47, 78.68];
  const first = { raw: [a, b, c], points: [a, b, c], trace: { segments: [1, 1, 2], waypoints: [0, 1, 2] }, radius: 12 };
  const next = { raw: [c, d], points: [c, d], trace: { segments: [1, 1], waypoints: [0, 1] }, radius: 38 };
  const saved = composeStrokes([first, next]);
  assert.deepEqual(saved.points, [a, b, c, d]);
  assert.deepEqual(saved.sketch.stops.map(stop => stop.point), [a, b, c, d]);
  assert.ok(isRoute(saved.sketch.route, 4));
  assert.deepEqual(saved.radii, [12, 12, 12, 38]);
});

test('long sketches keep all vertices while limiting matching requests and stops', () => {
  const vertices = Array.from({ length: 121 }, (_, i) => [17.35, 78.54 + i * 0.0001234567]);
  const strokes = [];
  for (let index = 0; index < vertices.length - 1; index += 1) {
    const raw = vertices.slice(index, index + 2);
    strokes.push({ raw, points: raw, trace: { segments: [1, 1], waypoints: [0, 1] }, radius: 25 });
  }
  const saved = composeStrokes(strokes);
  assert.equal(saved.points.length, 64);
  assert.equal(saved.sketch.stops.length, 25);
  assert.deepEqual(saved.points[0], vertices[0]);
  assert.deepEqual(saved.points.at(-1), vertices.at(-1));
  assert.equal(new Set(saved.sketch.route.legs.flat().map(String)).size, vertices.length);
});
