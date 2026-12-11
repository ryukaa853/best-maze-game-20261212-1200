// World state for one depth: building it from a seed, colliding the
// lantern-keeper with its walls, and moving the wardens who patrol it.

import { levelSpec, PLAYER_R, WALL_T } from './config.js';
import { makeRng, hashSeed } from './random.js';
import { generateMaze, dressMaze, bfs, pathTo, cellKey, edgeKey, DIRS } from './maze.js';

export function buildLevel(seed, level, difficulty) {
  const spec = levelSpec(level);
  const rng = makeRng(hashSeed(`${seed}:depth:${level}`));
  const maze = generateMaze(spec.cols, spec.rows, rng, spec.braid);
  const dressed = dressMaze(maze, rng, spec);

  const sentryCount = Math.round(spec.sentries * difficulty.sentryMul);
  const sentries = dressed.sentrySpawns.slice(0, sentryCount).map((p, i) => ({
    x: p.x + 0.5, y: p.y + 0.5, home: p, path: null, pathAt: 0,
    speed: (1.55 + level * 0.07) * difficulty.sentrySpeed,
    phase: rng.range(0, Math.PI * 2), id: i, alert: 0,
  }));

  // Par time: enough to walk the true route with the key detour, plus
  // thinking room. Difficulty stretches or squeezes it.
  const keyRoute = bfs(maze, dressed.start.x, dressed.start.y, new Set([dressed.gate.edge]));
  const keyDist = keyRoute.dist.get(cellKey(dressed.key.x, dressed.key.y)) || dressed.par;
  const doorRoute = bfs(maze, dressed.key.x, dressed.key.y);
  const doorDist = doorRoute.dist.get(cellKey(dressed.exit.x, dressed.exit.y)) || dressed.par;
  // Walking the whole true route at keeper speed, plus thinking room.
  const parSeconds = Math.round((keyDist + doorDist) * 0.45 * difficulty.timeMul) + 12;

  return {
    spec, maze, ...dressed, sentries, parSeconds,
    explored: new Set(), trail: [],
    player: {
      x: dressed.start.x + 0.5, y: dressed.start.y + 0.5,
      vx: 0, vy: 0, face: 1, walkPhase: 0, invuln: 0, stamina: 1,
    },
    hasKey: false, gemsGot: 0, steps: 0, lastCell: cellKey(dressed.start.x, dressed.start.y),
    timeLeft: parSeconds, elapsed: 0,
    flareCount: spec.flares, chargeCount: spec.charges, flareUntil: 0, portalCooldown: 0,
    autoPath: null, finished: false,
  };
}

// Wall segments near a point, as axis-aligned boxes in cell coordinates.
// The locked gate is a wall until it opens; a broken cracked wall is gone
// because breakWall() removes it from the maze itself.
export function wallBoxesNear(world, px, py) {
  const boxes = [];
  const cx = Math.floor(px), cy = Math.floor(py);
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    const c = world.maze.at(x, y);
    if (!c) continue;
    if (c.n) boxes.push({ x0: x - WALL_T, y0: y - WALL_T, x1: x + 1 + WALL_T, y1: y + WALL_T, edge: edgeKey(x, y, 'n') });
    if (c.w) boxes.push({ x0: x - WALL_T, y0: y - WALL_T, x1: x + WALL_T, y1: y + 1 + WALL_T, edge: edgeKey(x, y, 'w') });
    if (y === world.maze.rows - 1 && c.s)
      boxes.push({ x0: x - WALL_T, y0: y + 1 - WALL_T, x1: x + 1 + WALL_T, y1: y + 1 + WALL_T, edge: edgeKey(x, y, 's') });
    if (x === world.maze.cols - 1 && c.e)
      boxes.push({ x0: x + 1 - WALL_T, y0: y - WALL_T, x1: x + 1 + WALL_T, y1: y + 1 + WALL_T, edge: edgeKey(x, y, 'e') });
  }
  if (!world.gate.open) {
    const g = world.gate;
    if (g.wall === 'e') boxes.push({ x0: g.x + 1 - WALL_T, y0: g.y, x1: g.x + 1 + WALL_T, y1: g.y + 1, gate: true, edge: g.edge });
    if (g.wall === 'w') boxes.push({ x0: g.x - WALL_T, y0: g.y, x1: g.x + WALL_T, y1: g.y + 1, gate: true, edge: g.edge });
    if (g.wall === 's') boxes.push({ x0: g.x, y0: g.y + 1 - WALL_T, x1: g.x + 1, y1: g.y + 1 + WALL_T, gate: true, edge: g.edge });
    if (g.wall === 'n') boxes.push({ x0: g.x, y0: g.y - WALL_T, x1: g.x + 1, y1: g.y + WALL_T, gate: true, edge: g.edge });
  }
  return boxes;
}

