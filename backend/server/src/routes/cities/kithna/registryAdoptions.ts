import { calculateKithStats } from "../../../shared/pets/statCalculation";
import { randomInt } from "node:crypto";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { logger } from "../../../lib/logger";
import { rollIV, sumStats } from "../../../lib/stats/individualValues";
import { rollPersonality } from "../../../pets/personalities";
import { sanitizeGrowthStrongStats, sanitizeGrowthWeakStat } from "../../../pets/growthTraits";
import { STARTERS } from "../../routePets/starters";
import { HATCH_ALLOCATION_POINTS } from "../../routePets/petsType";
import { rollGender } from "../../routePets/petsUtils";
import { generatePetDescription } from "../../routePets/petDescription";
import { findNonStarterSpeciesById, findNonStarterSpeciesByEggName } from "../../../shared/pets/species/all-species";
import { KITHNA_RARITY_RULES } from "../../../shared/pets/species/kithna-species";
import { isVoidborneLine, VOIDBORNE_HATCH_BONUS_POINTS } from "../../../shared/pets/species/voidborne";
import { VELUNE } from "../../../shared/pets/species/legendary-species";
import { type EggRow, isMysteryEggProtected, fetchCurrentAliuneHatchSignal,
  getEggLossChancePermille, rollPassiveTrait } from "../../routePets/routePets";

export function registryEggRarity(egg: EggRow) {
  return findNonStarterSpeciesById(egg.species)?.rarity ?? null;
}

export function registryEggPrice(egg: EggRow): number | null {
  if (isMysteryEggProtected(egg) || isVoidborneLine(egg.line)) return null;
  const rarity = registryEggRarity(egg);
  const prices = { common: 100, uncommon: 250, rare: 500, epic: 1000 };
  return rarity ? prices[rarity] : null;
}

// Resolve using the same definitions/precedence as the existing hatch endpoint.
// No species selection or rarity roll is performed: the sold egg already owns it.
export function registryHatchDefinition(egg: EggRow) {
  const starter = egg.species ? STARTERS.find(s => s.speciesId === egg.species)
    : STARTERS.find(s => s.line === egg.line);
  const species = findNonStarterSpeciesById(egg.species) ?? findNonStarterSpeciesByEggName(egg.name);
  const legendary = egg.species === VELUNE.id ? VELUNE : null;
  const name = starter?.hatchlingName ?? species?.evolution.hatchling ?? legendary?.hatchlingName;
  const base = starter?.baseStats ?? species?.eggBaseStats ?? legendary?.eggBaseStats;
  const id = starter?.speciesId ?? species?.id ?? legendary?.id;
  const line = egg.line ?? starter?.line ?? species?.line ?? legendary?.primaryElement;
  if (!name || !base || !id || !line) return null;
  if (egg.species && egg.species !== id) return null;
  const bonus = legendary ? legendary.hatchAllocationBonusPoints
    : isVoidborneLine(line) ? VOIDBORNE_HATCH_BONUS_POINTS
    : species?.rarity ? KITHNA_RARITY_RULES[species.rarity].rarityBonusPoints
    : starter ? KITHNA_RARITY_RULES.epic.rarityBonusPoints : 0;
  return { name, base, id, line, legendary, allocation: HATCH_ALLOCATION_POINTS + (isVoidborneLine(line) ? bonus : 0) };
}

export async function buildRegistryCandidate(egg: EggRow) {
  const definition = registryHatchDefinition(egg);
  if (!definition) throw new Error("Sold egg has no supported hatch definition.");
  const { name, base, id, line, legendary, allocation } = definition;
  const signal = await fetchCurrentAliuneHatchSignal(new Date().toISOString());
  const lossChance = isMysteryEggProtected(egg) || legendary || egg.is_favorite
    ? 0 : getEggLossChancePermille(signal);
  if (lossChance > 0 && randomInt(1000) < lossChance) return null;
  const iv = egg.egg_iv ?? rollIV(allocation);
  if (sumStats(iv) !== allocation) throw new Error("Invalid hatch stat roll.");
  let personalityId = egg.personality_id;
  let personalityKey = egg.personality_key;
  if (personalityId && !personalityKey) {
    const { data, error } = await supabaseAdmin.from("personalities").select("key").eq("id", personalityId).maybeSingle();
    if (error) throw error;
    personalityKey = data?.key;
  }
  if (!personalityId || !personalityKey) {
    const rolled = await rollPersonality();
    personalityId = rolled?.id; personalityKey = rolled?.key;
  }
  let passiveId = egg.passive_trait_id;
  let passiveKey = egg.passive_trait_key;
  if (!passiveId && !passiveKey) {
    const rolled = await rollPassiveTrait();
    passiveId = rolled?.id; passiveKey = rolled?.key;
  }
  const strengths = sanitizeGrowthStrongStats(egg.growth_strong_stats);
  const weakness = sanitizeGrowthWeakStat(egg.growth_weak_stat);
  let effects: Record<string, unknown> = {};
  if (passiveId || passiveKey) {
    let query = supabaseAdmin.from("passive_traits").select("effects").eq("is_active", true);
    query = passiveId ? query.eq("id", passiveId) : query.eq("key", passiveKey);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    if (data?.effects && typeof data.effects === "object" && !Array.isArray(data.effects)) effects = data.effects;
  }
  const calculated = calculateKithStats(base, iv, strengths, weakness || null, effects, !isVoidborneLine(line));
  const { total, hpMax: hp } = calculated;
  return { base, iv, raw_stats: total, pet: {
    species: id, name, nickname: null, line, stage: "hatchling", level: 1, xp: 0,
    hatched_at: new Date().toISOString(), unspent_points: 0,
    gender: legendary?.gender ?? rollGender(), hp_max: hp, hp_cur: hp,
    atk: total.atk, def: total.def, spd: total.spd,
    magi: total.magi, mana: total.mana,
    hunger: 50, clean: 50, happy: 50, comfort: 50, rest: 50, energy: 100, bond: 0, neglect_hours: 0,
    personality_id: personalityId ?? null, personality_key: personalityKey ?? null,
    passive_trait_id: passiveId ?? null, passive_trait_key: passiveKey ?? null,
    growth_strong_stats: strengths, growth_weak_stat: weakness,
    hatch_time_alignment: egg.hatch_time_alignment ?? "",
    description: generatePetDescription({ species: name, name, nickname: null, stage: "hatchling",
      element: line, personality_name: personalityKey, strengths, weakness }),
  } };
}

export async function processRegistryAdoptionQueue() {
  const { data, error } = await supabaseAdmin.rpc("registry_next_adoption_egg");
  if (error) throw error;
  if (!data) return;
  const candidate = await buildRegistryCandidate(data.egg as EggRow);
  const result = await supabaseAdmin.rpc("registry_publish_adoption", { p_egg_id: data.id, p_candidate: candidate });
  if (result.error) throw result.error;
}

export function startRegistryAdoptionScheduler() {
  let working = false;
  const check = async () => {
    if (working) return;
    working = true;
    try { await processRegistryAdoptionQueue(); }
    catch (error) { logger.error("[registry/adoption-worker] generation failed", error); }
    finally { working = false; }
  };
  // DB time/state decides eligibility, including across restarts/multiple servers.
  void check();
  const timer = setInterval(() => void check(), 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
