// ========================================
// routePets/petsType.ts
// Core route-level pet types
// ========================================

import type {
  SharedElementLine,
  WorldTimeState as SharedWorldTimeState,
} from "../../shared/pets/species/starter-species";

export type ElementalLine = SharedElementLine;

export type PetGender = "male" | "female" | "null_gender";

export type WorldTimeState = SharedWorldTimeState;

export const BASIC_EGG_HATCH_MINUTES = 2;
export const HATCH_ALLOCATION_POINTS = 7;

export type BaseStatsTemplate = {
  hp: number;
  atk: number;
  magi: number;
  def: number;
  spd: number;
  mana: number;
  base_total: number;
};