// Move a circle, sliding along walls. Returns true if it bumped.
export function moveCircle(world, body, dx, dy, radius = PLAYER_R) {
  let bumped = false;
  const resolve = () => {
    for (const b of wallBoxesNear(world, body.x, body.y)) {
      const nx = Math.max(b.x0, Math.min(body.x, b.x1));
      const ny = Math.max(b.y0, Math.min(body.y, b.y1));
      const ddx = body.x - nx, ddy = body.y - ny;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 >= radius * radius) continue;
      bumped = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        body.x = nx + (ddx / d) * radius;
        body.y = ny + (ddy / d) * radius;
      } else {
        // Centre inside the box: push out along the shallowest side.
        const pushes = [
          { x: b.x0 - radius, y: body.y, d: body.x - b.x0 },
          { x: b.x1 + radius, y: body.y, d: b.x1 - body.x },
          { x: body.x, y: b.y0 - radius, d: body.y - b.y0 },
          { x: body.x, y: b.y1 + radius, d: b.y1 - body.y },
        ].sort((a, b2) => a.d - b2.d);
        body.x = pushes[0].x; body.y = pushes[0].y;
      }
    }
  };
  body.x += dx; resolve();
  body.y += dy; resolve();
  body.x = Math.max(radius, Math.min(world.maze.cols - radius, body.x));
  body.y = Math.max(radius, Math.min(world.maze.rows - radius, body.y));
  return bumped;
}

// Break a cracked wall next to the player (ember charge). Returns the
// broken edge key, or null if no cracked wall is in reach.
export function breakCrackedWall(world) {
  const p = world.player;
  const cx = Math.floor(p.x), cy = Math.floor(p.y);
  for (const d of DIRS) {
    const c = world.maze.at(cx, cy);
    if (!c[d.wall]) continue;
    const edge = edgeKey(cx, cy, d.wall);
    if (!world.cracked.has(edge)) continue;
    const n = world.maze.at(cx + d.dx, cy + d.dy);
    if (!n) continue;
    c[d.wall] = false; n[d.opp] = false;
    world.cracked.delete(edge);
    return edge;
  }
  return null;
}

// Route for click-to-walk and for wardens. The gate blocks until opened.
export function routeTo(world, sx, sy, tx, ty) {
  const blocked = world.gate.open ? new Set() : new Set([world.gate.edge]);
  return pathTo(bfs(world.maze, sx, sy, blocked), sx, sy, tx, ty);
}

// Wardens drift between far corners, but if the lantern comes close they
// hunt it along true maze routes — a wrong turn toward one costs time.
export function updateSentries(world, dt, now, rng) {
  const p = world.player;
  for (const s of world.sentries) {
    const distToPlayer = Math.hypot(s.x - p.x, s.y - p.y);
    const hunting = distToPlayer < 5.5;
    s.alert = hunting ? Math.min(1, s.alert + dt * 2) : Math.max(0, s.alert - dt);

    if (!s.path || s.path.length === 0 || now - s.pathAt > (hunting ? 0.6 : 4)) {
      s.pathAt = now;
      const sx = Math.floor(s.x), sy = Math.floor(s.y);
      let tx, ty;
      if (hunting) { tx = Math.floor(p.x); ty = Math.floor(p.y); }
      else {
        const far = world.maze.cells.filter(c =>
          Math.abs(c.x - sx) + Math.abs(c.y - sy) > 8);
        const spot = far.length ? far[Math.floor(rng.next() * far.length)] : s.home;
        tx = spot.x; ty = spot.y;
      }
      s.path = routeTo(world, sx, sy, tx, ty);
      if (s.path) s.path.shift();
    }

    if (s.path && s.path.length) {
      const [tx, ty] = s.path[0];
      const gx = tx + 0.5, gy = ty + 0.5;
      const dx = gx - s.x, dy = gy - s.y, d = Math.hypot(dx, dy);
      const step = s.speed * (hunting ? 1.12 : 0.8) * dt;
      if (d < Math.max(step, 0.05)) { s.x = gx; s.y = gy; s.path.shift(); }
      else { s.x += (dx / d) * step; s.y += (dy / d) * step; }
    }
  }
}

// True if the lantern light reaches a point without crossing a wall.
// Sampled along the ray against the same wall boxes movement uses, so
// the map fills corridor by corridor instead of in a rectangle.
export function hasLineOfSight(world, x0, y0, x1, y1) {
  // Lantern light leaks around one corner: a ray may cross a single wall
  // segment and still chart the cell beyond it, but never two. The map
  // therefore fills in corridor shapes with soft edges, not rectangles.
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(4, Math.ceil(dist * 10));
  let crossings = 0, insideWall = false;
  for (let i = 2; i < steps - 1; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
    const blocked = wallBoxesNear(world, px, py).some(b =>
      px > b.x0 + 0.03 && px < b.x1 - 0.03 && py > b.y0 + 0.03 && py < b.y1 - 0.03);
    if (blocked && !insideWall) crossings++;
    insideWall = blocked;
    if (crossings > 1) return false;
  }
  return true;
}
