import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { directionsSections, routeKml } from '../src/export.js';

const example = JSON.parse(await readFile(new URL('../assets/data/example.json', import.meta.url), 'utf8'));

test('directions links preserve all stops in order and fit the mobile waypoint limit', () => {
  const points = Array.from({ length: 25 }, (_, index) => [37.8 + index / 1000, -122.4]);
  const links = directionsSections(points);
  const total = [];
  for (const [index, { start, end, url }] of links.entries()) {
    const { hostname, pathname, searchParams } = new URL(url);
    const via = searchParams.get('waypoints')?.split('|') ?? [];
    const origin = searchParams.get('origin');
    const destination = searchParams.get('destination');
    assert.equal(hostname, 'www.google.com');
    assert.equal(pathname, '/maps/dir/');
    assert.equal(searchParams.get('api'), '1');
    assert.equal(searchParams.get('dir_action'), 'navigate');
    assert.equal(origin, points[start].join(','));
    assert.equal(destination, points[end].join(','));
    assert.ok(via.length <= 3);
    assert.ok(url.length < 2048);
    if (index === 0) total.push(origin);
    else assert.equal(total.at(-1), origin);
    total.push(...via, destination);
  }
  assert.deepEqual(total, points.map(point => point.join(',')));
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
