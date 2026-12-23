export type PetStage =
  | "egg"
  | "pre_hatchling"
  | "hatchling"
  | "lowform"
  | "highform"
  | "legion"
  | "mythical_legendary";

export const PET_STAGES: PetStage[] = [
  "egg",
  "pre_hatchling",
  "hatchling",
  "lowform",
  "highform",
  "legion",
  "mythical_legendary",
];

export function preHatchlingName(line?: string | null): string {
  const element = line?.trim().toLowerCase();
  if (!element || element === "null_element") return "Pre-Hatchling";
  return element[0].toUpperCase() + element.slice(1) + " Pre-Hatchling";
}
