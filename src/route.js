export const MAX_STOPS = 25;

const MAX_SNAPSHOT_BYTES = 8_000_000;

export function isPoint(point) {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
    && Math.abs(point[0]) <= 90 && Math.abs(point[1]) <= 180;
}

const fromGeoJSON = ([lng, lat]) => [lat, lng];

export function fromOSRM(result, count) {
  const route = result.routes?.[0];
  if (result.code !== 'Ok' || route?.legs?.length !== count - 1 || result.waypoints?.length !== count) {
    throw new Error('No driving route found. Move a pin closer to a drivable road and try again.');
  }

  const legs = route.legs.map(leg => {
    const points = [];
    for (const step of leg.steps) {
      for (const coordinate of step.geometry.coordinates) {
        const point = fromGeoJSON(coordinate);
        const previous = points.at(-1);
        if (point[0] !== previous?.[0] || point[1] !== previous?.[1]) points.push(point);
      }
    }
    return points;
  });

  const converted = {
    legs,
    snapped: result.waypoints.map(waypoint => fromGeoJSON(waypoint.location)),
    roads: result.waypoints.map(waypoint => waypoint.name || ''),
    distance: route.distance,
    duration: route.duration,
  };
  if (!isRoute(converted, count)) throw new Error('The routing service returned an incomplete route.');
  return converted;
}

export function isRoute(route, count) {
  return Array.isArray(route?.legs) && route.legs.length === count - 1
    && route.legs.every(leg => Array.isArray(leg) && leg.length > 0 && leg.every(isPoint))
    && Array.isArray(route.snapped) && route.snapped.length === count && route.snapped.every(isPoint)
    && Number.isFinite(route.distance) && route.distance >= 0
    && (route.kind === 'sketch' ? route.duration === null : Number.isFinite(route.duration) && route.duration >= 0);
}

function isSnapshot(snapshot) {
  const stops = snapshot?.stops;
  return snapshot?.version === 1 && Array.isArray(stops) && stops.length >= 2 && stops.length <= MAX_STOPS
    && stops.every(stop => isPoint(stop?.point) && typeof stop.name === 'string'
      && typeof stop.detail === 'string' && typeof stop.manual === 'boolean')
    && isRoute(snapshot.route, stops.length);
}

export async function encodeSnapshot(stops, route) {
  const { legs, snapped, distance, duration, kind } = route;
  const snapshot = { version: 1, stops, route: { legs, snapped, distance, duration, kind } };
  if (!isSnapshot(snapshot)) throw new Error('The route is incomplete.');
  const source = new TextEncoder().encode(JSON.stringify(snapshot));
  if (source.byteLength > MAX_SNAPSHOT_BYTES) throw new Error('This route is too large for a share link.');
  const stream = new Blob([source]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function decodeSnapshot(token) {
  if (token.length > MAX_SNAPSHOT_BYTES || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('Invalid route link.');
  const binary = atob(token.replaceAll('-', '+').replaceAll('_', '/'));
  const data = Uint8Array.from(binary, char => char.charCodeAt(0));
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let json = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > MAX_SNAPSHOT_BYTES) {
      await reader.cancel();
      throw new Error('This route link is too large.');
    }
    json += decoder.decode(value, { stream: true });
  }

  const snapshot = JSON.parse(json + decoder.decode());
  if (!isSnapshot(snapshot)) throw new Error('Invalid route link.');
  return snapshot;
}

export function coordinateName(point) {
  return point.map(value => value.toFixed(5)).join(', ');
}

export function parseCoordinates(query) {
  const match = query.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  return match ? match.slice(1).map(Number) : null;
}

export function coordinatesFromMapsLink(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || !/^(?:www\.|maps\.)?google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/i.test(url.hostname)) return null;
  if (!/^\/maps(?:\/|$)/.test(url.pathname) && !url.hostname.startsWith('maps.')) return null;
  for (const parameter of ['query', 'q']) {
    const point = parseCoordinates(url.searchParams.get(parameter)?.trim() ?? '');
    if (isPoint(point)) return point;
  }
  // A /place URL may name a selected location separately from its @viewport center.
  if (!/^\/maps\/place\//.test(url.pathname)) return null;
  const matches = [...url.pathname.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  if (matches.length !== 1) return null;
  const point = matches[0].slice(1).map(Number);
  return isPoint(point) ? point : null;
}

export function closestLeg(point, paths) {
  let nearestLeg = 0;
  let nearestDistance = Infinity;

  for (const [index, path] of paths.entries()) {
    for (let end = 0; end < path.length; end += 1) {
      const start = path[Math.max(0, end - 1)];
      const dx = path[end].x - start.x;
      const dy = path[end].y - start.y;
      const length = dx * dx + dy * dy;
      const ratio = length ? ((point.x - start.x) * dx + (point.y - start.y) * dy) / length : 0;
      const t = Math.max(0, Math.min(1, ratio));
      const distance = (point.x - start.x - t * dx) ** 2 + (point.y - start.y - t * dy) ** 2;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestLeg = index;
      }
    }
  }
  return nearestLeg;
}
