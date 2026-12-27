import { showcase } from './showcase.js';
import { Match, loadMatch } from './match.js';
import { AudioBus } from './audio.js';
import { LAYOUTS, watchLayout } from './layout.js';
import { drawMapPreview } from './field.js';
import { initUnits, loadArt } from './assets.js';
import { MAPS, POWERS, MODS, mission, daily, skirmish } from './rules.js';
import {
  readProfile,
  storeProfile,
  clearStash,
  unStash,
  unlocked,
  commitMatch,
  syncProfile,
  isoDay,
} from './profile.js';
import {
  home,
  campaign,
  setup,
  missionList,
  armory,
  manual,
  record,
  pause,
  settings,
  result,
  confirmBattle,
  soundButton,
  speedOptions,
} from './menu.js';
import { address, resolve } from './routes.js';
import { helpTips } from './hints.js';

const $ = (selector) => document.querySelector(selector);
initUnits();
const main = $('#main'),
  root = $('#app'),
  combat = $('#battle'),
  modal = $('#modal');
const tips = helpTips(root);
const labels = {
  manual: 'How to play',
  settings: 'Settings',
  pause: 'Paused',
  result: 'Battle results',
  confirm: 'Replace saved battle',
  restart: 'Restart battle',
  loadout: 'Armory',
};
const profile = readProfile(),
  audio = new AudioBus(profile.settings);
const refreshLayout = watchLayout(root, profile.settings);
let expectedReplacement = null;
let writtenHash = null;
let chosenMission = null;
let current = null,
  page = '',
  cfg = null,
  panel = '',
  save = unStash(),
  unit = 0;
let toastTimer = 0,
  dateTimer = 0,
  displayedDate = '',
  delayClick = 0,
  loading = 0,
  beforePanel = null,
  stopShowcase = null;
if (save && !loadMatch(save)) {
  clearStash();
  save = null;
}

function toast(message) {
  const out = $('#toast');
  out.textContent = message;
  out.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => out.classList.remove('visible'), 2400);
}
const previewWatcher = new ResizeObserver((entries) => {
  const elem = entries[0]?.target;
  if (elem?.isConnected) drawMapPreview(elem, MAPS[cfg?.map ?? 0], page === 'how-to-play');
});

