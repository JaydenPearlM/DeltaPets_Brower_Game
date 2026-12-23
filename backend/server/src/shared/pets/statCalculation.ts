import { maximumMp } from "../battle/mana";

export const KITH_STATS = ["hp", "atk", "def", "spd", "magi", "mana"] as const;
export type KithStat = typeof KITH_STATS[number];
export type KithStats = Record<KithStat, number>;

/** Always derive from stored components, never from an already-derived pet cache. */
export function calculateKithStats(base: KithStats, allocations: KithStats,
  strong: readonly string[] = [], weak: string | null = null,
  passive: Record<string, unknown> = {}, applyGrowth = true) {
  if (applyGrowth && (strong.length > 2 || new Set(strong).size !== strong.length
    || strong.some(key => !KITH_STATS.includes(key as KithStat))
    || weak !== null && (!KITH_STATS.includes(weak as KithStat) || strong.includes(weak))))
    throw new Error("This Kith's growth traits need review.");
  const total = {} as KithStats;
  for (const key of KITH_STATS) {
    const modifier = applyGrowth ? (strong.includes(key) ? 2 : weak === key ? -2 : 0) : 0;
    const bonus = applyGrowth ? passive[key] ?? 0 : key === "mana" ? passive[key] ?? 0 : 0;
    if (![base[key], allocations[key], bonus].every(value => typeof value === "number" && Number.isSafeInteger(value)))
      throw new Error("This Kith's stat components need review.");
    total[key] = Math.max(key === "spd" ? 1 : 0, base[key] + allocations[key] + modifier + Number(bonus));
  }
  const mpMax = maximumMp(total.mana);

  if (mpMax === null) {
    throw new Error("This Kith's Mana needs review.");
  }

  return {
    total,
    hpMax: Math.max(1, total.hp * 2),
    mpMax,
  };
}

export function lowformBaseStats(hatchling: KithStats): KithStats {
  return Object.fromEntries(KITH_STATS.map(key => [key, Math.ceil(hatchling[key] * 1.5)])) as KithStats;
}
