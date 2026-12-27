import { Battle } from './battle.js';
import { Commander } from './commander.js';
import { Field } from './field.js';
import { loadArt } from './assets.js';
import { MAPS, skirmish, STEP } from './rules.js';

// A local exhibition match uses the same units, timing, AI and launch rules
// as a standard skirmish. It has no link to the player's save or record.
export function openingFrame(canvas, settings) {
  const battle = new Battle(skirmish({ map: 0, mod: 3 }, 0));
  const army = [new Commander(0, 2, 'line', 1092822), new Commander(1, 2, 'mixed', 2040054)];
  const tick = () => {
    for (const bot of army) bot.think(battle);
    battle.step();
  };
  battle.started = true;
  const field = new Field(canvas, battle, settings);
  field.exhibition = true;
  field.fx.exhibition = true;
  while (battle.time < 8.2 && battle.winner < 0) tick();
  battle.emit = (kind, payload) => field.event(kind, payload);
  while (battle.time < 10.04 && battle.winner < 0) tick();
  field.draw();
  return { battle, field, tick };
}

export function showcase(canvas, settings, failed) {
  let field, tick, battle, frame, observer;
  let time = 0,
    previous = 0,
    done = false;
  const reset = () => {
    field?.dispose();
    ({ field, tick, battle } = openingFrame(canvas, settings));
    time = 0;
    canvas.classList.add('loaded');
  };
  const update = (timestamp) => {
    if (done) return;
    frame = requestAnimationFrame(update);
    if (document.hidden || canvas.closest('[inert]')) {
      previous = 0;
      return;
    }
    const elapsed = previous ? timestamp - previous : 50;
    if (elapsed < (settings.battery ? 78 : 43)) return;
    previous = timestamp;
    time += Math.min(0.18, elapsed / 1000);
    if (battle.winner >= 0) {
      if (time > 2.5) reset();
    } else
      while (time >= STEP && battle.winner < 0) {
        tick();
        time -= STEP;
      }
    field.draw(time);
  };
  loadArt(MAPS[0])
    .then(() => {
      if (done || !canvas.isConnected) return;
      reset();
      observer = new ResizeObserver(() => {
        if (done || !canvas.clientWidth) return;
        field.reflow();
        field.draw(time);
      });
      observer.observe(canvas);
      if (settings.motion) frame = requestAnimationFrame(update);
    })
    .catch((error) => {
      if (!done) failed(error);
    });
  return () => {
    done = true;
    observer?.disconnect();
    cancelAnimationFrame(frame);
    field?.dispose();
  };
}
