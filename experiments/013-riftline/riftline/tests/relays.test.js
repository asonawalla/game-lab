import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { platform } from '../src/theater.js';
import { Layout } from '../src/projection.js';
import { MAPS } from '../src/rules.js';

test('ties render both sides of every relay on portrait and landscape battlefields', () => {
  for (const [width, height, vertical] of [
    [384, 479, true],
    [577, 287, false],
  ]) {
    const g = createCanvas(width, height).getContext('2d');
    const layout = new Layout(width, height, vertical);
    for (const map of MAPS) {
      for (const z of map.zones.keys()) {
        g.clearRect(0, 0, width, height);
        platform(g, layout, map, z, -2);
        const px = g.getImageData(0, 0, width, height).data;
        let blue = 0,
          red = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 220) continue;
          if (px[i + 2] - px[i] > 105) blue++;
          if (px[i] - px[i + 2] > 105) red++;
        }
        assert.ok(blue > 20 && red > 20, map.name + ' relay ' + z + ' has both colors');
      }
    }
  }
});
