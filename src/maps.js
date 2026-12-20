import { MAP_ATTRIBUTION, MAP_STYLE, MAP_TILES } from './config.js';
import { createVectorViews, PLACE_LABELS, PLACE_POINTS } from './map-views.js';

const credits = '<a href="https://routing.openstreetmap.de/about.html">Routing: FOSSGIS</a> · <a href="https://www.openstreetmap.org/fixthemap">Fix the map</a>';
const lngLat = ([lat, lng]) => [lng, lat];
const tuple = ({ lat, lng }) => [lat, lng];
const standardPadding = { top: 59, left: 55, bottom: 70, right: 55 };
const paddingOffset = ({ top, right, bottom, left }) => [(left - right) / 2, (top - bottom) / 2];
const pinSize = { start: [35, 35], via: [25, 25], end: [37, 41] };

function leafletMap(element, center, zoom) {
  const L = window.L;
  const map = L.map(element, { zoomControl: false, zoomSnap: 0.25, minZoom: 2, maxZoom: 19, worldCopyJump: true });
  map.setView(center, zoom);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(credits);
  L.tileLayer(MAP_TILES, { maxNativeZoom: 19, attribution: MAP_ATTRIBUTION }).addTo(map);
  L.control.scale({ imperial: false, maxWidth: 100 }).addTo(map);
  const objects = L.layerGroup().addTo(map);
  let locationMarker;
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(element);

  return {
    name: 'OpenStreetMap',
    vectorViews: false,
    setViewMode() {},
    center: () => { const point = map.getCenter().wrap(); return [point.lat, point.lng]; },
    fromScreen: (x, y) => { const point = map.containerPointToLatLng([x, y]).wrap(); return [point.lat, point.lng]; },
    toScreen(point) {
      const world = L.latLng([point[0], point[1] + 360 * Math.round((map.getCenter().lng - point[1]) / 360)]);
      return map.latLngToContainerPoint(world);
    },
    stop: () => map.stop(),
    zoom: () => map.getZoom(),
    changeZoom: delta => map.setZoom(map.getZoom() + delta),
    onZoom: callback => map.on('zoomend', callback),
    onClick: callback => map.on('click', ({ latlng }) => callback([latlng.wrap().lat, latlng.wrap().lng])),
    clear: () => objects.clearLayers(),
    showLocation(point, { center = false, animate = false, padding } = {}) {
      if (locationMarker) locationMarker.setLatLng(point);
      else {
        locationMarker = L.marker(point, {
          interactive: false, keyboard: false, zIndexOffset: -500, title: 'Current location',
          icon: L.divIcon({ className: 'location-marker', iconSize: [15, 15] }),
        }).addTo(map);
      }
      if (center) {
        const zoom = Math.max(15, map.getZoom());
        const target = padding ? map.unproject(map.project(point, zoom).subtract(L.point(paddingOffset(padding))), zoom) : point;
        map.setView(target, zoom, { animate });
      }
    },
    line: (legs, color, weight, dash) => L.polyline(legs, { color, weight, interactive: false, smoothFactor: 0, dashArray: dash?.map(step => step * weight).join(' ') }).addTo(objects),
    traceEnd: point => L.circleMarker(point, { radius: 7, color: '#fffefa', weight: 2, fillColor: '#28584b', fillOpacity: 1, interactive: false }).addTo(objects),
    fit: (points, animate, padding) => {
      if (points.length === 1) {
        const zoom = Math.max(14, map.getZoom());
        const target = padding ? map.unproject(map.project(points[0], zoom).subtract(L.point(paddingOffset(padding))), zoom) : points[0];
        map.setView(target, zoom, { animate });
      } else {
        const { top, right, bottom, left } = padding ?? standardPadding;
        map.fitBounds(points, { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom], maxZoom: 16, animate });
      }
    },
    pin(point, { title, markup, role, onClick, onDragStart, onDragEnd }) {
      const iconSize = pinSize[role];
      const iconAnchor = role === 'end' ? [iconSize[0] / 2, iconSize[1]] : iconSize.map(size => size / 2);
      const pin = L.marker(point, {
        draggable: true, autoPan: true, title, zIndexOffset: role === 'end' ? 600 : role === 'start' ? 500 : 0,
        icon: L.divIcon({ className: `map-pin map-pin-${role}`, html: markup, iconSize, iconAnchor }),
      }).addTo(objects);
      pin.getElement().setAttribute('aria-label', title);
      pin.on('click', onClick);
      pin.on('dragstart', onDragStart);
      pin.on('dragend', () => { const point = pin.getLatLng().wrap(); onDragEnd([point.lat, point.lng]); });
    },
  };
}

function waitForMap(map) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      map.off('load', ready);
      reject(new Error('The vector basemap did not load.'));
    }, 8000);
    function ready() {
      clearTimeout(timeout);
      resolve();
    }
    map.once('load', ready);
  });
}

