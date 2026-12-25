// Tiny DOM helpers. Text only ever enters the page through text nodes, so nothing a save file or a mission holds can become markup.
import { joinUnits } from './format.js';

const SVG = 'http://www.w3.org/2000/svg';

function fill(el, props, kids, attrOnly) {
  for (const k in props) {
    const v = props[k];
    if (v === null || v === undefined) continue;
    if (k.startsWith('aria-')) { el.setAttribute(k, String(v)); continue; } // aria-checked="false" is a statement, not an absence
    if (v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'on') for (const e in v) el.addEventListener(e, v[e]);
    else if (k === 'data') for (const d in v) el.dataset[d] = v[d];
    else if (k === 'vars') for (const c in v) el.style.setProperty(c, v[c]);
    else if (!attrOnly && k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false || k === '') continue;
    if (Array.isArray(k)) add(el, k); else el.append(k.nodeType ? k : joinUnits(String(k)));
  }
}
/** h('div', {class, on:{click}, data:{}, vars:{'--x':1}}, ...children) */
export const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids, false);
export const s = (tag, props, ...kids) => fill(document.createElementNS(SVG, tag), props, kids, true);

/** Write only when the value really changed: a DOM write costs a style pass even if the text is the same. */
export function setText(el, text) { if (el.__t !== text) { el.__t = text; el.textContent = text; } }
export function setOn(el, cls, on) { const k = `__${cls}`; if (el[k] !== on) { el[k] = on; el.classList.toggle(cls, on); } }
