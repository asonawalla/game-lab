import { counters, strength, UNIT, LIMIT, CAP } from './rules.js';
import { btn, ibtn, unitPic, clock } from './menu.js';
import { icon } from './icons.js';

export function battleHTML(g) {
  const cards = UNIT.map((u, i) =>
    !g.allowed(i)
      ? ''
      : `<button type="button" class="unit-card" data-card="${i}" aria-pressed="false" aria-label="${u.name}, ${u.cost} supply">
    <span class="card-well">${unitPic(i)}
      <span class="card-label"><span class="card-name">${u.name}</span><span class="card-cost">${icon('supply')}${u.cost}</span></span>
    </span>
  </button>`,
  ).join('');
  return `<div class="scenery scene-${g.map.art}" aria-hidden="true"></div>
  <header class="hud">
    <div class="console">
      ${ibtn('pause', 'pause', 'Pause battle')}
      <span class="battle-clock" id="clock" role="timer">3:00</span>
      <div class="meter" id="meter">
        <span id="charge-label"></span>
        <div class="track" role="progressbar" id="track" aria-label="Missile charge"><i id="bar"></i></div>
      </div>
      ${btn('pace', '1×', 'icon-button pace-button', 'aria-label="Change game speed"')}
    </div>
  </header>
  <div id="playfield">
    <canvas id="board" role="img" aria-label="Battlefield with relays A, B and C. Tap or drag to give orders."></canvas>
  </div>
  <div class="statusline">
    <div id="hint" role="status"></div>${ibtn('cancel', 'close', 'Clear selection', 'cancel')}
  </div>
  <section class="deck" aria-label="Units and support">
    <div class="supplies">
      <div class="supply-bay">
        <div class="amount">${icon('supply')}<b id="supply"></b><span class="sr"> supply</span></div>
        <span id="income"></span>
      </div>
      <div class="logistics">
        <div class="unit-count">${icon('trooper')}<b id="cap"></b><span class="sr"> units</span></div>
        <span class="factory" hidden>${icon('time')}<b id="ready-in"></b></span>
      </div>
    </div>
    <div class="cards">${cards}</div>
    <button type="button" class="power-button" data-card="power" aria-pressed="false" aria-label="Use ${g.ability.name}">
      <span class="power-art art-${g.config.power}"></span>
      <span class="power-label"><span class="power-name">${g.ability.name}</span><b id="power-eta"></b></span>
    </button>
  </section>`;
}

const set = (el, s) => {
  if (el.textContent !== String(s)) el.textContent = s;
};
const waitTime = (seconds) => (Math.max(1, Math.ceil(seconds * 10 - 1e-6)) / 10).toFixed(1) + 's';

