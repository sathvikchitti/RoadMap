import { icon } from './icons.js';

const mobileScreen = matchMedia('(max-width: 700px), (max-width: 950px) and (max-height: 500px) and (pointer: coarse)');
const positions = ['peek', 'half', 'full'];

export function createMobileSheet(workspace) {
  const handle = document.getElementById('sheet-handle');
  const content = document.getElementById('editor-content');
  const overview = document.getElementById('sheet-overview');
  const sheet = document.getElementById('route-sheet');
  const bar = document.getElementById('sheet-bar');
  const mapPanel = document.querySelector('.map-panel');
  const action = document.getElementById('sheet-action');
  let gesture;
  let skipClick = false;
  let controlTap;
  let activated;

  const controls = '.top-actions button, .map-tools button, .map-hint button, .drawing-tools button, .sheet-action, .map-mode summary';

  // A sheet swipe can suppress the next synthesized click on a touch screen.
  // Activate fixed controls on a stationary release and ignore their duplicate click.
  document.addEventListener('pointerdown', event => {
    activated = null;
    if (!mobileScreen.matches || !event.isPrimary || event.pointerType !== 'touch') return;
    const control = event.target.closest(controls);
    if (control) controlTap = { control, id: event.pointerId, x: event.clientX, y: event.clientY };
  }, true);
  document.addEventListener('pointermove', event => {
    if (controlTap?.id === event.pointerId && Math.hypot(event.clientX - controlTap.x, event.clientY - controlTap.y) > 9) controlTap = null;
  }, true);
  document.addEventListener('pointercancel', event => {
    if (controlTap?.id === event.pointerId) controlTap = null;
  }, true);
  document.addEventListener('pointerup', event => {
    if (controlTap?.id !== event.pointerId) return;
    const { control } = controlTap;
    controlTap = null;
    if (control.disabled || event.target.closest(controls) !== control) return;
    activated = { control, pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
    control.click();
  }, true);
  document.addEventListener('click', event => {
    if (!activated || !event.isTrusted || !event.detail || performance.now() - activated.time > 450) return;
    const sameTouch = (event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents)
      && (event.pointerId === activated.pointerId || Math.hypot(event.clientX - activated.x, event.clientY - activated.y) < 10);
    if (sameTouch || event.target.closest(controls) === activated.control) {
      activated = null;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  function sync() {
    const expanded = workspace.dataset.sheet !== 'peek';
    content.inert = mobileScreen.matches && !expanded;
    mapPanel.inert = mobileScreen.matches && workspace.dataset.sheet === 'full';
    handle.setAttribute('aria-expanded', String(expanded));
    overview.setAttribute('aria-expanded', String(expanded));
    handle.setAttribute('aria-label', expanded ? 'Collapse route details' : 'Expand route details');
  }

  function set(position) {
    if (!mobileScreen.matches) return;
    if (position === 'peek' && content.contains(document.activeElement)) handle.focus({ preventScroll: true });
    workspace.dataset.sheet = position;
    sync();
  }

  function heights() {
    const height = workspace.clientHeight;
    const peek = Math.min(height, bar.offsetHeight + 1 + (parseFloat(getComputedStyle(content).paddingBottom) || 0));
    const full = Math.max(peek, height - 10);
    return [peek, Math.min(full, Math.max(peek + 60, Math.min(0.54 * height, 480))), full];
  }

  function toggle() {
    set(workspace.dataset.sheet === 'peek' ? 'half' : 'peek');
  }

  function clearDrag() {
    gesture = null;
    workspace.style.removeProperty('--sheet-drag-height');
    delete workspace.dataset.sheetDragging;
  }

  bar.addEventListener('pointerdown', event => {
    if (!mobileScreen.matches || !event.isPrimary || event.button !== 0) return;
    const control = event.target.closest('#sheet-handle, #sheet-overview');
    if (!control) return;
    skipClick = false;
    gesture = { id: event.pointerId, startY: event.clientY, startHeight: sheet.offsetHeight, startTime: event.timeStamp, moved: false };
    control.setPointerCapture(event.pointerId);
  });
  bar.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const delta = gesture.startY - event.clientY;
    if (!gesture.moved && Math.abs(delta) < 7) return;
    gesture.moved = true;
    const [peek, , full] = heights();
    const height = Math.max(peek, Math.min(full, gesture.startHeight + delta));
    workspace.dataset.sheetDragging = '';
    workspace.style.setProperty('--sheet-drag-height', `${height}px`);
  });
  bar.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.moved) {
      clearDrag();
      return;
    }

    const delta = gesture.startY - event.clientY;
    const start = positions.indexOf(workspace.dataset.sheet);
    const speed = Math.abs(delta) / Math.max(1, event.timeStamp - gesture.startTime);
    let closest = 0;
    let distance = Infinity;
    for (const [index, height] of heights().entries()) {
      const gap = Math.abs(height - (gesture.startHeight + delta));
      if (gap < distance) {
        closest = index;
        distance = gap;
      }
    }
    if (closest === start && Math.abs(delta) > 24 && speed > 0.25) {
      closest = Math.max(0, Math.min(positions.length - 1, start + Math.sign(delta)));
    }
    skipClick = true;
    clearDrag();
    set(positions[closest]);
  });
  bar.addEventListener('lostpointercapture', () => {
    if (gesture) clearDrag();
  });
  const toggleOnTap = event => {
    if (skipClick && event.detail) return;
    toggle();
  };
  handle.addEventListener('click', toggleOnTap);
  handle.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const start = positions.indexOf(workspace.dataset.sheet);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : start + (event.key === 'ArrowUp' ? 1 : -1);
    set(positions[Math.max(0, Math.min(positions.length - 1, index))]);
  });
  overview.addEventListener('click', toggleOnTap);
  action.addEventListener('click', () => document.getElementById('draw-route').click());
  mobileScreen.addEventListener('change', () => { clearDrag(); sync(); });
  sync();

  return {
    set,
    padding() {
      if (!mobileScreen.matches) return undefined;
      const [peek] = heights();
      const height = workspace.clientHeight;
      return { top: 60, right: 54, bottom: Math.max(0, Math.min(peek + 38, height - 114)), left: 30 };
    },
    refresh(stops, route, { drawing, tracing, status }) {
      const start = stops[0];
      const end = stops.at(-1);
      const distance = document.getElementById('distance').textContent;
      const duration = document.getElementById('duration').textContent;
      document.getElementById('sheet-title').textContent = tracing ? 'Drawing a route' : end.point ? `To ${end.name}` : start.point ? `From ${start.name}` : 'Plan a route';
      document.getElementById('sheet-description').textContent = tracing ? 'Tap Finish when your route is ready' : route
        ? [distance, ...(route.kind === 'sketch' ? ['Drawn line'] : [duration])].join(' · ')
        : status || (start.point ? end.point ? 'Route pending' : 'Choose a destination' : end.point ? 'Choose a start' : 'Draw or choose your stops');
      action.hidden = tracing;
      document.getElementById('sheet-action-text').textContent = drawing ? 'Exit draw' : 'Draw';
      action.firstElementChild.innerHTML = icon(drawing ? 'close' : 'pen');
    },
  };
}
