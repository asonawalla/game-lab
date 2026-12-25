// The replay: a strip at the lower edge, nothing in the way of the picture. Keys it does not know go on to the game (views, clock).
import { h } from './dom.js';
import { button, icon, iconButton, relabel } from './kit.js';

export function replayScreen(ctx, data) {
  const clock = ctx.can('playPause') && iconButton('pause', 'Pause', () => ctx.act('playPause')), view = button('', () => ctx.act('view'), { title: 'C key: next view' });
  const save = ctx.can('savePicture') && button('Save picture', () => ctx.act('savePicture'), { title: 'S key' }), done = iconButton('close', 'Close', () => ctx.act('exitReplay'));
  const now = h('i', { class: 'now' }), marks = h('div', { class: 'tape-marks' }), tape = h('div', { class: 'tape', title: 'Arrow keys: 5 seconds' }, h('i', { class: 'line' }), marks, now);
  const to = (e) => { const r = tape.getBoundingClientRect(); if (r.width > 0) ctx.act('seek', Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  tape.addEventListener('pointerdown', (e) => { if (e.button) return; try { tape.setPointerCapture(e.pointerId); } catch { /* a synthetic event has no pointer */ } to(e); }); tape.addEventListener('pointermove', (e) => { if (e.buttons & 1) to(e); });
  const strip = h('div', { class: 'strip', on: { click: (e) => { if (e.detail) document.activeElement?.blur(); } } }, clock, tape, h('div', { class: 'strip-end' }, view, save), done), el = h('div', { class: 'screen replay' }, strip);
  const square = (at, label) => h('i', { title: label, vars: { '--at': at } });
  const me = {
    el, focus: null, loose: true, back: () => ctx.act('exitReplay'), boxes: () => [strip],
    keys: { KeyR: () => ctx.act('restart'), ...(save && { KeyS: () => ctx.act('savePicture') }) },
    update(d) {
      if (d.camera !== undefined) relabel(view, d.camera);
      if (d.paused !== undefined && clock) { clock.replaceChildren(icon(d.paused ? 'play' : 'pause')); clock.setAttribute('aria-label', d.paused ? 'Play' : 'Pause'); }
      if (d.at !== undefined) now.style.setProperty('--at', d.at.toFixed(4));
      if (d.marks !== undefined || d.mark !== undefined) { const at = data.mark ?? null; marks.replaceChildren(...(data.marks || []).map((k) => square(k.at, k.label)), ...(at === null ? [] : [square(at, 'Touchdown')])); }
    },
  };
  me.update(data); return me;
}
