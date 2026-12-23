import { randomInt as cryptoRandomInt } from "crypto";

export type MainStats = {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  magi: number;
  mana: number;
};

export function sumStats(s: MainStats) {
  return s.hp + s.atk + s.def + s.spd + s.magi + s.mana;
}

const STAT_KEYS: readonly (keyof MainStats)[] = [
  "hp", "atk", "def", "spd", "magi", "mana",
];

/**
 * Rolls "IV" allocation points (default 7).
 * These are NOT base stats. These are added at level 1 via pet_stat_allocations.
 */
export function rollIV(points = 7): MainStats {
  const iv: MainStats = { hp: 0, atk: 0, def: 0, spd: 0, magi: 0, mana: 0 };

  for (let i = 0; i < points; i++) {
    const k = STAT_KEYS[cryptoRandomInt(STAT_KEYS.length)];
    iv[k] += 1;
  }

  return iv;
}
