// Screenshot staging: drive a real race with the autopilot and freeze
// it at the frame each shot needs. The autopilot is the same
// pure-pursuit driver as the AI, at skill 1.0 with no cheats — the
// staged shots show the real rules being played, not a diorama.
import { SHOT_SEED } from './config.js';
import { stepRace, createRace, snapshot } from './race.js';
import { autopilotInput } from './physics.js';

// A driver with a memory: if the car barely moves while steering for
// ninety steps it is beached on a kerb or a wall, so it sidesteps
// perpendicular for forty-five steps to free itself.
export function createAutopilot() {
  let lastX = null;
  let lastY = null;
  let stuck = 0;
  let sidestep = 0;
  let side = 1;
  return {
    drive(car, track) {
      if (lastX !== null) {
        const moved = Math.hypot(car.x - lastX, car.y - lastY);
        if (moved < 0.4) stuck++;
        else stuck = 0;
      }
      lastX = car.x;
      lastY = car.y;
      if (sidestep > 0) {
        sidestep--;
        return { throttle: 1, steer: side, brake: false };
      }
      if (stuck >= 90) {
        stuck = 0;
        sidestep = 45;
        side = -side;
        return { throttle: 1, steer: side, brake: false };
      }
      return autopilotInput(car, track);
    },
  };
}
export const autopilot = createAutopilot;

// The lightest restorable state: the cars and the clocks. The track
// never changes, so the best-so-far frame can be rewound to when a
// shot's budget runs out before its conditions line up.
function capture(race) {
  return {
    cars: structuredClone(race.cars),
    raceTime: race.raceTime,
    worldTime: race.worldTime,
    phase: race.phase,
    countdownT: race.countdownT,
    lights: race.lights,
    particles: structuredClone(race.particles),
    toasts: structuredClone(race.toasts),
    finalLapShown: race.finalLapShown,
    results: race.results ? structuredClone(race.results) : null,
  };
}
function restore(race, snap) {
  race.cars = snap.cars;
  race.player = snap.cars[3];
  race.raceTime = snap.raceTime;
  race.worldTime = snap.worldTime;
  race.phase = snap.phase;
  race.countdownT = snap.countdownT;
  race.lights = snap.lights;
  race.particles = snap.particles;
  race.toasts = snap.toasts;
  race.finalLapShown = snap.finalLapShown;
  race.results = snap.results;
}

// Drive the race forward with the autopilot until `wanted(race)` is
// true or the race-time budget runs out. When a budget runs out, the
// best frame seen (by `score(race)`) is restored, so a shot still
// lands on the closest thing to its brief.
function driveUntil(race, wanted, score, budgetSeconds) {
  const pilot = createAutopilot();
  const maxSteps = Math.ceil(budgetSeconds * 60) + 300;
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < maxSteps; i++) {
    const input = pilot.drive(race.player, race.track);
    stepRace(race, input);
    if (race.phase === 'results' && wanted === wantFinish) return { ok: true, steps: i };
    if (wanted(race)) return { ok: true, steps: i };
    if (score) {
      const s = score(race);
      if (s > bestScore) {
        bestScore = s;
        best = capture(race);
      }
    }
    if (race.raceTime > budgetSeconds && race.phase !== 'countdown') break;
  }
  if (best) restore(race, best);
  return { ok: false, steps: maxSteps };
}

function wantFinish(race) {
  return race.phase === 'results';
}

function rivalNear(race, range) {
  const p = race.player;
  return race.cars.some((c) => {
    if (c.isPlayer) return false;
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    // Close enough to read as a fight, far enough not to hide
    // behind the player car: a rival under the player is invisible.
    return d < range && d > 45;
  });
}

function arcNear(race, centre, half) {
  const L = race.track.length;
  const d = Math.abs(race.player.s - centre);
  return Math.min(d, L - d) < half;
}

// Stage one named shot on a fresh race. Returns the race and whether
// the brief's conditions were met (a budget fallback still returns a
// race — the caller decides if the frame is good enough).
export function stageShot(name, seed = SHOT_SEED) {
  const race = createRace(seed);
  const L = race.track.length;
  if (name === 'grid') {
    while (race.countdownT < 2.0 && race.phase === 'countdown') stepRace(race, null);
    return { race, ok: race.phase === 'countdown' && race.lights === 3, steps: 0 };
  }
  if (name === 'corner') {
    const hairpin = race.track.hairpinS;
    const wanted = (r) =>
      r.player.lap === 2 &&
      arcNear(r, hairpin, 150) &&
      r.player.speed >= 200 &&
      r.player.speed <= 420 &&
      rivalNear(r, 260);
    const score = (r) => {
      let s = 0;
      if (r.player.lap === 2) s += 100;
      s -= Math.min(Math.abs(r.player.s - hairpin), L - Math.abs(r.player.s - hairpin)) / 10;
      if (r.player.speed >= 200 && r.player.speed <= 420) s += 50;
      if (rivalNear(r, 260)) s += 50;
      return s;
    };
    return { race, ...driveUntil(race, wanted, score, 120) };
  }
  if (name === 'straight') {
    const { straightStart, straightEnd } = race.track;
    const wanted = (r) =>
      r.player.lap === 3 &&
      r.player.s >= straightStart &&
      r.player.s <= straightEnd &&
      r.player.speed > 560;
    const score = (r) => {
      let s = 0;
      if (r.player.lap === 3) s += 100;
      if (r.player.s >= straightStart && r.player.s <= straightEnd) s += 50;
      s += Math.min(r.player.speed, 660) / 10;
      return s;
    };
    return { race, ...driveUntil(race, wanted, score, 150) };
  }
  if (name === 'finish') {
    return { race, ...driveUntil(race, wantFinish, null, 300) };
  }
  throw new Error(`unknown shot: ${name}`);
}

// The state hash of a staged shot, for the determinism check: stage
// the same shot twice and the hashes must match exactly.
export function shotHash(name, seed = SHOT_SEED) {
  const { race } = stageShot(name, seed);
  return snapshot(race);
}
