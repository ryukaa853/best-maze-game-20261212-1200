// Lantern Deep — game state, the run loop, and every rule that makes a
// wrong turn cost something: the clock, the wardens, the locked gate.
//
// You are the cartographer of a drowned, lantern-lit underworld. Each
// depth is a fresh seeded maze: find the bronze key, open the gate on the
// true route, and escape through the Sun Door before time runs out —
// while your map fills in behind you and violet wardens hunt your light.

import { VIEW_W, VIEW_H, DIFFICULTIES, SCORE } from './config.js';
import { dailySeed, makeRng } from './random.js';
import { cellKey } from './maze.js';
import { buildLevel, moveCircle, breakCrackedWall, routeTo, updateSentries, hasLineOfSight } from './world.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import {
  updateCamera, screenToCell, drawWorld, drawHud, drawMinimap,
  drawTitle, drawEnd, drawOverlay,
} from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const sound = new SoundBank();
const params = new URLSearchParams(location.search);

const G = {
  screen: 'title',           // title | playing | paused | won | lost
  seed: Number(params.get('seed')) || dailySeed(),
  level: 1,
  difficulty: DIFFICULTIES[1],
  score: 0,
  bestScore: Number(localStorage.getItem('lantern-deep-best') || 0),
  world: null, cam: null, buttons: [],
  particles: [], floats: [], message: '', messageUntil: 0,
  now: 0, showMap: false, muted: false, revealAll: false,
  lastStars: 0, bumpCooldown: 0, wardenWarnAt: 0, stepSoundAt: 0,
  rng: makeRng(1234567),
};

function say(message, seconds = 3.2) {
  G.message = message;
  G.messageUntil = G.now + seconds;
}

function floatText(x, y, str, color) {
  G.floats.push({ x, y, str, color, born: G.now });
}

function burst(x, y, color, count = 16, speed = 2.2) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    G.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.6,
      size: 2 + Math.random() * 3.5, color, born: G.now, life: 0.55 + Math.random() * 0.5,
    });
  }
}

function addScore(points, x, y, label) {
  const total = points * G.difficulty.scoreMul;
  G.score += total;
  if (label) floatText(x, y, `${label} +${total}`, '#ffe97a');
}

function loadLevel(level, { keepScore = true } = {}) {
  G.level = level;
  if (!keepScore) G.score = 0;
  G.world = buildLevel(G.seed, level, G.difficulty);
  G.cam = null;
  G.particles = []; G.floats = []; G.showMap = false; G.revealAll = false; G.lastRevealKey = '';
  revealAroundPlayer();
  updateCamera(G, 0);
}

function startRun() {
  loadLevel(1, { keepScore: false });
  G.screen = 'playing';
  say('Find the bronze key — follow the amber compass arrow', 4);
  sound.click();
}

function revealAroundPlayer() {
  const w = G.world, p = w.player;
  const flare = G.now < w.flareUntil;
  const radius = G.difficulty.lantern + (flare ? 2.6 : 0);
  const cx = Math.floor(p.x), cy = Math.floor(p.y), r = Math.ceil(radius);
  // Only re-chart when the keeper crosses into a new cell (or flares).
  const cacheKey = `${cx},${cy},${flare},${w.gate.open}`;
  if (G.lastRevealKey === cacheKey) return;
  G.lastRevealKey = cacheKey;
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (!w.maze.at(x, y) || w.explored.has(cellKey(x, y))) continue;
    if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= radius + 0.4
        && hasLineOfSight(w, p.x, p.y, x + 0.5, y + 0.5))
      w.explored.add(cellKey(x, y));
  }
}

function finishRun(won) {
  const w = G.world;
  w.finished = true;
  if (won) {
    const timeBonus = Math.round(w.timeLeft) * SCORE.secondBonus;
    addScore(timeBonus, w.exit.x + 0.5, w.exit.y, 'time bonus');
    G.lastStars = 1
      + (w.timeLeft > w.parSeconds * 0.25 ? 1 : 0)
      + (w.gemsGot >= Math.ceil(w.gems.length * 0.6) ? 1 : 0);
    addScore(G.lastStars * SCORE.starBonus, w.exit.x + 0.5, w.exit.y + 0.6, `${G.lastStars}★`);
    burst(w.exit.x + 0.5, w.exit.y + 0.5, '#ffd97a', 46, 3.4);
    burst(w.exit.x + 0.5, w.exit.y + 0.5, '#7fe0a8', 30, 2.6);
    sound.win();
  } else {
    sound.lose();
  }
  if (G.score > G.bestScore) {
    G.bestScore = G.score;
    localStorage.setItem('lantern-deep-best', String(G.bestScore));
  }
  G.screen = won ? 'won' : 'lost';
}

