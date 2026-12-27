import { UNIT, MAPS, POWERS, MODS, MISSIONS, BOTS, mission, daily, skirmish } from './rules.js';
import { unlocked } from './profile.js';

// Hashes also work in a standalone file and on a cached home screen install.
// Only catalog choices are addressable. A link never starts or replaces a save.
const slug = (entry) => (entry.name || entry.title).toLowerCase().replaceAll(' ', '-');
const filters = [
  ['map', 'map', MAPS],
  ['difficulty', 'bot', BOTS],
  ['support', 'power', POWERS],
  ['rules', 'mod', MODS],
];
const screens = ['settings', 'how-to-play', 'progress', 'daily'];

export function address(page, selected) {
  if (page === 'home') return '';
  if (page === 'armory') return '#armory/' + slug(UNIT[selected]);
  if (page === 'campaign' || page === 'missions') return '#' + page + '/' + slug(MISSIONS[selected.index]);
  if (page === 'skirmish') {
    const query = new URLSearchParams();
    for (const [name, key, entries] of filters) query.set(name, slug(entries[selected[key]]));
    return '#skirmish?' + query;
  }
  return '#' + page;
}

export function resolve(hash, profile) {
  const [path, query] = hash.slice(1).split('?');
  const [page, item] = path.split('/');
  if (page === 'campaign' || page === 'missions') {
    const i = MISSIONS.findIndex((m) => slug(m) === item);
    return { page, cfg: mission(i >= 0 && i <= unlocked(profile) ? i : profile.current) };
  }
  if (page === 'armory') {
    return {
      page,
      unit: Math.max(
        0,
        UNIT.findIndex((u) => slug(u) === item),
      ),
    };
  }
  if (page === 'skirmish') {
    const params = new URLSearchParams(query);
    const choices = { ...profile.skirmish };
    for (const [name, key, entries] of filters) {
      const i = entries.findIndex((e) => slug(e) === params.get(name));
      if (i >= 0) choices[key] = i;
    }
    return { page, cfg: skirmish(choices) };
  }
  if (page === 'daily') return { page, cfg: daily() };
  if (screens.includes(page)) return { page };
  return { page: 'home' };
}
