import { icon, ICON_NAMES } from '../icons.js';
import { UNITS } from '../../sim/data.js';

// h('button.m-btn.red', { onclick, 'aria-label': '' }, 'text', node, ...). Strings become text nodes.
export function h(spec, attrs, ...kids) {
  if (attrs instanceof Node || typeof attrs === 'string' || Array.isArray(attrs)) { kids.unshift(attrs); attrs = null; }
  const [tag, ...cls] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (tag === 'button') el.type = 'button';
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'html') el.innerHTML = v;
    else if (k === 'style') for (const p in v) el.style.setProperty(p, v[p]);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return el;
}

const known = new Set(ICON_NAMES);
export function ico(name, cls = '') {
  return h('span.m-ico', { class: cls, 'aria-hidden': 'true', html: known.has(name) ? icon(name) : '' });
}

// A unit's portrait. Until the rendered portraits arrive the plain icon stands in.
export function portrait(app, type, cls = '') {
  const el = h('span.m-face', { class: cls, 'data-unit': type, 'aria-hidden': 'true' });
  fillPortrait(app, el);
  return el;
}
export const foePortrait = (app, type, cls = '') => portrait(app, type, 'foe ' + cls);
export function fillPortrait(app, el) {
  const type = el.dataset.unit, pic = app.portraits?.get(type);
  if (!pic) { if (!el.firstChild) el.append(ico('unit-' + type)); return; }
  el.replaceChildren(copyOf(el.classList.contains('foe') ? inTheirColours(type, pic) : pic)); el.classList.add('ready');
}
// Pictures are canvases, not image addresses: some hosts allow images from their own files only.
export function copyOf(pic) { const c = h('canvas', { width: pic.width, height: pic.height }); c.getContext('2d').drawImage(pic, 0, 0); return c; }
// Portraits come in our cobalt. The rival's squad is shown in vermilion by turning the blues.
const theirs = new Map();
function inTheirColours(type, pic) {
  if (theirs.has(type)) return theirs.get(type);
  const c = copyOf(pic), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], gr = p[i + 1], b = p[i + 2], blue = b - Math.max(r, gr);
    if (!p[i + 3] || blue < 14 || r > gr + 12) continue;
    // Cobalt 1f7bff becomes vermilion ff4a2b; paler and darker blues keep their lightness.
    const low = Math.min(r, gr), k = Math.min(1, blue / 40);
    p[i] += (b - r) * k; p[i + 1] += (low + (gr - low) * 0.47 - gr) * k; p[i + 2] += (low * 1.05 - b) * k;
  }
  g.putImageData(d, 0, 0); theirs.set(type, c); return c;
}

export const clock = (sec) => { const s = Math.max(0, Math.round(sec)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const count = (v) => COUNT[v] ?? String(v);
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// For tight spots: Rifle, Rocket, Runner.
export const shortName = (t) => UNITS[t].name.replace(/ (Squad|Team)$|^Key /, '');
// "one Bastion", "three Bastions"
const MANY = { marksman: 'Marksmen', scorcher: 'Scorchers', wasp: 'Wasps', aegis: 'Aegis', colossus: 'Colossus' };
export const namePlural = (t) => MANY[t] || UNITS[t].name + 's';
