// The race: countdown, lap counting, positions, timing, results.
// Everything here is deterministic — seeded RNG only, no Math.random,
// no Date.now — so the same seed replays the same race in Node and in
// the browser, which is what makes the screenshots reproducible.
import {
  STEP, LAPS, GRID, COUNTDOWN_STEP, COUNTDOWN_GO,
  WRONG_WAY_SECONDS, MAX_DELTA, DRIVERS, PLAYER, CAR_R,
} from './config.js';
import { buildTrack, pointAt } from './track.js';
import { createRandom, range } from './random.js';
import { stepCar, aiInput, autopilotInput, collideCars } from './physics.js';

export const PHASES = ['title', 'countdown', 'racing', 'paused', 'results'];

function makeCar(driver, slot, track, rand) {
  const row = Math.floor(slot / 2);
  const behind = -(GRID.back + GRID.rowGap * row);
  const lateral = slot % 2 === 0 ? GRID.lateral : -GRID.lateral;
  const at = pointAt(track, behind);
  const isPlayer = driver === PLAYER;
  return {
    name: driver.name,
    number: driver.number,
    color: driver.color,
    dark: driver.dark,
    isPlayer,
    skill: driver.skill,
    // Seeded per-car character: where the car sits across the road and
    // how its target speed wobbles, fixed for the whole race.
    lateral: isPlayer ? 0 : range(rand, -20, 20),
    speedNoise: isPlayer ? 0 : range(rand, -0.03, 0.03),
    x: at.x + at.nx * lateral,
    y: at.y + at.ny * lateral,
    angle: Math.atan2(at.ty, at.tx),
    speed: 0,
    s: (track.length + behind) % track.length,
    u: behind,
    lap: 1,
    lapStartU: 0,
    lapStartTime: 0,
    gates: 0,
    lapTimes: [],
    bestLap: null,
    lastLap: null,
    finished: false,
    finishTime: null,
    wrongWay: 0,
    offTrack: false,
    pos: slot + 1,
    gap: null,
  };
}

export function createRace(seed) {
  const rand = createRandom(seed);
  const track = buildTrack();
  const cars = [];
  const drivers = [...DRIVERS, PLAYER];
  for (let slot = 0; slot < 4; slot++) {
    cars.push(makeCar(drivers[slot], slot, track, rand));
  }
  const race = {
    seed,
    track,
    cars,
    player: cars[3],
    phase: 'countdown',
    countdownT: 0,
    lights: 0,
    raceTime: 0,
    worldTime: 0,
    particles: [],
    toasts: [],
    finalLapShown: false,
    results: null,
  };
  updatePositions(race);
  return race;
}

// Lap counting runs on the unwrapped arc coordinate u: each step adds
// the clamped nearest-sample delta (|delta| < 25 px, else ignored), so
// cutting across the infield can never fake a lap — the jump is too
// big and simply does not count.
function advanceLap(car, prevS, race) {
  let delta = car.s - prevS;
  const L = race.track.length;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  if (Math.abs(delta) >= MAX_DELTA) return;
  const prevU = car.u;
  car.u += delta;

  if (delta < 0) {
    car.wrongWay += STEP;
  } else {
    car.wrongWay = 0;
  }

  // Gates in order: gate i sits at lapStartU + i*L/8. A lap only
  // counts when every gate was crossed and the full lap distance
  // was covered — in that order, every lap.
  for (let i = 0; i < 8; i++) {
    if (car.gates & (1 << i)) continue;
    const gateU = car.lapStartU + (i * L) / 8;
    if (prevU < gateU && car.u >= gateU) car.gates |= 1 << i;
  }
  if (car.u >= car.lapStartU + L && car.gates === 0xff) {
    const lapTime = race.raceTime - car.lapStartTime;
    car.lapTimes.push(lapTime);
    car.lastLap = lapTime;
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap++;
    car.lapStartU += L;
    car.lapStartTime = race.raceTime;
    car.gates = 1;
    if (car.lap > LAPS) {
      car.finished = true;
      car.finishTime = race.raceTime;
    }
  }
}

