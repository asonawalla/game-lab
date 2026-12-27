// Capture the master output on a separate silent branch. The game is a
// release build, with audio unlocked by real touch events.
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const engine = process.argv[2] || 'chromium';
(async () => {
  const b = await pw[engine].launch({
    headless: true,
    ...(engine === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    const p = await b.newPage({ viewport: { width: 951, height: 585 }, isMobile: true, hasTouch: true });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(5500);
    await p.addInitScript(() => {
      const play = AudioBufferSourceNode.prototype.start;
      window.starts = [];
      AudioBufferSourceNode.prototype.start = function (...args) {
        starts.push([+this.context.currentTime.toFixed(2), this.buffer?.duration, ...args]);
        return play.apply(this, args);
      };
      window.mixed = [];
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (dest, ...args) {
        const c = this.context;
        if (!window.outputHz && dest === c.destination) {
          window.outputHz = c.sampleRate;
          const branch = c.createScriptProcessor(4096, 1, 1);
          branch.onaudioprocess = (e) => {
            const input = e.inputBuffer.getChannelData(0);
            mixed.push(input.slice());
          };
          connect.call(this, branch);
          connect.call(branch, dest);
        }
        return connect.call(this, dest, ...args);
      };
    });
    await p.goto('file://' + path.resolve(__dirname, '../../Riftline.html'));
    const tap = (act) =>
      p
        .locator('[data-act="' + act + '"]')
        .first()
        .tap();
    const order = async (card, x, y) => {
      await p.locator('[data-card="' + card + '"]').tap();
      await p.touchscreen.tap(x, y);
    };
    await tap('campaign');
    await p.waitForTimeout(850);
    await tap('deploy');
    await p.locator('#board').waitFor();
    await p.waitForTimeout(1830);
    await order(2, 617, 331);
    await p.waitForTimeout(1680);
    await order(0, 335, 344);
    await p.waitForTimeout(2100);
    await order(1, 476, 189);
    await p.waitForTimeout(9100);
    await tap('pause');
    await p.waitForTimeout(180);
    const result = await p.evaluate(() => {
      let peak = 0,
        clip = 0,
        total = 0,
        count = 0;
      const data = new Int16Array(mixed.length * 4096);
      for (const values of mixed)
        for (const sample of values) {
          const a = Math.abs(sample);
          peak = Math.max(peak, a);
          clip += +(a >= 1);
          total += a * a;
          data[count++] = 32767 * Math.max(-1, Math.min(1, sample));
        }
      const bytes = new Uint8Array(data.buffer);
      let raw = '';
      for (let i = 0; i < bytes.length; i += 32768)
        raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return {
        pcm: btoa(raw),
        outputHz,
        seconds: count / outputHz,
        peak,
        clip,
        rms: Math.sqrt(total / count),
        cues: starts.filter((a) => a[1] > 10),
      };
    });
    const { pcm, ...report } = result;
    if (process.env.RIFT_MIX) fs.writeFileSync(process.env.RIFT_MIX, Buffer.from(pcm, 'base64'));
    console.log(engine, report);
    assert.deepEqual(errors, []);
    assert.ok(report.cues.filter((a) => a[1] > 30).length >= 2, 'radio');
    assert.ok(report.cues.filter((a) => a[1] > 24 && a[1] < 30).length >= 4, 'weapon sounds');
    assert.ok(report.peak > 0.04 && report.rms > 0.002, 'audio output');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
