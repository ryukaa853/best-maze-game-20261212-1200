// Lantern Deep — tuning, depth themes and difficulty tables.
// One clear job: every number and colour the rest of the game reads.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const HUD_H = 66;
export const CELL = 56;               // world pixels per maze cell
export const PLAYER_R = 0.30;         // player radius, in cells
export const WALL_T = 0.16;           // wall half-thickness, in cells

// Five depths. Each level cycles to the next theme, so a long run keeps
// changing its skin while the rules tighten underneath it.
export const THEMES = [
  { name: 'Verdant Halls',  floor: '#1d3325', floorAlt: '#23402d', wall: '#3f7a4e', wallTop: '#69b57c',
    glow: '#ffd97a', accent: '#7fe0a8', fog: '#07130c', speck: '#2c5238' },
  { name: 'Ember Vaults',   floor: '#38201c', floorAlt: '#44261f', wall: '#8a4a33', wallTop: '#d97e4a',
    glow: '#ffb35c', accent: '#ffcf87', fog: '#170a07', speck: '#5c3427' },
  { name: 'Frost Archive',  floor: '#1c2c3d', floorAlt: '#23374c', wall: '#4a7396', wallTop: '#8fc3e8',
    glow: '#ffe9a3', accent: '#a8e6ff', fog: '#060e16', speck: '#2e4a63' },
  { name: 'Amethyst Deep',  floor: '#2b1f3d', floorAlt: '#35274c', wall: '#6a4a96', wallTop: '#a87fe0',
    glow: '#ffd97a', accent: '#d3a8ff', fog: '#0e0718', speck: '#453163' },
  { name: 'Sunken Gold',    floor: '#33301c', floorAlt: '#403c23', wall: '#8a7a33', wallTop: '#d9c44a',
    glow: '#fff3b0', accent: '#ffe97a', fog: '#141106', speck: '#57502c' },
];

// Difficulty changes the lantern, the clock and the wardens — not the maze.
export const DIFFICULTIES = [
  { id: 'story',    label: 'STORY',    lantern: 4.1, timeMul: 1.55, sentryMul: 0.6, sentrySpeed: 0.82, scoreMul: 1 },
  { id: 'standard', label: 'STANDARD', lantern: 3.4, timeMul: 1.15, sentryMul: 1.0, sentrySpeed: 1.0,  scoreMul: 2 },
  { id: 'nightmare',label: 'NIGHTMARE',lantern: 2.7, timeMul: 0.85, sentryMul: 1.5, sentrySpeed: 1.18, scoreMul: 4 },
];

// What each depth asks of you. Size, wardens and tools all grow with level.
export function levelSpec(level) {
  const cols = Math.min(15 + level * 2, 33);
  const rows = Math.min(11 + level * 2, 23);
  return {
    level,
    cols, rows,
    theme: THEMES[(level - 1) % THEMES.length],
    gems: 4 + level,
    sentries: level < 2 ? 0 : Math.min(1 + Math.floor(level / 2), 6),
    portals: level >= 3,
    cracked: Math.min(2 + level, 8),
    flares: 2,
    charges: 1,
    braid: 0.10 + Math.min(level, 6) * 0.012,   // loops punched in the maze
  };
}

export const SCORE = { gem: 150, key: 300, gate: 200, shard: 100, flare: 50,
  charge: 50, stepPenalty: 1, secondBonus: 25, starBonus: 500 };

export const CONTROLS_LINE =
  'WASD / Arrows move · Shift dash · F flare · E break cracked wall · Click walk-to · M map · P pause · R restart';
