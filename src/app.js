import { icon } from './icons.js';
import { directionsSections, routeKml } from './export.js';
import { MATCH_ENDPOINT, ROUTING_ENDPOINT, SEARCH_ENDPOINT } from './config.js';
import { createMap } from './maps.js';
import { createMobileSheet } from './mobile-sheet.js';
import { MAX_STOPS, closestLeg, coordinateName, coordinatesFromMapsLink, decodeSnapshot, encodeSnapshot, fromOSRM, isPoint, parseCoordinates } from './route.js';
import { composeStrokes, followsSketch, joinTraceSections, matchUrl, sampleStroke, traceResult, traceSections } from './trace.js';

const $ = id => document.getElementById(id);
const L = window.L;
const exampleUrl = new URL('../assets/data/example.json', import.meta.url);
const emptyStop = () => ({ point: null, name: '', detail: '', manual: false });
const defaultView = [37.815, -122.444];
const nextRequestDelay = 1050;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const routeColor = '#2162ba';
const sketchColor = '#28765f';
const lineCasing = '#f8fbff';

let stops = [emptyStop(), emptyStop()];
let route = null;
let sample = false;
let picker = null;
let placeTarget = null;
let routeController = null;
let searchController = null;
let routeTimer;
let lastRouteRequest = 0;
let navigationVersion = 0;
let drawing = false;
let stroke = null;
let strokes = [];
let penMode = 'ink';
let penNotice = '';
let matching = null;
let draft = null;
let locationPending = false;
let locationStatusTimeout;
const searchCache = new Map();

for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = icon(element.dataset.icon);

const mobileSheet = createMobileSheet($('workspace'));
const map = await createMap($('map'), defaultView, 13);

function bindMap() {
  $('map-provider').textContent = map.name;
  $('provider-notice').hidden = !$('map').dataset.vectorUnavailable;
  map.onZoom(syncMapTools);
  map.onClick(selectMapPoint);
  for (const control of document.querySelectorAll('[data-vector-view]')) control.disabled = !map.vectorViews;
}

function syncGoogleViews() {
  const center = map.center().map(value => value.toFixed(6)).join(',');
  const basemap = document.querySelector('[name="basemap"]:checked').value;
  for (const link of document.querySelectorAll('[data-google-view]')) {
    const type = link.dataset.googleView;
    const url = new URL('https://www.google.com/maps/@');
    url.search = new URLSearchParams(type === 'street'
      ? { api: '1', map_action: 'pano', viewpoint: center }
      : { api: '1', map_action: 'map', center, zoom: String(Math.round(map.zoom())), basemap: basemap === 'terrain' ? 'terrain' : 'roadmap' });
    if (type === 'traffic') url.searchParams.set('layer', 'traffic');
    link.href = url.href;
  }
}

function applyMapView() {
  const base = document.querySelector('[name="basemap"]:checked');
  const view = document.querySelector('[name="perspective"]:checked').value;
  map.setViewMode({ base: base.value, view, transit: $('view-transit').checked, cycling: $('view-cycling').checked, places: $('view-places').checked }, !reducedMotion.matches);
  $('map-view-label').textContent = base.parentElement.textContent.trim();
  syncGoogleViews();
}

function kind(index) {
  if (index === 0) return { role: 'start', label: 'Start', symbol: icon('start') };
  if (index === stops.length - 1) return { role: 'end', label: 'Destination', symbol: icon('flag') };
  return { role: 'via', label: `Waypoint ${index}`, symbol: String(index) };
}

function node(tag, className, label) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (label) element.textContent = label;
  return element;
}

function setFeedback(message = '', { error = false, retry = false } = {}) {
  $('route-feedback').hidden = !message;
  $('route-feedback').classList.toggle('error', error);
  $('route-status').textContent = message;
  $('retry-route').hidden = !retry;
  refreshMobileSheet();
}

