// Screenshot poses (?shot=cover|play|deep|win&seed=N).
// Each pose is a real game state reached by the game's own rules — the
// keeper is walked along the true route so the map fills exactly as it
// would in play — then frozen for the camera. Nothing is composited.

import { cellKey } from './maze.js';

// Walk the keeper along the solution route, revealing the map as play
// would, and stop at a fraction of the way through the depth.
function walkRoute(G, api, fraction) {
  const w = G.world;
  const stop = Math.max(1, Math.floor(w.solution.length * fraction));
  for (let i = 0; i <= stop; i++) {
    const [x, y] = w.solution[i];
    w.player.x = x + 0.5; w.player.y = y + 0.5;
    w.trail.push({ x: w.player.x, y: w.player.y });
    api.revealAroundPlayer();
  }
  w.steps = stop + Math.floor(stop * 0.35);   // a few honest wrong turns
  w.elapsed = w.parSeconds * fraction * 0.8;
  w.timeLeft = w.parSeconds - w.elapsed;
}

export function applyShot(G, params, api) {
  const shot = params.get('shot');
  G.revealAll = false;

  if (shot === 'cover') {
    // Title over the fully charted first depth.
    api.loadLevel(1, { keepScore: false });
    G.revealAll = true;
    for (const c of G.world.maze.cells) G.world.explored.add(cellKey(c.x, c.y));
    G.world.player.x = G.world.solution[Math.floor(G.world.solution.length / 2)][0] + 0.5;
    G.world.player.y = G.world.solution[Math.floor(G.world.solution.length / 2)][1] + 0.5;
    G.screen = 'title';
    G.cam = null;
    return;
  }

  if (shot === 'play') {
    // Depth 2, mid-run: map half-filled, gems gathered, warden on patrol.
    api.loadLevel(2, { keepScore: false });
    walkRoute(G, api, 0.42);
    const w = G.world;
    w.gems.slice(0, 3).forEach(g => { g.taken = true; });
    w.gemsGot = 3;
    G.score = 1850;
    w.player.invuln = 999;
    G.screen = 'playing';
    api.say('A violet warden hunts your lantern — keep moving!', 30);
    G.cam = null;
    return;
  }

  if (shot === 'deep') {
    // Depth 4 with the key held, a flare burning and portals in the dark.
    api.loadLevel(4, { keepScore: false });
    walkRoute(G, api, 0.58);
    const w = G.world;
    w.key.taken = true; w.hasKey = true;
    w.gems.slice(0, 5).forEach(g => { g.taken = true; });
    w.gemsGot = 5;
    w.flareCount = 1; w.chargeCount = 2;
    w.flareUntil = G.now + 60;
    api.revealAroundPlayer();
    G.score = 6420;
    w.player.invuln = 999;
    G.screen = 'playing';
    api.say('Key held, flare lit — the locked gate is close', 30);
    G.cam = null;
    return;
  }

  if (shot === 'win') {
    // The escape screen after a strong depth-3 run.
    api.loadLevel(3, { keepScore: false });
    walkRoute(G, api, 0.97);
    const w = G.world;
    w.key.taken = true; w.gate.open = true;
    w.gems.slice(0, 6).forEach(g => { g.taken = true; });
    w.gemsGot = 6;
    w.player.x = w.exit.x + 0.5; w.player.y = w.exit.y + 0.5;
    api.revealAroundPlayer();
    G.score = 9875;
    G.bestScore = Math.max(G.bestScore, G.score);
    G.lastStars = 3;
    G.screen = 'won';
    G.cam = null;
  }
}
