// backend/server/src/routes/routePets/petsUtils.ts

import { randomInt } from "crypto";
import { safeNum } from "../../lib/utils";
import type { ElementalLine, PetGender } from "./petsType";

export { safeNum };

export function msUntil(value: string | null | undefined, nowMs = Date.now()) {
  if (!value) return 0;

  const endMs = new Date(value).getTime();

  if (!Number.isFinite(endMs)) return 0;

  return Math.max(0, endMs - nowMs);
}

export function hatchPayload(
  pet: { hatch_ends_at?: string | null },
  nowMs = Date.now(),
) {
  const hatchEndsAt = pet.hatch_ends_at ?? null;
  const hatchRemainingMs = msUntil(hatchEndsAt, nowMs);

  return {
    ready:
      !!hatchEndsAt &&
      Number.isFinite(Date.parse(hatchEndsAt)) &&
      hatchRemainingMs <= 0,
    hatch_ends_at: hatchEndsAt,
    hatch_remaining_ms: hatchRemainingMs,
  };
}

export function elementMapForLine(line: ElementalLine | string | null) {
  const normalized = String(line ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  return {
    null_element:
      normalized === "null_element" || normalized === "null" ? 10 : 0,
    water: normalized === "water" ? 10 : 0,
    fire: normalized === "fire" ? 10 : 0,
    earth: normalized === "earth" ? 10 : 0,
    air: normalized === "air" ? 10 : 0,
    ice: normalized === "ice" ? 10 : 0,
    storm: normalized === "storm" ? 10 : 0,
    light: normalized === "light" ? 10 : 0,
    shadow: normalized === "shadow" ? 10 : 0,
  };
}

export function rollGender(): PetGender {
  const roll = randomInt(100_000);

  if (roll === 0) return "null_gender";
  if (roll < 50_000) return "male";

  return "female";
}
