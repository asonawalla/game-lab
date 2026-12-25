// The picture behind the page of a landing or a crash. The shuttle where she stopped, seen from her best side (restview.js), or the drawing of the moment in which the sim was frozen. The words of
// the page stand straight on it, so it is measured where they will stand before anybody sees it: white letters or ink ones, and the whole picture a little darker or brighter if it must be (legible.js).
//
//   begin(s, page, data, arrive)    she stands still. page, data: what will be shown about it (ui.show), now or in a while: the picture is made for that page from the beginning. arrive: the camera
//                                   comes to its place, instead of being there
//   freeze(s, data, done)           a crash: the drawing. done: finished, not just begun
//   film(s, free, arrive)           the last shot of a replay: the same view of her, in the part of the window that the strip leaves free. Nobody measures anything
//   step(dt)                        every frame: looks whether the page or the window has changed
//   draw(scale)                     once per frame at most; does nothing when nothing has changed, so that a phone stays cool. scale: of the governor, for a picture that moves. One that stands
//                                   still is as sharp as the window. true when it has drawn
//
// It asks the interface with ui.plan(page, data), and tells it with ui.setGround({ tone, fill }).
import { CAM } from './cameras.js';
import { LEGIBLE, contrast, findLight, pieces } from './legible.js';
import { REST, again, restViews } from './restview.js';
import { lerp } from '../shared/math.js';

export const PORTRAIT = {
  light: 1, nudge: 1.085, nudges: [4, 3], // in which light it is tried first, how much darker or brighter with every try, and how many tries each has: never more than 30 percent
  drawing: { light: 1.09, nudge: 1.09, nudges: [5, 2], darker: 0.7 },   // the same for the drawing of a crash, within 30 percent of its own middle as well. It is paper: rather brighter than darker, or it looks like mud
  spare: 1.1,                             // times the contrast that is needed: it is measured in a small picture, and the real one has harder edges
  mild: 0.18,                             // so much darker or brighter (the logarithm of it) is nobody's business. For less light than that, or more, the other views are asked first
  loyal: 1.12,                            // times better must another view be, by the words that can be read on it or by the light that it keeps
  little: 0.45,                           // of the height of the window: where the page leaves less than that, she may use the room beside the button at the top as well
  moved: 3,                               // px by which something may lie elsewhere on the page and still be where it was
  fills: { ink: 0.0091, track: 0.0742 }, seen: 1.25,   // luminance of the two fills a button can have (ui.css); and the contrast from which on ink can be seen on the ground
};
const close = (a, b) => !a === !b && (!a || ['x0', 'y0', 'x1', 'y1'].every((k) => Math.abs(a[k] - b[k]) <= PORTRAIT.moved)), alike = (a, b) => a.w === b.w && a.h === b.h && close(a.gap, b.gap) && a.words.length === b.words.length && a.words.every((x, i) => close(x, b.words[i]));

export class Portrait {
  /** deps: ui(), stage(), size() -> { w, h } of the window in CSS px, calm() */
  constructor(deps) { this.deps = deps; this.on = false; this.end(); }
  end() { this.on = this.stale = false; this.plan = this.base = this.view = null; this.dt = 0; this.dim = 1; }

  begin(s, page, data, arrive = false) { this.end(); Object.assign(this, { on: true, s, page, data, arrive: arrive && !this.deps.calm() }); this.step(0); }
  step(dt) {
    if (!this.on) return; this.dt = this.stale ? this.dt + dt : dt; const { ui, stage, size } = this.deps, { w, h } = size(); if (stage().width !== w || stage().height !== h) return;       // the picture follows when a fold is over
    const plan = ui().plan(this.page, this.data), was = this.plan; if (!plan || plan === was) return; this.plan = plan;
    if (!was || !alike(plan, was)) this.base = null; if (!this.base || !close(plan.beside, was?.beside)) { this.view = null; this.stale = true; }
  }