function setAddress(next, mode = 'push') {
  if (next === location.hash) return;
  // Save only the route in history, never a battle or a player profile.
  try {
    const state = mode === 'push' ? { from: location.hash } : mode === 'root' ? null : history.state;
    history[mode === 'push' ? 'pushState' : 'replaceState'](state, '', next || location.href.split('#')[0]);
  } catch {
    // Some embedded file viewers do not implement the History API.
    // A hash set by this fallback dispatches its own navigation event.
    // Keep an active battle local, but do clear the previous setup link
    // once the game has been disposed and the player leaves the field.
    if (current || next === '#battle') return;
    writtenHash = next;
    if (mode === 'push') location.hash = next;
    else location.replace(next || '#');
  }
}
function focusAction(element, key) {
  if (!key) return;
  [...element.querySelectorAll('button')].find((b) => b.dataset.act === key)?.focus({ preventScroll: true });
}
// Only the two date-sensitive menus roll over. An order already given,
// a confirmation being read or a match in progress keeps its own date.
function refreshDate() {
  if (current || panel || document.hidden || !displayedDate || displayedDate === isoDay()) return;
  if (page === 'daily') {
    if (main.querySelector('[aria-busy]')) return;
    cfg = daily();
  }
  view(page, true);
}
function show(name, view, preserve = false) {
  tips.hide();
  stopShowcase?.();
  stopShowcase = null;
  page = root.dataset.page = name;
  clearTimeout(dateTimer);
  displayedDate = name === 'daily' ? cfg.date : name === 'progress' ? isoDay() : '';
  if (displayedDate) dateTimer = setTimeout(refreshDate, 86400000 - (Date.now() % 86400000) + 20);
  previewWatcher.disconnect();
  const focus = preserve && document.activeElement?.dataset.act;
  const previous = preserve && main.querySelector('.scroll-body,.utility-body,.ops-list');
  const top = previous?.scrollTop || 0;
  const oldMap = preserve ? $('#mini') : null;
  main.hidden = false;
  combat.hidden = true;
  main.innerHTML = view;
  if (name === 'home')
    stopShowcase = showcase($('#theater'), profile.settings, () => toast('Could not load the map'));
  if (preserve) {
    const scroll = main.querySelector('.scroll-body,.utility-body,.ops-list');
    if (scroll) scroll.scrollTop = top;
    focusAction(main, focus);
  }
  let canvas = $('#mini');
  if (!canvas) return;
  const map = MAPS[cfg?.map ?? 0];
  const tutorial = name === 'how-to-play';
  if (oldMap?.dataset.map === map.name) {
    canvas.replaceWith(oldMap);
    canvas = oldMap;
  } else {
    canvas.dataset.map = map.name;
  }
  loadArt(map, !tutorial)
    .then(() => {
      if (!canvas.isConnected) return;
      drawMapPreview(canvas, map, tutorial);
      canvas.classList.add('loaded');
      previewWatcher.observe(canvas);
    })
    .catch(() => {
      if (canvas.isConnected) toast('Could not load the map');
    });
}
function finishMatch() {
  if (!current) return;
  current.dispose();
  current = null;
  audio.setBattle(false);
}
function view(name, preserve = false, expanded = false) {
  switch (name) {
    case 'campaign':
      return show(name, campaign(profile, cfg.index), preserve);
    case 'missions':
      return show(name, missionList(profile, cfg.index, expanded), preserve);
    case 'skirmish':
    case 'daily':
      return show(name, setup(cfg, profile), preserve);
    case 'settings':
      return show(name, settings(profile.settings), preserve);
    case 'how-to-play':
      return show(name, manual(null, expanded), preserve);
    case 'progress':
      return show(name, record(profile), preserve);
    case 'armory':
      return show(name, armory(unit), preserve);
    default:
      return show('home', home(profile, save), preserve);
  }
}
function navigate(next, mode = 'push') {
  ++loading;
  delayClick = 0;
  dismiss();
  if (current && !current.ended) {
    current.pause();
    if (current.g.started) save = current.save();
  }
  finishMatch();
  const route = resolve(next, profile);
  const preserve = page === route.page;
  cfg = route.cfg || null;
  unit = route.unit ?? 0;
  setAddress(address(route.page, cfg ?? unit), mode);
  view(route.page, preserve);
}
function goHome() {
  if (history.state?.from === '' && location.hash) history.back();
  else navigate('', 'root');
}
function back() {
  if (typeof history.state?.from === 'string') history.back();
  else if (page === 'missions') briefing(cfg, true);
  else goHome();
}
function briefing(config, preserve = false) {
  ++loading;
  dismiss();
  const wasBattle = !!current;
  finishMatch();
  cfg = config;
  setAddress(address(cfg.mode, cfg), preserve || wasBattle ? 'replace' : 'push');
  view(cfg.mode, preserve);
}
function applySettings(...keys) {
  if (keys.length) storeProfile(profile, keys);
  refreshLayout();
  audio.sync();
  if (current) current.reflow();
}