function useFlare() {
  const w = G.world;
  if (w.flareCount <= 0) { say('No flares left — find a gold F pickup'); return; }
  w.flareCount--;
  w.flareUntil = G.now + 5;
  revealAroundPlayer();
  burst(w.player.x, w.player.y, '#ffd97a', 26, 3);
  sound.flare();
  say('Flare lit — the map drinks in the light');
}

function useCharge() {
  const w = G.world;
  if (w.chargeCount <= 0) { say('No ember charges — find an orange E pickup'); return; }
  const broken = breakCrackedWall(w);
  if (!broken) { say('Stand beside a CRACKED wall, then press E'); return; }
  w.chargeCount--;
  burst(w.player.x, w.player.y, '#ff8a5c', 30, 3);
  sound.breakWall();
  say('Cracked wall broken — a shortcut, if you dare');
}

function collectPickups() {
  const w = G.world, p = w.player;
  const near = (item) => !item.taken && Math.hypot(item.x + 0.5 - p.x, item.y + 0.5 - p.y) < 0.55;
  for (const gem of w.gems) if (near(gem)) {
    gem.taken = true; w.gemsGot++;
    addScore(SCORE.gem, gem.x + 0.5, gem.y, '◆ gem');
    burst(gem.x + 0.5, gem.y + 0.5, '#5ce8ff', 14);
    sound.gem();
  }
  for (const shard of w.shards) if (near(shard)) {
    shard.taken = true; w.timeLeft += 6;
    addScore(SCORE.shard, shard.x + 0.5, shard.y, '+6s');
    sound.shard();
  }
  for (const flare of w.flares) if (near(flare)) {
    flare.taken = true; w.flareCount++;
    addScore(SCORE.flare, flare.x + 0.5, flare.y, 'flare');
    sound.pickup();
  }
  for (const charge of w.charges) if (near(charge)) {
    charge.taken = true; w.chargeCount++;
    addScore(SCORE.charge, charge.x + 0.5, charge.y, 'ember');
    sound.pickup();
  }
  if (!w.key.taken && Math.hypot(w.key.x + 0.5 - p.x, w.key.y + 0.5 - p.y) < 0.6) {
    w.key.taken = true; w.hasKey = true;
    addScore(SCORE.key, w.key.x + 0.5, w.key.y, '🔑 bronze key');
    burst(w.key.x + 0.5, w.key.y + 0.5, '#ffb35c', 22);
    sound.key();
    say('Bronze key held — now the locked gate, then the Sun Door', 4);
  }
}

function checkGateAndExit() {
  const w = G.world, p = w.player;
  if (!w.gate.open && w.hasKey) {
    const g = w.gate;
    const gx = g.x + (g.wall === 'e' ? 1 : g.wall === 'w' ? 0 : 0.5);
    const gy = g.y + (g.wall === 's' ? 1 : g.wall === 'n' ? 0 : 0.5);
    if (Math.hypot(gx - p.x, gy - p.y) < 0.85) {
      w.gate.open = true; w.hasKey = false;
      addScore(SCORE.gate, gx, gy - 0.4, '🔓 gate open');
      burst(gx, gy, '#ffb35c', 24);
      sound.gate();
      say('The gate grinds open — run for the Sun Door!', 4);
    }
  }
  if (Math.hypot(w.exit.x + 0.5 - p.x, w.exit.y + 0.5 - p.y) < 0.55) {
    if (w.gate.open) finishRun(true);
    else if (G.now > G.bumpCooldown) {
      G.bumpCooldown = G.now + 2;
      say('The Sun Door is sealed until the gate is opened with the key');
    }
  }
}

function checkPortals() {
  const w = G.world, p = w.player;
  if (!w.portals || G.now < w.portalCooldown) return;
  for (let i = 0; i < 2; i++) {
    const portal = w.portals[i];
    if (Math.hypot(portal.x + 0.5 - p.x, portal.y + 0.5 - p.y) < 0.45) {
      const other = w.portals[1 - i];
      burst(p.x, p.y, '#c9a8ff', 20);
      p.x = other.x + 0.5; p.y = other.y + 0.5;
      p.vx = 0; p.vy = 0; w.autoPath = null;
      w.portalCooldown = G.now + 1.2;
      G.cam = null; updateCamera(G, 0);
      burst(p.x, p.y, '#c9a8ff', 20);
      sound.portal();
      say('The moon portal folds the maze in half');
      revealAroundPlayer();
      return;
    }
  }
}

