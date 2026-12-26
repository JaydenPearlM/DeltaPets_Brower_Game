// backend/server/src/routes/routePets/petsStats.ts

import { supabaseAdmin } from "../../lib/supabaseAdmin";
import type { BaseStatsTemplate } from "./petsType";
import { calculateKithStats, KITH_STATS } from "../../shared/pets/statCalculation";
import { isVoidborneLine } from "../../shared/pets/species/voidborne";

/** Shape of a row from the pet_stats table */
type PetStatsRow = {
  pet_id: string;
  base_hp: number;
  base_atk: number;
  base_magi: number;
  base_def: number;
  base_spd: number;
  base_mana: number;
  base_total: number;
  created_at?: string;
  updated_at?: string;
};

/** Shape of an allocation row */
type AllocRow = {
  hp: number;
  atk: number;
  magi: number;
  def: number;
  spd: number;
  mana: number;
};

/** MATCH YOUR DB columns */
export async function fetchBaseStatsMapped(petId: string) {
  const { data, error } = await supabaseAdmin
    .from("pet_stats")
    .select("pet_id, base_hp, base_atk, base_magi, base_def, base_spd, base_mana, base_total")
    .eq("pet_id", petId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return mapBase(data);
}

function mapBase(row: PetStatsRow) {

  return {
    pet_id: row.pet_id,
    hp: row.base_hp ?? 0,
    atk: row.base_atk ?? 0,
    magi: row.base_magi ?? 0,
    def: row.base_def ?? 0,
    spd: row.base_spd ?? 0,
    mana: row.base_mana ?? 0,
    base_total: row.base_total ?? 0, // should be 10 for eggs
  };
}

export async function insertBaseStats(petId: string, s: BaseStatsTemplate) {
  const payload: Omit<PetStatsRow, "created_at" | "updated_at"> = {
    pet_id: petId,
    base_hp: s.hp,
    base_atk: s.atk,
    base_magi: s.magi,
    base_def: s.def,
    base_spd: s.spd,
    base_mana: s.mana,
    base_total: s.base_total,
  };

  const { error } = await supabaseAdmin
    .from("pet_stats")
    .upsert(payload, { onConflict: "pet_id" });

  if (error) throw error;
}

/**
 * IMPORTANT:
 * Level 1 allocation = your IV roll (7 points).
 * So we MUST include level >= 1, not just > 1.
 */
export async function fetchAllocTotals(petId: string) {
  const { data, error } = await supabaseAdmin
    .from("pet_stat_allocations")
    .select("hp, atk, magi, def, spd, mana")
    .eq("pet_id", petId)
    .gte("level", 1);

  if (error) throw error;

  return sumAllocations(data ?? []);
}

function sumAllocations(rows: AllocRow[]) {
  const totals = rows.reduce(
    (acc, r) => {
      acc.hp += r.hp ?? 0;
      acc.atk += r.atk ?? 0;
      acc.magi += r.magi ?? 0;
      acc.def += r.def ?? 0;
      acc.spd += r.spd ?? 0;
      acc.mana += r.mana ?? 0;
      return acc;
    },
    { hp: 0, atk: 0, magi: 0, def: 0, spd: 0, mana: 0 },
  );

  return totals;
}

export async function fetchTotalPoints(petId: string) {
  const [base, alloc, petResult] = await Promise.all([
    fetchBaseStatsMapped(petId),
    fetchAllocTotals(petId),
    supabaseAdmin
      .from("pets")
      .select("passive_trait_id, passive_trait_key, growth_strong_stats, growth_weak_stat, line, stage")
      .eq("id", petId)
      .maybeSingle(),
  ]);

  if (!base) return null;
  if (petResult.error) throw petResult.error;

  const pet = petResult.data;
  const effects = await fetchPassiveEffects(pet?.passive_trait_id, pet?.passive_trait_key);
  return totalPoints(base, alloc, pet, effects);
}

type StatPet = {
  id: string;
  passive_trait_id?: string | null;
  passive_trait_key?: string | null;
  growth_strong_stats?: string[] | null;
  growth_weak_stat?: string | null;
  line: string;
  stage: string;
};

type Effects = Record<string, unknown>;

async function activeEffects(field: "id" | "key", values: string[]) {
  const result = new Map<string, Effects>();
  if (!values.length) return result;
  const { data, error } = await supabaseAdmin.from("passive_traits")
    .select("id,key,effects").eq("is_active", true).in(field, [...new Set(values)]);
  if (error) throw error;
  for (const row of data ?? []) {
    const value = row[field];
    if (result.has(value)) throw new Error("Duplicate active passive trait.");
    const effects = row.effects;
    result.set(value, effects && typeof effects === "object" && !Array.isArray(effects) ? effects : {});
  }
  return result;
}

export async function fetchPassiveEffects(id?: string | null, key?: string | null): Promise<Effects> {
  if (id) return (await activeEffects("id", [id])).get(id) ?? {};
  if (key) return (await activeEffects("key", [key])).get(key) ?? {};
  return {};
}

function totalPoints(base: ReturnType<typeof mapBase>, alloc: AllocRow,
  pet: Pick<StatPet, "growth_strong_stats" | "growth_weak_stat" | "stage" | "line"> | null,
  passiveEffects: Effects) {
  const calculated = calculateKithStats(base, alloc,
    pet?.growth_strong_stats ?? [], pet?.growth_weak_stat || null, passiveEffects,
    pet?.stage !== "egg" && !isVoidborneLine(pet?.line));
  const { total } = calculated;
  const total_points = Object.values(total).reduce((sum, value) => sum + value, 0);
  return { base, alloc, total, total_points, hp_display: calculated.hpMax, mpMax: calculated.mpMax };
}

// The caller supplies only team members from the owner-filtered pets query.
export async function fetchTeamPoints(
  pets: StatPet[],
  options: { requireHatchAllocation?: boolean } = {},
) {
  const points = new Map<string, ReturnType<typeof totalPoints>>();
  if (!pets.length) return points;
  const ids = pets.map(p => p.id);
  const [bases, allocations, byId, byKey] = await Promise.all([
    supabaseAdmin.from("pet_stats")
      .select("pet_id, base_hp, base_atk, base_magi, base_def, base_spd, base_mana, base_total")
      .in("pet_id", ids),
    supabaseAdmin.from("pet_stat_allocations")
      .select("pet_id, level, hp, atk, magi, def, spd, mana", { count: "exact" })
      .in("pet_id", ids).gte("level", 1),
    activeEffects("id", pets.flatMap(p => p.passive_trait_id ? [p.passive_trait_id] : [])),
    activeEffects("key", pets.flatMap(p => !p.passive_trait_id && p.passive_trait_key ? [p.passive_trait_key] : [])),
  ]);
  if (bases.error) throw bases.error;
  if (allocations.error) throw allocations.error;
  const rows = allocations.data ?? [];
  if (allocations.count != null && allocations.count !== rows.length)
    throw new Error("Incomplete team allocations.");
  for (const pet of pets) {
    const matches = (bases.data ?? []).filter(row => row.pet_id === pet.id);
    if (matches.length > 1) throw new Error("Duplicate team base stats.");
    if (!matches.length) continue;
    const petRows = rows.filter(row => row.pet_id === pet.id);
    if (options.requireHatchAllocation) {
      // Legacy PvE must not construct a unit from missing or partial components.
      if (petRows.filter(row => row.level === 1).length !== 1) continue;
      const base = matches[0];
      if (KITH_STATS.some(key => {
        const value = base[`base_${key}` as const];
        return !Number.isSafeInteger(value) || value < 0 ||
          petRows.some(row => !Number.isSafeInteger(row[key]) || row[key] < 0);
      })) continue;
    }
    const alloc = sumAllocations(petRows);
    const effects = pet.passive_trait_id ? byId.get(pet.passive_trait_id) : byKey.get(pet.passive_trait_key ?? "");
    points.set(pet.id, totalPoints(mapBase(matches[0]), alloc, pet, effects ?? {}));
  }
  return points;
}