async function vectorMap(element, center, zoom) {
  const api = window.maplibregl;
  if (window.pmtiles) api.addProtocol('pmtiles', new window.pmtiles.Protocol().tile);
  const map = new api.Map({
    container: element,
    style: MAP_STYLE,
    center: lngLat(center),
    zoom: zoom - 1,
    minZoom: 1,
    maxZoom: 18,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  let views;
  try {
    await waitForMap(map);
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    views = createVectorViews(map);
    views.setViewMode({ base: 'streets', view: 'flat', transit: false, cycling: false, places: true });
  } catch (error) {
    map.remove();
    throw error;
  }
  map.addControl(new api.AttributionControl({ customAttribution: credits }), 'bottom-right');
  map.addControl(new api.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-left');
  const objects = [];
  let nextLine = 0;
  let locationMarker;
  new ResizeObserver(() => map.resize()).observe(element);

  return {
    name: 'OpenFreeMap',
    vectorViews: true,
    ...views,
    center: () => tuple(map.getCenter().wrap()),
    fromScreen: (x, y) => tuple(map.unproject([x, y]).wrap()),
    toScreen: ([lat, lng]) => map.project([lng + 360 * Math.round((map.getCenter().lng - lng) / 360), lat]),
    stop: () => map.stop(),
    zoom: () => map.getZoom() + 1,
    changeZoom: delta => map.setZoom(map.getZoom() + delta),
    onZoom: callback => map.on('zoomend', callback),
    onClick: callback => map.on('click', ({ lngLat, point }) => {
      const layers = [PLACE_LABELS, PLACE_POINTS].filter(id => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
      const feature = layers.length ? map.queryRenderedFeatures(point, { layers })[0] : null;
      const [lng, lat] = feature?.geometry.type === 'Point' ? feature.geometry.coordinates : [];
      const place = Number.isFinite(lng) && Number.isFinite(lat)
        ? { point: tuple(new api.LngLat(lng, lat).wrap()), name: feature.properties['@name'] } : null;
      callback(tuple(lngLat.wrap()), place);
    }),
    clear: () => objects.splice(0).forEach(remove => remove()),
    showLocation(point, { center = false, animate = false, padding } = {}) {
      if (!locationMarker) {
        const dot = document.createElement('span');
        dot.className = 'location-marker';
        dot.setAttribute('role', 'img');
        dot.setAttribute('aria-label', 'Current location');
        locationMarker = new api.Marker({ element: dot, anchor: 'center' }).setLngLat(lngLat(point)).addTo(map);
      } else {
        locationMarker.setLngLat(lngLat(point));
      }
      if (center) map.easeTo({ center: lngLat(point), zoom: Math.max(14, map.getZoom()), offset: padding ? paddingOffset(padding) : [0, 0], duration: animate ? 300 : 0 });
    },
    line(legs, color, weight, dash) {
      const id = `gmap-line-${nextLine++}`;
      const coordinates = legs.map(leg => (leg.length === 1 ? [leg[0], leg[0]] : leg).map(lngLat));
      map.addSource(id, {
        type: 'geojson',
        tolerance: 0,
        data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } },
      });
      map.addLayer({
        id, type: 'line', source: id,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color, 'line-width': weight, ...(dash ? { 'line-dasharray': dash } : {}) },
      });
      objects.push(() => { map.removeLayer(id); map.removeSource(id); });
    },
    traceEnd(point) {
      const dot = document.createElement('span');
      dot.className = 'trace-end-marker';
      const marker = new api.Marker({ element: dot, anchor: 'center' }).setLngLat(lngLat(point)).addTo(map);
      objects.push(() => marker.remove());
    },
    fit(points, animate, padding) {
      if (points.length === 1) {
        map.easeTo({ center: lngLat(points[0]), zoom: Math.max(13, map.getZoom()), offset: padding ? paddingOffset(padding) : [0, 0], duration: animate ? 300 : 0 });
        return;
      }
      const bounds = new api.LngLatBounds();
      for (const point of points) bounds.extend(lngLat(point));
      map.fitBounds(bounds, { padding: padding ?? standardPadding, maxZoom: 15, duration: animate ? 320 : 0 });
    },
    pin(point, { title, markup, role, onClick, onDragStart, onDragEnd }) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `map-pin vector-pin map-pin-${role}`;
      [button.style.width, button.style.height] = pinSize[role].map(size => `${size}px`);
      button.title = title;
      button.setAttribute('aria-label', title);
      button.innerHTML = markup;
      button.addEventListener('click', event => { event.stopPropagation(); onClick(); });
      const marker = new api.Marker({ element: button, anchor: role === 'end' ? 'bottom' : 'center', draggable: true }).setLngLat(lngLat(point)).addTo(map);
      marker.on('dragstart', onDragStart);
      marker.on('dragend', () => onDragEnd(tuple(marker.getLngLat().wrap())));
      objects.push(() => marker.remove());
    },
  };
}

export async function createMap(element, center, zoom) {
  try {
    return await vectorMap(element, center, zoom);
  } catch {
    element.replaceChildren();
    element.dataset.vectorUnavailable = 'true';
    return leafletMap(element, center, zoom);
  }
}
