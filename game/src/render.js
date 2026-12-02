// All drawing: the world, the cars, the HUD, the minimap and the
// screens. Canvas 2D only, no images, no network. The camera follows
// the player north-up at zoom 1.0; the title screen pulls back to
// show the whole circuit. Every animation is driven by race.worldTime,
// never the wall clock, so a staged frame is reproducible.
import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, PALETTE, LAPS, WRONG_WAY_SECONDS } from './config.js';
import { hashNoise } from './random.js';
import { pointAt, minimapPath } from './track.js';

export function formatTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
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

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudBg;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
}

// Camera: centre on the player, clamped so the view never leaves the
// world. Returns the top-left world corner of the view.
function camera(race) {
  const p = race.player;
  const cx = Math.min(Math.max(p.x, VIEW_W / 2), WORLD_W - VIEW_W / 2);
  const cy = Math.min(Math.max(p.y, VIEW_H / 2), WORLD_H - VIEW_H / 2);
  return { x: cx - VIEW_W / 2, y: cy - VIEW_H / 2 };
}

function drawGround(ctx, cam) {
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Seeded speckles: darker grass dots pinned to world coordinates,
  // so they never shimmer between frames.
  const step = 90;
  const x0 = Math.max(0, Math.floor(cam.x / step) * step);
  const y0 = Math.max(0, Math.floor(cam.y / step) * step);
  for (let wx = x0; wx < cam.x + VIEW_W + step; wx += step) {
    for (let wy = y0; wy < cam.y + VIEW_H + step; wy += step) {
      const h = hashNoise(wx, wy, 7);
      if (h < 0.45) continue;
      ctx.fillStyle = h > 0.8 ? PALETTE.grassDark : PALETTE.speckle;
      ctx.beginPath();
      ctx.arc(wx - cam.x + (h * 37) % 60, wy - cam.y + (h * 53) % 60, 7 + h * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function traceCentreline(ctx, track, cam) {
  ctx.beginPath();
  const pts = track.samples;
  ctx.moveTo(pts[0].x - cam.x, pts[0].y - cam.y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x - cam.x, pts[i].y - cam.y);
  ctx.closePath();
}

function drawRoad(ctx, track, cam) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.shoulder;
  ctx.lineWidth = (track.roadHalf + 12) * 2;
  traceCentreline(ctx, track, cam);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.road;
  ctx.lineWidth = track.roadHalf * 2;
  traceCentreline(ctx, track, cam);
  ctx.stroke();
  // Centre dashes, skipped near the start line so the checkers read.
  ctx.strokeStyle = PALETTE.centreLine;
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  traceCentreline(ctx, track, cam);
  ctx.stroke();
  ctx.setLineDash([]);
  drawKerbs(ctx, track, cam);
  drawStartLine(ctx, track, cam);
}

// Red/white kerb blocks on the sharp bends, both edges, alternating
// every few samples so they read as kerbs even at a glance.
function drawKerbs(ctx, track, cam) {
  const pts = track.samples;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].kappa < 0.004) continue;
    const p = pts[i];
    const red = Math.floor(i / 4) % 2 === 0;
    ctx.strokeStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
    ctx.lineWidth = 9;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * side * (track.roadHalf + 4) - cam.x, p.y + p.ny * side * (track.roadHalf + 4) - cam.y);
      ctx.lineTo(p.x + p.nx * side * (track.roadHalf + 4) + p.tx * 8 - cam.x, p.y + p.ny * side * (track.roadHalf + 4) + p.ty * 8 - cam.y);
      ctx.stroke();
    }
  }
}

// The checkered start/finish band across the road at s = 0.
function drawStartLine(ctx, track, cam) {
  const at = pointAt(track, 0);
  const cols = 8;
  const rows = 2;
  const cellW = (track.roadHalf * 2) / cols;
  const cellH = 12;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const across = -track.roadHalf + c * cellW;
      const along = r * cellH - cellH;
      const cx = at.x + at.nx * (across + cellW / 2) + at.tx * (along + cellH / 2) - cam.x;
      const cy = at.y + at.ny * (across + cellW / 2) + at.ty * (along + cellH / 2) - cam.y;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(at.ty, at.tx));
      ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.startWhite : PALETTE.startBlack;
      ctx.fillRect(-cellH / 2, -cellW / 2, cellH, cellW);
      ctx.restore();
    }
  }
}

