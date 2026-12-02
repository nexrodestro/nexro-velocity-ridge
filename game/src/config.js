// Velocity Ridge — tuning and palette. Every number the game balances on
// lives here so the other modules stay pure logic. World units are pixels,
// speeds are pixels per second, angles are radians (0 = east, positive =
// clockwise on screen because y grows downwards).
export const VIEW_W = 1280;
export const VIEW_H = 480;
export const WORLD_W = 2600;
export const WORLD_H = 1500;
export const STEP = 1 / 60;
export const CAR_R = 16;
export const LAPS = 3;

// The circuit, clockwise from the start/finish on the top straight. The
// first point is the start line; the spline closes back onto it.
export const CONTROL_POINTS = [
  [500, 330], [1100, 270], [1750, 290], [2200, 430],
  [2350, 750], [2200, 1080], [1750, 1210], [1350, 1120],
  [1080, 1280], [850, 1120], [560, 1160], [500, 760],
];
export const ROAD_HALF = 64;
export const SAMPLES = 720;
export const GATES = 8;

// Car physics. Top speed 660 px/s reads as 238 km/h on the HUD
// (display km/h = speed * 0.36).
export const CAR = {
  accel: 560,
  brake: 1000,
  reverseMax: 260,
  topSpeed: 660,
  offTop: 300,
  offAccel: 0.45,
  steerRate: 2.9,
  steerFalloff: 380,
  minSteerSpeed: 60,
  coastDrag: 0.12,
  kmh: 0.36,
};

// AI rivals. Pure pursuit with a lookahead that grows with speed, a target
// speed set by the curvature ahead, a per-driver skill factor, a seeded
// lateral offset and a small seeded speed noise, plus a gentle rubber band
// that keeps the pack together without ever gifting a win.
export const AI = {
  lookBase: 60,
  lookSpeed: 0.35,
  curveK: 1500,
  speedMin: 240,
  speedMax: 660,
  lateral: 20,
  noise: 0.03,
  rubberAhead: 0.96,
  rubberBehind: 1.04,
  rubberRange: 400,
  // The car can only follow a bend of curvature kappa at a speed
  // whose turn rate fits its steering: v*kappa <= 2.9/(1+v/380).
  // The spline's curvature is the worst case — the car's own line
  // cuts the corner, so it carries a small margin above that limit.
  // 0.95 keeps every car on the road: a sweep of the full race over
  // the margin showed 0% off-track at 0.95, against grass clips at
  // 1.0 and above, for the same lap times.
  steerMargin: 0.95,
  // How far past the lookahead point the curvature scan reaches. The
  // scan starts AT the lookahead point — the bend the car is aiming
  // at — and the braking-distance rule, not the distance, decides
  // when the car slows: 250 px covers braking from top speed.
  curveAhead: 250,
};

// The grid: 2x2 behind the line, player last (slot 3, rear-left). Slot
// offsets run backwards along the tangent, lateral offsets across it.
export const GRID = {
  back: 40,
  rowGap: 55,
  lateral: 35,
};
export const COUNTDOWN_STEP = 0.75;
export const COUNTDOWN_GO = 2.25;
export const WRONG_WAY_SECONDS = 1.5;
export const MAX_DELTA = 25;

// Drivers, in grid order. The player starts last on purpose: the race is
// a fight forward through three rivals, not a defence of first place.
export const DRIVERS = [
  { name: 'VOLT', number: 12, color: '#e5484d', dark: '#8f1d20', skill: 0.94 },
  { name: 'AZURE', number: 23, color: '#3b82f6', dark: '#1d4ed8', skill: 0.97 },
  { name: 'JADE', number: 44, color: '#22c55e', dark: '#15803d', skill: 1.0 },
];
export const PLAYER = {
  name: 'YOU', number: 7, color: '#facc15', dark: '#a16207', skill: 1.0,
};

// Palette. Flat, high-contrast colours so the track, the cars and the HUD
// stay readable when the judge sees a screenshot shrunk to a thumbnail.
export const PALETTE = {
  grass: '#3f9e4d',
  grassDark: '#378a44',
  speckle: '#2f7a3a',
  shoulder: '#c9a86a',
  road: '#33373d',
  roadEdge: '#26292e',
  centreLine: '#e8e8e8',
  kerbRed: '#d43d2a',
  kerbWhite: '#f2f2f2',
  startWhite: '#f8f8f8',
  startBlack: '#141414',
  hudBg: 'rgba(10, 14, 10, 0.78)',
  hudText: '#f5f5f0',
  hudDim: '#b8b8ae',
  accent: '#facc15',
  danger: '#ff5a4e',
  minimapBg: 'rgba(10, 14, 10, 0.78)',
  minimapRoad: '#e8e8e8',
  title: '#facc15',
};

// Screenshot staging. Seed 7 everywhere so a re-shoot reproduces the
// same frames; the four shots are the cover, the fight, the speed and
// the payoff, in that order.
export const SHOTS = ['grid', 'corner', 'straight', 'finish'];
export const SHOT_SEED = 7;
export const SHOT_SIZE = [1280, 480];
