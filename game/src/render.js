// Rendering: the maze, the lantern light, the filling map and every screen.
// Drawn on one 1280x720 canvas with shapes only — no image files — so the
// game is exactly its code, and screenshots are honest renders of it.

import { VIEW_W, VIEW_H, HUD_H, CELL, WALL_T, CONTROLS_LINE, DIFFICULTIES } from './config.js';
import { cellKey, edgeKey } from './maze.js';
import { hashSeed } from './random.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(8,14,18,0.88)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, w, h, 16); ctx.fillStyle = fill; ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, w, h, 16);
  ctx.strokeStyle = 'rgba(255,217,122,0.45)'; ctx.lineWidth = 2; ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#f5ecd7', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// Camera follows the keeper with a little lookahead, clamped to the maze.
export function updateCamera(G, dt) {
  const w = G.world, p = w.player;
  const tx = p.x * CELL + p.vx * 26, ty = p.y * CELL + p.vy * 26;
  if (!G.cam) G.cam = { x: tx, y: ty };
  const k = dt === 0 ? 1 : 1 - Math.exp(-6 * dt);
  G.cam.x += (tx - G.cam.x) * k;
  G.cam.y += (ty - G.cam.y) * k;
  const halfW = VIEW_W / 2, halfH = (VIEW_H - HUD_H) / 2;
  const mazeW = w.maze.cols * CELL, mazeH = w.maze.rows * CELL;
  G.cam.x = mazeW <= VIEW_W ? mazeW / 2 : Math.max(halfW, Math.min(mazeW - halfW, G.cam.x));
  G.cam.y = mazeH <= VIEW_H - HUD_H ? mazeH / 2
    : Math.max(halfH, Math.min(mazeH - halfH, G.cam.y));
}

export function screenToCell(G, sx, sy) {
  const wx = sx - VIEW_W / 2 + G.cam.x;
  const wy = sy - HUD_H - (VIEW_H - HUD_H) / 2 + G.cam.y;
  return { x: Math.floor(wx / CELL), y: Math.floor(wy / CELL), wx: wx / CELL, wy: wy / CELL };
}

function lanternRadius(G) {
  const flare = G.now < G.world.flareUntil ? 2.6 : 0;
  return G.difficulty.lantern + flare;
}

