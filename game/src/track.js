// The circuit: a closed Catmull-Rom spline through the control points,
// sampled densely so the cars, the AI and the renderer all share one
// source of truth — position, tangent, curvature and arc length at any
// point on the road. DOM-free, no wall clock, no unseeded randomness.
import { CONTROL_POINTS, SAMPLES, GATES, ROAD_HALF } from './config.js';

// One Catmull-Rom point on the segment p1 -> p2, with p0 and p3 as the
// neighbours that bend it. Uniform form, t in [0, 1).
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// Build the track once. Returns the dense samples (x, y, tangent,
// normal, arc position, curvature), the total lap length, the eight
// lap gates and the two landmark windows the screenshots stage on.
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const per = Math.max(1, Math.round(SAMPLES / n));
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) raw.push(catmullRom(p0, p1, p2, p3, k / per));
  }
  const count = raw.length;

  // Tangents from neighbours, normals to the left of travel.
  const samples = raw.map((p, i) => {
    const a = raw[(i - 1 + count) % count];
    const b = raw[(i + 1) % count];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    return { x: p[0], y: p[1], tx, ty, nx: -ty, ny: tx, s: 0, kappa: 0 };
  });

  // Arc length by chord, then curvature from how fast the tangent turns
  // across one sample either side — a tight window, so the sharpest
  // bend reads at its true curvature instead of an average of it.
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const ds = Math.hypot(b.x - a.x, b.y - a.y);
    a.s = length;
    length += ds;
  }
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    const a0 = Math.atan2(prev.ty, prev.tx);
    const a1 = Math.atan2(next.ty, next.tx);
    const ds = Math.max(1, 2 * (length / count));
    samples[i].kappa = Math.abs(wrapAngle(a1 - a0)) / ds;
  }

  const gates = [];
  for (let i = 0; i < GATES; i++) gates.push((i * length) / GATES);

  // The hairpin is the sharpest bend on the circuit; the main straight
  // is the long top straight after the start line, where the cars
  // reach top speed. The straight shot stages there: the approach to
  // the line cannot reach 560 px/s under this tuning (a sweep of the
  // full race peaks at 552 clean, 555 with grass clips — the hairpin
  // exit plus 500 px of run-up is not enough), so the shot takes the
  // top straight, where the car runs 600+, as the prototype did.
  let hairpin = 0;
  let maxKappa = -1;
  for (const smp of samples) {
    if (smp.kappa > maxKappa) {
      maxKappa = smp.kappa;
      hairpin = smp.s;
    }
  }
  return {
    samples,
    count,
    length,
    gates,
    roadHalf: ROAD_HALF,
    hairpinS: hairpin,
    maxKappa,
    straightStart: 300,
    straightEnd: 1400,
  };
}

// Wrap an arc position into [0, length) and return the interpolated
// sample there: position, tangent, normal and curvature.
export function pointAt(track, s) {
  const { samples, count, length } = track;
  let wrapped = s % length;
  if (wrapped < 0) wrapped += length;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % count];
  const span = (b.s - a.s + length) % length || length / count;
  const f = Math.min(1, Math.max(0, (wrapped - a.s) / span));
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: a.tx + (b.tx - a.tx) * f,
    ty: a.ty + (b.ty - a.ty) * f,
    nx: a.nx + (b.nx - a.nx) * f,
    ny: a.ny + (b.ny - a.ny) * f,
    kappa: a.kappa + (b.kappa - a.kappa) * f,
    s: wrapped,
    index: lo,
  };
}

// The closest sample to a world point. Brute force over the 720 samples
// is cheap (four cars, sixty steps a second) and exact, which matters
// more than clever here: lap counting trusts this answer.
export function nearestSample(track, x, y) {
  const { samples, count } = track;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < count; i++) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const smp = samples[best];
  return { index: best, s: smp.s, dist: Math.sqrt(bestD), x: smp.x, y: smp.y };
}

// The worst curvature in the arc window ahead of s — what the AI brakes
// for. A hairpin 300 px ahead slows the car now, not at the corner.
export function maxCurvatureAhead(track, s, ahead) {
  const { samples, count, length } = track;
  const start = pointAt(track, s).index;
  const steps = Math.max(1, Math.ceil((ahead / length) * count));
  let worst = 0;
  for (let k = 0; k <= steps; k++) {
    const kappa = samples[(start + k) % count].kappa;
    if (kappa > worst) worst = kappa;
  }
  return worst;
}

// A downsampled polyline of the centreline for the minimap: one point
// every few samples is plenty at 220 px wide.
export function minimapPath(track, every = 6) {
  const path = [];
  for (let i = 0; i < track.count; i += every) {
    path.push([track.samples[i].x, track.samples[i].y]);
  }
  return path;
}
