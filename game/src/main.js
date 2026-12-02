// Velocity Ridge — the entry point. A fixed 1/60 s loop, five
// screens (title, countdown, racing, paused, results), keyboard and
// mouse input, synthesised audio, and ?shot= staging that paints a
// frozen frame twice and raises window.__shotReady for the harness.
// ?seed= picks the race seed; without it the seed comes from the
// browser's randomness, which only affects a casual play session.
import { STEP, VIEW_W, VIEW_H } from './config.js';
import { createRace, stepRace, resetRace } from './race.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) ? Math.floor(seedParam) : Math.floor(Math.random() * 1e9);
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const audio = createAudio();
const race = createRace(seed);
race.phase = 'title';

// Test hook for the playtest: the live race, readable from the console.
window.__ridgeRace = race;

const input = createInput((action) => {
  audio.unlock();
  if (action === 'confirm') {
    if (race.phase === 'title') {
      audio.click();
      race.phase = 'countdown';
    }
  } else if (action === 'pause') {
    if (race.phase === 'racing') {
      race.phase = 'paused';
      audio.click();
    } else if (race.phase === 'paused') {
      race.phase = 'racing';
      audio.click();
    }
  } else if (action === 'restart') {
    if (race.phase === 'results' || race.phase === 'paused' || race.phase === 'racing') {
      resetRace(race);
      race.phase = 'countdown';
      audio.click();
    }
  } else if (action === 'mute') {
    audio.click();
  }
});
input.attach();

let lastLapAnnounced = 0;
let lastLight = 0;
let lastTimeText = '';
let accumulator = 0;
let lastNow = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (!lastNow) lastNow = now;
  let dt = (now - lastNow) / 1000;
  lastNow = now;
  if (dt > 0.25) dt = 0.25;
  accumulator += dt;
  while (accumulator >= STEP) {
    accumulator -= STEP;
    tick();
  }
  render(ctx, race);
  updateStatus();
}

function tick() {
  input.takeActions();
  if (race.phase === 'countdown') {
    const lights = race.lights;
    stepRace(race, null);
    if (race.lights > lastLight) {
      lastLight = race.lights;
      if (race.lights < 3) audio.beep();
    }
    if (race.phase === 'racing') audio.go();
    return;
  }
  if (race.phase === 'racing') {
    const drive = input.drive();
    const prevLap = race.player.lap;
    stepRace(race, drive);
    if (race.player.lap > prevLap && race.player.lap <= 3) {
      lastLapAnnounced = race.player.lap;
      audio.lap();
    }
    if (race.player.offTrack && Math.abs(race.player.speed) > 300) audio.skid();
    audio.engine(race.player.speed, 660);
    if (race.phase === 'results') audio.fanfare();
  }
}

function updateStatus() {
  const p = race.player;
  const text =
    race.phase === 'results'
      ? `Race complete. You finished position ${p.pos} of 4.`
      : race.phase === 'racing'
        ? `Lap ${Math.min(p.lap, 3)} of 3, position ${p.pos} of 4.`
        : race.phase === 'title'
          ? 'Velocity Ridge. Press Enter to race.'
          : '';
  if (text !== lastTimeText) {
    lastTimeText = text;
    statusEl.textContent = text;
  }
}

// Staged shots paint the frozen frame twice (so fonts and layout
// settle) and then raise the flag the harness waits on.
function stageAndPaint(name) {
  const { race: staged } = stageShot(name, seed);
  for (const key of Object.keys(staged)) race[key] = staged[key];
  race.player = race.cars[3];
  render(ctx, race);
  render(ctx, race);
  window.__shotReady = true;
}

if (shotName) {
  race.phase = 'title';
  stageAndPaint(shotName);
} else {
  requestAnimationFrame(frame);
}