// One car: shadow, body with a nose, windshield, number. The player
// gets a white ring so the eye finds them instantly in a pack.
function drawCar(ctx, car, cam) {
  const sx = car.x - cam.x;
  const sy = car.y - cam.y;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 20, 13, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  ctx.fillStyle = car.dark;
  roundRect(ctx, -19, -11, 38, 22, 6);
  ctx.fill();
  ctx.fillStyle = car.color;
  roundRect(ctx, -17, -10, 34, 20, 5);
  ctx.fill();
  ctx.fillStyle = '#1c2733';
  ctx.fillRect(-2, -8, 10, 16);
  ctx.fillStyle = car.color;
  ctx.fillRect(13, -8, 4, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -9, 0);
  ctx.restore();
  if (car.isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 25, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawParticles(ctx, race, cam) {
  for (const p of race.particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = a * 0.8;
    ctx.beginPath();
    ctx.arc(p.x - cam.x, p.y - cam.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHud(ctx, race) {
  const player = race.player;
  ctx.textBaseline = 'alphabetic';
  // Top-left: lap and position, big.
  panel(ctx, 12, 10, 190, 66);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 24, 38);
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText(`POS ${player.pos}/4`, 24, 66);
  // Top-centre: race time, best and last lap.
  panel(ctx, VIEW_W / 2 - 150, 10, 300, 66);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatTime(race.raceTime), VIEW_W / 2, 38);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`BEST ${formatTime(player.bestLap)}   LAST ${formatTime(player.lastLap)}`, VIEW_W / 2, 62);
  // Top-right: speed, huge, with a bar.
  panel(ctx, VIEW_W - 202, 10, 190, 66);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.round(Math.abs(player.speed) * 0.36)), VIEW_W - 62, 48);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('km/h', VIEW_W - 56, 48);
  const ratio = Math.min(1, Math.abs(player.speed) / 660);
  ctx.fillStyle = '#3a3f35';
  ctx.fillRect(VIEW_W - 190, 58, 166, 8);
  ctx.fillStyle = ratio > 0.85 ? PALETTE.danger : PALETTE.accent;
  ctx.fillRect(VIEW_W - 190, 58, 166 * ratio, 8);
  // Bottom-left: lap times, kept inside the frame.
  if (player.lapTimes.length > 0) {
    const rows = player.lapTimes.length + 1;
    panel(ctx, 12, VIEW_H - 12 - rows * 22 - 8, 190, rows * 22 + 8);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP TIMES', 24, VIEW_H - 12 - (rows - 1) * 22);
    ctx.fillStyle = PALETTE.hudText;
    player.lapTimes.forEach((t, i) => {
      ctx.fillText(`LAP ${i + 1}  ${formatTime(t)}`, 24, VIEW_H - 12 - (rows - 2 - i) * 22);
    });
  }
  // Position-change toasts under the lap panel.
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'left';
  race.toasts.forEach((toast, i) => {
    ctx.fillText(toast.text, 24, 100 + i * 26);
  });
  // Centre banners: wrong way flashes, off-track warns, final lap
  // gets a solid pill so it reads at a glance.
  if (race.phase === 'racing') {
    if (player.wrongWay > WRONG_WAY_SECONDS) {
      const flash = Math.floor(race.worldTime * 4) % 2 === 0;
      ctx.fillStyle = flash ? PALETTE.danger : '#7a130d';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WRONG WAY', VIEW_W / 2, 130);
    } else if (player.offTrack) {
      ctx.fillStyle = '#ffb020';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK', VIEW_W / 2, 120);
    }
    if (player.lap === LAPS && !player.finished) {
      panel(ctx, VIEW_W / 2 - 90, 100, 180, 40);
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FINAL LAP', VIEW_W / 2, 128);
    }
  }
  drawMinimap(ctx, race);
}

