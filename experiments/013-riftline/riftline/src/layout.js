// Full width is always available when folded detection is absent. A player
// can also request a book or tabletop layout from Settings on a large screen.
export const LAYOUTS = ['Auto', 'Flat', 'Folded'];

const fitsPanels = (w, h) => (w >= h ? w >= 790 && h >= 505 : w >= 570 && h >= 760);

export function splitFor(w, h, mode, segments = [], posture = '') {
  if (mode === 'Flat' || !fitsPanels(w, h)) return null;
  const book = w >= h;
  const auto = mode === 'Auto';
  if (auto && (posture === 'continuous' || (segments.length !== 2 && posture !== 'folded'))) return null;
  const axis = book ? 'x' : 'y',
    dimension = book ? 'width' : 'height',
    length = book ? w : h;
  let a = length / 2,
    b = a;
  if (segments.length === 2) {
    const [first, second] = [...segments].sort((u, v) => u[axis] - v[axis]);
    const edge = first[axis] + first[dimension],
      other = second[axis];
    if (edge >= length * 0.36 && other <= length * 0.64 && other >= edge - 1) {
      a = edge;
      b = other;
    } else if (auto) return null;
  }
  // Reserve a small band on either side of the bend for comfortable taps.
  return { style: book ? 'book' : 'table', first: a - 6, gap: Math.max(0, b - a) + 12 };
}

export function watchLayout(root, settings) {
  function update() {
    root.toggleAttribute('data-fold-ready', fitsPanels(root.clientWidth, root.clientHeight));
    const split = splitFor(
      root.clientWidth,
      root.clientHeight,
      settings.layout,
      window.viewport?.segments || [],
      navigator.devicePosture?.type,
    );
    if (split) {
      root.dataset.fold = split.style;
      root.style.setProperty('--first-panel', split.first + 'px');
      root.style.setProperty('--fold-gap', split.gap + 'px');
    } else if (root.dataset.fold) {
      delete root.dataset.fold;
      root.style.removeProperty('--first-panel');
      root.style.removeProperty('--fold-gap');
    }
  }
  // iOS can deliver a viewport resize before it delivers element bounds.
  // Refresh the panel grid before handling a touch in the new orientation.
  window.addEventListener('resize', update);
  window.visualViewport?.addEventListener('resize', update);
  new ResizeObserver(update).observe(root);
  navigator.devicePosture?.addEventListener?.('change', update);
  window.matchMedia('(device-posture: folded)').addEventListener?.('change', update);
  update();
  return update;
}
