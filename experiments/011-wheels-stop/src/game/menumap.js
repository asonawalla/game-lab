// The map behind the menu: which place, seen from where, and when it has to be drawn again. It stands still, so that is seldom: a phone does not get warm on the menu.
//
//   look(mission)      the player has chosen this one. The way appears at once (or, when it has to be flown first, after a moment), the picture when the place is built. The last choice wins
//   know(mission)      flies its way at once, if nobody has: for the moment before there is a page
//   step(dt, all)      every frame of the menu, also while a place is being built. all: no slices, for tests
//   up()               the place of the chosen mission is there
//   draw()             once per frame at most; does nothing when nothing has changed. true when it has drawn
//
// It tells the interface with ui.setMap({ view, tone, ready }), and asks it with ui.room() where the way may go: in every frame, because the answer is the same object until something
// on the page has moved. deps.build(place) has to make sure that a place gets built and that up() is called then.
import { SITES } from '../world/sites.js';
import { fullMission } from './missions.js';
import { CAM, SteadyCamera } from './cameras.js';
import { flyRoute, routeOf } from './route.js';
import { LEGIBLE, findLight } from './legible.js';
import { frameRoute, mapMission, moved, sunOf } from './mapview.js';

export const MENUMAP = {
  wait: 0.5,        // s without another change at the knobs of a free flight before its place is built
  slice: 8,         // ms per frame for flying a way that is not in the catalogue
  ways: 12, views: 24,   // how many flown ways and how many framed views are remembered
  alike: 0.2,       // a window whose width and height have changed by less than this share still shows the place from the same side: whoever drags its edge must not see it jump
  light: 0.86,      // the exposure of the map, times that of the flight: a little less, so that the white runway and the white marks stand out from sand and clouds
  nudge: 1.15, nudges: [5, 5],   // how much darker or brighter it gets per try when the name cannot be read on the sky, and how many tries each has
};

/** Remembers the last few. */
class Few {
  constructor(most) { this.most = most; this.map = new Map(); }
  get(key) { return this.map.get(key); }
  set(key, value) { this.map.delete(key); this.map.set(key, value); if (this.map.size > this.most) this.map.delete(this.map.keys().next().value); return value; }
}

/** Draws the place, and when neither white letters nor ink ones can be read on the sky in the box, again in a slightly other light until one of them can. Returns { tone, light }; tone null: nothing helped, or there is no box. */
export function drawLegibly(stage, eye, box) {
  const shoot = (light) => { stage.survey(eye, 0, light); stage.draw(); return box ? [{ ...stage.brightness(box), need: LEGIBLE.small }] : []; }, found = findLight(shoot, MENUMAP); if (found?.score >= 1) return { tone: found.tone, light: found.light };
  if (found) shoot(MENUMAP.light); return { tone: null, light: MENUMAP.light };
}

const keyOf = (whole) => (routeOf(whole) ? whole.id : JSON.stringify(whole));

export class MenuMap {
  /** deps: ui(), stage(), size() -> { w, h } of the window in CSS px, calm(), build(place), dim(place): another place than this one is no longer wanted, neither in the picture nor in the making */
  constructor(deps) {
    this.deps = deps; this.eye = new SteadyCamera(CAM.map); this.ways = new Few(MENUMAP.ways); this.views = new Few(MENUMAP.views);
    this.mission = null; this.place = null; this.key = ''; this.route = null; this.room = null; this.view = null; this.tone = null; this.ready = false;
    this.job = null; this.due = -1; this.asked = null; this.stale = false; this.read = new Few(MENUMAP.views);      // asked: the last answer of ui.room(). read: { tone, light } of the views of the place that is up, see drawLegibly()
  }