// A single sheet replaces the controls while the match is paused. Its
// sections have a fixed destination, with no stack of nested dialogs.
function showPanel(which, preserve = false, expanded = false) {
  tips.hide();
  if (!panel) beforePanel = document.activeElement;
  const focus = preserve && document.activeElement?.dataset.act;
  const top = preserve && modal.querySelector('.utility-body')?.scrollTop;
  let content = '';
  switch (which) {
    case 'manual':
      content = manual(current.g, expanded);
      break;
    case 'settings':
      content = settings(profile.settings);
      break;
    case 'pause':
      content = pause(current.g);
      break;
    case 'result':
      content = result(current.g, profile);
      break;
    case 'loadout':
      content = armory(unit, current.g);
      break;
    case 'confirm':
    case 'restart':
      content = confirmBattle(which === 'restart');
      break;
  }
  if (which === 'confirm') expectedReplacement = save?.stamp ?? null;
  if (page === 'battle' && ['loadout', 'settings', 'manual'].includes(which)) {
    const dest =
      which === 'loadout' ? address('armory', unit) : which === 'manual' ? '#how-to-play' : '#settings';
    setAddress(dest, panel === 'pause' ? 'push' : 'replace');
  }
  main.inert = true;
  combat.inert = true;
  panel = which;
  modal.hidden = false;
  modal.setAttribute('aria-label', labels[which]);
  modal.innerHTML = `<div class="sheet ${which}-card">${content}</div>`;
  if (top) modal.querySelector('.utility-body').scrollTop = top;
  if (focus) focusAction(modal, focus);
  if (!modal.contains(document.activeElement)) {
    const first =
      modal.querySelector('[data-act=resume], .sub-header button, [data-act=close]') ||
      modal.querySelector('button');
    first?.focus({ preventScroll: true });
  }
}
function dismiss() {
  if (!panel) return;
  tips.hide();
  modal.hidden = true;
  modal.classList.remove('final-impact');
  modal.replaceChildren();
  panel = '';
  main.inert = false;
  combat.inert = false;
  if (beforePanel?.isConnected) beforePanel.focus({ preventScroll: true });
  beforePanel = null;
}
function closePanel() {
  if (!panel) return back();
  if (panel === 'result') return;
  if (current && ['loadout', 'settings', 'manual'].includes(panel) && history.state?.from === '#battle')
    return history.back();
  if (panel === 'pause') {
    dismiss();
    current.resume();
  } else if (current?.ended) showPanel('result');
  else if (current) showPanel('pause');
  else {
    dismiss();
    refreshDate();
  }
}
function complete(g, celebrate = false) {
  save = unStash();
  commitMatch(profile, g);
  delayClick = performance.now() + (celebrate ? 970 : 350);
  modal.classList.toggle('final-impact', celebrate);
  showPanel('result');
}
async function launch(config, restore = null) {
  const token = ++loading;
  const sourcePage = page;
  // Completion clears its checkpoint before results are shown. A replay
  // should only be stopped if another window has since taken the slot.
  const expected =
    panel === 'confirm'
      ? expectedReplacement
      : current && !current.ended
        ? current.slot
        : (save?.stamp ?? null);
  const launching = modal.querySelector('.primary') || main.querySelector('.primary');
  const originalLabel = launching?.textContent;
  launching?.setAttribute('aria-busy', 'true');
  const slow = setTimeout(() => {
    if (loading === token && launching?.isConnected) launching.textContent = 'Loading battle';
  }, 250);
  try {
    await loadArt(MAPS[config.map]);
  } catch {
    if (loading === token) {
      toast('Could not load the battle. Try again.');
      queueMicrotask(refreshDate);
    }
    return;
  } finally {
    clearTimeout(slow);
    if (launching && launching.textContent !== originalLabel) launching.textContent = originalLabel;
    launching?.removeAttribute('aria-busy');
  }
  if (loading !== token) return;
  const latest = unStash();
  if ((latest?.stamp ?? null) !== (restore ? restore.stamp : expected)) {
    save = latest;
    goHome();
    toast('Battle updated in another window');
    return;
  }
  dismiss();
  finishMatch();
  previewWatcher.disconnect();
  if (!restore) clearStash();
  save = null;
  cfg = config;
  if (cfg.mode === 'skirmish') {
    for (const k in profile.skirmish) profile.skirmish[k] = cfg[k];
    storeProfile(profile, ['skirmish']);
    applySettings();
  }
  setAddress('#battle', sourcePage === 'home' ? 'push' : 'replace');
  root.dataset.page = page = 'battle';
  clearTimeout(dateTimer);
  displayedDate = '';
  stopShowcase?.();
  stopShowcase = null;
  main.replaceChildren();
  main.hidden = true;
  combat.hidden = false;
  $('#toast').classList.remove('visible');
  current = new Match(combat, cfg, { profile, audio, toast, complete }, restore);
  if (restore) {
    current.save();
    current.resume();
  }
  if (document.hidden) autoPause();
}
function autoPause() {
  if (current && !current.ended && !current.paused) {
    current.pause();
    showPanel('pause');
  }
}

function setting(k) {
  const s = profile.settings;
  s[k] = !s[k];
  applySettings(k);
}
function changePace(index) {
  profile.settings.speed = speedOptions[index];
  applySettings('speed');
}