function checkWardens() {
  const w = G.world, p = w.player;
  for (const s of w.sentries) {
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < 3 && G.now - G.wardenWarnAt > 2.5) {
      G.wardenWarnAt = G.now;
      sound.wardenNear();
    }
    if (d < 0.62 && p.invuln <= 0) {
      p.invuln = 1.6;
      w.timeLeft = Math.max(0, w.timeLeft - 8);
      const angle = Math.atan2(p.y - s.y, p.x - s.x);
      moveCircle(w, p, Math.cos(angle) * 0.9, Math.sin(angle) * 0.9);
      burst(p.x, p.y, '#c9a8ff', 24);
      floatText(p.x, p.y - 0.6, 'WARDEN! −8s', '#ff9d9d');
      sound.hurt();
      say('A warden snuffed your lantern — 8 seconds lost!');
    }
  }
}

function updatePlaying(dt) {
  const w = G.world, p = w.player;
  w.elapsed += dt;
  w.timeLeft -= dt;
  if (w.timeLeft <= 0) { w.timeLeft = 0; finishRun(false); return; }
  p.invuln = Math.max(0, p.invuln - dt);
  G.bumpCooldown = Math.max(0, G.bumpCooldown - dt);

  // Movement intent: keys beat click-to-walk, which beats standing still.
  const intent = input.moveVector();
  let dirX = 0, dirY = 0;
  if (intent.x || intent.y) {
    const len = Math.hypot(intent.x, intent.y);
    dirX = intent.x / len; dirY = intent.y / len;
    w.autoPath = null;
  } else if (w.autoPath && w.autoPath.length) {
    const [tx, ty] = w.autoPath[0];
    const dx = tx + 0.5 - p.x, dy = ty + 0.5 - p.y, d = Math.hypot(dx, dy);
    if (d < 0.12) w.autoPath.shift();
    else { dirX = dx / d; dirY = dy / d; }
  }

  const wantDash = input.dashing && p.stamina > 0.02 && (dirX || dirY);
  p.stamina = Math.max(0, Math.min(1, p.stamina + (wantDash ? -dt * 0.55 : dt * 0.4)));
  const speed = wantDash ? 6.6 : 4.25;
  const accel = 1 - Math.exp(-14 * dt);
  p.vx += (dirX * speed - p.vx) * accel;
  p.vy += (dirY * speed - p.vy) * accel;
  if (Math.abs(p.vx) > 0.4) p.face = Math.sign(p.vx);

  const bumped = moveCircle(w, p, p.vx * dt, p.vy * dt);
  if (bumped && (Math.abs(p.vx) + Math.abs(p.vy)) > 3 && G.now > G.bumpCooldown) {
    G.bumpCooldown = G.now + 0.35;
    sound.bump();
  }
  const moving = Math.hypot(p.vx, p.vy);
  if (moving > 0.6) {
    p.walkPhase += dt * moving * 2.6;
    if (G.now - G.stepSoundAt > 0.34) { G.stepSoundAt = G.now; sound.step(); }
    if (wantDash && Math.random() < 0.5)
      G.particles.push({ x: p.x, y: p.y + 0.2, vx: -p.vx * 0.15, vy: 0.4,
        size: 3, color: '#7fe0a8', born: G.now, life: 0.4 });
  }

  // Steps are counted cell by cell — the run is timed AND counted.
  const cell = cellKey(Math.floor(p.x), Math.floor(p.y));
  if (cell !== w.lastCell) {
    w.lastCell = cell;
    w.steps++;
    G.score = Math.max(0, G.score - SCORE.stepPenalty * G.difficulty.scoreMul);
    w.trail.push({ x: p.x, y: p.y });
    if (w.trail.length > 220) w.trail.shift();
  }

  revealAroundPlayer();
  collectPickups();
  checkGateAndExit();
  if (G.screen !== 'playing') return;
  checkPortals();
  updateSentries(w, dt, G.now, G.rng);
  checkWardens();
}

function handleButtons(clicks) {
  for (const click of clicks) {
    const hit = G.buttons.find(b =>
      click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h);
    if (!hit) continue;
    sound.unlock();
    if (hit.id === 'start') startRun();
    else if (hit.id === 'next') { loadLevel(G.level + 1); G.screen = 'playing'; say(`Depth ${G.level} — ${G.world.spec.theme.name}. Deeper, darker, richer.`, 4); }
    else if (hit.id === 'retry') { loadLevel(G.level); G.screen = 'playing'; say('Relit. The maze remembers nothing — but you do.'); }
    else if (hit.id === 'resume') G.screen = 'playing';
    else if (hit.id.startsWith('diff:')) {
      G.difficulty = DIFFICULTIES[Number(hit.id.slice(5))];
      loadLevel(1, { keepScore: false });
      sound.click();
    }
    return true;
  }
  return false;
}

