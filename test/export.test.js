import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { directionsUrl, routeKml } from '../src/export.js';

const example = JSON.parse(await readFile(new URL('../assets/data/example.json', import.meta.url), 'utf8'));

test('one Google Maps link preserves endpoints and stays within the mobile waypoint limit', () => {
  const points = Array.from({ length: 25 }, (_, index) => [37.8 + index / 1000, -122.4]);
  const url = new URL(directionsUrl(points));
  assert.equal(url.hostname, 'www.google.com');
  assert.equal(url.pathname, '/maps/dir/');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.has('dir_action'), false);
  assert.equal(url.searchParams.get('origin'), points[0].join(','));
  assert.equal(url.searchParams.get('destination'), points.at(-1).join(','));
  assert.deepEqual(url.searchParams.get('waypoints').split('|'), [6, 12, 18].map(index => points[index].join(',')));
});

test('directions retain a detour that evenly spaced stops would skip', () => {
  const points = Array.from({ length: 9 }, (_, i) => [17, 78 + i / 100]);
  points[1] = [17.03, 78.01];
  const stops = new URL(directionsUrl(points)).searchParams.get('waypoints').split('|');
  assert.equal(stops[0], '17.03,78.01');
  assert.equal(stops.length, 3);
});

test('a short Google Maps route includes every intermediate stop', () => {
  const points = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]];
  const waypointParam = route => new URL(directionsUrl(route)).searchParams.get('waypoints');
  assert.equal(waypointParam(points), '2,2|3,3|4,4');
  assert.equal(waypointParam([points[0], points.at(-1)]), null);
});

test('KML records every coordinate and pin from a saved route', () => {
  const { stops, route } = structuredClone(example);
  stops[0].name = 'Café & <view> "A"\u0000';
  stops[0].point = [37.831, -122.482];
  const kml = routeKml(stops, route);
  const place = ([lat, lng]) => `${lng},${lat}`;
  const geometry = [...kml.matchAll(/<LineString>.*?<coordinates>(.*?)<\/coordinates><\/LineString>/g)].map(match => match[1]);
  const pins = [...kml.matchAll(/<Point><coordinates>(.*?)<\/coordinates><\/Point>/g)].map(match => match[1]);
  assert.deepEqual(geometry.flatMap(line => line.split(' ')), route.legs.flat().map(place));
  assert.deepEqual(pins, stops.map(stop => place(stop.point)));
  assert.ok(kml.includes('Café &amp; &lt;view&gt; &quot;A&quot;'));
  assert.ok(!kml.includes('\u0000'));
  assert.ok(!kml.includes('<MultiGeometry>'));
});

test('KML uses one route feature for disconnected legs without adding connecting roads', () => {
  const route = { kind: 'sketch', legs: [[[1, 2], [3, 4]], [[5, 6], [7, 8]]] };
  const kml = routeKml([], route);
  assert.equal(kml.match(/<Placemark>/g).length, 1);
  assert.match(kml, /<MultiGeometry>/);
  assert.deepEqual([...kml.matchAll(/<coordinates>([^<]+)<\/coordinates>/g)].map(match => match[1]), ['2,1 4,3', '6,5 8,7']);
});
