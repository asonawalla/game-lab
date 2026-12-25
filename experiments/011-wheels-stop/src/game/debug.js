// window.__ws: eyes and hands for tests and for the curious. Always there, does nothing by itself.
//
//   __ws.manual(true); __ws.advance(2)      the clock only moves when told to (virtual 60 Hz, draws the last frame)
//   __ws.start('sts-8', {from: 'long', assist, camera, auto})   __ws.press('KeyG')   __ws.summary()   __ws.perf()   __ws.until(test)   __ws.bot('auto' | 'expert' | fn | null)
//   __ws.stick(0, 0.4)   __ws.thumbs({brake: 1, sb: 0.6})   __ws.thumbs()   what thumbs on the glass would do, without the fingers
import { M2FT, MS2KT, DEG } from '../shared/units.js';
import { GEAR, CHUTE } from '../shared/state.js';
import { missionById, flownFrom, fullMission, MISSIONS } from './missions.js';
import { dailyMission } from './daily.js';

const nameOf = (o, v) => Object.keys(o).find((k) => o[k] === v) || String(v);
const r = (x, d = 1) => { const k = 10 ** d; return Math.round(x * k) / k; };

export function installDebug(app, win = window) {
  let bot = null;
  const api = {
    app,
    get ready() { return app.ready; },
    get state() { return app.view; },
    get record() { return app.session?.record || null; },
    get mode() { return app.mode; },
    manual: (on) => { app.loop.setManual(on); },
    advance: (seconds, o) => app.loop.advance(seconds, o),
    /** Fly n seconds or until test(state) is true. Returns the seconds flown. */
    until(test, most = 600, o = {}) { let t = 0; while (t < most && !test(app.view, app)) { app.loop.advance(0.1, { render: false, ...o }); t += 0.1; } app.loop.advance(1 / 60); return r(t, 1); },
    start(id, o = {}) {
      const m = typeof id === 'object' ? id : missionById(id) || (/^\d{4}-/.test(id) ? dailyMission(id) : null); if (!m) return `no mission ${id}; try ${MISSIONS.map((x) => x.id).join(' ')}`;
      if (o.camera) app.setView(o.camera); app.fly(o.from ? flownFrom(m, o.from) : m, { assist: o.assist });
      if (app.loop.manual) for (let i = 0; i < 8 && app.loading; i++) app.loop.advance(1 / 60);
      if (o.auto && app.session) app.session.controls.autopilot = true; return api.summary();
    },
    press(code) { const o = { code, key: code, bubbles: true, cancelable: true }; win.dispatchEvent(new KeyboardEvent('keydown', o)); win.dispatchEvent(new KeyboardEvent('keyup', o)); },
    hold(code, on = true) { win.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true })); },
    /** The stick on the glass: x right, y towards you, -1..1, until the next word. Straight into input.touch, past ui/touch.js: whoever wants to test that one needs real fingers. */
    stick(x = 0, y = 0) { return api.thumbs({ ...app.input.touch, x, y }); },
    /** All of input.touch at once; without a word everything is let go. */
    thumbs({ x = 0, y = 0, brake = 0, sb = -1 } = {}) { app.input.useTouch(); return { ...Object.assign(app.input.touch, { x, y, brake, sb }) }; },
    summary() {
      const s = app.view, g = s.guid, S = app.session, st = app.stage(), R = S?.record;
      return {
        mode: app.mode, scene: app.scene, screen: app.ui.screen, mission: fullMission(app.scene === 'map' ? app.map.mission : S?.base)?.id || null, view: st?.inside ? 'cockpit' : st?.rig.shot, phase: s.phase, t: r(s.t, 2),
        altFt: r(s.alt * M2FT, 0), radAltFt: r(s.radAlt * M2FT, s.radAlt < 30 ? 1 : 0), keas: r(s.eas * MS2KT), gsKt: r(s.gs * MS2KT), mach: r(s.mach, 2), sinkFtS: r(-s.vs * M2FT), nz: r(s.nz, 2),
        pitch: r(s.pitch * DEG), roll: r(s.roll * DEG), hdg: r(s.hdg * DEG), gamma: r(s.gamma * DEG), track: r(s.track * DEG), alpha: r(s.alpha * DEG),
        downrangeFt: r(-s.pos.z * M2FT, 0), xtrackFt: r(s.pos.x * M2FT, 1), gammaCmd: r(g.gammaCmd * DEG), trackCmd: r(g.trackCmd * DEG), bankCmd: r(g.bankCmd * DEG), hErrFt: r(g.hErr * M2FT, 0), energy: r(g.energy, 2), flareCue: r(g.flareCue, 2),
        speedbrake: r(s.speedbrake, 2), sbAuto: s.speedbrakeAuto, gear: nameOf(GEAR, s.gear), chute: nameOf(CHUTE, s.chute), brake: r(s.brake, 2), wow: `${s.wowMain ? 'M' : '-'}${s.wowNose ? 'N' : '-'}`, surface: s.surface, caution: s.caution, failures: (s.failures || []).slice(), autopilot: s.autopilot,
        outcome: R?.outcome || null, crash: R?.crash?.reason || null, td: R?.td ? { ft: r(R.td.downrange * M2FT, 0), lateralFt: r(R.td.lateral * M2FT), sinkFtS: r(R.td.sink * M2FT), keas: r(R.td.eas * MS2KT) } : null, total: S?.card?.total ?? null, attempt: S?.attempt ?? 0, rate: r(app.rate, 2),
        map: app.scene === 'map' ? { ready: app.map.ready, tone: app.map.tone, cost: r(app.map.view?.cost, 2) } : null,
        replay: app.replay ? { t: r(app.replay.play.t, 2), of: r(app.replay.play.duration, 2), auto: app.replay.auto, label: app.replay.label } : null, captions: app.captions.slice(-3),
        hands: app.hands ? { layout: app.layout.mode, size: `${app.layout.w}x${app.layout.h}`, panelY: app.layout.panel?.y ?? null, fold: app.layout.fold, seated: !!st?.hands, device: app.input.device } : null,
        render: st ? { ...st.stats, ...st.memory(), preset: st.preset, ratio: r(st.ratio, 2) } : null,
      };
    },
    perf: () => app.perf.read(),
    /** Pretend that the game broke for good. */
    fail: (text = 'a test') => app.fail(new Error(text)),
    /**
     * Somebody else's hands. 'auto' = the autopilot, null = nobody, a function(state, controls, dt) once per sim step, or 'novice' | 'average' | 'expert':
     * the synthetic pilots from tests/pilots.mjs (only while developing; the built game does not carry them).
     */
    async bot(who, seed = 1) {
      const S = app.session; bot = null; if (!S) return 'no run';
      S.controls.autopilot = who === 'auto'; if (!who || who === 'auto') { app.input.step = Object.getPrototypeOf(app.input).step; return who || 'nobody'; }
      if (typeof who === 'function') bot = who; else { const path = '/tests/pilots.mjs', { HumanPilot } = await import(path), p = new HumanPilot(who, seed, { assist: S.assist }); bot = (s, c, dt) => p.step(dt, s, c); }
      app.input.step = (dt, c, s) => bot(s, c, dt); return String(who);
    },
  };
  win.__ws = api; return api;
}
