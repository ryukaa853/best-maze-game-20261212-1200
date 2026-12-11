// Maze generation and pathfinding.
// A recursive-backtracker maze, braided with loops so a wrong turn can
// still recover, then dressed: a Sun Door at the far end, a bronze key in
// a dead end, a locked gate across the true route, gems in the corners
// worth detouring for, cracked walls that an ember charge can open, and
// (from depth 3) a pair of moon portals.

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
];

export const cellKey = (x, y) => `${x},${y}`;
export const edgeKey = (x, y, wall) =>
  wall === 'e' ? `${x},${y}|${x + 1},${y}` :
  wall === 'w' ? `${x - 1},${y}|${x},${y}` :
  wall === 's' ? `${x},${y}|${x},${y + 1}` : `${x},${y - 1}|${x},${y}`;

export function generateMaze(cols, rows, rng, braid) {
  const cells = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
    cells.push({ x, y, n: true, e: true, s: true, w: true, seen: false });
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];

  // Recursive backtracker, iterative so big depths cannot blow the stack.
  const stack = [at(0, 0)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS.filter(d => { const n = at(cur.x + d.dx, cur.y + d.dy); return n && !n.seen; });
    if (!options.length) { stack.pop(); continue; }
    const d = rng.pick(options);
    const nxt = at(cur.x + d.dx, cur.y + d.dy);
    cur[d.wall] = false; nxt[d.opp] = false; nxt.seen = true;
    stack.push(nxt);
  }

  // Braid: knock through some dead-end walls to make loops. A pure tree
  // maze punishes one wrong turn with a long backtrack; loops turn it
  // into a route choice instead.
  for (const c of cells) {
    const walls = DIRS.filter(d => c[d.wall] && at(c.x + d.dx, c.y + d.dy));
    const degree = 4 - DIRS.filter(d => c[d.wall]).length;
    if (walls.length && (degree <= 1 ? rng.next() < braid * 2.2 : rng.next() < braid * 0.35)) {
      const d = rng.pick(walls);
      c[d.wall] = false; at(c.x + d.dx, c.y + d.dy)[d.opp] = false;
    }
  }
  for (const c of cells) delete c.seen;
  return { cols, rows, cells, at };
}

// Breadth-first distances / path. `blocked` holds edgeKeys that may not be
// crossed (the locked gate, until the key turns).
export function bfs(maze, sx, sy, blocked = new Set()) {
  const dist = new Map([[cellKey(sx, sy), 0]]);
  const prev = new Map();
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    const c = maze.at(x, y);
    for (const d of DIRS) {
      if (c[d.wall]) continue;
      if (blocked.has(edgeKey(x, y, d.wall))) continue;
      const nx = x + d.dx, ny = y + d.dy, k = cellKey(nx, ny);
      if (!dist.has(k)) {
        dist.set(k, dist.get(cellKey(x, y)) + 1);
        prev.set(k, [x, y]);
        queue.push([nx, ny]);
      }
    }
  }
  return { dist, prev };
}

export function pathTo(bfsResult, sx, sy, tx, ty) {
  if (!bfsResult.dist.has(cellKey(tx, ty))) return null;
  const path = [[tx, ty]];
  let cur = [tx, ty];
  while (!(cur[0] === sx && cur[1] === sy)) {
    cur = bfsResult.prev.get(cellKey(cur[0], cur[1]));
    if (!cur) return null;
    path.push(cur);
  }
  return path.reverse();
}

function deadEnds(maze) {
  return maze.cells.filter(c => DIRS.filter(d => c[d.wall]).length === 3);
}

