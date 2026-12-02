// Seeded randomness. The whole game runs on this and nothing else: no
// Math.random, no Date.now anywhere in the simulation, so the same seed
// always deals the same race. mulberry32 is small, fast and good enough
// for offsets, noise and speckles.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A deterministic 2D hash in [0, 1): stable speckles and bumps for any
// world coordinate, independent of draw order or frame.
export function hashNoise(x, y, seed) {
  let h = (Math.floor(x) * 374761393 + Math.floor(y) * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// A value in [min, max) from a seeded stream, and a stable pick from an
// array — the two shapes the race setup actually needs.
export function range(rand, min, max) {
  return min + rand() * (max - min);
}

export function pick(rand, items) {
  return items[Math.floor(rand() * items.length) % items.length];
}

// Short hex fingerprint of a state object, for the determinism check:
// stringify the numbers that matter, fold them through a tiny FNV hash.
export function stateHash(state) {
  const text = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
