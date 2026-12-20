const paths = {
  roadmap: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 1.5a8.2 8.2 0 0 1 8.2 8.2c0 5.4-5.6 10.5-7.7 12.3a.8.8 0 0 1-1 0C9.4 20.2 3.8 15.1 3.8 9.7A8.2 8.2 0 0 1 12 1.5Zm.6 5.2 2.8 2.8-5.2 5.2-3.6.8.8-3.6 5.2-5.2Zm.9-.9.7-.7a1 1 0 0 1 1.4 0l1.4 1.4a1 1 0 0 1 0 1.4l-.7.7-2.8-2.8Z"/>',
  route: '<circle cx="5" cy="18" r="2.4"/><circle cx="19" cy="6" r="2.4"/><path d="M7.5 18h4l3-5h-5l3-7h4"/>',
  moon: '<path d="M20.2 15.4A8.6 8.6 0 0 1 8.6 3.8 8.7 8.7 0 1 0 20.2 15.4Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  car: '<path d="m5 11 2-5h10l2 5m-15 6v2m16-2v2M4 12l1-1h14l1 1v5H4zM7 14h1m8 0h1"/>',
  distance: '<path d="M4 17 17 4l3 3L7 20zM10 13l2 2m1-5 2 2m1-5 2 2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3 1.5"/>',
  fit: '<path d="M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5"/><circle cx="12" cy="12" r="2"/>',
  pointer: '<path d="m5 4 14 8-6 1-2 6z"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  start: '<path d="M8 5.5 18 12 8 18.5z" fill="currentColor" stroke-width="1.2"/>',
  flag: '<path d="M6 21V4"/><path fill="currentColor" stroke="none" d="M7 5c4-2 7 3 12 0v9c-5 3-8-2-12 0z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  pen: '<path d="m15 5 4 4M4 20l4-.8L20 7l-3-3L5 16z"/>',
  'arrow-up-right': '<path d="M6 18 18 6M8 6h10v10"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>',
  layers: '<path d="m12 4 9 5-9 5-9-5 9-5Zm9 9-9 5-9-5m18 4-9 5-9-5"/>',
  move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
  undo: '<path d="M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3"/>',
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
