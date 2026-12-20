import { ELEVATION_ATTRIBUTION, ELEVATION_TILES, PLACES_TILES } from './config.js';

const HILLSHADE = 'gmap-hillshade';
const ELEVATION = 'gmap-elevation';
const TRANSIT = 'gmap-transit';
const STATIONS = 'gmap-stations';
const CYCLING = 'gmap-cycling';
const PLACES = 'gmap-places';
export const PLACE_POINTS = 'gmap-place-points';
export const PLACE_LABELS = 'gmap-place-labels';

export function createVectorViews(map) {
  const layers = map.getStyle().layers;
  const symbols = layers.filter(layer => layer.type === 'symbol');
  const buildings = layers.filter(layer => layer.type === 'fill-extrusion');
  const firstLabel = symbols[0]?.id;
  const transportation = layers.find(layer => layer['source-layer'] === 'transportation')?.source;
  let perspective = 'flat';
  let previousZoom;

  function showPlaces(show) {
    if (!window.pmtiles) return;
    if (show && !map.getSource(PLACES)) {
      map.addSource(PLACES, { type: 'vector', url: `pmtiles://${PLACES_TILES}`, minzoom: 14, maxzoom: 14, attribution: '<a href="https://docs.overturemaps.org/guides/places/">Overture Maps Foundation Places</a>' });
      const filter = ['all', ['>=', ['get', 'confidence'], 0.8], ['has', '@name'], ['!=', ['get', 'operating_status'], 'permanently_closed']];
      map.addLayer({
        id: PLACE_POINTS, type: 'circle', source: PLACES, 'source-layer': 'place', minzoom: 14, filter,
        paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2, 17, 3], 'circle-color': '#42655a', 'circle-stroke-color': '#fffefa', 'circle-stroke-width': 1 },
      }, firstLabel);
      map.addLayer({
        id: PLACE_LABELS, type: 'symbol', source: PLACES, 'source-layer': 'place', minzoom: 15.5, filter,
        layout: { 'text-field': ['get', '@name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 0.45], 'text-anchor': 'top', 'text-max-width': 12, 'text-padding': 6 },
        paint: { 'text-color': '#29493d', 'text-halo-color': '#fffefa', 'text-halo-width': 1.3 },
      }, firstLabel);
    }
    visible(PLACE_POINTS, show);
    visible(PLACE_LABELS, show);
  }

  function visible(id, show) {
    const layer = map.getLayer(id);
    const visibility = show ? 'visible' : 'none';
    if (layer && (map.getLayoutProperty(id, 'visibility') ?? 'visible') !== visibility) {
      map.setLayoutProperty(id, 'visibility', visibility);
    }
  }

  function addLayers() {
    map.addSource(ELEVATION, { type: 'raster-dem', tiles: [ELEVATION_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 15, attribution: ELEVATION_ATTRIBUTION });
    map.addLayer({
      id: HILLSHADE, type: 'hillshade', source: ELEVATION, layout: { visibility: 'none' },
      paint: { 'hillshade-exaggeration': 0.65, 'hillshade-shadow-color': '#59655b', 'hillshade-highlight-color': '#fff7db' },
    }, firstLabel);

    if (transportation) {
      for (const [id, filter, color] of [
        [TRANSIT, ['match', ['get', 'class'], ['rail', 'transit'], true, false], '#883bad'],
        [CYCLING, ['any', ['==', ['get', 'subclass'], 'cycleway'], ['==', ['get', 'bicycle'], 'designated']], '#078259'],
      ]) {
        map.addLayer({
          id, type: 'line', source: transportation, 'source-layer': 'transportation', filter, minzoom: 9,
          layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 16, 3.7] },
        }, firstLabel);
      }

      map.addLayer({
        id: STATIONS, type: 'circle', source: transportation, 'source-layer': 'poi', minzoom: 12,
        filter: ['match', ['get', 'subclass'], ['station', 'halt', 'tram_stop', 'subway_entrance', 'bus_station', 'bus_stop'], true, false],
        layout: { visibility: 'none' }, paint: { 'circle-radius': 3, 'circle-color': '#883bad', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 },
      }, firstLabel);
    }
  }

  addLayers();

  function setBaseView(base, transit, cycling, places) {
    visible(HILLSHADE, base === 'terrain');
    for (const building of buildings) visible(building.id, perspective === 'raised');
    visible(TRANSIT, transit);
    visible(STATIONS, transit);
    visible(CYCLING, cycling);
    showPlaces(places);
  }

  function setViewMode({ base, view, transit, cycling, places }, animate = false) {
    if (perspective !== view) {
      if (view === 'globe') previousZoom = map.getZoom();
      const zoom = view === 'globe' ? Math.min(2, map.getZoom())
        : perspective === 'globe' && map.getZoom() <= 4 ? previousZoom : map.getZoom();
      if (view === 'globe' || perspective === 'globe') {
        map.setProjection({ type: view === 'globe' ? 'globe' : 'mercator' });
      }
      perspective = view;
      map.easeTo({ zoom, pitch: view === 'raised' ? 48 : 0, duration: animate ? 300 : 0 });
    }
    setBaseView(base, transit, cycling, places);
  }
  return { setViewMode };
}