// Bottom-right minimap: the whole circuit, the finish tick, four dots,
// the player ringed in yellow.
function drawMinimap(ctx, race) {
  const mw = 220;
  const mh = 130;
  const mx = VIEW_W - mw - 12;
  const my = VIEW_H - mh - 12;
  panel(ctx, mx, my, mw, mh);
  const scale = Math.min((mw - 24) / WORLD_W, (mh - 30) / WORLD_H);
  const ox = mx + 12 + ((mw - 24) - WORLD_W * scale) / 2;
  const oy = my + 20 + ((mh - 30) - WORLD_H * scale) / 2;
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Velocity Ridge Circuit', mx + 10, my + 14);
  const path = minimapPath(race.track);
  ctx.strokeStyle = PALETTE.minimapRoad;
  ctx.lineWidth = 2;
  ctx.beginPath();
  path.forEach(([x, y], i) => {
    const px = ox + x * scale;
    const py = oy + y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  const start = pointAt(race.track, 0);
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox + start.x * scale - 5, oy + start.y * scale);
  ctx.lineTo(ox + start.x * scale + 5, oy + start.y * scale);
  ctx.stroke();
  for (const car of race.cars) {
    const px = ox + car.x * scale;
    const py = oy + car.y * scale;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(px, py, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// Countdown lights: three circles, red as they light, then a green GO.
function drawCountdown(ctx, race) {
  const cx = VIEW_W / 2;
  const cy = 190;
  if (race.phase === 'countdown') {
    // A dark pill behind the text so the road's centre dashes never
    // strike through the words.
    panel(ctx, cx - 115, cy - 60 - 30, 230, 42);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GET READY', cx, cy - 60);
    for (let i = 0; i < 3; i++) {
      const lit = i < race.lights;
      ctx.fillStyle = lit ? '#e5484d' : '#4a4a44';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx - 70 + i * 70, cy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (race.phase === 'racing' && race.raceTime < 0.8) {
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', cx, cy + 20);
  }
}

function drawTitle(ctx, race) {
  ctx.fillStyle = 'rgba(8, 12, 8, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // The whole circuit, scaled to fit, with the cars on the grid.
  const scale = Math.min((VIEW_W - 120) / WORLD_W, 300 / WORLD_H);
  const ox = (VIEW_W - WORLD_W * scale) / 2;
  const oy = 130 + (300 - WORLD_H * scale) / 2;
  const path = minimapPath(race.track, 3);
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  path.forEach(([x, y], i) => {
    const px = ox + x * scale;
    const py = oy + y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = 3;
  const start = pointAt(race.track, 0);
  ctx.beginPath();
  ctx.moveTo(ox + start.x * scale - 8, oy + start.y * scale);
  ctx.lineTo(ox + start.x * scale + 8, oy + start.y * scale);
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.title;
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('VELOCITY RIDGE', VIEW_W / 2, 82);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('3 laps. 4 cars. One ridge. Beat VOLT, AZURE and JADE to the line.', VIEW_W / 2, 116);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '19px sans-serif';
  ctx.fillText('Arrows / WASD — drive      Space — brake      P — pause      R — restart      M — mute', VIEW_W / 2, 440);
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Press ENTER or click to race', VIEW_W / 2, 472);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8, 12, 8, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 56px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW_W / 2, 220);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '20px sans-serif';
  ctx.fillText('Press P or Esc to resume — R to restart', VIEW_W / 2, 260);
}

function drawResults(ctx, race) {
  const r = race.results;
  ctx.fillStyle = 'rgba(8, 12, 8, 0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.title;
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('RACE COMPLETE', VIEW_W / 2, 78);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`You finished P${r.position} of 4 — ${formatTime(r.totalTime)}`, VIEW_W / 2, 118);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '20px sans-serif';
  ctx.fillText(`Best lap ${formatTime(r.bestLap)}`, VIEW_W / 2, 148);
  const rows = [...race.cars].sort((a, b) => a.pos - b.pos);
  const x0 = VIEW_W / 2 - 280;
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('POS', x0, 196);
  ctx.fillText('DRIVER', x0 + 70, 196);
  ctx.fillText('GAP', x0 + 260, 196);
  ctx.fillText('BEST', x0 + 380, 196);
  rows.forEach((car, i) => {
    const y = 226 + i * 30;
    const me = car.isPlayer;
    ctx.fillStyle = me ? PALETTE.accent : PALETTE.hudText;
    ctx.fillText(String(car.pos), x0, y);
    ctx.fillText(car.name, x0 + 70, y);
    const gap = car.gap === 0 ? '—' : `${car.gap > 0 ? '+' : ''}${car.gap.toFixed(3)}s`;
    ctx.fillText(gap, x0 + 260, y);
    ctx.fillText(formatTime(car.bestLap), x0 + 380, y);
  });
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '19px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Lap times: ${r.lapTimes.map(formatTime).join('  ·  ')}`, VIEW_W / 2, 372);
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Press R to race again', VIEW_W / 2, 408);
}

// Paint one frame. The title and results screens draw over the world
// so the circuit is always behind the words.
export function render(ctx, race) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (race.phase === 'title') {
    const cam = { x: 0, y: 0 };
    drawGround(ctx, cam);
    drawTitle(ctx, race);
    return;
  }
  const cam = camera(race);
  drawGround(ctx, cam);
  drawRoad(ctx, race.track, cam);
  drawParticles(ctx, race, cam);
  for (const car of race.cars) drawCar(ctx, car, cam);
  drawHud(ctx, race);
  drawCountdown(ctx, race);
  if (race.phase === 'paused') drawPaused(ctx);
  if (race.phase === 'results' && race.results) drawResults(ctx, race);
}
