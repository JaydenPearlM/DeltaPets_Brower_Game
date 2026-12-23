// backend/server/src/pets/cooldowns.ts
// Single source of truth for cooldowns.
// Safe parsing, server-computed remaining_ms, easy to consume.

export type CooldownKey = "feed" | "clean" | "play" | "bond";

export type CooldownState = {
  ends_at: string | null; // ISO
  remaining_ms: number; // server computed
  ready: boolean;
};

export type CooldownsPayload = Record<CooldownKey, CooldownState>;

const COL_BY_KEY = {
  feed: "cd_feed_ends_at",
  clean: "cd_clean_ends_at",
  play: "cd_play_ends_at",
  bond: "cd_bond_ends_at",
} as const satisfies Record<CooldownKey, string>;

type CooldownColumn = (typeof COL_BY_KEY)[CooldownKey];

type CooldownPetRow = Record<string, unknown> &
  Partial<Record<CooldownColumn, string | number | Date | null>>;

export const DEFAULT_COOLDOWN_MS: Record<CooldownKey, number> = {
  feed: 0,
  clean: 90_000,
  play: 120_000,
  bond: 75_000,
};

function getCooldownState(
  pet: CooldownPetRow,
  key: CooldownKey,
  nowMs: number,
): CooldownState {
  const value = pet?.[COL_BY_KEY[key]];
  const date = value ? new Date(value) : null;
  const endsMs = date?.getTime() ?? NaN;

  if (!date || !Number.isFinite(endsMs)) {
    return { ends_at: null, remaining_ms: 0, ready: true };
  }

  const remaining = Math.max(0, endsMs - nowMs);

  return {
    ends_at: date.toISOString(),
    remaining_ms: remaining,
    ready: remaining <= 0,
  };
}

export function cooldownsFromPetRow(
  pet: CooldownPetRow,
  nowMs: number,
): CooldownsPayload {
  const mk = (key: CooldownKey): CooldownState =>
    getCooldownState(pet, key, nowMs);

  return {
    feed: mk("feed"),
    clean: mk("clean"),
    play: mk("play"),
    bond: mk("bond"),
  };
}


export function calcNewCooldownEndsAtIso(
  nowMs: number,
  key: CooldownKey,
  durationMs: number = DEFAULT_COOLDOWN_MS[key],
) {
  return new Date(nowMs + durationMs).toISOString();
}

export function colNameForKey(key: CooldownKey) {
  return COL_BY_KEY[key];
}
