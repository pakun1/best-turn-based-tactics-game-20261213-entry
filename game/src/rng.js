// rng.js — a tiny seeded random number generator (mulberry32).
// Every hit roll and crit roll in a stage comes from one of these, reseeded
// per stage, so a battle always plays out the same way from the same moves.

"use strict";

function createSeededRng(seed) {
  let state = seed >>> 0;
  return {
    // Next float in [0, 1).
    nextFloat() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    // True with the given percentage chance (0-100).
    rollPercent(chance) {
      return this.nextFloat() * 100 < chance;
    },
    // Integer in [low, high], both ends included.
    nextInt(low, high) {
      return low + Math.floor(this.nextFloat() * (high - low + 1));
    },
  };
}