function renderEditor() {
  const count = stops.filter(stop => stop.point).length;
  $('stop-count').textContent = `${count} ${count === 1 ? 'stop' : 'stops'}`;
  $('sample-route').hidden = sample;
  $('add-stop').disabled = stops.length >= MAX_STOPS;
  $('distance').textContent = route ? `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(route.distance / 1000)} km` : '—';
  const minutes = route ? Math.round(route.duration / 60) : 0;
  $('duration').textContent = route && route.kind !== 'sketch' ? (minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`) : '—';

  const list = document.createDocumentFragment();
  for (const [index, stop] of stops.entries()) {
    const { role, label, symbol } = kind(index);
    const row = node('li', 'stop');
    const badge = node('span', `stop-badge ${role}`);
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = symbol;
    const card = node('div', 'stop-card');
    const edit = node('button', stop.point ? 'stop-edit' : 'stop-edit empty');
    edit.type = 'button';
    edit.append(node('span', 'stop-label', label), node('span', 'stop-name', stop.name || `Choose ${role === 'start' ? 'a start' : 'a destination'}`));
    if (stop.detail) edit.append(node('span', 'stop-subtitle', stop.detail));
    edit.addEventListener('click', () => openPlace({ index }));
    card.append(edit);

    const action = node('button', 'icon-button');
    action.type = 'button';
    if (role === 'via') {
      action.innerHTML = icon('close');
      action.setAttribute('aria-label', `Remove ${label.toLowerCase()}`);
      action.addEventListener('click', () => {
        stops.splice(index, 1);
        updateRoute();
        $('stops').children[Math.min(index, stops.length - 1)].querySelector('button').focus();
      });
    } else {
      action.innerHTML = icon('pin');
      action.setAttribute('aria-label', `Pick ${label.toLowerCase()} on map`);
      action.addEventListener('click', () => beginPick({ index }));
    }
    card.append(action);
    row.append(badge, card);
    list.append(row);
  }
  $('stops').replaceChildren(list);
}

function renderMap() {
  map.clear();
  if (drawing && !draft && strokes.length) {
    const legs = strokes.map(section => section.raw);
    map.line(legs, lineCasing, 9);
    map.line(legs, sketchColor, 5);
    map.traceEnd(legs.at(-1).at(-1));
    return;
  }
  if (drawing && draft) {
    map.line(draft.sketch.route.legs, lineCasing, 9);
    map.line(draft.sketch.route.legs, sketchColor, 5);
    if (!draft.autoSaved) return;
  } else if (route) {
    map.line(route.legs, lineCasing, 10);
    map.line(route.legs, route.kind === 'sketch' ? sketchColor : routeColor, 6);
  }

  for (const [index, stop] of stops.entries()) {
    if (!stop.point) continue;
    const { role, label, symbol } = kind(index);
    const roadPoint = route?.snapped[index];
    if (roadPoint && L.latLng(stop.point).distanceTo(roadPoint) > 5) {
      map.line([[stop.point, roadPoint]], route.kind === 'sketch' ? sketchColor : routeColor, 2, [2, 2]);
    }
    map.pin(stop.point, {
      title: `${label}: ${stop.name}`,
      role,
      markup: `<span class="pin-shape ${role}"><span class="pin-face">${symbol}</span></span>`,
      onClick: () => picker ? selectMapPoint(stop.point) : openPlace({ index }),
      onDragStart: cancelPick,
      onDragEnd: point => placeStop({ index }, manualStop(point), { fit: false }),
    });
  }
}

function render() {
  renderEditor();
  renderMap();
  syncMapTools();
  syncHint();
}

function fitRoute() {
  if (stroke || matching) return;
  const points = stops.flatMap(stop => stop.point ? [stop.point] : []);
  if (route) for (const leg of route.legs) points.push(...leg);
  if (!points.length) return;
  map.fit(points, !reducedMotion.matches, mobileSheet.padding());
}

function syncMapTools() {
  $('zoom-in').disabled = Boolean(stroke || matching) || map.zoom() >= 19;
  $('zoom-out').disabled = Boolean(stroke || matching) || map.zoom() <= 2;
  $('fit-route').disabled = Boolean(stroke || matching) || !stops.some(stop => stop.point);
  $('locate-user').disabled = locationPending || Boolean(stroke || matching);
  $('use-location-start').disabled = locationPending;
  $('basemap-options').disabled = Boolean(stroke || matching);
  $('perspective-options').disabled = !map.vectorViews || Boolean(stroke || matching);
  $('detail-options').disabled = !map.vectorViews || Boolean(stroke || matching);
}

function cancelRouting() {
  clearTimeout(routeTimer);
  routeController?.abort();
  routeController = null;
}

function updateRoute({ fit = false } = {}) {
  stopDrawing();
  cancelRouting();
  cancelPick();
  route = null;
  sample = false;
  render();

  if (stops.some(stop => !stop.point)) {
    setFeedback();
    if (fit) fitRoute();
    return;
  }

  const controller = new AbortController();
  routeController = controller;
  setFeedback('Calculating driving route…');
  const delay = Math.max(0, lastRouteRequest + nextRequestDelay - Date.now());
  routeTimer = setTimeout(async () => {
    lastRouteRequest = Date.now();
    const positions = stops.map(stop => [stop.point[1], stop.point[0]].join(',')).join(';');
    const url = new URL(positions, ROUTING_ENDPOINT);
    url.search = new URLSearchParams({ overview: 'false', geometries: 'geojson', steps: 'true', generate_hints: 'false', radiuses: stops.map(() => 120).join(';') });

    try {
      const response = await fetch(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      if (!response.ok && response.status !== 400) throw new TypeError('Routing service unavailable');
      const result = fromOSRM(await response.json(), stops.length);
      if (controller.signal.aborted) return;
      route = result;
      stops = stops.map((stop, index) => {
        const road = result.roads[index];
        return stop.manual ? { ...stop, name: road || 'Dropped pin', detail: coordinateName(result.snapped[index]) } : stop;
      });
      setFeedback();
      render();
      if (fit && !drawing) {
        mobileSheet.set('peek');
        fitRoute();
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const unavailable = error instanceof TypeError || error.name === 'TimeoutError';
      setFeedback(unavailable ? 'The routing service is unavailable. Try again in a moment.' : error.message, { error: true, retry: true });
      if (fit && !drawing) fitRoute();
    }
  }, delay);
}

function manualStop(point) {
  return { point, name: 'Dropped pin', detail: coordinateName(point), manual: true };
}

function placeStop(target, stop, { fit = true } = {}) {
  let index = target.index;
  if (target.add) {
    if (stops.length >= MAX_STOPS) return;
    index = stops.length - 1;
    if (route && target.fromMap) {
      const project = point => L.CRS.EPSG3857.latLngToPoint(L.latLng(point), 16);
      const paths = route.legs.map(leg => leg.map(project));
      index = closestLeg(project(stop.point), paths) + 1;
    }
    stops.splice(index, 0, stop);
  } else {
    stops[index] = stop;
  }
  updateRoute({ fit });
}

function syncHint() {
  $('map').classList.toggle('placing', Boolean(picker));
  $('map-hint').classList.toggle('active', Boolean(picker || drawing));
  $('map-hint').classList.toggle('sketch-note', route?.kind === 'sketch');
  $('cancel-pick').hidden = !(picker || drawing);
  $('cancel-pick').setAttribute('aria-label', drawing ? 'Cancel drawing' : 'Cancel pin placement');
  $('draw-route').setAttribute('aria-pressed', String(drawing));
  syncDrawingTools();
  $('sketch-actions').hidden = !draft;
  $('retry-sketch').hidden = !draft?.failed;
  $('keep-sketch').hidden = Boolean(draft?.autoSaved && route === draft.sketch.route);
  $('keep-map-sketch').hidden = !(drawing && draft && !draft.autoSaved);
  syncExportActions();
  const hasPins = stops.some(stop => stop.point);
  let message = hasPins ? 'Drag any pin to reshape your route' : 'Select a start and destination to plan a route';
  if (picker) message = picker.add ? 'Click a road to add a waypoint' : `Click the map to place your ${kind(picker.index).label.toLowerCase()}`;
  if (route?.kind === 'sketch') message = 'Drawn line · no driving estimate';
  if (drawing) {
    if (matching) message = 'Matching your drawing to roads…';
    else if (draft?.failed) message = 'Road match unavailable';
    else message = 'Trace from start to destination, then release';
  }
  $('map-instruction').textContent = message;
  refreshMobileSheet();
}

function syncDrawingTools() {
  const active = drawing && !draft;
  const inking = active && penMode === 'ink';
  $('workspace').classList.toggle('drawing-in-progress', active);
  $('drawing-tools').hidden = !active;
  $('map-hint').hidden = active;
  $('draw-surface').hidden = !inking;
  $('draw-mode').firstElementChild.innerHTML = icon(inking ? 'move' : 'pen');
  $('draw-mode').lastElementChild.textContent = inking ? 'Pan & zoom' : 'Continue drawing';
  for (const id of ['finish-drawing', 'undo-stroke', 'back-to-drawing']) $(id).disabled = !strokes.length || Boolean(stroke);
  $('draw-mode').disabled = Boolean(stroke);
  $('drawing-guide').textContent = penNotice || (inking
    ? strokes.length ? 'Start at the green dot.' : 'Trace your first stretch of road.'
    : strokes.length ? 'Move or zoom the map, then continue from the green dot.' : 'Move or zoom the map, then start drawing.');
}

function refreshMobileSheet() {
  const feedback = $('route-feedback');
  const status = feedback.hidden ? '' : $('route-status').textContent;
  mobileSheet.refresh(stops, route, { drawing, tracing: drawing && !draft, status });
}

function availableRoute() {
  return drawing && ((draft && !draft.autoSaved) || (!draft && strokes.length)) ? null : route;
}

function syncExportActions() {
  const disabled = !availableRoute();
  $('share-route').disabled = disabled;
  $('open-directions').disabled = disabled;
  $('export-kml').disabled = disabled;
}

function beginPick(target) {
  stopDrawing();
  picker = target;
  mobileSheet.set('peek');
  syncHint();
  $('map').scrollIntoView({ block: 'nearest' });
  $('map').focus({ preventScroll: true });
}

function cancelPick() {
  picker = null;
  syncHint();
}

function selectMapPoint(point, place) {
  if (!picker) return;
  const stop = place?.name ? { ...manualStop(place.point), name: place.name, detail: 'Overture Maps Places', manual: false } : manualStop(point);
  placeStop({ ...picker, fromMap: true }, stop, { fit: false });
  if (stops.some(stop => !stop.point)) mobileSheet.set('half');
}

function clearStroke() {
  stroke = null;
  $('draw-line').removeAttribute('points');
  syncMapTools();
}

function stopDrawing({ retainDraft = false } = {}) {
  if (!drawing && !draft) return;
  matching?.abort();
  matching = null;
  drawing = false;
  strokes = [];
  penMode = 'ink';
  penNotice = '';
  if (!retainDraft) draft = null;
  clearStroke();
  syncHint();
  renderMap();
}

function drawPoint(event) {
  const { left, top, width, height } = $('draw-surface').getBoundingClientRect();
  const point = { x: event.clientX - left, y: event.clientY - top };
  if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return null;
  return point;
}

function recordStroke(event, force = false) {
  const point = drawPoint(event);
  if (!point) return;
  const previous = stroke.points.at(-1);
  if (stroke.points.length >= 2000) return;
  if (previous && !force && Math.hypot(point.x - previous.x, point.y - previous.y) < 3) return;
  stroke.points.push(point);
  $('draw-line').setAttribute('points', stroke.points.map(({ x, y }) => `${x},${y}`).join(' '));
}

function finishStroke(event) {
  if (stroke?.id !== event.pointerId) return;
  recordStroke(event, true);
  const screen = stroke.points;
  const trace = sampleStroke(screen, strokes.length ? 12 : 26);
  if (!trace) {
    clearStroke();
    penNotice = 'Draw a little farther before lifting your finger.';
    syncDrawingTools();
    return;
  }

  try {
    const toPoint = ({ x, y }) => map.fromScreen(x, y);
    const points = trace.samples.map(toPoint);
    const raw = screen.map(toPoint);
    const previous = strokes.at(-1)?.raw.at(-1);
    points[0] = raw[0] = previous ?? raw[0];
    points[points.length - 1] = raw.at(-1);
    const middle = trace.samples[Math.floor(trace.samples.length / 2)];
    const accuracy = L.latLng(toPoint(middle)).distanceTo(map.fromScreen(middle.x + 6, middle.y));
    const radius = Math.max(8, Math.min(40, Math.round(accuracy)));
    if (!raw.every(isPoint) || !points.every(isPoint)) throw new Error('Stroke outside the map');
    strokes.push({ raw, points, trace, radius });
    penMode = 'move';
    penNotice = '';
  } catch {
    penNotice = 'Keep the stroke inside the visible map and try again.';
  }
  clearStroke();
  renderMap();
  syncHint();
}

function finishDrawing() {
  if (!strokes.length || stroke || matching || draft) return;
  const autoSaved = stops.every(stop => !stop.point);
  draft = { ...composeStrokes(strokes), failed: false, autoSaved };
  strokes = [];
  if (autoSaved) {
    ({ stops, route } = draft.sketch);
    sample = false;
    renderEditor();
  }
  renderMap();
  matchDraft();
}

async function matchDraft() {
  if (!draft || matching) return;
  const attempt = draft;
  attempt.failed = false;
  drawing = true;

  const controller = new AbortController();
  matching = controller;
  const deadline = AbortSignal.timeout(45000);
  syncMapTools();
  syncHint();
  setFeedback();
  try {
    const { points, waypoints, radii, radius } = attempt;
    const sections = traceSections(points, waypoints, radii);
    const matches = [];
    for (const [index, section] of sections.entries()) {
      const delay = Math.max(0, lastRouteRequest + nextRequestDelay - Date.now());
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (controller.signal.aborted) return;
      if (deadline.aborted) throw deadline.reason;
      if (sections.length > 1) $('map-instruction').textContent = `Matching section ${index + 1} of ${sections.length}…`;
      lastRouteRequest = Date.now();
      const response = await fetch(matchUrl(MATCH_ENDPOINT, section.points, section.waypoints, section.radius), {
        signal: AbortSignal.any([controller.signal, deadline, AbortSignal.timeout(18000)]),
      });
      if (!response.ok && response.status !== 400) throw new TypeError('Matching service unavailable');
      const matched = traceResult(await response.json(), section.waypoints, section.points, section.radius);
      if (controller.signal.aborted) return;
      matches.push({ ...matched, keepStart: section.keepStart });
    }
    const saved = joinTraceSections(matches);
    if (!followsSketch(saved.route, attempt.sketch.route, radius)) {
      throw new Error('The driving route strays from your line. Keep your drawing or trace closer to the road.');
    }
    cancelRouting();
    ({ stops, route } = saved);
    sample = false;
    stopDrawing({ retainDraft: true });
    render();
    const count = stops.length - 2;
    setFeedback(`Created ${count} ${count === 1 ? 'waypoint' : 'waypoints'} from your drawing.`);
  } catch (error) {
    if (controller.signal.aborted) return;
    matching = null;
    attempt.failed = true;
    if (attempt.autoSaved) stopDrawing({ retainDraft: true });
    syncMapTools();
    syncHint();
    const unavailable = error instanceof TypeError || error.name === 'TimeoutError';
    const message = attempt.autoSaved ? (unavailable ? 'Saved your line as drawn. Road matching is temporarily unavailable.' : 'Saved your line as drawn. No driving route could follow the sketch closely enough.')
      : unavailable ? 'Road matching is unavailable. Keep your line or try again.' : error.message;
    setFeedback(message, { error: !attempt.autoSaved });
  }
}

function keepSketch() {
  if (!draft) return;
  const { sketch } = draft;
  cancelRouting();
  stopDrawing();
  ({ stops, route } = sketch);
  sample = false;
  render();
  setFeedback('Saved your line as drawn. You can share it now.');
}

function showSearchStatus(message = '') {
  $('search-status').textContent = message;
  $('search-status').hidden = !message;
}

function openPlace(target) {
  stopDrawing();
  cancelPick();
  placeTarget = target;
  $('use-location-start').hidden = target.add || target.index !== 0;
  $('place-title').textContent = target.add ? 'Add a waypoint' : `Choose ${kind(target.index).label.toLowerCase()}`;
  $('place-query').value = '';
  $('search-results').replaceChildren();
  $('search-results').hidden = true;
  showSearchStatus();
  $('place-dialog').showModal();
  $('place-query').focus();
}

function showLocationStatus(message, timeout = 0) {
  clearTimeout(locationStatusTimeout);
  $('location-status').textContent = message;
  $('location-status').hidden = !message;
  if (timeout) locationStatusTimeout = setTimeout(() => showLocationStatus(''), timeout);
}

async function locateUser({ setStart = false } = {}) {
  if (locationPending) return;
  const target = placeTarget;
  const status = setStart ? showSearchStatus : showLocationStatus;
  if (!window.isSecureContext) {
    status('Current location needs HTTPS. You can pick a point on the map.');
    return;
  }
  if (!navigator.geolocation) {
    status('Location is unavailable in this browser.');
    return;
  }

  locationPending = true;
  syncMapTools();
  status('Finding your location…');
  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
    });
    const point = [position.coords.latitude, position.coords.longitude];
    if (!isPoint(point)) throw new Error('Invalid location');
    map.showLocation(point, { center: !stroke && !matching, animate: !reducedMotion.matches, padding: mobileSheet.padding() });
    if (setStart) {
      if ($('place-dialog').open && placeTarget === target) {
        selectPlace({ point, name: 'Current location', detail: coordinateName(point), manual: false });
      }
    } else {
      showLocationStatus('Current location shown', 3000);
    }
  } catch (error) {
    const message = error.code === 1 ? 'Allow location access in your browser to show your position.' : 'Couldn’t find your location. Try again.';
    if (!setStart || ($('place-dialog').open && placeTarget === target)) status(message);
  } finally {
    locationPending = false;
    syncMapTools();
  }
}

function selectPlace(stop) {
  const target = placeTarget;
  $('place-dialog').close();
  placeStop(target, stop);
  if (stops.some(item => !item.point)) mobileSheet.set('half');
  const index = target.add ? stops.length - 2 : target.index;
  $('stops').children[index]?.querySelector('button').focus({ preventScroll: true });
}

function renderSearchResults(results) {
  const list = $('search-results');
  list.replaceChildren();
  list.hidden = !results.length;
  showSearchStatus(results.length ? '' : 'No places found. Try another search or pick on the map.');
  for (const result of results) {
    const item = node('li');
    const button = node('button', 'search-result');
    button.type = 'button';
    button.append(node('strong', '', result.name));
    if (result.detail) button.append(node('small', '', result.detail));
    button.addEventListener('click', () => selectPlace(result));
    item.append(button);
    list.append(item);
  }
}

$('search-form').addEventListener('submit', async event => {
  event.preventDefault();
  searchController?.abort();
  const query = $('place-query').value.trim();
  $('search-results').hidden = true;
  const coordinates = parseCoordinates(query);
  if (coordinates) {
    if (isPoint(coordinates)) selectPlace(manualStop(coordinates));
    else showSearchStatus('Enter a latitude from −90 to 90 and a longitude from −180 to 180.');
    return;
  }
  if (/^(?:https?:\/\/|(?:www\.|maps\.)?google\.|maps\.app\.goo\.gl)/i.test(query)) {
    const point = coordinatesFromMapsLink(query);
    if (point) selectPlace({ ...manualStop(point), name: 'Map location', manual: false });
    else showSearchStatus('Paste a Google Maps link that contains coordinates, or enter the latitude and longitude. Open short links first.');
    return;
  }
  if (query.length < 2) {
    showSearchStatus('Enter at least two characters.');
    return;
  }

  const [lat, lng] = map.center();
  const url = new URL(SEARCH_ENDPOINT);
  url.search = new URLSearchParams({ q: query, limit: '6', lat: lat.toFixed(2), lon: lng.toFixed(2) });
  const key = url.href;
  if (searchCache.has(key)) {
    renderSearchResults(searchCache.get(key));
    return;
  }

  const controller = new AbortController();
  searchController = controller;
  showSearchStatus('Searching for places…');
  try {
    const response = await fetch(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) });
    if (!response.ok) throw new Error('Search unavailable');
    const json = await response.json();
    if (controller.signal.aborted || !$('place-dialog').open) return;
    const results = json.features.flatMap(feature => {
      const [lng, lat] = feature.geometry.coordinates;
      const point = [lat, lng];
      if (!isPoint(point)) return [];
      const { name, street, housenumber, city, state, country } = feature.properties;
      const title = name || [housenumber, street].filter(Boolean).join(' ') || coordinateName(point);
      const detail = [...new Set([city, state, country].filter(value => value && value !== title))].join(', ');
      return [{ point, name: title, detail, manual: false }];
    });
    if (searchCache.size >= 30) searchCache.delete(searchCache.keys().next().value);
    searchCache.set(key, results);
    renderSearchResults(results);
  } catch {
    if (!controller.signal.aborted && $('place-dialog').open) showSearchStatus('Search is unavailable. Try again or pick on the map.');
  }
});

async function loadRoute({ link = location.hash, showExample = false } = {}) {
  const version = ++navigationVersion;
  stopDrawing();
  for (const dialog of [$('place-dialog'), $('share-dialog'), $('directions-dialog')]) {
    if (dialog.open) dialog.close();
  }
  cancelRouting();
  cancelPick();
  $('new-route').disabled = true;
  $('sample-route').disabled = true;
  for (const id of ['share-route', 'open-directions', 'export-kml']) $(id).disabled = true;
  if (link || showExample) setFeedback('Loading route…');
  try {
    let saved = { stops: [emptyStop(), emptyStop()], route: null };
    if (showExample) {
      const response = await fetch(exampleUrl);
      if (!response.ok) throw new Error('Example unavailable');
      saved = await response.json();
    } else if (link) {
      if (!link.startsWith('#route=')) throw new Error('Invalid route link');
      saved = await decodeSnapshot(link.slice(7));
    }
    if (version !== navigationVersion) return;
    ({ stops, route } = saved);
    sample = showExample;
    mobileSheet.set('peek');
    setFeedback();
    render();
    if (route) fitRoute();
  } catch {
    if (version !== navigationVersion) return;
    render();
    setFeedback(showExample ? 'The example could not load. You can still start a new route.' : 'This saved route link is incomplete or invalid. Start a new route or load the example.', { error: true });
  } finally {
    if (version === navigationVersion) {
      $('new-route').disabled = false;
      $('sample-route').disabled = false;
    }
  }
}

$('new-route').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname + location.search);
  stops = [emptyStop(), emptyStop()];
  updateRoute();
  mobileSheet.set('half');
  $('stops').querySelector('button').focus({ preventScroll: true });
});
$('sample-route').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname + location.search);
  loadRoute({ showExample: true });
});
$('add-stop').addEventListener('click', () => openPlace({ add: true }));
$('retry-route').addEventListener('click', () => updateRoute({ fit: true }));
$('draw-route').addEventListener('click', () => {
  if (drawing) {
    stopDrawing();
    setFeedback();
    return;
  }
  cancelPick();
  draft = null;
  strokes = [];
  penMode = 'ink';
  penNotice = '';
  setFeedback();
  drawing = true;
  mobileSheet.set('peek');
  syncHint();
});
$('draw-surface').addEventListener('pointerdown', event => {
  if (!drawing || matching || stroke || !event.isPrimary || event.button !== 0) return;
  map.stop();
  const last = strokes.at(-1)?.raw.at(-1);
  const point = drawPoint(event);
  if (!point) return;
  const anchor = last ? map.toScreen(last) : point;
  if (last && Math.hypot(point.x - anchor.x, point.y - anchor.y) > 36) {
    penNotice = 'Start at the green dot. Use Go to end if it’s off screen.';
    syncDrawingTools();
    return;
  }
  penNotice = '';
  stroke = { id: event.pointerId, points: [anchor] };
  $('draw-surface').setPointerCapture(event.pointerId);
  syncMapTools();
  syncDrawingTools();
});
$('draw-surface').addEventListener('pointermove', event => {
  if (stroke?.id === event.pointerId) recordStroke(event);
});
$('draw-surface').addEventListener('pointerup', finishStroke);
$('finish-drawing').addEventListener('click', finishDrawing);
$('discard-drawing').addEventListener('click', () => { stopDrawing(); setFeedback(); });
$('draw-mode').addEventListener('click', () => {
  penMode = penMode === 'ink' ? 'move' : 'ink';
  penNotice = '';
  syncDrawingTools();
});
$('back-to-drawing').addEventListener('click', () => {
  const end = strokes.at(-1)?.raw.at(-1);
  if (end) map.fit([end], !reducedMotion.matches, mobileSheet.padding());
});
$('undo-stroke').addEventListener('click', () => {
  strokes.pop();
  penNotice = '';
  renderMap();
  syncHint();
});
$('keep-sketch').addEventListener('click', keepSketch);
$('keep-map-sketch').addEventListener('click', keepSketch);
$('retry-sketch').addEventListener('click', matchDraft);
$('draw-surface').addEventListener('lostpointercapture', event => {
  if (stroke?.id === event.pointerId) {
    clearStroke();
    syncDrawingTools();
  }
});
$('pick-on-map').addEventListener('click', () => {
  $('place-dialog').close();
  beginPick(placeTarget);
});
$('place-dialog').addEventListener('close', () => searchController?.abort());
$('cancel-pick').addEventListener('click', () => { cancelPick(); stopDrawing(); });
$('zoom-in').addEventListener('click', () => map.changeZoom(1));
$('zoom-out').addEventListener('click', () => map.changeZoom(-1));
$('fit-route').addEventListener('click', () => {
  mobileSheet.set('peek');
  fitRoute();
});
$('map-views').addEventListener('change', applyMapView);
$('map-views').addEventListener('toggle', () => { if ($('map-views').open) syncGoogleViews(); });
$('map-views').addEventListener('click', event => { if (event.target.closest('[data-google-view]')) syncGoogleViews(); });
document.addEventListener('click', event => { if (!$('map-views').contains(event.target)) $('map-views').open = false; });
$('locate-user').addEventListener('click', () => locateUser());
$('use-location-start').addEventListener('click', () => locateUser({ setStart: true }));
bindMap();
$('map').tabIndex = 0;
$('map').addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target === $('map')) selectMapPoint(map.center());
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('map-views').open) {
    $('map-views').open = false;
    $('map-views').querySelector('summary').focus();
    return;
  }
  if (event.key === 'Escape' && picker) cancelPick();
  if (event.key === 'Escape' && drawing) stopDrawing();
});
window.addEventListener('hashchange', () => loadRoute());

$('share-route').addEventListener('click', async () => {
  const saved = availableRoute();
  if (!saved) return;
  $('share-route').disabled = true;
  try {
    const token = await encodeSnapshot(stops, saved);
    if (availableRoute() !== saved) return;
    const link = new URL(location.href);
    link.hash = `route=${token}`;
    $('share-link').value = link.href;
    $('copy-status').textContent = '';
    $('share-dialog').showModal();
    $('copy-link').focus();
  } catch (error) {
    setFeedback(error.message, { error: true });
  } finally {
    syncExportActions();
  }
});

$('open-directions').addEventListener('click', () => {
  const saved = availableRoute();
  if (!saved) return;
  const sections = directionsSections(saved.snapped);
  const list = $('directions-list');
  const items = sections.map(({ start, end, url }, index) => {
    const item = node('li');
    const link = node('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const text = node('span');
    const label = sections.length === 1 ? 'Open directions' : `Open section ${index + 1}`;
    text.append(node('strong', '', label), node('small', '', `${stops[start].name} → ${stops[end].name}`));
    const arrow = node('span');
    arrow.innerHTML = icon('arrow-up-right');
    arrow.setAttribute('aria-hidden', 'true');
    link.append(text, arrow);
    item.append(link);
    return item;
  });
  $('directions-split').hidden = sections.length <= 1;
  list.replaceChildren(...items);
  $('directions-dialog').showModal();
  list.querySelector('a')?.focus();
});

$('export-kml').addEventListener('click', () => {
  const saved = availableRoute();
  if (!saved) return;
  const file = new Blob([routeKml(stops, saved)], { type: 'application/vnd.google-earth.kml+xml' });
  const url = URL.createObjectURL(file);
  const download = node('a');
  download.href = url;
  download.download = 'roadmap-route.kml';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('share-link').value);
    $('copy-status').textContent = 'Link copied';
  } catch {
    $('share-link').focus();
    $('share-link').select();
    $('copy-status').textContent = 'Copy the selected link';
  }
});
$('share-link').addEventListener('focus', () => $('share-link').select());

render();
loadRoute();
