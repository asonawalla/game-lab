// The ladder: your rating and how it got there on one page, the next rival on the other.
import { h, ico } from './dom.js';
import { hub, rivalFace, rivalTip, units, tipOn, playRow, RIVALS } from './parts.js';
import { mapThumb } from './mapthumb.js';
import { tierOf, nextTier, nextOpponent } from '../../meta/ladder.js';
import { getMap } from '../../sim/maps.js';

// Your rating after each recent match: straight lines between square marks. The scale always reaches the next tier, and that line says its name.
function chart(rs, next, w, hgt) {
  const left = 46, edge = 10, min = Math.min(...rs), max = Math.max(...rs, next?.min ?? 0), most = Math.max(2, Math.floor(hgt / 56));
  const step = [50, 100, 200, 500].find((s) => Math.ceil(max / s) - Math.floor(min / s) <= most) || 1000, lo = Math.floor(min / step) * step, hi = max === next?.min ? max : Math.max(lo + step, Math.ceil(max / step) * step);
  const x = (i) => Math.round(rs.length < 2 ? (left + w) / 2 : left + edge + (i / (rs.length - 1)) * (w - left - 2 * edge)), y = (r) => Math.round(edge + (1 - (r - lo) / (hi - lo)) * (hgt - 2 * edge));
  const line = (v) => `<path d="M${left} ${y(v)}H${w}" class="grid"/><text x="0" y="${y(v) + 5}">${v}</text>`; let out = '';
  for (let v = lo; v <= hi; v += step) if (v === lo || !next || Math.abs(v - next.min) > step * 0.75) out += line(v);
  if (next) out += line(next.min) + `<text x="${left}" y="${y(next.min) + 5}" class="tier">${next.name}</text>`;
  return `<svg width="${w}" height="${hgt}">${out}<path d="M${rs.map((r, i) => `${x(i)} ${y(r)}`).join('L')}" class="line"/>${rs.map((r, i) => `<rect x="${x(i) - 5}" y="${y(r) - 5}" width="10" height="10"/>`).join('')}</svg>`;
}

export function ladder(ui) {
  const { app } = ui, L = app.profile.ladder, saved = ui.saved(), held = saved?.mode === 'ladder' && saved.opp; // a saved match keeps its rival
  const opp = held ? { rating: held.rating, rival: RIVALS[held.rivalId], map: getMap(held.mapId) } : nextOpponent(app.profile), { rival: r, map } = opp, next = nextTier(L.rating);
  const rs = L.history.length ? L.history.map((e) => e.r) : [L.rating], said = [rs.length > 1 ? `Your rating after each of the last ${rs.length} matches, from ${rs[0]} to ${rs.at(-1)}.` : '', next ? `${next.name} starts at ${next.min}.` : ''];
  const plot = h('div.plot', { role: 'img', 'aria-label': said.filter(Boolean).join(' ') || `Your rating: ${L.rating}` }), field = h('div.field', { html: mapThumb(map.id) });
  const tabs = hub(ui, 'ladder');
  const el = h('section.scr.ladder', tabs.top, h('div.pages',
    h('div.page', h('div.rating', h('h1', { 'aria-label': `Your rating: ${L.rating}` }, String(L.rating)), h('h2', tierOf(L.rating).name)), plot),
    h('div.page',
      h('div.facing', h('button', { 'aria-label': `${r.name}, rating ${opp.rating}. What to expect`, onclick: tipOn(ui, () => rivalTip(app, r)) }, rivalFace(r.id), h('span', h('h2', r.name), `Rating ${opp.rating}`), h('span.more', ico('info'))), units(app, r.deck)),
      // The map's picture stands under its name where there is room for it, and else in its tip.
      h('div.where', h('button.ground', { 'aria-label': `Map: ${map.name}`, onclick: tipOn(ui, () => [field.firstChild.getClientRects().length ? null : h('div', { html: mapThumb(map.id) }), h('p', map.note)]) }, h('span.dim', 'Map'), map.name, h('span.more', ico('info'))), field),
      h('div.end', playRow(ui, { start: () => app.startLadder(opp) })))), tabs.foot);
  let was = '';
  return {
    el, opaque: true, address: () => 'ladder',
    layout() {
      const w = plot.clientWidth, hgt = plot.clientHeight, key = `${w}x${hgt}`;
      if (w && hgt && key !== was) { was = key; plot.innerHTML = chart(rs, next, w, hgt); }
    },
  };
}