export function drawWorld(ctx, G) {
  const w = G.world, theme = w.spec.theme, p = w.player;
  const ox = VIEW_W / 2 - G.cam.x, oy = HUD_H + (VIEW_H - HUD_H) / 2 - G.cam.y;
  const toX = (cx) => ox + cx * CELL, toY = (cy) => oy + cy * CELL;
  const radius = lanternRadius(G);
  const visible = (cx, cy) => Math.hypot(cx + 0.5 - p.x, cy + 0.5 - p.y) <= radius + 0.4;

  ctx.fillStyle = theme.fog;
  ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);

  const x0 = Math.max(0, Math.floor(-ox / CELL) - 1), x1 = Math.min(w.maze.cols - 1, x0 + VIEW_W / CELL + 3);
  const y0 = Math.max(0, Math.floor((HUD_H - oy) / CELL) - 1), y1 = Math.min(w.maze.rows - 1, y0 + VIEW_H / CELL + 3);

  // Floors, with seeded speckles so corridors feel worn, not tiled flat.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!w.explored.has(cellKey(x, y)) && !G.revealAll) continue;
    ctx.fillStyle = (x + y) % 2 ? theme.floor : theme.floorAlt;
    ctx.fillRect(toX(x), toY(y), CELL + 1, CELL + 1);
    const h = hashSeed(`${x},${y},${G.seed},${G.level}`);
    ctx.fillStyle = theme.speck;
    for (let i = 0; i < 3; i++) {
      const sx = toX(x) + ((h >> (i * 7)) % 44) + 6, sy = toY(y) + ((h >> (i * 5 + 3)) % 44) + 6;
      ctx.beginPath(); ctx.arc(sx, sy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Chalk trail: where you have walked, fading behind you.
  ctx.fillStyle = 'rgba(245,236,215,0.5)';
  for (const t of w.trail) {
    ctx.beginPath(); ctx.arc(toX(t.x), toY(t.y), 3, 0, Math.PI * 2); ctx.fill();
  }

  // Click-to-walk route, drawn as dotted lantern light.
  if (w.autoPath && w.autoPath.length) {
    ctx.fillStyle = 'rgba(255,217,122,0.85)';
    for (const [cx, cy] of w.autoPath) {
      ctx.beginPath(); ctx.arc(toX(cx + 0.5), toY(cy + 0.5), 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawPickups(ctx, G, toX, toY, visible);
  if (w.portals) for (const portal of w.portals) drawPortal(ctx, G, portal, toX, toY, visible);
  drawExitDoor(ctx, G, toX, toY, visible);
  if (!w.key.taken) drawKey(ctx, G, toX, toY, visible);
  drawWalls(ctx, G, toX, toY, x0, x1, y0, y1);
  if (!w.gate.open) drawGate(ctx, G, toX, toY, visible);
  for (const s of w.sentries) drawWarden(ctx, G, s, toX, toY, visible);
  drawKeeper(ctx, G, toX, toY);
  drawParticles(ctx, G, toX, toY);

  // Darkness: unexplored is black, explored-but-unlit is remembered dimly.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (G.revealAll) continue;
    const explored = w.explored.has(cellKey(x, y));
    if (!explored) { ctx.fillStyle = theme.fog; ctx.fillRect(toX(x) - 1, toY(y) - 1, CELL + 2, CELL + 2); }
    else if (!visible(x, y)) { ctx.fillStyle = 'rgba(2,6,8,0.36)'; ctx.fillRect(toX(x), toY(y), CELL + 1, CELL + 1); }
  }

  // Lantern light: a warm radial pool around the keeper.
  const lx = toX(p.x), ly = toY(p.y), lr = radius * CELL;
  const grad = ctx.createRadialGradient(lx, ly, lr * 0.25, lx, ly, lr);
  grad.addColorStop(0, 'rgba(255,214,130,0.20)');
  grad.addColorStop(0.7, 'rgba(255,190,90,0.07)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);

  // Objective compass: a small arrow at the lantern's edge.
  if (G.screen === 'playing') drawCompass(ctx, G, lx, ly);

  // Floating score text.
  for (const f of G.floats) {
    const age = G.now - f.born;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.4);
    text(ctx, f.str, toX(f.x), toY(f.y) - age * 34, 20, f.color || '#ffd97a', 'center', 800);
    ctx.globalAlpha = 1;
  }
}

function drawWalls(ctx, G, toX, toY, x0, x1, y0, y1) {
  const w = G.world, theme = w.spec.theme;
  const segments = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!w.explored.has(cellKey(x, y)) && !G.revealAll) continue;
    const c = w.maze.at(x, y);
    if (c.n) segments.push([x, y, x + 1, y, edgeKey(x, y, 'n')]);
    if (c.w) segments.push([x, y, x, y + 1, edgeKey(x, y, 'w')]);
    if (y === w.maze.rows - 1 && c.s) segments.push([x, y + 1, x + 1, y + 1, edgeKey(x, y, 's')]);
    if (x === w.maze.cols - 1 && c.e) segments.push([x + 1, y, x + 1, y + 1, edgeKey(x, y, 'e')]);
  }
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.45)' : theme.wall;
    ctx.lineWidth = pass === 0 ? WALL_T * 2 * CELL + 7 : WALL_T * 2 * CELL;
    ctx.beginPath();
    for (const [ax, ay, bx, by] of segments) {
      ctx.moveTo(toX(ax), toY(ay) + (pass === 0 ? 4 : 0));
      ctx.lineTo(toX(bx), toY(by) + (pass === 0 ? 4 : 0));
    }
    ctx.stroke();
  }
  // Sunlit top edge of every wall, plus cracks on breakable ones.
  ctx.strokeStyle = theme.wallTop; ctx.lineWidth = 4;
  ctx.beginPath();
  for (const [ax, ay, bx, by] of segments) {
    ctx.moveTo(toX(ax), toY(ay) - WALL_T * CELL + 3);
    ctx.lineTo(toX(bx), toY(by) - WALL_T * CELL + 3);
  }
  ctx.stroke();
  ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 3;
  for (const [ax, ay, bx, by, edge] of segments) {
    if (!w.cracked.has(edge)) continue;
    const mx = toX((ax + bx) / 2), my = toY((ay + by) / 2);
    ctx.beginPath();
    ctx.moveTo(mx - 12, my - 10); ctx.lineTo(mx - 3, my - 1); ctx.lineTo(mx - 10, my + 8);
    ctx.moveTo(mx + 4, my - 12); ctx.lineTo(mx + 10, my - 2); ctx.lineTo(mx + 3, my + 10);
    ctx.stroke();
    text(ctx, 'CRACKED', mx, my - 24, 11, '#ffb35c', 'center', 800);
  }
}