// Rank by progress: finishers first by finish time, then everyone else
// by unwrapped arc. A position change on the player posts a toast.
export function updatePositions(race) {
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.u - a.u;
  });
  order.forEach((car, i) => {
    const pos = i + 1;
    if (car.isPlayer && car.pos !== pos && race.phase === 'racing') {
      race.toasts.push({ text: `P${pos}`, t: race.raceTime, ttl: 1.6 });
    }
    car.pos = pos;
  });
}

// Gaps at the finish, in seconds: finish-time differences for cars
// that finished, progress over speed for the rest. Negative means the
// car is ahead of the player.
function computeGaps(race) {
  const player = race.player;
  for (const car of race.cars) {
    if (car === player) {
      car.gap = 0;
      continue;
    }
    if (car.finished && player.finished) {
      car.gap = car.finishTime - player.finishTime;
    } else {
      const speed = Math.max(Math.abs(car.speed), 100);
      car.gap = (player.u - car.u) / speed;
    }
  }
}

function spawnDust(race, car) {
  if (race.particles.length > 300) return;
  race.particles.push({
    x: car.x - Math.cos(car.angle) * 14,
    y: car.y - Math.sin(car.angle) * 14,
    vx: -Math.cos(car.angle) * car.speed * 0.2,
    vy: -Math.sin(car.angle) * car.speed * 0.2,
    life: 0.5,
    max: 0.5,
    size: 5,
    color: '#c9b18a',
  });
}

// One fixed step. `input` drives the player ({throttle, steer, brake});
// null means the autopilot drives the player (staged shots, and the
// player car after it finishes, so it keeps circulating behind the
// results screen). AI rivals always drive themselves.
export function stepRace(race, input) {
  race.worldTime += STEP;
  if (race.phase === 'countdown') {
    race.countdownT += STEP;
    race.lights = Math.min(3, Math.floor(race.countdownT / COUNTDOWN_STEP) + 1);
    if (race.countdownT >= COUNTDOWN_GO) {
      race.phase = 'racing';
      race.raceTime = 0;
    }
    return;
  }
  if (race.phase !== 'racing' && race.phase !== 'results') return;

  if (race.phase === 'racing') race.raceTime += STEP;
  const player = race.player;

  for (const car of race.cars) {
    const prevS = car.s;
    let drive;
    if (car.isPlayer) {
      if (race.phase === 'results' || input === null || input === undefined) {
        drive = autopilotInput(car, race.track);
      } else {
        drive = input;
      }
    } else {
      drive = aiInput(car, race.track, player.u);
    }
    stepCar(car, drive, race.track, STEP);
    advanceLap(car, prevS, race);
    if (car.offTrack && Math.abs(car.speed) > 80) spawnDust(race, car);
  }
  for (let i = 0; i < race.cars.length; i++) {
    for (let j = i + 1; j < race.cars.length; j++) {
      collideCars(race.cars[i], race.cars[j]);
    }
  }
  for (let i = race.particles.length - 1; i >= 0; i--) {
    const p = race.particles[i];
    p.x += p.vx * STEP;
    p.y += p.vy * STEP;
    p.life -= STEP;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
  race.toasts = race.toasts.filter((t) => race.raceTime - t.t < t.ttl);
  updatePositions(race);

  if (race.phase === 'racing' && player.lap === LAPS && !race.finalLapShown) {
    race.finalLapShown = true;
  }
  if (race.phase === 'racing' && player.finished) {
    computeGaps(race);
    race.results = {
      position: player.pos,
      totalTime: player.finishTime,
      bestLap: player.bestLap,
      lapTimes: [...player.lapTimes],
    };
    race.phase = 'results';
  }
}

// Restart from a fresh grid with the same seed.
export function resetRace(race) {
  const fresh = createRace(race.seed);
  for (const key of Object.keys(fresh)) race[key] = fresh[key];
}

// The numbers that define a staged frame, for the determinism check.
export function snapshot(race) {
  return {
    phase: race.phase,
    t: Number(race.raceTime.toFixed(3)),
    cars: race.cars.map((c) => ({
      x: Math.round(c.x * 100) / 100,
      y: Math.round(c.y * 100) / 100,
      a: Math.round(c.angle * 10000) / 10000,
      v: Math.round(c.speed * 100) / 100,
      lap: c.lap,
      u: Math.round(c.u * 100) / 100,
    })),
  };
}
