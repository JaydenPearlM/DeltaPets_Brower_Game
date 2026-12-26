import air from "@/kith/assets/pre_hatchling/air.png";
import earth from "@/kith/assets/pre_hatchling/earth.png";
import fire from "@/kith/assets/pre_hatchling/fire.png";
import ice from "@/kith/assets/pre_hatchling/ice.png";
import light from "@/kith/assets/pre_hatchling/light.png";
import shadow from "@/kith/assets/pre_hatchling/shadow.png";
import storm from "@/kith/assets/pre_hatchling/storm.png";
import water from "@/kith/assets/pre_hatchling/water.png";
import type { ElementLine } from "./creationTypes";
import { preHatchlingName } from "@shared/types/petStages";

const PRE_HATCHLING_PORTRAITS = {
  air, earth, fire, ice, light, shadow, storm, water,
} satisfies Record<Exclude<ElementLine, "null_element">, string>;

export function getPreHatchlingPortrait(line: ElementLine): string | null {
  return line === "null_element" ? null : PRE_HATCHLING_PORTRAITS[line];
}

// A missing element must never fall through to the unrevealed species portrait.
export function preHatchlingDisplay(stage?: string | null, line?: string | null) {
  if (stage !== "pre_hatchling") return null;
  const key = line?.trim().toLowerCase();
  if (!key || !Object.prototype.hasOwnProperty.call(PRE_HATCHLING_PORTRAITS, key)) {
    return { name: "Pre-Hatchling", portrait: null };
  }
  return { name: preHatchlingName(key), portrait: getPreHatchlingPortrait(key as ElementLine) };
}