export class HUD {
  constructor(root, g, settings) {
    this.root = root;
    this.settings = settings;
    this.g = g;
    root.innerHTML = battleHTML(g);
    this.el = Object.fromEntries(Array.from(root.querySelectorAll('[id]'), (n) => [n.id, n]));
    this.cards = [...root.querySelectorAll('.unit-card')];
    this.cancel = root.querySelector('.cancel');
    this.support = root.querySelector('.power-button');
    this.pace = root.querySelector('.pace-button');
    this.contextEnd = -1;
    this.context = '';
    this.tutorial = g.config.mode === 'campaign' && g.config.index === 0;
  }
  announce(label, team, duration = 1.6) {
    this.context = label;
    this.team = team;
    this.contextEnd = this.g.time + duration;
  }
  notice(text, delay = 3) {
    this.announce(text, -1, delay);
  }
  help(sel) {
    const g = this.g;
    if (sel?.kind === 'power')
      return [
        'Tap where Pulse should hit',
        'Tap your units to repair them',
        'Tap your units to speed them up',
      ][g.config.power];
    if (sel?.kind === 'card') {
      const u = UNIT[sel.id];
      if (sel.queue) return u.name + ' queued';
      if (g.sides[0].ready > g.time) return 'Tap to queue ' + u.name;
      if (!g.started) return 'Tap a relay to send your ' + u.name;
      return u.name + ' is strong against ' + strength(sel.id, g).toLowerCase();
    }
    if (sel?.kind === 'unit' || sel?.kind === 'info') {
      const actor = g.actor(sel.id);
      if (actor) {
        const u = UNIT[actor.type];
        if (sel.kind === 'info') {
          const counter = counters(actor.type, g)
            .map((i) => UNIT[i].name)
            .join(' or ');
          return 'Use ' + counter + ' against ' + u.name;
        }
        return 'Tap to move your ' + u.name + ' or attack';
      }
    }
    if (!g.started) return 'Tap a unit card, then a relay';
    if (g.overtime) return 'Take the lead to win';
    if (g.mineBlocked(0)) return 'Clear your mine to restore supply';
    if (g.full && !g.shot && g.leader !== 0) return 'Capture a relay now';
    if (this.tutorial) {
      if (g.time < 5 && g.count(0) < 2 && !g.canDeploy(0, 0)) return 'Send a unit to another relay';
      if (g.time >= 7 && g.time < 12) return 'Hold more relays to fire the missile';
    }
    return '';
  }
  update(sel, pending = null) {
    const g = this.g,
      side = g.sides[0],
      own = g.count(0),
      refs = this.el;
    const lead = g.shot?.team ?? g.leader;
    const reloading = g.reload > g.time;
    const tone = reloading || lead < 0 ? '' : lead === 0 ? ' blue' : ' red';
    let status =
      lead === 0 ? 'Your missile' : lead === 1 ? 'Enemy missile' : g.charge ? 'Contested' : 'Missile';
    if (reloading) status = 'Reloading';
    if (g.shot) status = lead === 0 ? 'Missile fired' : 'Incoming missile';
    set(refs['charge-label'], status);
    if (refs.meter.className !== 'meter' + tone) refs.meter.className = 'meter' + tone;
    const progress = Math.min(
      100,
      Math.max(0, Math.round(100 * (g.shot ? 1 : reloading ? 1 - (g.reload - g.time) / 4 : g.charge))),
    );
    if (refs.bar.style.width !== progress + '%') {
      refs.bar.style.width = progress + '%';
      refs.track.setAttribute('aria-valuenow', String(progress));
    }
    set(this.pace, this.settings.speed + '×');
    set(refs.supply, Math.floor(side.supply + 1e-6));
    set(refs.income, '+' + g.incomeFor(0) + '/s');
    refs.income.classList.toggle('raided', g.mineBlocked(0));
    const wait = side.ready - g.time;
    const timer = refs['ready-in'].parentElement;
    if (wait > 1e-6) set(refs['ready-in'], waitTime(wait));
    timer.hidden = wait <= 1e-6 || own >= CAP;
    refs.cap.closest('.logistics').classList.toggle('at-cap', own >= CAP);
    set(refs.cap, own + '/' + CAP);
    set(refs.clock, clock(Math.max(0, Math.ceil(LIMIT - g.time))));
    const announce = !this.feedback && g.time <= this.contextEnd && (!sel || this.team === -1);
    set(refs.hint, g.finish ? '' : this.feedback || (announce ? this.context : this.help(sel)));
    refs.hint.classList.toggle('feedback', !!this.feedback);
    refs.hint.classList.toggle('blue', announce && this.team === 0);
    refs.hint.classList.toggle('red', announce && this.team === 1);
    this.cancel.hidden = !sel;
    const observed = sel?.kind === 'info' ? g.actor(sel.id) : null;
    const answers = observed ? counters(observed.type, g) : [];
    for (const card of this.cards) {
      const i = Number(card.dataset.card),
        unaffordable = side.supply + 1e-6 < UNIT[i].cost;
      const active = sel?.kind === 'card' && sel.id === i;
      const state =
        'unit-card' +
        (unaffordable ? ' expensive' : '') +
        (own >= CAP ? ' crowded' : '') +
        (active ? ' chosen' : '') +
        (answers.includes(i) ? ' recommended' : '') +
        (pending?.id === i ? ' queued' : '');
      if (card.className !== state || !card.hasAttribute('aria-disabled')) {
        card.className = state;
        card.setAttribute('aria-pressed', String(active));
        card.setAttribute('aria-disabled', String(unaffordable || own >= CAP));
      }
    }
    const left = Math.max(0, side.support - g.time);
    const active = sel?.kind === 'power';
    const state = 'power-button' + (left > 1e-6 ? ' waiting' : '') + (active ? ' chosen' : '');
    if (this.support.className !== state) {
      this.support.className = state;
      this.support.setAttribute('aria-pressed', String(active));
      this.support.setAttribute('aria-disabled', String(left > 1e-6));
    }
    set(refs['power-eta'], left > 1e-6 ? Math.ceil(left) + 's' : '');
  }
}
