import { SEARCH_ENDPOINT } from './config.js';
import { coordinateName, isPoint } from './route.js';

const configUrl = new URL('../assets/data/search-config.json', import.meta.url);
const cityEndpoint = 'https://geocoding-api.open-meteo.com/v1/search';

async function fetchJson(url, signal, timeout) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) });
  if (!response.ok) throw new Error('Search unavailable');
  return response.json();
}

async function addressEndpoint(signal) {
  try {
    const { overpassMapsKey } = await fetchJson(configUrl, signal, 2000);
    if (typeof overpassMapsKey === 'string' && overpassMapsKey) {
      return `https://api.overpass.ch/v1/${encodeURIComponent(overpassMapsKey)}/geocode/api`;
    }
  } catch {
    signal.throwIfAborted();
  }
  return SEARCH_ENDPOINT;
}

function place(point, title, details) {
  if (!isPoint(point)) return [];
  const name = title || coordinateName(point);
  const detail = [...new Set(details.filter(value => value && value !== name))].join(', ');
  return [{ point, name, detail, manual: false }];
}

export async function searchPlaces(query, [lat, lng], signal) {
  try {
    const url = new URL(await addressEndpoint(signal));
    url.search = new URLSearchParams({ q: query, limit: '6', lat: lat.toFixed(2), lon: lng.toFixed(2) });
    const data = await fetchJson(url, signal, 4500);
    if (!Array.isArray(data.features)) throw new Error('Invalid address search response');
    const results = data.features.flatMap(feature => {
      if (feature?.geometry?.type !== 'Point') return [];
      const [lng, lat] = feature.geometry.coordinates ?? [];
      const { name, street, housenumber, city, state, country } = feature.properties ?? {};
      return place([lat, lng], name || [housenumber, street].filter(Boolean).join(' '), [city, state, country]);
    });
    return { results, cityOnly: false };
  } catch {
    signal.throwIfAborted();
    const url = new URL(cityEndpoint);
    url.search = new URLSearchParams({ name: query, count: '6' });
    const data = await fetchJson(url, signal, 5000);
    if (data.error || (data.results !== undefined && !Array.isArray(data.results))) throw new Error('Invalid city search response');
    const results = (data.results ?? []).flatMap(({ latitude, longitude, name, admin1, country }) => place([latitude, longitude], name, [admin1, country]));
    return { results, cityOnly: true };
  }
}
