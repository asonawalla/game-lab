// Checks the screens of the interface against the rules a machine can check (docs/INTERFACE.md, sections 1 to 3), in every shape of a window, on the pages of dev/ui.html.
// node tools/rules.mjs [name ...] [--shape desk,open,hand,book,low] [--inset 59,0,34,0] [--size 1440x900]      one line for every finding, exit code 1 when there are any
import { SHAPES, visit, words } from './ui-pages.mjs';

/** In the page. o = {shape, inset: [top, right, bottom, left], made: the still picture was made for a window like this one} -> the findings, each of them once. */
async function look({ shape, inset, made }) {
  const { LEGIBLE, contrast, luminance, luminances, pieces, share } = await import('/src/game/legible.js');
  const W = innerWidth, H = innerHeight, desk = shape === 'desk', out = new Set(), say = (what, text = '') => out.add(text ? `${what}: ${text.trim().replace(/\s+/g, ' ').slice(0, 60)}` : what);
  const roots = [document.getElementById('boot'), document.getElementById('ui')].filter(Boolean), copied = '.touch, .t-show';      // the cockpit has its own look
  const seen = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); if (!r.width || !r.height || c.visibility === 'hidden') return false; for (let a = e; a && a !== document.body; a = a.parentElement) { if (Number(getComputedStyle(a).opacity) < 0.05) return false; } return true; };
  const all = roots.flatMap((r) => [r, ...r.querySelectorAll('*')]).filter((e) => !e.closest(copied) && seen(e)), buttons = all.filter((e) => e.matches('button, input'));
  /** The part of a box that its scrolling and clipping ancestors leave of it, and whether one of them cuts it off for good. */
  function inside(r, e) {
    let b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, cut = false;
    for (let a = e; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue; const p = a.getBoundingClientRect(), scrolls = /auto|scroll/.test(c.overflowY);
      if (b.right > p.right + 1 || b.left < p.left - 1 || (!scrolls && (b.bottom > p.bottom + 1 || b.top < p.top - 1))) cut = true;
      b = { left: Math.max(b.left, p.left), top: Math.max(b.top, p.top), right: Math.min(b.right, p.right), bottom: Math.min(b.bottom, p.bottom) };
    }
    return { b, cut, gone: b.right - b.left < 2 || b.bottom - b.top < 2 };
  }
  const covered = (b, e) => { const at = document.elementsFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)[0]; return at && !at.contains(e) && !e.contains(at) && !at.closest('.route, #still'); };      // what lets a finger through does not cover, and the picture is behind everything
  // ---- text
  const texts = [], sizes = new Set();
  for (const root of roots) for (let walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), t; (t = walk.nextNode());) {
    const e = t.parentElement; if (!t.data.trim() || e.closest(copied) || e.closest('style, script') || !seen(e)) continue;
    const s = parseFloat(getComputedStyle(e).fontSize), big = s > 30 ? s : 0, tail = big || !/[gjpqy]/.test(t.data) ? s * 0.21 : 0, lead = Number(getComputedStyle(e).getPropertyValue('--lead')) || 0.04;      // the letters count, and not the line they stand in
    const range = document.createRange(); range.selectNodeContents(t); for (const q of range.getClientRects()) { const r = { left: q.left + big * lead, top: q.top + big * 0.19, right: q.right, bottom: q.bottom - tail }, i = inside(r, e); if (i.cut) say('cut off', t.data); if (!i.gone) texts.push({ t: t.data, e, b: i.b }); }
    const size = Math.round(s * 10) / 10; sizes.add(size); if (size < 15) say(`letters of ${size} px`, t.data);
    const cockpit = e.closest('.help, kbd, .hint, .light, .caption');         // these speak of what is written on the display and on the controls
    if (getComputedStyle(e).textTransform === 'uppercase' || (!cockpit && /\b[A-Z]{3,}\b/.test(t.data.replace(/\bNASA\b/g, '')))) say('capitals', t.data);
    if (/[·|•—]| [-–/] /.test(t.data)) say('words joined by a character', t.data);
    if (/\b0\d\b/.test(t.data) && !/:\d/.test(t.data) && !e.closest('[data-key="runway"]')) say('a number with a zero before it', t.data);
  }
  if (sizes.size > 4) say(`${sizes.size} sizes of letters`, [...sizes].sort((a, b) => a - b).join(', '));
  const WORDS = /\b(medals?|gold|silver|bronze|grades?|achievements?|patch(es)?|orbiter|vehicle|HUD|boards|cone|autoland|autopilot|simsup|centre|colour|metres?|tyres?|debrief|briefing|logbook)\b/i;
  for (const e of all) for (const s of [e.childElementCount ? '' : e.textContent, e.title, e.getAttribute('aria-label')]) if (s && WORDS.test(s)) say('a word that is not used here', s);
  // ---- can it be read: every word on its own ground, a fill or, straight on the picture, what nineteen of twenty pixels behind each piece of it are at least; and is every button to be seen there
  const pad = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); }, dot = pad(1, 1), colors = new Map();
  const colorOf = (css) => { if (!colors.has(css)) { dot.clearRect(0, 0, 1, 1); dot.fillStyle = css; dot.fillRect(0, 0, 1, 1); colors.set(css, [...dot.getImageData(0, 0, 1, 1).data]); } return colors.get(css); };
  const under = document.getElementById('still'), img = under.querySelector('img'), picture = pad(W, H); picture.fillStyle = getComputedStyle(under).backgroundColor; picture.fillRect(0, 0, W, H);
  if (img) { const r = img.getBoundingClientRect(), k = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; picture.drawImage(img, r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h); }
  for (const e of all) if (e.matches('.cover')) { picture.fillStyle = getComputedStyle(e).backgroundColor; picture.fillRect(0, 0, W, H); }      // there is no map yet
  const filled = (e) => { for (let a = e; a && a !== document.body; a = a.parentElement) { const c = colorOf(getComputedStyle(a).backgroundColor); if (c[3] > 250) return c; } return null; };
  const behind = (e, b) => { const c = filled(e); return c ? [luminance(c)] : luminances(picture.getImageData(b.left, b.top, Math.max(1, b.right - b.left), Math.max(1, b.bottom - b.top)).data); };
  const read = (what, e, b, need) => { if (e.closest(':disabled, [inert]') || covered(b, e) || (!made && !filled(e))) return; const l = luminance(colorOf(getComputedStyle(e).color)), least = Math.min(...pieces({ x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }).flatMap((p) => { const all = behind(e, { left: p.x0, top: p.y0, right: p.x1, bottom: p.y1 }); return [contrast(l, share(all, 0.05)), contrast(l, share(all, 0.95))]; })); if (least < need) say(`a contrast of ${least.toFixed(1)} and not ${need}`, what); };
  for (const { t, e, b } of texts) { const c = getComputedStyle(e); read(t, e, b, parseFloat(c.fontSize) >= 24 && c.fontWeight >= 600 ? LEGIBLE.large : LEGIBLE.small); }
  for (const e of all) if (e.matches('.won i:not(.missing) svg')) read('a star', e, e.getBoundingClientRect(), LEGIBLE.large);
  for (const e of all) if (e.matches('.after .btn')) { const c = colorOf(getComputedStyle(e).backgroundColor), n = contrast(luminance(c), share(behind(e.parentElement, e.getBoundingClientRect()), 0.5)); if (made && n < 1.25) say(`a button that is not to be seen on the picture, ${n.toFixed(2)}`, e.textContent); }
  // ---- the look
  const none = (v) => !v || v === 'none' || v === 'normal';
  for (const e of all) {
    for (const pseudo of [null, '::before', '::after']) {
      const c = getComputedStyle(e, pseudo), name = `${e.tagName.toLowerCase()}.${e.getAttribute('class') || ''}${pseudo || ''}`; if (pseudo && none(c.content)) continue;
      if (!none(c.boxShadow) || !none(c.textShadow)) say('a shadow', name); if (/gradient/.test(c.backgroundImage + c.maskImage)) say('a gradient', name); if (!none(c.filter) || !none(c.backdropFilter)) say('a filter', name);
      if (['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(c[`border${s}Width`]) > 0 && c[`border${s}Style`] !== 'none')) say('a border', name);
    }
  }
  // ---- what stands side by side is of one size, and there is something on every button
  for (const row of all.filter((e) => e.matches('.strip-end, .acts, .choice.grid'))) for (const side of ['width', 'height']) {
    const them = [...row.children].filter((e) => seen(e) && !e.matches('.primary')).map((e) => Math.round(e.getBoundingClientRect()[side])); if (Math.max(...them) - Math.min(...them) > 1) say(`buttons of unequal ${side}`, `${row.className}: ${them.join(', ')}`);
  }
  for (const e of all) if (e.matches('.choice')) { const lines = new Map(); for (const b of e.children) lines.set(b.offsetTop, (lines.get(b.offsetTop) || 0) + 1); const n = [...lines.values()]; if (n.some((x) => x !== n[0])) say('a gap among the answers', `${e.getAttribute('aria-label')}, ${n.join(' and ')}`); }
  for (const e of buttons) if (e.matches('button') && !e.textContent.trim() && ![...e.querySelectorAll('svg')].some(seen)) say('a button with nothing on it', e.getAttribute('aria-label') || e.className);
  for (const e of all) if (e.matches('.tape') && e.getBoundingClientRect().width < 150) say(`a tape of ${Math.round(e.getBoundingClientRect().width)} px`);
  // ---- places
  const least = desk ? 44 : 48, edge = desk ? 40 : [16, 20], [top, right, bottom, left] = inset.map((v, i) => v + (desk ? edge : edge[i % 2]));
  const boxes = buttons.map((e) => { const r = e.getBoundingClientRect(), i = inside(r, e); return { e, r, ...i, name: e.getAttribute('aria-label') || e.textContent || e.tagName }; }).filter((x) => !x.gone && !covered(x.b, x.e));
  const fill = (e) => getComputedStyle(e).backgroundColor, orange = boxes.filter((x) => fill(x.e) === 'rgb(255, 91, 31)').length; if (orange > 1) say(`${orange} filled orange buttons`);
  for (const x of boxes) {
    if (x.r.height < least - 0.5 || x.r.width < least - 0.5) say(`a target of ${Math.round(x.r.width)} by ${Math.round(x.r.height)}`, x.name);
    if (x.cut) say('a button that is cut off', x.name);
    if (x.e.scrollWidth > x.e.clientWidth + 1 && x.e.matches('button')) say('words wider than their button', x.name);
    if (shape === 'book' && x.b.top < H / 2 && x.b.bottom > H / 2 && !x.e.closest('.panel-body, .marks')) say('a button on the fold', x.name);
  }
  for (const { t, b, e } of [...texts, ...boxes.filter((x) => fill(x.e) !== 'rgba(0, 0, 0, 0)').map((x) => ({ t: x.name, b: x.b, e: x.e }))]) {      // a button without a fill is as large as its words
    if (covered(b, e)) continue;
    if (b.left < left - 1 || b.right > W - right + 1 || b.top < top - 1 || (b.bottom > H - bottom + 1 && !e.closest('.panel-body')) || b.bottom > H + 1) say('outside the clear edge', `${t} (${Math.round(b.left)}, ${Math.round(b.top)}, ${Math.round(b.right)}, ${Math.round(b.bottom)})`);
    if (shape === 'open' && b.left < W / 2 - 1 && b.right > W / 2 + 1) say('across the fold', t);
  }
  if (document.querySelector('.menu, .after') && !document.querySelector('.drawer > *')) { const first = Math.min(...[...texts.filter((x) => !x.e.matches('.digits')), ...boxes.filter((x) => fill(x.e) !== 'rgba(0, 0, 0, 0)')].map((x) => x.b.left)); if (Math.abs(first - left) > 2) say('the words do not begin at the clear edge', first.toFixed(1)); }
  const over = (a, b, by = 2) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > by && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > by + 3;
  const front = texts.filter((x) => !covered(x.b, x.e));
  front.forEach((a, i) => { for (const b of front.slice(i + 1)) if (a.e !== b.e && over(a.b, b.b)) say('words on words', `${a.t} / ${b.t}`); });
  const parts = (e) => (e.matches('.start') ? [...e.children] : [e]).map((x) => x.getBoundingClientRect());        // a mark on the map and its plate are two corners of one button, with nothing between them
  boxes.forEach((a, i) => { for (const b of boxes.slice(i + 1)) if (!a.e.contains(b.e) && !b.e.contains(a.e) && over(a.b, b.b, 0) && parts(a.e).some((p) => parts(b.e).some((q) => over(p, q, 0)))) say('a button on a button', `${a.name} / ${b.name}`); });
  for (const m of all) if (m.matches('.toast')) for (const e of all) if (e.matches('.mark, .plate') && over(m.getBoundingClientRect(), e.getBoundingClientRect(), 0)) say('a message on a start', e.textContent);
  for (const e of document.querySelectorAll('#ui, .stage, .drawer')) if (e.scrollTop || e.scrollLeft) say('the whole page has been pushed aside', `${e.scrollLeft}, ${e.scrollTop}`);
  for (const e of document.querySelectorAll('.panel-body')) if (e.scrollWidth > e.clientWidth + 1) say('a list that goes sideways', `${e.scrollWidth} in ${e.clientWidth}`);
  return [...out];
}

const { names, shapes, inset = '0,0,0,0', size } = words(), found = []; let n = 0;
const checked = async (page, shape, made = !size && inset === '0,0,0,0') => page.evaluate(look, { shape, inset: shape === 'desk' ? [0, 0, 0, 0] : inset.split(',').map(Number), made });
/** The phone is turned or folded under somebody who has read a long page to its end: what stands there then has to be as good. Not with --inset: that belongs to one way of holding it. */
const OTHER = { open: 'book', book: 'open', hand: 'low', low: 'hand' };
async function turned(page, shape) {
  const to = SHAPES[OTHER[shape]]; if (!to || size || inset !== '0,0,0,0' || !await page.evaluate(() => { const p = document.querySelector('.panel-body'), long = p && p.scrollHeight > p.clientHeight + 1; if (long) p.scrollTop = 1e6; return long; })) return [];
  await page.waitForTimeout(100); await page.setViewportSize({ width: to[0], height: to[1] }); await page.waitForTimeout(400); return (await checked(page, OTHER[shape], false)).map((f) => `turned to ${OTHER[shape]}: ${f}`);
}
await visit({ names, shapes, inset, size, each: async (page, name, shape, errors) => { n++; for (const f of [...errors, ...await checked(page, shape), ...await turned(page, shape)]) found.push(`${name}.${shape}: ${f}`); } });
for (const f of found.sort()) console.log(f);
console.log(`${n} pages, ${found.length} findings`); process.exitCode = found.length ? 1 : 0;
