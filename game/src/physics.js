// Car physics and the AI drivers. One car step is pure arithmetic on
// the car object — no DOM, no randomness beyond the per-car seeded
// factors the race hands in. The player and the AI share this step; the
// only difference is who fills in the input.
import { CAR, AI, ROAD_HALF } from './config.js';
import { pointAt, nearestSample, maxCurvatureAhead } from './track.js';

// Clamp a value into [lo, hi]; wrap an angle difference into [-PI, PI].
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
export function angleDiff(target, current) {
  let d = target - current;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// Advance one car one fixed step. Input: { throttle: -1 | 0 | 1,
// steer: -1..1, brake: boolean }. Returns whether the car is off the
// road this step (dust, HUD warning, slower top speed).
export function stepCar(car, input, track, dt) {
  const near = nearestSample(track, car.x, car.y);
  car.s = near.s;
  car.offTrack = near.dist > ROAD_HALF;
  const top = car.offTrack ? CAR.offTop : CAR.topSpeed;
  const accel = CAR.accel * (car.offTrack ? CAR.offAccel : 1);

  // Off the road the car is dragged down to the off-track top speed:
  // grass scrubs speed hard, so a wide line costs real time.
  if (car.offTrack && car.speed > top) {
    car.speed = Math.max(top, car.speed - CAR.brake * dt);
  }

  // Throttle forward with drag that bites near the top speed; brake
  // hard; reverse only once the car has nearly stopped.
  if (input.brake) {
    if (car.speed > 0) car.speed = Math.max(0, car.speed - CAR.brake * dt);
    else car.speed = Math.min(0, car.speed + CAR.brake * dt);
  } else if (input.throttle > 0) {
    if (car.speed < top) {
      const aEff = accel * (1 - Math.max(0, car.speed) / top);
      car.speed = Math.min(top, car.speed + aEff * dt);
    }
  } else if (input.throttle < 0) {
    if (car.speed > 30) car.speed = Math.max(0, car.speed - CAR.brake * dt);
    else car.speed = Math.max(-CAR.reverseMax, car.speed - accel * 0.6 * dt);
  } else {
    // Rolling drag: a coasting car sheds speed slowly, never gains it.
    car.speed *= 1 - CAR.coastDrag * dt;
    if (Math.abs(car.speed) < 1) car.speed = 0;
  }

  // Steering fades with speed, needs a minimum roll, and reverses
  // when the car is going backwards — like a real car.
  const rate = CAR.steerRate / (1 + Math.abs(car.speed) / CAR.steerFalloff);
  if (Math.abs(car.speed) >= CAR.minSteerSpeed) {
    const dir = car.speed >= 0 ? 1 : -1;
    car.angle += input.steer * rate * dt * dir;
  }
  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;
  return car.offTrack;
}

// Circle collision between two cars: push them apart along the normal
// and scrub a little speed off both, so a shunt costs momentum.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 2 * 16;
  if (d >= min || d === 0) return false;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  a.speed *= 0.98;
  b.speed *= 0.98;
  return true;
}

// Pure-pursuit driver: aim at a point on the spline ahead of the car,
// brake for the worst bend coming up. `car` carries its skill factor,
// lateral offset and speed noise; `playerU` is the player's unwrapped
// progress for the rubber band (null disables it — the autopilot
// drives the player itself and never rubber-bands).
export function aiInput(car, track, playerU) {
  const look = AI.lookBase + Math.abs(car.speed) * AI.lookSpeed;
  const ahead = pointAt(track, car.s + look);
  const tx = ahead.x + ahead.nx * (car.lateral || 0);
  const ty = ahead.y + ahead.ny * (car.lateral || 0);
  const want = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(want, car.angle) * 2.2, -1, 1);

  // Target speed from curvature ahead: v = clamp(sqrt(1500/kappa),
  // 240, 660), capped by the steering limit (a bend can only be
  // followed at a speed whose turn rate fits the steering). A bend
  // does not slow the car from far away: the speed the car may carry
  // now is the bend's speed plus what the brakes can shed over the
  // distance to it, so the car holds its speed down a straight and
  // brakes hard into the corner — like a driver, not a governor.
  const scanLen = look + AI.curveAhead;
  const stepArc = track.length / track.count;
  const startIdx = pointAt(track, car.s).index;
  const steps = Math.ceil(scanLen / stepArc);
  let target = CAR.topSpeed;
  for (let k = 0; k <= steps; k++) {
    const smp = track.samples[(startIdx + k) % track.count];
    const dist = (smp.s - car.s + track.length) % track.length;
    let bend = clamp(Math.sqrt(AI.curveK / Math.max(smp.kappa, 1e-6)), AI.speedMin, AI.speedMax);
    const vSteer = (-1 + Math.sqrt(1 + (4 * CAR.steerRate) / (380 * Math.max(smp.kappa, 1e-6)))) * 190;
    bend = Math.min(bend, Math.max(vSteer * AI.steerMargin, AI.speedMin * 0.75));
    bend *= car.skill * (1 + (car.speedNoise || 0));
    const allow = Math.sqrt(bend * bend + 2 * CAR.brake * dist);
    if (allow < target) target = allow;
  }
  if (playerU !== null && playerU !== undefined) {
    const gap = playerU - car.u;
    if (gap < -AI.rubberRange) target *= AI.rubberAhead;
    else if (gap > AI.rubberRange) target *= AI.rubberBehind;
  }
  target = clamp(target, 150, CAR.topSpeed);

  let throttle = 0;
  let brake = false;
  if (car.speed < target) throttle = 1;
  else if (car.speed > target + 15) brake = true;
  return { throttle, steer, brake };
}

// The autopilot drives the player car through exactly the same
// pure-pursuit path as the AI, at skill 1.0, no rubber band, no
// lateral offset — a fair driver, not a cheat, so the staged shots
// show the real game being played by its own rules.
export function autopilotInput(car, track) {
  const savedSkill = car.skill;
  const savedLateral = car.lateral;
  const savedNoise = car.speedNoise;
  car.skill = 1.0;
  car.lateral = 0;
  car.speedNoise = 0;
  const input = aiInput(car, track, null);
  car.skill = savedSkill;
  car.lateral = savedLateral;
  car.speedNoise = savedNoise;
  return input;
}
