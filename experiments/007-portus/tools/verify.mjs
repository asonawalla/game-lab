import assert from 'node:assert/strict'
import { goods, manifests, makeDeck, occupied, solve, suggest } from '../src/puzzles.mjs'
import { days, people, sources } from '../src/story.mjs'

let seed = 120
const random = n => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) % n)

function check(d, placed) {
  let used = d.posts
  for (const [i, piece] of placed.entries()) {
    if (!piece) continue
    assert.equal(piece.id, i)
    assert.ok(d.loads[i].spots.includes(piece))
    assert.equal(piece.mask & used, 0)
    assert.ok(piece.mask < 1 << (d.cols * d.rows))
    used |= piece.mask
  }
  return used
}

assert.equal(manifests.length, 10)
assert.equal(days.length, 10)
assert.equal(days.filter(d => d.quiz).length, 5)
let hintCalls = 0
for (const [i, day] of days.entries()) {
  const d = makeDeck(i)
  assert.ok(people[day.speaker] && sources[day.source])
  if (day.quiz) assert.ok(day.quiz.options[day.quiz.answer])
  assert.equal(d.coins & d.posts, 0)
  assert.equal(new Set(d.targets).size, 3)
  assert.equal(new Set(d.loads.map(l => l.kind)).size, d.loads.length)
  for (const load of d.loads) {
    assert.ok(goods[load.kind])
    assert.equal(new Set(load.spots.map(s => s.mask)).size, load.spots.length)
  }
  const optimal = solve(d)
  assert.ok(optimal && optimal.every(Boolean))
  assert.equal(check(d, optimal) & d.coins, d.coins)
  const order = d.loads.toSorted((a,b) => a.spots.length - b.spots.length)
  const scores = [0,0,0,0]
  function enumerate(k, used) {
    if (k === order.length) {
      scores[d.targets.filter(n => used & (1 << n)).length]++
      return
    }
    for (const p of order[k].spots) if (!(used & p.mask)) enumerate(k+1, used | p.mask)
  }
  enumerate(0,0)
  assert.ok(scores[3] > 0)
  // Probe legal midgames, deliberately including dead ends. Repeated hints
  // must finish the puzzle without a cycle or erasing the whole board.
  for (let j = 0; j < 200; j++) {
    const pieces = d.loads.map(() => null)
    const ids = d.loads.map((_,i) => i)
    const count = random(ids.length+1)
    for(let k=0; k<count; k++) {
      const [id] = ids.splice(random(ids.length),1)
      const used = occupied(pieces)
      const options = d.loads[id].spots.filter(p => !(p.mask & used))
      if (options.length) pieces[id] = options[random(options.length)]
    }
    let finished = false
    for (let k=0; k<16; k++) {
      const used = check(d, pieces)
      const move = suggest(d, pieces)
      hintCalls++
      if (!move) {
        assert.ok(pieces.every(Boolean))
        assert.equal(used & d.coins, d.coins)
        finished = true
        break
      }
      assert.notEqual(pieces[move.id], move.to)
      pieces[move.id] = move.to
    }
    assert.ok(finished, 'Hint loop on day ' + (i+1))
  }
  console.log('Day', i+1, day.title, '-', scores.reduce((a,b) => a+b), 'solutions,', scores[3], 'perfect')
}
console.log('Passed all manifests and',hintCalls,'hint checks')
