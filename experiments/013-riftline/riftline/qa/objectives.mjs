import { Policy, play } from './policy.mjs';
import { mission } from '../src/rules.js';
const scores = [];
for (let index = 0; index < 9; index++) {
  const cfg = mission(index);
  const row = { Mission: cfg.title, n: 0, won: 0, perfect: 0, goal: 0, all: 0, stalls: 0, shortest: 999 };
  for (const types of [
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 0, 1],
  ])
    for (const pace of [1, 2, 3])
      for (const focus of [true, false])
        for (const crystal of [true, false])
          for (const which of ['free', 'near', 'center']) {
            const policy = new Policy(types, 'pressure', which, {
              pace,
              focus,
              counter: true,
              power: true,
              crystal,
            });
            const r = play(cfg, policy);
            row.n++;
            row.won += +r.won;
            row.perfect += +r.stars[1];
            row.goal += +r.stars[2];
            row.stalls += +r.stall;
            if (r.stars.every(Boolean)) {
              row.all++;
              if (row.shortest > r.time) {
                row.shortest = Math.round(r.time);
                row.example = [
                  types.join(''),
                  pace,
                  focus ? 'target' : 'tile',
                  crystal ? 'mine' : 'zone',
                  which,
                ].join(' ');
              }
            }
          }
  scores.push(row);
}
console.table(scores);

if (scores.some((row) => row.stalls || !row.all))
  throw Error('A match stalled or a mission has no three-star strategy in this sample.');
