// Synthesised sound: no audio files, just oscillators and filtered
// noise through one master gain. Everything is lazy and guarded, so
// a headless browser or a muted page simply stays silent instead of
// throwing. Engine pitch follows speed; the rest are one-shot cues.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engine = null;
  let engineGain = null;
  let noiseBuf = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.3;
      master.connect(ctx.destination);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      return false;
    }
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, when = 0) {
    if (!ensure()) return;
    resume();
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, freq) {
    if (!ensure()) return;
    resume();
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  return {
    // Call on the first user gesture; also safe to call any time.
    unlock() {
      if (ensure()) resume();
    },
    // The engine hum: a sawtooth whose pitch climbs with speed, plus
    // a low sine underneath. Called every frame while racing.
    engine(speed, top) {
      if (window.__ridgeMute) {
        if (engine) engineGain.gain.value = 0;
        return;
      }
      if (!ensure()) return;
      resume();
      if (!engine) {
        engine = ctx.createOscillator();
        engine.type = 'sawtooth';
        engineGain = ctx.createGain();
        engineGain.gain.value = 0.05;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        engine.connect(filter);
        filter.connect(engineGain);
        engineGain.connect(master);
        engine.start();
      }
      const ratio = Math.min(1, Math.max(0, Math.abs(speed) / top));
      engine.frequency.setValueAtTime(55 + ratio * 165, ctx.currentTime);
      engineGain.gain.setValueAtTime(0.03 + ratio * 0.05, ctx.currentTime);
    },
    beep() {
      if (!window.__ridgeMute) tone(880, 0.12, 'square', 0.25);
    },
    go() {
      if (!window.__ridgeMute) tone(1320, 0.3, 'square', 0.3);
    },
    lap() {
      if (window.__ridgeMute) return;
      tone(660, 0.12, 'sine', 0.3);
      tone(990, 0.2, 'sine', 0.3, 0.12);
    },
    fanfare() {
      if (window.__ridgeMute) return;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.3, i * 0.13));
    },
    click() {
      if (!window.__ridgeMute) tone(1200, 0.05, 'square', 0.15);
    },
    skid() {
      if (!window.__ridgeMute) noise(0.25, 0.12, 1400);
    },
  };
}

// Mute state lives on window.__ridgeMute (see input.js); this helper
// lets the render loop and the tests ask one question instead of two.
export function isMuted() {
  return typeof window !== 'undefined' && !!window.__ridgeMute;
}

export function setMuted(muted) {
  if (typeof window !== 'undefined') window.__ridgeMute = !!muted;
}