function action(act, button) {
  if (!act || button.hasAttribute('aria-busy') || performance.now() < delayClick) return;
  if (act === 'help') {
    tips.toggle(button);
    return;
  }
  if (act !== 'sound') ++loading;
  tips.hide();
  audio.unlock();
  if (!['sound', 'deploy', 'retry', 'replace', 'resume-save'].includes(act)) audio.play('tap');
  if (act === 'home') return goHome();
  if (act === 'back' || act === 'dismiss-list') return back();
  if (act === 'close') return closePanel();
  if (act === 'sound') {
    setting('sound');
    if (profile.settings.sound) audio.play('choose');
    button.outerHTML = soundButton(profile.settings.sound);
    focusAction(main, 'sound');
    return;
  }
  if (act === 'settings' || act === 'manual') {
    if (current) return showPanel(act);
    return navigate(act === 'settings' ? '#settings' : '#how-to-play');
  }
  if (act === 'more-lessons') {
    const scope = panel ? modal : main;
    if (panel) showPanel('manual', true, true);
    else view(page, true, true);
    const firstNew = scope.querySelectorAll('summary')[4];
    firstNew?.focus({ preventScroll: true });
    firstNew?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (act === 'record') return navigate('#progress');
  if (act === 'army-modal') {
    unit = 0;
    return showPanel('loadout');
  }
  if (act === 'armory') return navigate(address('armory', 0));
  if (act.startsWith('unit-')) {
    unit = Number(act.slice(5));
    if (current) return showPanel('loadout', true);
    setAddress(address('armory', unit), 'replace');
    return view('armory', true);
  }
  if (act.startsWith('toggle-') || act.startsWith('speed-') || act.startsWith('layout-')) {
    if (act.startsWith('toggle-')) setting(act.slice(7));
    else if (act.startsWith('speed-')) changePace(+act.slice(6));
    else {
      profile.settings.layout = LAYOUTS[+act.slice(7)];
      applySettings('layout');
    }
    if (current) return showPanel('settings', true);
    return view('settings', true);
  }
  if (act === 'campaign') return briefing(mission(profile.current));
  if (act === 'missions' || act === 'more-missions') {
    if (act === 'missions') setAddress(address('missions', cfg));
    view('missions', act === 'more-missions', act === 'more-missions');
    const active = $('.op-item.active');
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (act.startsWith('mission-')) {
    const index = Number(act.slice(8));
    if (index > unlocked(profile)) return;
    if (history.state?.from?.startsWith('#campaign/')) {
      chosenMission = { from: history.state.from, config: mission(index) };
      history.back();
    } else briefing(mission(index), true);
    return;
  }
  if (act === 'skirmish') return briefing(skirmish(profile.skirmish));
  if (act === 'daily') return briefing(daily());
  if ((act === 'deploy' || act === 'retry') && save) return showPanel('confirm');
  if (['deploy', 'replace', 'retry'].includes(act)) {
    audio.play('go');
    return launch(cfg);
  }
  if (act === 'resume-save') {
    const restored = loadMatch(save);
    if (restored) {
      audio.play('go');
      return launch(restored.battle.config, restored);
    }
    save = null;
    goHome();
    toast('Could not resume this battle');
    return;
  }
  if (act === 'pause') return autoPause();
  if (act === 'resume') {
    dismiss();
    return current?.resume();
  }
  if (act === 'pace')
    return changePace((speedOptions.indexOf(profile.settings.speed) + 1) % speedOptions.length);
  if (act === 'cancel') return current?.cancelSelection();
  if (act === 'restart') return showPanel('restart');
  if (act === 'save-exit') {
    const game = current;
    goHome();
    if (game.replaced) toast('Battle updated in another window');
    else if (!game.persisted) toast('Resume before closing this tab');
    return;
  }
  if (act === 'next-mission') return briefing(mission(cfg.index + 1));
  if (act === 'setup') {
    if (cfg.mode === 'daily') return briefing(daily());
    if (cfg.mode === 'skirmish') return briefing(skirmish(profile.skirmish));
    return briefing(mission(cfg.index));
  }
  if (page === 'skirmish') {
    const [type, val] = act.split('-');
    const random = (n) => Math.floor(Math.random() * n);
    if (type === 'randomize') {
      const map = (cfg.map + 1 + random(MAPS.length - 1)) % MAPS.length;
      briefing(skirmish({ bot: cfg.bot, map, power: random(POWERS.length), mod: random(MODS.length) }), true);
    } else if (['map', 'bot', 'mod', 'power'].includes(type)) {
      const total = type === 'map' ? MAPS.length : MODS.length;
      cfg[type] =
        val === 'next' ? (cfg[type] + 1) % total : val === 'prev' ? (cfg[type] + total - 1) % total : +val;
      briefing(cfg, true);
    }
  }
}

root.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
root.addEventListener('click', (e) => {
  if (e.target === modal) {
    if (!['pause', 'result'].includes(panel)) {
      ++loading;
      closePanel();
    }
    return;
  }
  const summary = e.target.closest('summary');
  if (summary) {
    e.preventDefault();
    const detail = summary.parentElement,
      willOpen = !detail.open;
    for (const item of detail.parentElement.querySelectorAll('details[open]')) item.open = false;
    detail.open = willOpen;
    detail.scrollIntoView({ block: 'nearest' });
    return;
  }
  const button = e.target.closest('[data-act]');
  if (!button || button.disabled || (panel && !modal.contains(button))) return;
  action(button.dataset.act, button);
});

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  const key = e.key.toLowerCase();
  if (key === 'escape' && tips.open()) {
    e.preventDefault();
    tips.hide();
    return;
  }
  if (panel) {
    if (key === 'escape' || (panel === 'pause' && key === 'p')) {
      e.preventDefault();
      ++loading;
      closePanel();
    } else if (key === 'tab') {
      const tabs = [...modal.querySelectorAll('button:not(:disabled),summary')].filter(
        (el) => el.offsetWidth,
      );
      if (document.activeElement === (e.shiftKey ? tabs[0] : tabs.at(-1))) {
        e.preventDefault();
        (e.shiftKey ? tabs.at(-1) : tabs[0])?.focus({ preventScroll: true });
      }
    }
    return;
  }
  if (page === 'battle') {
    if (key === 'escape' && (current?.selection || current?.pending)) current.cancelSelection();
    else if (key === 'escape' || key === 'p' || (key === ' ' && !e.target.closest('button'))) {
      e.preventDefault();
      autoPause();
    } else if (current?.key(key)) e.preventDefault();
  } else if (key === 'escape' && page !== 'home') back();
});
window.addEventListener('hashchange', () => {
  const hash = location.hash,
    internal = writtenHash,
    selected = chosenMission;
  writtenHash = chosenMission = null;
  if (hash === internal) return;
  if (selected && hash === selected.from) return briefing(selected.config, true);
  if (current && !current.ended && current.paused) {
    if (hash === '#battle') return showPanel('pause');
    if (history.state?.from === '#battle') {
      const target = resolve(hash, profile);
      if (target.page === 'armory') {
        unit = current.g.allowed(target.unit) ? target.unit : 0;
        return showPanel('loadout');
      }
      if (target.page === 'settings' || target.page === 'how-to-play')
        return showPanel(target.page === 'settings' ? 'settings' : 'manual');
    }
  }
  navigate(hash, 'replace');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause();
  else refreshDate();
  audio.visibility(document.hidden);
});
window.addEventListener('pagehide', () => {
  autoPause();
  audio.visibility(true);
});
function checkSlot() {
  if (!current || current.ended || !current.slotChanged()) return;
  const next = unStash();
  save = loadMatch(next) ? next : null;
  goHome();
  toast('Battle moved to another window');
}
window.addEventListener('pageshow', () => {
  audio.visibility(document.hidden);
  checkSlot();
  refreshDate();
});
window.addEventListener('storage', (e) => {
  if (e.key === 'riftline.profile.v1') {
    const before = JSON.stringify(profile.settings);
    syncProfile(profile);
    const changed = before !== JSON.stringify(profile.settings);
    if (changed) applySettings();
    if (!panel && ['settings', 'progress', 'campaign', 'missions'].includes(page)) view(page, true);
    if (changed && page === 'home') view(page, true);
    if (changed && panel === 'settings') showPanel('settings', true);
  }
  if (e.key === 'riftline.battle.v1' && current && !current.ended) checkSlot();
  else if (e.key === 'riftline.battle.v1') {
    const next = unStash(),
      changed = !!save !== !!next;
    save = loadMatch(next) ? next : null;
    if (panel === 'confirm' && (!save || expectedReplacement !== (save.stamp ?? null))) {
      ++loading;
      closePanel();
      toast('Saved battle changed in another window');
    }
    if (changed && page === 'home' && !panel) show('home', home(profile, save), true);
  }
});
window.addEventListener('blur', () => {
  if (current?.g.started) autoPause();
});
navigate(location.hash, 'replace');
if ('serviceWorker' in navigator && !window.RIFT_FILES && location.protocol !== 'file:') {
  // Give each build a new worker URL so a previous offline cache cannot
  // remain in control after the player follows an updated game link.
  navigator.serviceWorker.register('./sw.js?build=RIFTVERSION', { updateViaCache: 'none' }).catch(() => {});
}
