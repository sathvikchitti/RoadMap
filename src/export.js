const GOOGLE_DIRECTIONS_URL = 'https://www.google.com/maps/dir/';
const MOBILE_WAYPOINT_LIMIT = 3;
const directionsPoint = point => point.join(',');
const kmlPoint = ([lat, lng]) => `${lng},${lat}`;
const xmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

function xmlText(value) {
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, char => xmlEntities[char]);
}

export function directionsSections(points) {
  const links = [];
  const stride = MOBILE_WAYPOINT_LIMIT + 1;
  for (let start = 0; start < points.length - 1; start += stride) {
    const end = Math.min(start + stride, points.length - 1);
    const url = new URL(GOOGLE_DIRECTIONS_URL);
    url.search = new URLSearchParams({
      api: '1',
      origin: directionsPoint(points[start]),
      destination: directionsPoint(points[end]),
      travelmode: 'driving',
      dir_action: 'navigate',
    });
    const waypoints = points.slice(start + 1, end);
    if (waypoints.length) url.searchParams.set('waypoints', waypoints.map(directionsPoint).join('|'));
    links.push({ start, end, url: url.href });
  }
  return links;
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
  const geometry = lines.map((line, index) => {
    const points = line.length === 1 ? [line[0], line[0]] : line;
    const name = lines.length === 1 ? label : `${label} · Section ${index + 1}`;
    return `<Placemark><name>${name}</name><styleUrl>#route</styleUrl>
<LineString><tessellate>1</tessellate><coordinates>${points.map(kmlPoint).join(' ')}</coordinates></LineString></Placemark>`;
  }).join('\n');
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
${geometry}
${pins}
</Document>
</kml>
`;
}
