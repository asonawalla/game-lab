import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Samples } from '../src/samples.js';

function mixer() {
  const gain = () => ({
    gain: {
      setTargetAtTime(next) {
        this.value = next;
      },
    },
    connect() {},
    disconnect() {},
  });
  const ctx = {
    state: 'running',
    currentTime: 0,
    createGain: gain,
    createBufferSource: () => ({
      playbackRate: { value: 1 },
      connect() {},
      disconnect() {},
      start(...params) {
        this.when = params;
      },
      stop() {
        this.stopped = true;
      },
    }),
  };
  const b = {
    ctx,
    battle: true,
    settings: { sound: true, fx: true, radio: true, music: true },
    out: gain(),
    score: gain(),
    effects: gain(),
  };
  const samples = new Samples(b);
  samples.tracks = { radio: {}, arsenal: {} };
  return samples;
}
test('critical radio traffic interrupts acknowledgments without unmuting the score early', () => {
  const s = mixer();
  assert.ok(s.say('gotit', 0));
  const first = s.voice.node;
  assert.equal(s.say('onway', 0), false);
  assert.ok(s.say('warning', 4));
  first.onended();
  assert.ok(first.stopped);
  assert.equal(s.voice.priority, 4);
  assert.ok(s.bus.score.gain.value < 0.3);
  s.voice.node.onended();
  assert.equal(s.voice, null);
  assert.ok(s.bus.score.gain.value > 0.4);
  assert.equal(s.say('warning', 5), false);
  s.bus.ctx.currentTime = 9;
  assert.ok(s.say('warning', 5));
  s.reset();
  assert.equal(s.voice, null);
  assert.ok(s.say('warning', 5));
});
test('mute, radio, visibility and a constrained audio context suppress speech independently', () => {
  const s = mixer(),
    b = s.bus;
  b.settings.fx = false;
  assert.ok(s.say('standby'));
  s.reset();
  for (const [target, key, value] of [
    [b, 'hidden', true],
    [b.settings, 'sound', false],
    [b.settings, 'radio', false],
    [b.ctx, 'state', 'suspended'],
  ]) {
    const prev = target[key];
    target[key] = value;
    assert.equal(s.say('start'), false);
    target[key] = prev;
  }
  s.tracks = {};
  assert.equal(s.say('standby'), false);
  assert.equal(s.effect('fire', { type: 1 }), false);
});
test('gunfire cannot exhaust the audio mixer and pause stops all outstanding effects', () => {
  const s = mixer();
  for (let n = 0; n < 100; n++) s.effect('fire', { type: n % 7, team: n % 2 });
  assert.equal(s.active.size, 10);
  s.effect('launch', {});
  assert.equal(s.active.size, 11);
  const nodes = [...s.active];
  s.reset();
  assert.equal(s.active.size, 0);
  assert.ok(nodes.every((n) => n.stopped));
});