// Dress a generated maze into a playable depth. Returns everything the
// world needs; guarantees the key is reachable before the gate and the
// Sun Door only beyond it.
export function dressMaze(maze, rng, spec) {
  const start = { x: 0, y: maze.rows - 1 };
  const fromStart = bfs(maze, start.x, start.y);

  // Sun Door: the farthest cell from the start by true route length.
  let exit = start, best = -1;
  for (const [k, d] of fromStart.dist) {
    if (d > best) { best = d; const [x, y] = k.split(',').map(Number); exit = { x, y }; }
  }
  const solution = pathTo(fromStart, start.x, start.y, exit.x, exit.y);

  // Gate across the true route, about 60% of the way to the door — and
  // on a bridge edge, so no braided loop lets you slip around the lock:
  // with the gate shut, the Sun Door must be genuinely unreachable.
  let gi = Math.max(2, Math.floor(solution.length * 0.6));
  const isBridge = (i) => {
    const [ax, ay] = solution[i], [bx, by] = solution[i + 1];
    const wall = bx > ax ? 'e' : bx < ax ? 'w' : by > ay ? 's' : 'n';
    return !bfs(maze, start.x, start.y, new Set([edgeKey(ax, ay, wall)]))
      .dist.has(cellKey(exit.x, exit.y));
  };
  if (!isBridge(gi)) {
    let found = -1;
    for (let d = 1; d < solution.length - 2 && found < 0; d++) {
      if (gi - d >= 2 && isBridge(gi - d)) found = gi - d;
      else if (gi + d < solution.length - 1 && isBridge(gi + d)) found = gi + d;
    }
    if (found >= 0) gi = found;
  }
  const [gx, gy] = solution[gi], [hx, hy] = solution[gi + 1] || solution[gi];
  const gateWall = hx > gx ? 'e' : hx < gx ? 'w' : hy > gy ? 's' : 'n';
  const gate = { x: gx, y: gy, wall: gateWall, edge: edgeKey(gx, gy, gateWall), open: false };

  // Seal the far side: while a braided loop still slips around the gate,
  // wall up one loop edge on that bypass route (never a solution edge).
  // Each walled edge lies on a cycle, so the maze stays fully connected
  // and the key is never optional. An ember charge can still crack a
  // shortcut in — that is what the tool is for — but the Sun Door itself
  // stays sealed until the gate is opened with the key.
  const solutionEdges = new Set();
  for (let i = 0; i + 1 < solution.length; i++) {
    const [ax, ay] = solution[i], [bx, by] = solution[i + 1];
    solutionEdges.add(edgeKey(ax, ay, bx > ax ? 'e' : bx < ax ? 'w' : by > ay ? 's' : 'n'));
  }
  for (let guard = 0; guard < 64; guard++) {
    const bypass = pathTo(
      bfs(maze, start.x, start.y, new Set([gate.edge])),
      start.x, start.y, exit.x, exit.y);
    if (!bypass) break;
    let walled = false;
    for (let i = 0; i + 1 < bypass.length && !walled; i++) {
      const [ax, ay] = bypass[i], [bx, by] = bypass[i + 1];
      const wall = bx > ax ? 'e' : bx < ax ? 'w' : by > ay ? 's' : 'n';
      if (solutionEdges.has(edgeKey(ax, ay, wall))) continue;
      const opp = wall === 'e' ? 'w' : wall === 'w' ? 'e' : wall === 's' ? 'n' : 's';
      maze.at(ax, ay)[wall] = true;
      maze.at(bx, by)[opp] = true;
      walled = true;
    }
    if (!walled) break;
  }

  // Bronze key: a far dead end reachable without crossing the gate, so
  // the detour is real but never impossible.
  const preGate = bfs(maze, start.x, start.y, new Set([gate.edge]));
  const keySpots = deadEnds(maze)
    .filter(c => preGate.dist.has(cellKey(c.x, c.y)) && !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y))
    .sort((a, b) => preGate.dist.get(cellKey(b.x, b.y)) - preGate.dist.get(cellKey(a.x, a.y)));
  const keyCell = keySpots.length ? keySpots[rng.int(0, Math.min(2, keySpots.length - 1))]
    : { x: solution[1][0], y: solution[1][1] };

  const taken = new Set([cellKey(start.x, start.y), cellKey(exit.x, exit.y), cellKey(keyCell.x, keyCell.y)]);
  const scatter = (count, minDist) => {
    const spots = maze.cells.filter(c =>
      !taken.has(cellKey(c.x, c.y)) && (fromStart.dist.get(cellKey(c.x, c.y)) || 0) >= minDist);
    rng.shuffle(spots);
    const out = [];
    for (const c of spots) {
      if (out.length >= count) break;
      if (out.some(o => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 3)) continue;
      out.push({ x: c.x, y: c.y }); taken.add(cellKey(c.x, c.y));
    }
    return out;
  };

  const gems = scatter(spec.gems, 4).map(p => ({ ...p, taken: false, kind: 'gem' }));
  const shards = scatter(2, 6).map(p => ({ ...p, taken: false, kind: 'shard' }));   // +6 seconds
  const flares = scatter(2, 3).map(p => ({ ...p, taken: false, kind: 'flare' }));
  const charges = scatter(1, 5).map(p => ({ ...p, taken: false, kind: 'charge' }));

  // Cracked walls: interior walls an ember charge can break for a shortcut.
  const cracked = new Set();
  const wallEdges = [];
  for (const c of maze.cells) for (const d of DIRS) {
    if (!c[d.wall]) continue;
    const n = maze.at(c.x + d.dx, c.y + d.dy);
    if (n) wallEdges.push(edgeKey(c.x, c.y, d.wall));
  }
  rng.shuffle(wallEdges);
  for (const e of wallEdges.slice(0, spec.cracked * 3)) {
    if (cracked.size >= spec.cracked) break;
    if (e !== gate.edge) cracked.add(e);
  }

  // Moon portals: two far-apart cells, linked both ways.
  let portals = null;
  if (spec.portals) {
    const a = scatter(1, 8)[0], b = scatter(1, 8)[0];
    if (a && b) portals = [{ ...a }, { ...b }];
  }

  // Warden spawn points: far from the start, spread out.
  const sentrySpawns = scatter(spec.sentries + 2, 9).slice(0, spec.sentries);

  return { start, exit, solution, par: solution.length, gate,
    key: { x: keyCell.x, y: keyCell.y, taken: false },
    gems, shards, flares, charges, cracked, portals, sentrySpawns };
}