function drawPickups(ctx, G, toX, toY, visible) {
  const w = G.world;
  const bob = Math.sin(G.now * 3) * 3;
  const all = [...w.gems, ...w.shards, ...w.flares, ...w.charges];
  for (const item of all) {
    if (item.taken || (!visible(item.x, item.y) && !G.revealAll)) continue;
    const cx = toX(item.x + 0.5), cy = toY(item.y + 0.5) + bob;
    ctx.save();
    ctx.shadowBlur = 16;
    if (item.kind === 'gem') {
      ctx.shadowColor = '#5ce8ff'; ctx.fillStyle = '#5ce8ff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 13); ctx.lineTo(cx + 10, cy); ctx.lineTo(cx, cy + 13); ctx.lineTo(cx - 10, cy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(cx, cy - 13); ctx.lineTo(cx + 5, cy - 2); ctx.lineTo(cx, cy + 3); ctx.lineTo(cx - 5, cy - 2);
      ctx.closePath(); ctx.fill();
    } else if (item.kind === 'shard') {
      ctx.shadowColor = '#a8e6ff'; ctx.fillStyle = '#dff6ff';
      ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill();
      text(ctx, '+6s', cx, cy + 1, 12, '#14405c', 'center', 900);
    } else if (item.kind === 'flare') {
      ctx.shadowColor = '#ffd97a'; ctx.fillStyle = '#ffd97a';
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
      text(ctx, 'F', cx, cy + 1, 13, '#5c3d00', 'center', 900);
    } else {
      ctx.shadowColor = '#ff8a5c'; ctx.fillStyle = '#ff8a5c';
      roundRect(ctx, cx - 10, cy - 10, 20, 20, 5); ctx.fill();
      text(ctx, 'E', cx, cy + 1, 13, '#4c1a00', 'center', 900);
    }
    ctx.restore();
  }
}