  look(mission) {
    const { stage, dim } = this.deps, whole = fullMission(mission), fixed = routeOf(whole), key = keyOf(whole), place = mapMission(whole), there = stage().matches(place), was = this.place, free = whole.group === 'free';
    this.mission = mission; this.place = place; if (key === this.key && there && this.ready) return;                        // another start: the same way, the same picture
    const trying = free && this.ready && was.group === 'free' && was.site === place.site && was.runway === place.runway;       // somebody turns the knobs of a free flight: way and picture stay until the next ones are there
    if (!there && !trying) this.ready = false;
    if (key !== this.key) {
      this.key = key; this.route = fixed || this.ways.get(key) || null; this.job = this.route ? null : flyRoute(whole);
      if (!trying) this.view = null; if (this.route) this.frame(false);
    }
    this.due = free && !there && was?.group === 'free' ? MENUMAP.wait : 0;      // the first one has nobody at its knobs yet
    if (!this.ready) { dim(place); this.tell(); } if (there) this.build();
  }
  know(mission) { const whole = fullMission(mission); if (routeOf(whole)) return; const job = flyRoute(whole); let r; do r = job.next(); while (!r.done); this.ways.set(keyOf(whole), r.value); }
  build() { this.due = -1; this.deps.build(this.place); }
  up() { if (!this.deps.stage().matches(this.place)) return; this.ready = this.stale = true; this.read = new Few(MENUMAP.views); if (!this.view) this.tell(); }   // the rest is told when it has been drawn, with the tone of the sky

  step(dt, all = false) {
    if (this.job) this.fly(all);      // where there is nothing to see until then, the place is built meanwhile
    if (this.route && this.deps.ui().room() !== this.asked) this.frame(!!this.view);
    if (this.eye.gliding) { this.eye.step(all ? 1 : dt); this.stale = true; if (this.view) this.tell(); }
    if (this.due >= 0 && !(this.job && this.view) && (this.due -= dt) < 0) { if (this.ready) { this.ready = false; this.tell(); } this.build(); }
  }
  fly(all) {
    const until = performance.now() + MENUMAP.slice; let r; do r = this.job.next(); while (!r.done && (all || performance.now() < until)); if (!r.done) return;
    this.job = null; this.route = this.ways.set(this.key, r.value); this.frame(false);
  }

  /**
   * Looks at the page and finds a camera for it. The ones it has found before are remembered. kept: it is still the same place. Then the camera stays on its side of the runway,
   * and when it is the page that has moved and not the window, it glides.
   */
  frame(kept) {
    const { ui, size, calm } = this.deps, asked = this.asked = ui().room(); if (!asked) return;
    const { w, h } = size(), was = this.room, other = kept ? Math.abs(w / was.w - 1) + Math.abs(h / was.h - 1) : 1, near = other < MENUMAP.alike ? this.view.cam : null, dragged = near && other > 0 ? { view: this.view, free: was.free } : null;
    const runway = SITES[this.place.site].runways[this.place.runway], room = { ...asked, w, h, runway, sun: sunOf(this.place), near, dragged }, seen = JSON.stringify([this.key, w, h, asked.free, asked.keep]);
    const view = (!dragged && this.views.get(seen)) || this.views.set(seen, frameRoute(this.route, room)); if (!view || view === this.view) return;   // no view: under a panel as large as the window the old picture is as good as any
    this.room = room; this.view = view; this.eye.aim(view.cam, other === 0 && !calm()); this.stale = true; if (!this.eye.gliding) this.tell();
  }
  /** While the place is being built, or a way there that nobody has flown yet is still being flown, the name stands on the dark page: what the canvas holds then is another picture. A view that has not been read yet leaves the letters as they are, and so does one without a name on it, under a panel. */
  tell() {
    const { view, eye } = this, ready = this.ready && !!view, read = this.read.get(view); if (read && this.room.name) this.tone = read.tone;
    this.deps.ui().setMap({ view: view && eye.gliding ? moved(view, this.route, this.room, eye.cam()) : view, tone: ready ? this.tone : 'dark', ready });
  }

  /** Light and letters are settled for where the camera is going, before it leaves: if they changed on arrival, the name would have stood on the wrong sky until then. */
  draw() {
    const stage = this.deps.stage(), { eye, view } = this; if (!this.stale || !this.ready || !view) return false; this.stale = false; let read = this.read.get(view);
    if (!read) { const there = new SteadyCamera(CAM.map); there.aim(view.cam, false); read = this.read.set(view, drawLegibly(stage, there, this.room.name)); this.tell(); if (!eye.gliding) return true; }
    stage.survey(eye, 0, read.light); return stage.draw();
  }
}
