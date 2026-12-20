import { MAX_STOPS, coordinateName, fromOSRM, isPoint } from './route.js';

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function sampleStroke(stroke, minimumLength = 26) {
  if (stroke.length < 2) return null;
  const lengths = [0];
  for (let i = 1; i < stroke.length; i += 1) lengths.push(lengths[i - 1] + distance(stroke[i - 1], stroke[i]));
  const total = lengths.at(-1);
  if (total < minimumLength) return null;

  const intervals = Math.max(4, Math.min(48, Math.ceil(total / 8)));
  const segments = [];
  let segment = 1;
  const samples = Array.from({ length: intervals + 1 }, (_, index) => {
    const offset = total * index / intervals;
    while (lengths[segment] < offset && segment < stroke.length - 1) segment += 1;
    const start = stroke[segment - 1];
    const end = stroke[segment];
    const size = lengths[segment] - lengths[segment - 1];
    const t = size ? (offset - lengths[segment - 1]) / size : 0;
    segments.push(segment);
    return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
  });
  return { samples, segments, waypoints: chooseWaypoints(samples, total / intervals) };
}

function evenlySpaced(values, count) {
  if (values.length <= count) return values;
  return Array.from({ length: count }, (_, index) => values[Math.round((index + 0.5) * values.length / count - 0.5)]);
}

export function composeStrokes(strokes) {
  const raw = [];
  const candidates = [];
  for (const { raw: vertices, points, trace, radius } of strokes) {
    const continuing = raw.length > 0;
    const offset = continuing ? raw.length - 1 : 0;
    raw.push(...vertices.slice(continuing ? 1 : 0));
    const waypoints = new Set(trace.waypoints);
    for (let index = continuing ? 1 : 0; index < points.length; index += 1) {
      candidates.push({ point: points[index], segment: offset + trace.segments[index], waypoint: waypoints.has(index), radius });
    }
  }

  const interior = candidates.slice(1, -1);
  const anchors = new Set([candidates[0], ...evenlySpaced(interior.filter(item => item.waypoint), MAX_STOPS - 2), candidates.at(-1)]);
  const useful = interior.filter((item, index) => {
    if (anchors.has(item)) return false;
    if (index % 2 === 0) return true;
    const before = candidates[index].point;
    const after = candidates[index + 2].point;
    const extraDistance = metersBetween(before, item.point) + metersBetween(item.point, after) - metersBetween(before, after);
    return extraDistance > Math.min(item.radius, 10) / 4;
  });
  const samples = new Set([...anchors, ...evenlySpaced(useful, 64 - anchors.size)]);
  const points = [];
  const segments = [];
  const waypoints = [];
  const radii = [];
  for (const candidate of candidates) {
    if (!samples.has(candidate)) continue;
    if (anchors.has(candidate)) waypoints.push(points.length);
    points.push(candidate.point);
    segments.push(candidate.segment);
    radii.push(candidate.radius);
  }
  return { sketch: sketchRoute(raw, points, { segments, waypoints }), points, waypoints, radii, radius: Math.max(...radii) };
}

function chooseWaypoints(samples, spacing) {
  const last = samples.length - 1;
  const endGap = Math.max(2, Math.ceil(24 / spacing));
  const candidates = [];
  for (let index = endGap; index <= last - endGap; index += 1) {
    const a = samples[index - 1];
    const b = samples[index];
    const c = samples[index + 1];
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    const cosine = dot / (distance(a, b) * distance(b, c));
    if (cosine < 0.77) candidates.push({ index, cosine });
  }

  const chosen = [0, last];
  for (const { index } of candidates.sort((a, b) => a.cosine - b.cosine)) {
    if (chosen.length === MAX_STOPS) break;
    if (chosen.every(existing => Math.abs(existing - index) >= endGap)) chosen.push(index);
  }
  chosen.sort((a, b) => a - b);
  const waypoints = [0];
  for (let i = 1; i < chosen.length; i += 1) {
    const start = chosen[i - 1];
    const end = chosen[i];
    const parts = Math.ceil((end - start) * spacing / 125);
    for (let part = 1; part < parts && waypoints.length + chosen.length - i < MAX_STOPS; part += 1) {
      waypoints.push(Math.round(start + (end - start) * part / parts));
    }
    waypoints.push(end);
  }
  if (waypoints.length === 2) waypoints.splice(1, 0, Math.round(last / 2));
  return [...new Set(waypoints)];
}

function metersBetween(first, second) {
  const longitudeScale = Math.cos(first[0] * Math.PI / 180);
  const delta = ((second[1] - first[1] + 540) % 360) - 180;
  return Math.hypot(first[0] - second[0], delta * longitudeScale) * 111_195;
}

