// iOS has no web vibration API, but toggling a native switch gives a light tap when it
// happens inside a touch. Elsewhere fall back to navigator.vibrate. Silent when neither exists.
let label = null;
export function makeHaptic(enabled) {
  const last = { t: 0 };
  return (name) => {
    if (!enabled()) return;
    const now = performance.now();
    if (now - last.t < 40) return;
    last.t = now;
    if (navigator.vibrate) { try { navigator.vibrate({ tap: 8, confirm: 16, deny: [12, 40, 12], warn: 30 }[name] || 8); } catch { /* blocked before first gesture */ } return; }
    if (!label) {
      label = document.createElement('label'); label.id = 'haptic'; label.setAttribute('aria-hidden', 'true');
      label.innerHTML = '<input type="checkbox" switch tabindex="-1">';
      document.body.append(label);
    }
    label.click();
    if (name === 'confirm' || name === 'deny') setTimeout(() => label.click(), 70);
  };
}
