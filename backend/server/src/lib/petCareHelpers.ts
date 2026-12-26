import { supabaseAdmin } from "./supabaseAdmin";

export type PetCareStatsUpdate = {
  hunger: number;
  clean: number;
  happy: number;
  comfort: number;
  rest: number;
  energy: number;
  neglect_hours: number;
  ran_away: boolean;
  runaway_at: string | null;
  last_care_decay_at: string;
};

const CARE_DEFAULT = 50;
const ENERGY_DEFAULT = 100;

// Raw database values, not normalized display values, form the concurrency check.
export function careSnapshot(pet: Record<string, unknown>) {
  return Object.fromEntries([
    "hunger", "clean", "happy", "comfort", "rest", "energy", "bond",
    "neglect_hours", "ran_away", "runaway_at", "last_care_decay_at",
    "cd_feed_ends_at", "cd_clean_ends_at", "cd_play_ends_at", "cd_bond_ends_at",
  ].map((key) => [key, pet[key] ?? null]));
}

function safeWhole(value: unknown, fallback: number, min = 0, max = 50) {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function safeEnergy(value: unknown, fallback = ENERGY_DEFAULT) {
  return safeWhole(value, fallback, 0, 100);
}

export function normalizePetForClient<T extends Record<string, unknown>>(
  pet: T,
): T {
  const clean = safeWhole(pet.clean, CARE_DEFAULT);
  const happy = safeWhole(pet.happy, CARE_DEFAULT);
  const ranAway = Boolean(pet.ran_away);
  const lastCareDecayAt =
    pet.last_care_decay_at ?? new Date().toISOString();

  return {
    ...pet,
    hunger: safeWhole(pet.hunger, CARE_DEFAULT),
    clean,
    happy,
    comfort: safeWhole(pet.comfort, CARE_DEFAULT),
    rest: safeWhole(pet.rest, CARE_DEFAULT),
    energy: safeEnergy(pet.energy, ENERGY_DEFAULT),
    neglect_hours: Number(pet.neglect_hours ?? 0) || 0,
    ran_away: ranAway,
    last_care_decay_at: lastCareDecayAt,
  };
}

export async function hydratePassiveTrait<T extends Record<string, unknown>>(
  pet: T,
) {
  if (!pet?.passive_trait_id && !pet?.passive_trait_key) return pet;

  let query = supabaseAdmin
    .from("passive_traits")
    .select("id,key,name,rarity,description,effect_summary,effects,stat_key")
    .eq("is_active", true);

  if (pet.passive_trait_id) {
    query = query.eq("id", pet.passive_trait_id);
  } else {
    query = query.eq("key", pet.passive_trait_key);
  }

  const { data, error } = await query.maybeSingle();

  if (error) throw error;
  if (!data) return pet;

  return {
    ...pet,
    passive_trait_id: data.id,
    passive_trait_key: data.key,
    passive_trait_name: data.name,
    passive_trait_rarity: data.rarity,
    passive_trait_description: data.description,
    passive_trait_effect_summary: data.effect_summary,
    passive_trait_effects: data.effects,
    passive_trait_stat_key: data.stat_key,
  };
}

export async function updatePetCareStats(
  userId: string,
  petId: string,
  updates: PetCareStatsUpdate,
  expected?: Record<string, unknown>,
): Promise<void> {
  if (!userId?.trim()) {
    throw new Error("Cannot update pet care without a valid user id.");
  }

  if (!petId?.trim()) {
    throw new Error("Cannot update pet care stats without a valid pet id.");
  }

  let query = supabaseAdmin
    .from("pets")
    .update({
      hunger: safeWhole(updates.hunger, CARE_DEFAULT),
      clean: safeWhole(updates.clean, CARE_DEFAULT),
      happy: safeWhole(updates.happy, CARE_DEFAULT),
      comfort: safeWhole(updates.comfort, CARE_DEFAULT),
      rest: safeWhole(updates.rest, CARE_DEFAULT),
      energy: safeEnergy(updates.energy, ENERGY_DEFAULT),
      neglect_hours: Math.max(
        0,
        Math.round(Number(updates.neglect_hours ?? 0)),
      ),
      ran_away: updates.ran_away,
      runaway_at: updates.runaway_at,
      last_care_decay_at: updates.last_care_decay_at,
    })
    .eq("id", petId)
    .eq("user_id", userId);

  if (expected) {
    for (const [key, value] of Object.entries(careSnapshot(expected))) {
      query = value === null ? query.is(key, null) : query.eq(key, value);
    }
  }
  const { data, error } = await query.select("id").maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("Pet changed during care refresh. Please retry.");

  // A runaway pet needs to actually vacate the party, not just get flagged.
  // party_slots has no ran_away awareness of its own, so without this the
  // pet keeps occupying its slot forever: it still shows up in the team
  // list, and the slot can never be reassigned to a recovered or new pet.
  if (updates.ran_away) {
    const { data: runawayPet, error: runawayPetError } = await supabaseAdmin
      .from("pets")
      .update({ is_active: false, location: "storage" })
      .eq("id", petId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle();

    if (runawayPetError) throw runawayPetError;
    if (!runawayPet) throw new Error("Pet changed during care refresh. Please retry.");

    const { error: slotError } = await supabaseAdmin
      .from("party_slots")
      .delete()
      .eq("pet_id", petId)
      .eq("user_id", userId);

    if (slotError) throw slotError;
  }
}