export function sketchRoute(raw, points, { segments, waypoints }) {
  const snapped = waypoints.map(index => points[index]);
  const stops = snapped.map((point, index) => ({
    point,
    name: index === 0 ? 'Drawn start' : index === snapped.length - 1 ? 'Drawn destination' : 'Drawn waypoint',
    detail: coordinateName(point),
    manual: true,
  }));
  const legs = waypoints.slice(1).map((end, index) => {
    const start = waypoints[index];
    return [points[start], ...raw.slice(segments[start], segments[end]), points[end]];
  });
  const distance = raw.slice(1).reduce((total, point, index) => total + metersBetween(raw[index], point), 0);
  return { stops, route: { kind: 'sketch', legs, snapped, distance, duration: null } };
}

export function followsSketch(route, sketch, radius) {
  if (route.distance > sketch.distance * 1.35 + 2 * radius) return false;
  const reference = sketch.legs.flat();
  const origin = reference[0];
  const longitudeScale = Math.cos(origin[0] * Math.PI / 180);
  const project = ([lat, lng]) => ({
    x: (((lng - origin[1] + 540) % 360) - 180) * longitudeScale * 111_195,
    y: (lat - origin[0]) * 111_195,
  });
  const path = reference.map(project);
  const tolerance = Math.max(30, radius * 2);
  const maxDistance = tolerance * tolerance;
  function nearPath(point) {
    for (let index = 1; index < path.length; index += 1) {
      const a = path[index - 1];
      const b = path[index];
      if (Math.max(a.x, b.x) + tolerance < point.x || Math.min(a.x, b.x) - tolerance > point.x
        || Math.max(a.y, b.y) + tolerance < point.y || Math.min(a.y, b.y) - tolerance > point.y) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = dx ** 2 + dy ** 2;
      const ratio = length ? ((point.x - a.x) * dx + (point.y - a.y) * dy) / length : 0;
      const t = Math.max(0, Math.min(1, ratio));
      if ((point.x - a.x - t * dx) ** 2 + (point.y - a.y - t * dy) ** 2 <= maxDistance) return true;
    }
    return false;
  }
  return route.legs.every(leg => leg.every(point => nearPath(project(point))));
}

export function traceResult(result, waypoints, points, radius) {
  const match = result.matchings?.[0];
  const snapped = waypoints.map(index => result.tracepoints?.[index]);
  const nearStroke = result.tracepoints?.filter((point, index) => {
    if (!point || !points[index]) return false;
    const [lng, lat] = point.location;
    return metersBetween(points[index], [lat, lng]) <= radius * 1.6;
  }).length ?? 0;
  if (result.code !== 'Ok' || result.matchings?.length !== 1
    || nearStroke < points.length * 0.8 || snapped.some(point => !point || point.matchings_index !== 0)) {
    throw new Error('Couldn’t follow that stroke on connected driving roads. Zoom in and trace closer to the road.');
  }

  const route = fromOSRM({ code: 'Ok', routes: [match], waypoints: snapped }, waypoints.length);
  const stops = route.snapped.map((point, index) => ({
    point,
    name: route.roads[index] || 'Drawn pin',
    detail: coordinateName(point),
    manual: true,
  }));
  return { route, stops };
}

export function traceSections(points, waypoints, radii) {
  const sections = [];
  const stride = 7;
  for (let start = 0; start < points.length - 1; start += stride) {
    const end = Math.min(start + stride, points.length - 1);
    const selected = waypoints.filter(index => index > start && index < end);
    sections.push({
      points: points.slice(start, end + 1),
      waypoints: [start, ...selected, end].map(index => index - start),
      keepStart: waypoints.includes(start),
      radius: radii ? Math.max(...radii.slice(start, end + 1)) : undefined,
    });
  }
  return sections;
}

export function joinTraceSections(matches) {
  const stops = [];
  const route = { legs: [], snapped: [], distance: 0, duration: 0 };
  for (const [index, match] of matches.entries()) {
    const first = match.stops[0].point;
    if (index) {
      const previous = stops.at(-1).point;
      if (metersBetween(first, previous) > 3) throw new Error('The traced roads didn’t connect. Zoom in and trace closer to the center of the road.');
    }
    if (index && !match.keepStart) {
      stops.pop();
      route.legs.at(-1).push(...match.route.legs[0]);
      route.legs.push(...match.route.legs.slice(1));
    } else {
      if (index) {
        // Use the earlier section's endpoint to join the visible line and keep the pin in place.
        match.route.legs[0].unshift(stops.at(-1).point);
      }
      route.legs.push(...match.route.legs);
    }
    stops.push(...match.stops.slice(index ? 1 : 0));
    route.distance += match.route.distance;
    route.duration += match.route.duration;
  }
  route.snapped = stops.map(stop => stop.point);
  return { stops, route };
}

export function matchUrl(endpoint, points, waypoints, radius) {
  if (!points.every(isPoint)) throw new Error('Keep the pen stroke within the visible map.');
  const coordinates = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const url = new URL(coordinates, endpoint);
  url.search = new URLSearchParams({
    overview: 'false', geometries: 'geojson', steps: 'true', generate_hints: 'false', gaps: 'ignore',
    waypoints: waypoints.join(';'), radiuses: points.map(() => radius).join(';'),
  });
  return url;
}
