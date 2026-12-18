// Each manifest lists its cargo, the footprint at the quay, mooring posts,
// and optional coin spaces. Positions count from zero across the deck.
export const goods = {
  grain: ['Grain', 0, '#ffdd64', '#e99019', '#9b5008'],
  oil: ['Olive oil', 1, '#bcdf59', '#65a331', '#316024'],
  wine: ['Wine', 2, '#ca94f5', '#9659c4', '#542566'],
  fish: ['Salt fish', 3, '#73d8f5', '#1f96cc', '#154978'],
  marble: ['Marble', 4, '#ebeef4', '#9caac1', '#485b74'],
  cloth: ['Cloth', 5, '#ff9575', '#e5482e', '#902522'],
}

export const manifests = [
  {
    loads: ['grain:XX/XX', 'oil:X../XXX', 'wine:XXX', 'fish:XX/X.'],
    posts: [], coins: [1, 11, 20],
  },
  {
    loads: ['grain:XX./.XX', 'oil:XXX/.X.', 'fish:XX/XX', 'cloth:X../XXX'],
    posts: [], coins: [5, 8, 18],
  },
  {
    loads: ['wine:XX/XX', 'grain:XXX/X..', 'oil:.XX/XX.', 'cloth:XXX', 'fish:XX/X.'],
    posts: [9], coins: [3, 12, 23],
  },
  {
    loads: ['grain:XXX/XX.', 'fish:XXX/.X.', 'wine:X.X/XXX', 'oil:XX/XX'],
    posts: [12, 4], coins: [5, 8, 18],
  },
  {
    loads: ['marble:XXX/XXX', 'grain:XX./.XX', 'oil:XXX/X..', 'wine:X./XX', 'cloth:XXX'],
    posts: [10], coins: [1, 12, 23],
  },
  {
    loads: ['cloth:.X./XXX', 'oil:X../XXX', 'fish:XX/XX', 'marble:XX/X.', 'grain:X.X/XXX'],
    posts: [2, 19], coins: [5, 13, 23],
  },
  {
    loads: ['oil:X.X/XXX', 'wine:.XX/XX.', 'grain:XXX/X..', 'marble:XX/XX', 'fish:XXX'],
    posts: [6, 16], coins: [0, 11, 20],
  },
  {
    loads: ['grain:XX/XX', 'marble:XXX/X..', 'wine:XX./.XX', 'fish:XXX', 'oil:XX/X.', 'cloth:XXX/.X.'],
    posts: [10], coins: [0, 14, 23],
  },
  {
    loads: ['wine:XX./.XX', 'cloth:X../XXX', 'fish:X.X/XXX', 'oil:XX/XX', 'grain:XXX/.X.'],
    posts: [5, 20], coins: [1, 12, 22],
  },
  {
    loads: ['grain:XXX/XX.', 'oil:X../XXX', 'wine:XXX/.X.', 'marble:XX/XX', 'fish:.XX/XX.', 'cloth:XX/X.'],
    posts: [], coins: [5, 8, 18],
  },
]

function shapeOf(cells) {
  const width = 1 + Math.max(...cells.map(p => p[0]))
  const height = 1 + Math.max(...cells.map(p => p[1]))
  cells.sort(([x,y], [i,j]) => y-j || x-i)
  return { cells, width, height }
}

function orientations(layout) {
  const cells = []
  layout.split('/').forEach((row, y) => [...row].forEach((c,x) => {
    if (c === 'X') cells.push([x,y])
  }))
  const result = [shapeOf(cells)]
  for (let i = 1; i < 4; i++) {
    const prev = result.at(-1)
    const turn = shapeOf(prev.cells.map(([x,y]) => [prev.height - 1 - y, x]))
    if (String(turn.cells) === String(result[0].cells)) break
    result.push(turn)
  }
  return result
}

export const maskOf = indexes => indexes.reduce((mask, n) => mask | (1 << n), 0)
export const occupied = (pieces, except = -1) =>
  pieces.reduce((mask, p, i) => i === except || !p ? mask : mask | p.mask, 0)

export function makeDeck(day) {
  const m = manifests[day]
  const cols = 6, rows = 4
  const posts = maskOf(m.posts), coins = maskOf(m.coins)
  const loads = m.loads.map((entry, id) => {
    const [kind, layout] = entry.split(':')
    const turns = orientations(layout)
    const spots = []
    turns.forEach((shape, r) => {
      for (let y = 0; y <= rows - shape.height; y++) {
        for (let x = 0; x <= cols - shape.width; x++) {
          const mask = maskOf(shape.cells.map(([dx,dy]) => (y + dy) * cols + x + dx))
          if (!(posts & mask)) spots.push({ id, r, x, y, mask })
        }
      }
    })
    return { kind, turns, spots }
  })
  return { cols, rows, posts, coins, loads, targets:m.coins }
}

// A bounded search over the current day's legal placements. Try the cargo
// with the fewest options first, and stop as soon as a full route is found.
export function solve(deck, fixed = [], perfect = true) {
  const moves = deck.loads.map((_, i) => fixed[i] || null)
  const need = perfect ? deck.coins : 0
  function search(used) {
    let id = -1, options, cover = used
    for (let i = 0; i < moves.length; i++) {
      if (moves[i]) continue
      const free = []
      for (const p of deck.loads[i].spots) {
        if (p.mask & used) continue
        free.push(p)
        cover |= p.mask
      }
      if (!free.length) return false
      if (!options || free.length < options.length) {
        id = i
        options = free
      }
    }
    if ((cover & need) !== need) return false
    if (id === -1) return true
    for (const p of options) {
      moves[id] = p
      if (search(used | p.mask)) return true
    }
    moves[id] = null
    return false
  }
  return search(occupied(moves)) ? moves : null
}

// Preserve as much of the player's work as possible, even in a dead end.
// Only one move is shown, and accepting a hint can always be undone.
export function suggest(deck, placed) {
  const used = occupied(placed)
  if (placed.every(Boolean) && (used & deck.coins) === deck.coins) return null
  const have = placed.map((p,i) => p ? 1 << i : 0).reduce((a,b) => a | b, 0)
  const count = n => n.toString(2).replaceAll('0','').length
  const subsets = []
  for (let keep = have; ; keep = (keep - 1) & have) {
    subsets.push(keep)
    if (keep === 0) break
  }
  subsets.sort((a,b) => count(b) - count(a))
  for (const keep of subsets) {
    const solution = solve(deck, placed.map((p,i) => keep & (1<<i) ? p : null))
    if (!solution) continue
    // Prefer moving a misplaced load, then placing a new, large one.
    const choices = solution.filter((p,i) => p !== placed[i] && !(occupied(placed,i) & p.mask))
    choices.sort((a,b) => Number(!!placed[b.id])-Number(!!placed[a.id]) || count(b.mask)-count(a.mask))
    if (choices.length) return { id:choices[0].id, to:choices[0] }
    // A cycle of blocked pieces needs a single unload before we can advance.
    const id = placed.findIndex((p,i) => p && p !== solution[i])
    return { id, to:null }
  }
  return null
}
