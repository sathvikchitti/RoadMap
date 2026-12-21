const GOOGLE_DIRECTIONS_URL = 'https://www.google.com/maps/dir/';
const MOBILE_WAYPOINT_LIMIT = 3;
const directionsPoint = point => point.join(',');
const kmlPoint = ([lat, lng]) => `${lng},${lat}`;
const xmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

function xmlText(value) {
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, char => xmlEntities[char]);
}

export function directionsUrl(points) {
  const end = points.length - 1;
  const count = Math.min(end - 1, MOBILE_WAYPOINT_LIMIT);
  const waypoints = Array.from({ length: count }, (_, index) => points[Math.round((index + 1) * end / (count + 1))]);
  const url = new URL(GOOGLE_DIRECTIONS_URL);
  url.search = new URLSearchParams({
    api: '1',
    origin: directionsPoint(points[0]),
    destination: directionsPoint(points[end]),
    travelmode: 'driving',
    dir_action: 'navigate',
  });
  if (waypoints.length) url.searchParams.set('waypoints', waypoints.map(directionsPoint).join('|'));
  return url.href;
}

export function routeKml(stops, route) {
  const label = route.kind === 'sketch' ? 'Drawn route' : 'Driving route';
  const color = route.kind === 'sketch' ? 'ff4b5828' : 'ff3a57ef';
  const lines = [];
  for (const leg of route.legs) {
    const line = lines.at(-1);
    const last = line?.at(-1);
    if (last?.[0] === leg[0][0] && last[1] === leg[0][1]) {
      for (const point of leg) line.push(point);
    } else {
      lines.push([...leg]);
    }
  }
  const geometry = lines.map(line => {
    const points = line.length === 1 ? [line[0], line[0]] : line;
    return `<LineString><tessellate>1</tessellate><coordinates>${points.map(kmlPoint).join(' ')}</coordinates></LineString>`;
  }).join('\n');
  const routeGeometry = lines.length > 1 ? `<MultiGeometry>\n${geometry}\n</MultiGeometry>` : geometry;
  const pins = stops.map((stop, index) => {
    const role = index === 0 ? 'Start' : index === stops.length - 1 ? 'Destination' : `Waypoint ${index}`;
    const description = stop.detail ? `\n<description>${xmlText(stop.detail)}</description>` : '';
    return `<Placemark><name>${role} · ${xmlText(stop.name)}</name>${description}
<Point><coordinates>${kmlPoint(stop.point)}</coordinates></Point></Placemark>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
<name>RoadMap ${label}</name>
<Style id="route"><LineStyle><color>${color}</color><width>5</width></LineStyle></Style>
<Placemark><name>${label}</name><styleUrl>#route</styleUrl>
${routeGeometry}</Placemark>
${pins}
</Document>
</kml>
`;
}
