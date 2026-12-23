export type AliuneHatchSignal = {
  condition: string | null;
  corruption: string | null;
};

export const HATCH_CORRUPTION_ROLL_MAX = 1000;
const LOW_CORRUPTION_EGG_LOSS_CHANCE = 20; // 2%
const RISING_CORRUPTION_EGG_LOSS_CHANCE = 50; // 5%
const HIGH_CORRUPTION_EGG_LOSS_CHANCE = 120; // 12%
const TOO_HIGH_CORRUPTION_EGG_LOSS_CHANCE = 250; // 25%

export function getEggLossChancePermille(signal: AliuneHatchSignal): number {
  const condition = String(signal.condition ?? "stable").toLowerCase();
  const corruption = String(signal.corruption ?? "none").toLowerCase();

  const riskyCondition = condition === "unstable" || condition === "unbalanced";

  if (!riskyCondition) return 0;

  if (corruption === "low") {
    return LOW_CORRUPTION_EGG_LOSS_CHANCE;
  }

  if (corruption === "rising") {
    return RISING_CORRUPTION_EGG_LOSS_CHANCE;
  }

  if (corruption === "high") {
    return HIGH_CORRUPTION_EGG_LOSS_CHANCE;
  }

  if (corruption === "too high" || corruption === "too_high") {
    return TOO_HIGH_CORRUPTION_EGG_LOSS_CHANCE;
  }

  return 0;
}