function handleKeys(keys) {
  for (const key of keys) {
    sound.unlock();
    if (key === 'n') { G.muted = sound.toggleMute(); say(G.muted ? 'Sound off' : 'Sound on', 1.6); }
    if (G.screen === 'title') {
      if (key === 'enter' || key === ' ') startRun();
      if (key === '1' || key === '2' || key === '3') {
        G.difficulty = DIFFICULTIES[Number(key) - 1];
        loadLevel(1, { keepScore: false });
      }
    } else if (G.screen === 'playing') {
      if (key === 'p' || key === 'escape') G.screen = 'paused';
      else if (key === 'm') G.showMap = !G.showMap;
      else if (key === 'f') useFlare();
      else if (key === 'e') useCharge();
      else if (key === 'r') { loadLevel(G.level); say('Depth restarted — same seed, fresh lantern'); }
      else if (key === 't') { loadLevel(1, { keepScore: false }); G.screen = 'title'; }
    } else if (G.screen === 'paused') {
      if (key === 'p' || key === 'escape' || key === 'enter') G.screen = 'playing';
    } else if (G.screen === 'won') {
      if (key === 'enter' || key === ' ') { loadLevel(G.level + 1); G.screen = 'playing'; }
      if (key === 't') { loadLevel(1, { keepScore: false }); G.screen = 'title'; }
    } else if (G.screen === 'lost') {
      if (key === 'enter' || key === ' ') { loadLevel(G.level); G.screen = 'playing'; }
      if (key === 't') { loadLevel(1, { keepScore: false }); G.screen = 'title'; }
    }
  }
}

function handleWorldClicks(clicks) {
  if (G.screen !== 'playing') return;
  for (const click of clicks) {
    if (click.button === 2) { useFlare(); continue; }
    const cell = screenToCell(G, click.x, click.y);
    const w = G.world;
    if (!w.maze.at(cell.x, cell.y)) continue;
    if (!w.explored.has(cellKey(cell.x, cell.y))) {
      say('That corridor is still dark — walk your lantern into it first');
      continue;
    }
    const route = routeTo(w, Math.floor(w.player.x), Math.floor(w.player.y), cell.x, cell.y);
    if (route && route.length > 1) {
      w.autoPath = route.slice(1);
      say('Walking the chalk route — any key takes back control', 2);
    } else if (!route) say('No open route there — a gate or wall bars the way');
  }
}

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  G.now += dt;

  const keys = input.drainPressed();
  const clicks = input.drainClicks();
  if (input.anyGesture) sound.unlock();
  handleKeys(keys);
  if (!handleButtons(clicks)) handleWorldClicks(clicks);

  if (G.screen === 'playing') updatePlaying(dt);
  sound.updateMusic(dt, G.screen === 'playing' || G.screen === 'title');

  G.particles = G.particles.filter(pt => {
    const age = G.now - pt.born;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += dt * 1.4;
    return age < pt.life;
  });
  G.floats = G.floats.filter(f => G.now - f.born < 1.4);

  updateCamera(G, G.screen === 'playing' ? dt : 0);
  G.buttons = [];
  drawWorld(ctx, G);
  drawHud(ctx, G);
  if (G.screen === 'playing' || G.screen === 'paused') drawMinimap(ctx, G);
  if (G.screen === 'title') drawTitle(ctx, G);
  if (G.screen === 'won' || G.screen === 'lost') drawEnd(ctx, G);
  drawOverlay(ctx, G);

  requestAnimationFrame(frame);
}

// Boot: title over a fully-charted preview of depth 1, or a screenshot pose.
loadLevel(1, { keepScore: false });
G.revealAll = true;
for (const c of G.world.maze.cells) G.world.explored.add(cellKey(c.x, c.y));
if (params.get('shot')) applyShot(G, params, { loadLevel, revealAroundPlayer, finishRun, say });
requestAnimationFrame(frame);

// A small handle for play-testing in the console and in automated checks.
window.__lanternDeep = {
  G, startRun, loadLevel, useFlare, useCharge,
  state: () => ({
    screen: G.screen, level: G.level, score: G.score,
    steps: G.world.steps, timeLeft: Math.round(G.world.timeLeft),
    hasKey: G.world.hasKey, gateOpen: G.world.gate.open,
    gems: `${G.world.gemsGot}/${G.world.gems.length}`,
    explored: G.world.explored.size,
    player: [Math.floor(G.world.player.x), Math.floor(G.world.player.y)],
    exit: G.world.exit, key: G.world.key,
  }),
};
