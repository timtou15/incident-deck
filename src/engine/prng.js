/**
 * Seeded pseudo-random generator (mulberry32) plus small sampling helpers.
 * The same seed always produces the same synthetic dataset, which keeps the
 * demo, the screenshots and the tests reproducible.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRandom(seed = 1) {
  const next = mulberry32(seed);
  const api = {
    next,
    /** Float in [min, max). */
    float: (min = 0, max = 1) => min + next() * (max - min),
    /** Integer in [min, max] (inclusive). */
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    /** true with probability p. */
    chance: (p) => next() < p,
    pick: (items) => items[Math.floor(next() * items.length)],
    /** Weighted pick: entries are [value, weight]. */
    weighted(entries) {
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let roll = next() * total;
      for (const [value, weight] of entries) {
        roll -= weight;
        if (roll < 0) return value;
      }
      return entries[entries.length - 1][0];
    },
    /** Approximately normal (Irwin–Hall with 6 samples), clamped to [min, max]. */
    normal(mean, sd, min = -Infinity, max = Infinity) {
      let sum = 0;
      for (let i = 0; i < 6; i++) sum += next();
      const value = mean + (sum - 3) * sd * Math.SQRT2;
      return Math.min(max, Math.max(min, value));
    },
  };
  return api;
}
