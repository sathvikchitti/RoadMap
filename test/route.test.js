import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { closestLeg, coordinatesFromMapsLink, decodeSnapshot, encodeSnapshot, isPoint, parseCoordinates } from '../src/route.js';

const example = JSON.parse(await readFile(new URL('../assets/data/example.json', import.meta.url), 'utf8'));

test('share links preserve every vertex, snapped pin, stop and route metric', async () => {
  const stops = structuredClone(example.stops);
  stops[1].name = 'Café near 海岸';
  const token = await encodeSnapshot(stops, example.route);
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(await decodeSnapshot(token), { version: 1, stops, route: example.route });
});

test('rejects incomplete share links and routes with missing legs', async () => {
  const token = await encodeSnapshot(example.stops, example.route);
  await assert.rejects(decodeSnapshot(token.slice(0, -12)));
  await assert.rejects(encodeSnapshot(example.stops, { ...example.route, legs: [] }));
});

test('map waypoints are inserted according to the closest route segment', () => {
  const paths = [
    [{ x: 0, y: 0 }, { x: 0, y: 5 }, { x: 20, y: 5 }],
    [{ x: 20, y: 5 }, { x: 40, y: 8 }],
  ];
  assert.equal(closestLeg({ x: 15, y: 6 }, paths), 0);
  assert.equal(closestLeg({ x: 25, y: 6 }, paths), 1);
});

test('recognizes coordinate input and detects out-of-range coordinates', () => {
  assert.deepEqual(parseCoordinates('37.795373, -122.394024'), [37.795373, -122.394024]);
  assert.equal(isPoint(parseCoordinates('91, 12')), false);
  assert.equal(parseCoordinates('Ferry Building'), null);
});

test('Google Maps links use the selected coordinates instead of the viewport center', () => {
  assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/search/?api=1&query=17.356%2C78.548'), [17.356, 78.548]);
  assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/place/Park/@17.2,78.2,15z/data=!3m1!4b1!3d17.356!4d78.548'), [17.356, 78.548]);
  assert.equal(coordinatesFromMapsLink('https://www.google.com/maps/@17.2,78.2,15z'), null);
  assert.equal(coordinatesFromMapsLink('https://maps.app.goo.gl/example'), null);
  assert.equal(coordinatesFromMapsLink('https://www.google.com.example/maps/search/?query=17.356,78.548'), null);
});
