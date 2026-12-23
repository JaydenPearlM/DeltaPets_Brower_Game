import { DELTA_CYCLE_MS, getDeltaDay } from "./deltaTime";

// The Aliune clock starts at 05:00, five game hours after midnight.
const KENNITH_OFFSET_MS = (DELTA_CYCLE_MS * 5) / 24;

export function getKennithDay(now = Date.now()) {
  const deltaDay = getDeltaDay(now + KENNITH_OFFSET_MS);

  return {
    deltaDay,
    serverNow: now,
    nextRotationAt: new Date(
      (deltaDay + 1) * DELTA_CYCLE_MS - KENNITH_OFFSET_MS,
    ).toISOString(),
  };
}