function drawPortal(ctx, G, portal, toX, toY, visible) {
  if (!visible(portal.x, portal.y) && !G.revealAll) return;
  const cx = toX(portal.x + 0.5), cy = toY(portal.y + 0.5);
  ctx.save();
  ctx.shadowColor = '#a87fe0'; ctx.shadowBlur = 22;
  ctx.strokeStyle = '#c9a8ff'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(cx, cy, 17, 23, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(201,168,255,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy, 10, 15, Math.sin(G.now * 2) * 0.3, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  text(ctx, 'MOON PORTAL', cx, cy - 36, 11, '#d3a8ff', 'center', 800);
}

function drawExitDoor(ctx, G, toX, toY, visible) {
  const w = G.world;
  if (!visible(w.exit.x, w.exit.y) && !G.revealAll && !w.explored.has(cellKey(w.exit.x, w.exit.y))) {
    // A faint beacon of light leaks through the dark: the way out is
    // always worth finding, even before you can see the door itself.
    const cx = toX(w.exit.x + 0.5), cy = toY(w.exit.y + 0.5);
    const pulse = 0.10 + 0.05 * Math.sin(G.now * 2.4);
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 90);
    grad.addColorStop(0, `rgba(255,217,122,${pulse + 0.12})`);
    grad.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = grad; ctx.fillRect(cx - 90, cy - 90, 180, 180);
    return;
  }
  const cx = toX(w.exit.x + 0.5), cy = toY(w.exit.y + 0.5);
  ctx.save();
  ctx.shadowColor = '#ffd97a'; ctx.shadowBlur = 30;
  const grad = ctx.createLinearGradient(cx, cy - 30, cx, cy + 28);
  grad.addColorStop(0, '#fff3b0'); grad.addColorStop(1, '#ff9d3c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 19, cy + 28); ctx.lineTo(cx - 19, cy - 8);
  ctx.arc(cx, cy - 8, 19, Math.PI, 0);
  ctx.lineTo(cx + 19, cy + 28); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, cy - 27); ctx.lineTo(cx, cy + 28); ctx.stroke();
  ctx.fillStyle = '#7a4a00';
  ctx.beginPath(); ctx.arc(cx - 6, cy + 2, 3.5, 0, Math.PI * 2); ctx.arc(cx + 6, cy + 2, 3.5, 0, Math.PI * 2); ctx.fill();
  text(ctx, '☀ SUN DOOR — WAY OUT', cx, cy - 44, 14, '#ffe97a', 'center', 900);
}

function drawKey(ctx, G, toX, toY, visible) {
  const w = G.world;
  if (!visible(w.key.x, w.key.y) && !G.revealAll) return;
  const cx = toX(w.key.x + 0.5), cy = toY(w.key.y + 0.5) + Math.sin(G.now * 3.4) * 3;
  ctx.save();
  ctx.shadowColor = '#ffb35c'; ctx.shadowBlur = 20;
  ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(cx - 10, cy, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - 2, cy); ctx.lineTo(cx + 20, cy); ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(cx + 13, cy); ctx.lineTo(cx + 13, cy + 9);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 20, cy + 12); ctx.stroke();
  ctx.restore();
  text(ctx, 'BRONZE KEY', cx, cy - 28, 13, '#ffcf87', 'center', 900);
}

