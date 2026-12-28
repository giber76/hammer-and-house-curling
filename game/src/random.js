// Small seeded PRNG so ice pebble, particles and AI error are
// reproducible from ?seed= and screenshots stage identically every time.

export function makeRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

export function gaussian(random) {
  // Box–Muller, clamped so one wild AI stone never ruins an end.
  const u = Math.max(1e-9, random());
  const v = random();
  const value = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(-2.4, Math.min(2.4, value));
}

export function hashNoise(x, y) {
  // Deterministic 0..1 from integer lattice points: pebble texture that
  // does not shimmer when the camera moves.
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
