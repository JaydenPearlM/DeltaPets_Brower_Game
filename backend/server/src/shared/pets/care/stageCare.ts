import { CARE_DECAY_STEP_MINUTES } from "../../constants";

const earlyMeters = ["rest", "hunger", "clean", "comfort"] as const;
const fullMeters = ["hunger", "clean", "happy", "rest", "comfort", "energy"] as const;

export const HATCHLING_BOND = 10;
const earlyOverrides: Record<(typeof earlyMeters)[number], number> = {
  rest: 450, hunger: 180, clean: 270, comfort: 360,
};
const earlyCare = {
  meters: earlyMeters,
  minutes: { ...CARE_DECAY_STEP_MINUTES, ...earlyOverrides },
};
const fullCare = { meters: fullMeters, minutes: CARE_DECAY_STEP_MINUTES };

export function careForStage(stage?: string | null) {
  return stage === "pre_hatchling" ? earlyCare : fullCare;
}

export function isNeglected(stage: string | null | undefined, hunger: number, clean: number, happy: number) {
  return hunger <= 0 || clean <= 0 || (stage !== "pre_hatchling" && happy <= 0);
}