function drawGate(ctx, G, toX, toY, visible) {
  const g = G.world.gate;
  if (!visible(g.x, g.y) && !G.revealAll) return;
  const vertical = g.wall === 'e' || g.wall === 'w';
  const cx = toX(g.x + (g.wall === 'e' ? 1 : g.wall === 'w' ? 0 : 0.5));
  const cy = toY(g.y + (g.wall === 's' ? 1 : g.wall === 'n' ? 0 : 0.5));
  ctx.save();
  ctx.fillStyle = 'rgba(60,36,10,0.92)';
  if (vertical) ctx.fillRect(cx - 9, cy - CELL / 2, 18, CELL);
  else ctx.fillRect(cx - CELL / 2, cy - 9, CELL, 18);
  ctx.fillStyle = '#c98a3c';
  for (let i = -2; i <= 2; i++) {
    if (vertical) ctx.fillRect(cx - 3, cy + i * 11 - 3, 6, 6);
    else ctx.fillRect(cx + i * 11 - 3, cy - 3, 6, 6);
  }
  ctx.shadowColor = '#ffb35c'; ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffb35c';
  roundRect(ctx, cx - 11, cy - 8, 22, 18, 5); ctx.fill();
  ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy - 8, 8, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#4c2a00';
  ctx.beginPath(); ctx.arc(cx, cy + 1, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  text(ctx, G.world.hasKey ? 'GATE — WALK THROUGH' : 'LOCKED GATE', cx, cy - 42, 12, '#ffcf87', 'center', 900);
}

function drawWarden(ctx, G, s, toX, toY, visible) {
  if (!visible(Math.floor(s.x), Math.floor(s.y)) && !G.revealAll) return;
  const cx = toX(s.x), cy = toY(s.y) + Math.sin(G.now * 4 + s.phase) * 3;
  ctx.save();
  ctx.shadowColor = '#a87fe0'; ctx.shadowBlur = 24;
  const grad = ctx.createRadialGradient(cx, cy - 6, 3, cx, cy, 24);
  grad.addColorStop(0, '#e6d4ff'); grad.addColorStop(0.55, '#8a5ce0'); grad.addColorStop(1, 'rgba(80,40,160,0.15)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy + 18);
  ctx.quadraticCurveTo(cx - 20, cy - 14, cx, cy - 24);
  ctx.quadraticCurveTo(cx + 20, cy - 14, cx + 16, cy + 18);
  ctx.quadraticCurveTo(cx + 8, cy + 10, cx, cy + 19);
  ctx.quadraticCurveTo(cx - 8, cy + 10, cx - 16, cy + 18);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = s.alert > 0.4 ? '#ff5c5c' : '#fff';
  ctx.beginPath(); ctx.arc(cx - 6, cy - 6, 3.4, 0, Math.PI * 2); ctx.arc(cx + 6, cy - 6, 3.4, 0, Math.PI * 2); ctx.fill();
  if (s.alert > 0.4) text(ctx, '!', cx, cy - 34, 20, '#ff5c5c', 'center', 900);
}

function drawKeeper(ctx, G, toX, toY) {
  const p = G.world.player;
  const cx = toX(p.x), cy = toY(p.y);
  const bob = Math.sin(p.walkPhase) * 2;
  ctx.save();
  if (p.invuln > 0 && Math.floor(G.now * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 18, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak
  const grad = ctx.createLinearGradient(cx, cy - 20, cx, cy + 20);
  grad.addColorStop(0, '#2e8a7a'); grad.addColorStop(1, '#17584c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy + 19 + bob * 0.3);
  ctx.quadraticCurveTo(cx - 16, cy - 8, cx, cy - 19 + bob);
  ctx.quadraticCurveTo(cx + 16, cy - 8, cx + 14, cy + 19 + bob * 0.3);
  ctx.quadraticCurveTo(cx, cy + 13, cx - 14, cy + 19 + bob * 0.3);
  ctx.closePath(); ctx.fill();
  // Hood and face
  ctx.fillStyle = '#f2c99a';
  ctx.beginPath(); ctx.arc(cx, cy - 9 + bob, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#17584c'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy - 10 + bob, 10.5, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  ctx.fillStyle = '#263238';
  ctx.beginPath();
  ctx.arc(cx + p.face * 3 - 3, cy - 9 + bob, 1.7, 0, Math.PI * 2);
  ctx.arc(cx + p.face * 3 + 3, cy - 9 + bob, 1.7, 0, Math.PI * 2);
  ctx.fill();
  // The lantern itself, swung ahead of the keeper.
  const lx = cx + p.face * 19, ly = cy + 4 + Math.sin(p.walkPhase * 0.9) * 3;
  ctx.shadowColor = '#ffd97a'; ctx.shadowBlur = 26;
  ctx.fillStyle = '#3a2c10'; roundRect(ctx, lx - 7, ly - 10, 14, 20, 4); ctx.fill();
  ctx.fillStyle = '#ffe9a3'; roundRect(ctx, lx - 4.5, ly - 6, 9, 12, 3); ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, G, toX, toY) {
  for (const pt of G.particles) {
    const age = G.now - pt.born;
    ctx.globalAlpha = Math.max(0, 1 - age / pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(toX(pt.x), toY(pt.y), pt.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCompass(ctx, G, lx, ly) {
  const w = G.world, p = w.player;
  const target = !w.hasKey && !w.gate.open ? w.key : !w.gate.open ? w.gate : w.exit;
  const dx = target.x + 0.5 - p.x, dy = target.y + 0.5 - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1.2) return;
  const angle = Math.atan2(dy, dx);
  const ax = lx + Math.cos(angle) * 52, ay = ly + Math.sin(angle) * 52;
  ctx.save();
  ctx.translate(ax, ay); ctx.rotate(angle);
  ctx.fillStyle = w.gate.open ? '#ffe97a' : '#ffb35c';
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -7); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, `${Math.round(dist)}`, ax, ay - 18, 12, '#f5ecd7', 'center', 800);
}

// --- HUD, map and screens -------------------------------------------------

export function drawHud(ctx, G) {
  const w = G.world;
  ctx.fillStyle = '#0b1512';
  ctx.fillRect(0, 0, VIEW_W, HUD_H);
  ctx.fillStyle = 'rgba(255,217,122,0.5)';
  ctx.fillRect(0, HUD_H - 2, VIEW_W, 2);

  text(ctx, '🏮 LANTERN DEEP', 18, 24, 22, '#ffd97a', 'left', 900);
  text(ctx, `Depth ${G.level} · ${w.spec.theme.name} · seed ${G.seed}`, 18, 48, 13, '#b9cdbd', 'left', 600);

  const low = w.timeLeft < 20 && G.screen === 'playing';
  const clockColor = low && Math.floor(G.now * 2) % 2 ? '#ff5c5c' : '#f5ecd7';
  text(ctx, `⏱ ${formatTime(w.timeLeft)}`, 430, 26, 30, clockColor, 'center', 900);
  text(ctx, `par ${formatTime(w.parSeconds)}`, 430, 50, 12, '#b9cdbd', 'center', 600);

  text(ctx, `STEPS ${w.steps}`, 565, 26, 19, '#f5ecd7', 'center', 800);
  text(ctx, `SCORE ${G.score.toLocaleString('en-US')}`, 700, 26, 19, '#ffe97a', 'center', 900);
  text(ctx, `◆ ${w.gemsGot}/${w.gems.length}`, 700, 50, 14, '#5ce8ff', 'center', 800);
  text(ctx, w.hasKey ? '🔑 KEY HELD' : w.gate.open ? '🔓 GATE OPEN' : '🔑 find the key',
    565, 50, 14, w.hasKey || w.gate.open ? '#7fe0a8' : '#ffcf87', 'center', 800);

  text(ctx, `Flare ×${w.flareCount} [F]`, 855, 26, 16, '#ffd97a', 'center', 800);
  text(ctx, `Ember ×${w.chargeCount} [E]`, 855, 50, 16, '#ff8a5c', 'center', 800);
  // Dash stamina
  ctx.fillStyle = 'rgba(255,255,255,0.15)'; roundRect(ctx, 950, 18, 90, 12, 6); ctx.fill();
  ctx.fillStyle = '#7fe0a8'; roundRect(ctx, 950, 18, 90 * w.player.stamina, 12, 6); ctx.fill();
  text(ctx, 'DASH', 995, 46, 12, '#b9cdbd', 'center', 800);
  text(ctx, G.muted ? '🔇 [N]' : '🔊 [N]', 1215, 26, 16, '#f5ecd7', 'center', 800);
  text(ctx, 'MAP [M] · ❚❚ [P]', 1180, 50, 13, '#b9cdbd', 'center', 700);

  // Objective banner: always says what the run wants next.
  const objective = !w.hasKey && !w.gate.open
    ? 'OBJECTIVE: find the BRONZE KEY, open the LOCKED GATE, escape through the SUN DOOR'
    : w.hasKey && !w.gate.open
      ? 'OBJECTIVE: carry the key to the LOCKED GATE — the SUN DOOR waits beyond it'
      : 'OBJECTIVE: reach the SUN DOOR before the lantern clock runs out!';
  ctx.fillStyle = 'rgba(8,14,18,0.72)';
  roundRect(ctx, 18, HUD_H + 10, 690, 34, 10); ctx.fill();
  text(ctx, objective, 34, HUD_H + 27, 15.5, '#ffe9a3', 'left', 800);

  if (G.message && G.now < G.messageUntil) {
    ctx.fillStyle = 'rgba(8,14,18,0.85)';
    roundRect(ctx, VIEW_W / 2 - 330, VIEW_H - 78, 660, 44, 12); ctx.fill();
    text(ctx, G.message, VIEW_W / 2, VIEW_H - 56, 19, '#f5ecd7', 'center', 800);
  }
}

export function drawMinimap(ctx, G, big = false) {
  const w = G.world;
  const mw = big ? 760 : 258;
  const scale = mw / w.maze.cols;
  const mh = scale * w.maze.rows;
  const x = big ? (VIEW_W - mw) / 2 : VIEW_W - mw - 16;
  const y = big ? HUD_H + 70 : HUD_H + 10;
  panel(ctx, x - 8, y - 8, mw + 16, mh + 40);
  text(ctx, big ? 'MAP OF THE DEPTH — it fills as you explore' : 'MAP · fills as you explore',
    x + mw / 2, y + 10, big ? 18 : 12.5, '#ffd97a', 'center', 900);
  const my = y + 24;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x, my, mw, mh);
  for (const c of w.maze.cells) {
    if (!w.explored.has(cellKey(c.x, c.y)) && !G.revealAll) continue;
    ctx.fillStyle = w.spec.theme.accent;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x + c.x * scale + 0.5, my + c.y * scale + 0.5, scale - 1, scale - 1);
    ctx.globalAlpha = 1;
  }
  const dot = (cx, cy, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + (cx + 0.5) * scale, my + (cy + 0.5) * scale, r, 0, Math.PI * 2); ctx.fill();
  };
  if (!w.key.taken && (w.explored.has(cellKey(w.key.x, w.key.y)) || G.revealAll)) dot(w.key.x, w.key.y, '#ffb35c', big ? 7 : 4);
  if (!w.gate.open && (w.explored.has(cellKey(w.gate.x, w.gate.y)) || G.revealAll)) dot(w.gate.x, w.gate.y, '#ff5c5c', big ? 7 : 4);
  if (w.explored.has(cellKey(w.exit.x, w.exit.y)) || G.revealAll || w.gate.open) dot(w.exit.x, w.exit.y, '#ffe97a', big ? 9 : 5);
  for (const s of w.sentries)
    if (w.explored.has(cellKey(Math.floor(s.x), Math.floor(s.y))) || G.revealAll)
      dot(Math.floor(s.x), Math.floor(s.y), '#c9a8ff', big ? 6 : 3.5);
  // The keeper, pulsing white.
  const pulse = 1 + Math.sin(G.now * 5) * 0.25;
  dot(Math.floor(w.player.x), Math.floor(w.player.y), '#ffffff', (big ? 8 : 4.5) * pulse);
  const exploredPct = Math.round(100 * w.explored.size / (w.maze.cols * w.maze.rows));
  text(ctx, `explored ${exploredPct}% · ⏱ ${formatTime(w.timeLeft)} · steps ${w.steps}`,
    x + mw / 2, my + mh + 12, big ? 15 : 11.5, '#b9cdbd', 'center', 700);
}

function button(ctx, G, id, x, y, w, h, label, { primary = false, selected = false } = {}) {
  ctx.save();
  if (primary) { ctx.shadowColor = 'rgba(255,180,60,0.6)'; ctx.shadowBlur = 20; }
  roundRect(ctx, x, y, w, h, 13);
  ctx.fillStyle = primary ? '#e8a33c' : selected ? '#2e8a7a' : 'rgba(20,36,32,0.92)';
  ctx.fill();
  ctx.strokeStyle = primary ? '#ffe9a3' : 'rgba(255,217,122,0.55)';
  ctx.lineWidth = selected ? 3 : 2; ctx.stroke();
  ctx.restore();
  text(ctx, label, x + w / 2, y + h / 2 + 1, primary ? 24 : 17,
    primary ? '#3a2400' : '#f5ecd7', 'center', 900);
  G.buttons.push({ id, x, y, w, h });
}

export function drawTitle(ctx, G) {
  ctx.fillStyle = 'rgba(4,10,8,0.34)';
  ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
  panel(ctx, 250, 108, 780, 540, 'rgba(7,16,13,0.90)');
  text(ctx, '🏮 LANTERN DEEP', VIEW_W / 2, 168, 58, '#ffd97a', 'center', 900);
  text(ctx, 'The Cartographer’s Maze — chart it, loot it, escape it', VIEW_W / 2, 212, 20, '#b9cdbd', 'center', 700);

  const lines = [
    '🔑  Find the bronze key · open the locked gate · escape through the ☀ Sun Door',
    '🗺  Your map fills in as you explore — the dark keeps what you have not seen',
    '⏱  Every run is timed and counted: beat par, gather ◆ gems, mind your steps',
    '👁  Violet wardens hunt your lantern — a touch costs 8 seconds',
    '✦  Flares widen the light · ember charges break cracked walls · portals link depths',
  ];
  lines.forEach((line, i) => text(ctx, line, VIEW_W / 2, 258 + i * 31, 17.5, '#f5ecd7', 'center', 600));

  text(ctx, `Seed of the day: ${G.seed}   ·   Depth 1: ${G.world.spec.theme.name}   ·   Best score: ${G.bestScore.toLocaleString('en-US')}`,
    VIEW_W / 2, 432, 15, '#b9cdbd', 'center', 700);

  DIFFICULTIES.forEach((d, i) => {
    button(ctx, G, `diff:${i}`, 360 + i * 196, 456, 176, 46, d.label,
      { selected: G.difficulty.id === d.id });
  });
  button(ctx, G, 'start', 470, 522, 340, 62, '▶  ENTER THE MAZE', { primary: true });
  text(ctx, CONTROLS_LINE, VIEW_W / 2, 616, 14.5, '#9fb8a6', 'center', 600);
}

export function drawEnd(ctx, G) {
  const won = G.screen === 'won';
  ctx.fillStyle = 'rgba(4,10,8,0.62)';
  ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
  panel(ctx, 330, 128, 620, 492, 'rgba(7,16,13,0.94)');
  text(ctx, won ? '☀ THROUGH THE SUN DOOR!' : '🌑 THE LANTERN WENT OUT',
    VIEW_W / 2, 186, 36, won ? '#ffe97a' : '#ff9d9d', 'center', 900);
  if (won) {
    const stars = '★★★'.slice(0, G.lastStars) + '☆☆☆'.slice(0, 3 - G.lastStars);
    text(ctx, stars, VIEW_W / 2, 238, 46, '#ffd97a', 'center', 900);
  }
  const w = G.world;
  const rows = [
    [`Depth ${G.level} · ${w.spec.theme.name}`, won ? 'escaped' : 'lost in the dark'],
    ['⏱ Time', `${formatTime(w.elapsed)}  (par ${formatTime(w.parSeconds)}, ${formatTime(w.timeLeft)} left)`],
    ['👣 Steps counted', `${w.steps}  (true route ${w.par})`],
    ['◆ Gems', `${w.gemsGot} / ${w.gems.length}`],
    ['🗺 Map explored', `${Math.round(100 * w.explored.size / (w.maze.cols * w.maze.rows))}%`],
    ['Score', G.score.toLocaleString('en-US')],
    ['Best score', G.bestScore.toLocaleString('en-US')],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, 420, 292 + i * 36, 18, '#b9cdbd', 'left', 700);
    text(ctx, v, 860, 292 + i * 36, 18, '#f5ecd7', 'right', 800);
  });
  if (won) button(ctx, G, 'next', 430, 548, 420, 58, `▶  DESCEND TO DEPTH ${G.level + 1}`, { primary: true });
  else button(ctx, G, 'retry', 430, 548, 420, 58, '↻  RELIGHT AND RETRY', { primary: true });
  text(ctx, won ? 'Enter / click to descend · T title' : 'Enter / click to retry · T title',
    VIEW_W / 2, 628, 14, '#9fb8a6', 'center', 600);
}

export function drawOverlay(ctx, G) {
  if (G.screen === 'paused') {
    ctx.fillStyle = 'rgba(4,10,8,0.6)';
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
    panel(ctx, 390, 210, 500, 300);
    text(ctx, '❚❚ PAUSED', VIEW_W / 2, 272, 38, '#ffd97a', 'center', 900);
    text(ctx, CONTROLS_LINE, VIEW_W / 2, 330, 14.5, '#f5ecd7', 'center', 600);
    text(ctx, 'Click a corridor to walk there. Flares reveal,', VIEW_W / 2, 368, 16, '#b9cdbd', 'center', 600);
    text(ctx, 'ember charges break cracked walls, wardens cost 8s.', VIEW_W / 2, 394, 16, '#b9cdbd', 'center', 600);
    button(ctx, G, 'resume', 490, 428, 300, 52, '▶  RESUME', { primary: true });
  }
  if (G.showMap && G.screen === 'playing') drawMinimap(ctx, G, true);
}