  /** What restview.js has to know: the window, the free part of it, and the place. Without one she has the upper half. */
  room(s, free, buttons = []) {
    const { stage, size } = this.deps, { w, h } = size(), { ground, runway, env, world } = stage().place, all = free || { x0: 0, y0: h * 0.12, x1: w, y1: h * 0.52 }, keep = all.y1 - all.y0 < h * PORTRAIT.little && buttons.find((b) => b.y1 <= all.y0 + 1 && b.y1 > all.y0 - PORTRAIT.moved);
    return { w, h, free: keep ? { ...all, y0: keep.y0 } : all, keep, place: { ground, runway, light: env.lightDir, night: env.night, trees: world?.props?.flora.near(s.pos.x, s.pos.z, REST.away * 1.5) } };
  }
  /** Finds the view for this page, and the light and the letters for it. look(view) gets the picture ready to be measured; drawing: that of a crash. */
  compose(s, plan, look, drawing) {
    const stage = this.deps.stage(), words = plan.words.flatMap(pieces), low = plan.buttons.filter((b) => !plan.gap || b.y0 > plan.gap.y0), boxes = [...words, ...low], need = (b) => (b.large ? LEGIBLE.large : LEGIBLE.small) * PORTRAIT.spare, how = drawing ? PORTRAIT.drawing : PORTRAIT; let best = null, last = null;
    for (const view of restViews(s, this.room(s, plan.gap, plan.buttons))) {
      look(last = view); const under = new Map();
      const found = findLight((k) => { const all = stage.gauge(boxes, k, drawing); under.set(k, all.slice(words.length)); return words.map((b, i) => ({ ...all[i], need: need(b) })); }, how) || { tone: 'dark', light: how.light, score: 1 }, far = Math.abs(Math.log(found.light / how.light)), worth = found.score < 1 ? found.score : 2 - far;
      if (!best || worth > best.worth * PORTRAIT.loyal) best = { view, worth, ...found, fill: fillOn(under.get(found.light), found.tone) }; if (worth > 1 && far < PORTRAIT.mild) break;
    }
    if (last !== best.view) look(best.view); return best;
  }

  /** The camera stands where it is put, whole window, nobody sees it yet. */
  put(cam) { const { rig } = this.deps.stage(); rig.cut('rest'); rig.eye.aim(cam, false); }
  draw(scale = 1) {
    if (!this.on || !this.plan || !this.stale) return false; const stage = this.deps.stage(), { rig } = stage, { eye } = rig, { s, plan } = this;
    if (!this.base) {
      const b = this.base = this.compose(s, plan, (view) => { this.put(view.cam); stage.rehearse(s); }, false); this.deps.ui().setGround({ tone: b.tone, fill: b.fill }); this.dt = 0;
      const from = this.arrive && !plan.beside && b.view.from; this.arrive = false; this.dim = from ? 1 : b.light; this.view = plan.beside ? again(s, b.view, this.room(s, plan.beside)) : b.view;
      if (from) eye.arrive(from, b.view.cam, CAM.rest.arrive); else eye.aim(this.view.cam, false);
    }
    if (!this.view) { this.view = plan.beside ? again(s, this.base.view, this.room(s, plan.beside)) : this.base.view; eye.aim(this.view.cam, !this.deps.calm()); }
    if (rig.shot !== 'rest') rig.cut('rest');      // the place has been built again
    const moving = eye.gliding || stage.sunk >= 0, dt = this.dt; this.dt = 0; stage.setScale(moving ? scale : 1); eye.step(dt); if (!eye.late || !eye.gliding) this.dim = this.base.light;
    stage.light = lerp(this.dim, this.base.light, eye.k); stage.update(s, moving ? dt : 0, 'rest', 'off', null, null, dt); this.stale = moving; return stage.draw();
  }

  freeze(s, data, done = false) {
    this.end(); const { ui, stage: at } = this.deps, stage = at(), plan = ui().plan('crash', data), look = (view) => { this.put(view.cam); stage.rehearse(s, true); if (stage.draw()) stage.freeze.start(stage.renderer); };
    const b = this.compose(s, plan, look, true); this.base = b; ui().setGround({ tone: b.tone, fill: b.fill }); if (stage.freeze.active) stage.freeze.light = b.light; if (done) stage.freeze.finish();
  }
  film(s, free, arrive) { const [view] = restViews(s, this.room(s, free)), { rig } = this.deps.stage(); this.put(view.cam); if (arrive && view.from && !this.deps.calm()) rig.eye.arrive(view.from, view.cam, CAM.rest.arrive); }
}

/** Ink, or a lighter fill where the ground behind the buttons below her is so dark that ink cannot be seen on it, and that one can be seen better. Never beside ink words. */
export function fillOn(mids, tone) {
  const least = (fill) => Math.min(...mids.map(({ mid }) => contrast(mid, fill))), F = PORTRAIT.fills; return tone === 'dark' && least(F.ink) < Math.min(PORTRAIT.seen, least(F.track)) ? 'track' : 'ink';
}
