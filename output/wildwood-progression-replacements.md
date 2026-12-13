# Working-tree replacement reference

Diff baseline: HEAD. Includes earlier edits in shared files; review hunks before staging. New files are read in full at the listed paths.


filename: backend/server/src/shared/pets/statCalculation.ts
linenumber: 1
old_code: (new/untracked file)
new_code: See complete file at `backend/server/src/shared/pets/statCalculation.ts`.
description: Added file; registryAdoptions.ts predates this task and only its standard IV budget was adjusted.


filename: backend/server/src/routes/routePets/petsStats.ts
linenumber: 5
old_code:
```
import { maximumMp } from "../../shared/battle/mana";
```
new_code:
```
import { calculateKithStats } from "../../shared/pets/statCalculation";
import { isVoidborneLine } from "../../shared/pets/species/voidborne";
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/petsStats.ts
linenumber: 115
old_code:
```
      .select("passive_trait_id, passive_trait_key")
```
new_code:
```
      .select("passive_trait_id, passive_trait_key, growth_strong_stats, growth_weak_stat, line, stage")
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/petsStats.ts
linenumber: 159
old_code:
```
  const passiveHp = Number(passiveEffects.hp ?? 0);
  const passiveAtk = Number(passiveEffects.atk ?? 0);
  const passiveMagi = Number(passiveEffects.magi ?? 0);
  const passiveDef = Number(passiveEffects.def ?? 0);
  const passiveSpd = Number(passiveEffects.spd ?? 0);
  const passiveMana = Number(passiveEffects.mana ?? 0);

  // base(10) + iv(7) + passive trait => total points at level 1
  // base(10) + iv(7) => 17 basic stat points at level 1.
  // Passive traits are displayed separately as modifiers.
  const total = {
    hp: (base.hp ?? 0) + alloc.hp,
    atk: (base.atk ?? 0) + alloc.atk,
    magi: (base.magi ?? 0) + alloc.magi,
    def: (base.def ?? 0) + alloc.def,
    spd: (base.spd ?? 0) + alloc.spd,
    mana: (base.mana ?? 0) + (alloc.mana ?? 0),
  };

  const total_points =
    total.hp + total.atk + total.magi + total.def + total.spd + total.mana;

  // Your rule: displayed HP = (hp stat) * 2
  const hp_display = total.hp * 2;

  return { base, alloc, total, total_points, hp_display,
    mpMax: maximumMp(total.mana, passiveEffects.mana ?? 0) };
```
new_code:
```
  const pet = petResult.data;
  const calculated = calculateKithStats(base, alloc,
    pet?.growth_strong_stats ?? [], pet?.growth_weak_stat || null, passiveEffects,
    pet?.stage !== "egg" && !isVoidborneLine(pet?.line));
  const { total } = calculated;
  const total_points = Object.values(total).reduce((sum, value) => sum + value, 0);
  return { base, alloc, total, total_points, hp_display: calculated.hpMax, mpMax: calculated.mpMax };
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/pets/level2/service.ts
linenumber: 6
old_code:
```

```
new_code:
```
import { findPetSpeciesById } from "../../shared/pets/species/all-species";
import { isVoidborneLine } from "../../shared/pets/species/voidborne";

const allocationEligible = (pet: { species: string | null; stage: string; line: string; ran_away: boolean }) =>
  pet.stage !== "egg" && !pet.ran_away && !isVoidborneLine(pet.line) && !!findPetSpeciesById(pet.species);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/pets/level2/service.ts
linenumber: 61
old_code:
```
  const supported = pet.stage !== "egg" && (pet.species === "light_starter" || pet.species === "kithna_clodian");
```
new_code:
```
  const supported = allocationEligible(pet);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/pets/level2/service.ts
linenumber: 89
old_code:
```
  if (pet.stage === "egg" || pet.species === null || !["light_starter","kithna_clodian"].includes(pet.species)) throw new AppError("Stat allocation is not enabled for this species.",409,"L2_INELIGIBLE");
```
new_code:
```
  if (!allocationEligible(pet)) throw new AppError("Stat allocation is not enabled for this Kith.",409,"L2_INELIGIBLE");
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/battle/battleTypes.ts
linenumber: 14
old_code:
```

```
new_code:
```
  stage?: string;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/battle/battleEngine.ts
linenumber: 19
old_code:
```

```
new_code:
```
  stage: z.string().optional(),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/battle/battleEngine.ts
linenumber: 34
old_code:
```
  spd: statSchema.positive(),
```
new_code:
```
  spd: statSchema,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/battle/battleEngine.ts
linenumber: 81
old_code:
```
    Math.ceil((TURN_THRESHOLD - pet.turnMeter) / pet.spd),
```
new_code:
```
    pet.turnMeter >= TURN_THRESHOLD ? 0 : pet.spd === 0 ? Infinity : Math.ceil((TURN_THRESHOLD - pet.turnMeter) / pet.spd),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/battle/battleEngine.ts
linenumber: 83
old_code:
```

```
new_code:
```
  requireRule(Number.isFinite(ticks), "No living Kith can advance its turn at zero Speed.");
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 4
old_code:
```

```
new_code:
```
import { maximumMp } from "../../../shared/battle/mana";
import { WILDWOOD_DISCOVERY_WINDOW_MS } from "../../../shared/battle/wildwoodTypes";
import { getWildwoodDiscoveryCatalog, selectWildwoodDiscovery } from "./wildwoodDiscoveries";
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 75
old_code:
```

```
new_code:
```
  discovery?: { slug: string; rarity: number };
  deltaRewardVersion?: 1;
  deltaRewards?: { enemyId: string; element: string; slug: string; amount: number }[];
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 122
old_code:
```
      expiresAt: new Date(Date.parse(room.item_available_at) + 5_000).toISOString(),
```
new_code:
```
      expiresAt: new Date(Date.parse(room.item_available_at) + WILDWOOD_DISCOVERY_WINDOW_MS).toISOString(),
      rarity: data.discovery?.rarity,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 125
old_code:
```

```
new_code:
```
    deltaRewards: data.deltaRewards,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 242
old_code:
```
  const result = await supabaseAdmin.rpc("settle_wildwood_victory_xp", {
```
new_code:
```
  const result = await supabaseAdmin.rpc(data.deltaRewardVersion === 1 ? "settle_wildwood_victory_rewards" : "settle_wildwood_victory_xp", {
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 247
old_code:
```

```
new_code:
```
  let xpData = result.data;
  if (data.deltaRewardVersion === 1) {
    const rewards = z.object({ xp: z.unknown(), deltas: z.array(z.object({
      enemyId: z.string(), element: z.string(), slug: z.string(), amount: z.literal(1),
    })).max(1) }).safeParse(result.data);
    if (!rewards.success) throw new WildwoodError("Battle rewards could not be confirmed. Reload to recover them.");
    xpData = rewards.data.xp;
    data.deltaRewards = rewards.data.deltas;
  }
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 263
old_code:
```
    const rewards = rewardSchema.array().min(1).max(4).safeParse(result.data);
```
new_code:
```
    const rewards = rewardSchema.array().min(1).max(4).safeParse(xpData);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 272
old_code:
```
  const reward = rewardSchema.safeParse(result.data);
```
new_code:
```
  const reward = rewardSchema.safeParse(xpData);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 347
old_code:
```
  spd: z.number().int().positive(),
```
new_code:
```
  spd: z.number().int().nonnegative(),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 434
old_code:
```

```
new_code:
```
        stage: pet.stage,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 444
old_code:
```
        hpMax: pet.hp_max,
        hpCur: Math.min(pet.hp_cur, pet.hp_max),
```
new_code:
```
        hpMax: points.hp_display,
        hpCur: Math.min(pet.hp_cur, points.hp_display),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 448
old_code:
```
        atk: pet.atk,
        def: pet.def,
        magi: pet.magi,
        spd: pet.spd,
```
new_code:
```
        atk: points.total.atk,
        def: points.total.def,
        magi: points.total.magi,
        spd: points.total.spd,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 477
old_code:
```

```
new_code:
```
  const mp = maximumMp(base.mana + iv.mana)!;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 488
old_code:
```

```
new_code:
```
    mpMax: mp,
    mpCur: mp,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 600
old_code:
```

```
new_code:
```
  // Roll once with the existing uniform catalog selector, before showing rarity.
  const discovery = event === "flavor"
    ? selectWildwoodDiscovery(getWildwoodDiscoveryCatalog()) : null;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 611
old_code:
```
    ...(battle ? { xpRewardVersion: partyCombat ? 2 as const : 1 as const } : {}),
```
new_code:
```
    ...(battle ? { xpRewardVersion: partyCombat ? 2 as const : 1 as const, deltaRewardVersion: 1 as const } : {}),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/wildwoodBattleService.ts
linenumber: 613
old_code:
```

```
new_code:
```
    ...(discovery ? { discovery: { slug: discovery.slug, rarity: discovery.rarity } } : {}),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 86
old_code:
```
type EggRow = {
```
new_code:
```
export type EggRow = {
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 150
old_code:
```
function isMysteryEggProtected(egg: EggRow): boolean {
```
new_code:
```
export function isMysteryEggProtected(egg: EggRow): boolean {
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 166
old_code:
```
async function fetchCurrentAliuneHatchSignal(
```
new_code:
```
export async function fetchCurrentAliuneHatchSignal(
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 199
old_code:
```
function getEggLossChancePermille(signal: AliuneHatchSignal): number {
```
new_code:
```
export function getEggLossChancePermille(signal: AliuneHatchSignal): number {
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 257
old_code:
```
async function rollPassiveTrait() {
```
new_code:
```
export async function rollPassiveTrait() {
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 398
old_code:
```
        pet: hydratedPet,
```
new_code:
```
        pet: points ? { ...hydratedPet, ...points.total, hp_max: points.hp_display,
          hp_cur: Math.min(hydratedPet.hp_cur, points.hp_display) } : hydratedPet,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/routePets.ts
linenumber: 1000
old_code:
```
      const hatchAllocationPoints = HATCH_ALLOCATION_POINTS + rarityBonusPoints;
```
new_code:
```
      const hatchAllocationPoints = HATCH_ALLOCATION_POINTS + (isVoidborneLine(hatchLine) ? rarityBonusPoints : 0);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/cities/kithna/registryAdoptions.ts
linenumber: 1
old_code: (new/untracked file)
new_code: See complete file at `backend/server/src/routes/cities/kithna/registryAdoptions.ts`.
description: Added file; registryAdoptions.ts predates this task and only its standard IV budget was adjusted.


filename: backend/server/src/shared/pets/species/starter-species.ts
linenumber: 255
old_code:
```
      lowform: "Solkit",
```
new_code:
```
      lowform: "Solite",
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 14
old_code:
```
// are not supported evolutions. No current species meets that requirement.
const supportedLowformSpecies: ReadonlySet<string> = new Set<string>();
```
new_code:
```
// are not supported evolutions. Solite is explicitly approved.
const supportedLowformSpecies: ReadonlySet<string> = new Set<string>(["light_starter"]);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 40
old_code:
```

```
new_code:
```
      mp_cur: z.number(), mp_max: z.number(),
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 80
old_code:
```

```
new_code:
```
      const ready = await supabaseAdmin.rpc("kith_progression_readiness");
      if (ready.error || ready.data !== 2) return res.status(503).json({ error: "Evolution is awaiting the approved progression database update." });
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 95
old_code:
```
        return requirement && nextName ? [{ pet, requirement, nextName }] : [];
```
new_code:
```
        return requirement && nextName && pet.line === "light" ? [{ pet, requirement, nextName }] : [];
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 140
old_code:
```

```
new_code:
```
      const ready = await supabaseAdmin.rpc("kith_progression_readiness");
      if (ready.error || ready.data !== 2) return res.status(503).json({ error: "Evolution is awaiting the approved progression database update." });
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 193
old_code:
```
      if (!nextName) {
```
new_code:
```
      if (!nextName || pet.line !== "light") {
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/routePets/resonanceEvolution.ts
linenumber: 200
old_code:
```
        "commit_resonance_evolution",
```
new_code:
```
        "commit_solen_lowform",
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/care/care.ts
linenumber: 694
old_code:
```

```
new_code:
```
    const deltaElements = ["water","fire","earth","air","ice","storm","light","shadow"];
    const deltaItems = await supabaseAdmin.from("inventory")
      .select("qty, item_defs!inner(slug)").eq("user_id", userId)
      .in("item_defs.slug", deltaElements.map(element => `${element}-delta`));
    if (deltaItems.error) throw deltaItems.error;
    const deltaBalances = Object.fromEntries(deltaElements.map(element => [element, 0]));
    for (const row of deltaItems.data ?? []) {
      const definition = Array.isArray(row.item_defs) ? row.item_defs[0] : row.item_defs;
      if (definition?.slug) deltaBalances[definition.slug.replace(/-delta$/, "")] = row.qty;
    }
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/care/care.ts
linenumber: 725
old_code:
```

```
new_code:
```
      activePetResolved = { ...activePetResolved, ...pointsResult.total,
        hp_max: pointsResult.hp_display, hp_cur: Math.min(activePetResolved.hp_cur, pointsResult.hp_display) };
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/care/care.ts
linenumber: 757
old_code:
```

```
new_code:
```
        delta_balances: deltaBalances,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/routes/care/care.ts
linenumber: 795
old_code:
```

```
new_code:
```
      delta_balances: deltaBalances,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/kith/registry/starterPortraits.ts
linenumber: 67
old_code:
```

```
new_code:
```
  solite: solkitPortrait,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/kith/registry/starterPortraits.ts
linenumber: 86
old_code:
```

```
new_code:
```
    if (path === "light_starter" || path === "solen") return solkitPortrait;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/features/resonanceEvolution/ResonanceEvolutionProvider.tsx
linenumber: 95
old_code:
```
          const image = getStarterPortrait(pet.speciesId) ?? getKithnaPortrait(pet.speciesId);
          if (!image) continue;
```
new_code:
```
          const image = getStarterPortrait(pet.speciesId, pet.fromStage) ?? getKithnaPortrait(pet.speciesId);
          const evolvedImage = getStarterPortrait(pet.speciesId, pet.toStage);
          if (!image || !evolvedImage) continue;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/features/resonanceEvolution/ResonanceEvolutionProvider.tsx
linenumber: 101
old_code:
```
            fromImage: image, toImage: image,
```
new_code:
```
            fromImage: image, toImage: evolvedImage,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/features/resonanceEvolution/ResonanceEvolutionProvider.tsx
linenumber: 176
old_code:
```
        setActive({ ...next, currentHp: result.previous_hp, maxHp: result.previous_hp_max });
```
new_code:
```
        setActive({ ...next, currentHp: result.previous_hp, maxHp: result.pet.hp_max });
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/features/resonanceEvolution/ResonanceEvolutionProvider.tsx
linenumber: 225
old_code:
```

```
new_code:
```
      if (next === "reveal") setDisplayedHp(active.maxHp ?? 1);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/features/resonanceEvolution/ResonanceEvolutionOverlay.tsx
linenumber: 37
old_code:
```
  const hp = transforming || phase === "reveal"
```
new_code:
```
  const hp = transforming
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx
linenumber: 311
old_code:
```

```
new_code:
```
        stage: p.stage,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx
linenumber: 324
old_code:
```

```
new_code:
```
                stage: slot.pet.stage,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx
linenumber: 372
old_code:
```

```
new_code:
```
        <p className="ww-rotate-hint" role="note">
          Turn your phone sideways for the best Wildwood experience. If the screen
          stays upright, turn off rotation lock. You can also keep playing upright.
          Turn your phone upright again after returning to Kithna.
        </p>

```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx
linenumber: 437
old_code:
```
                    getStarterPortrait(pet.speciesId) ||
```
new_code:
```
                    getStarterPortrait(pet.speciesId, pet.stage) ||
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx
linenumber: 645
old_code:
```
                          : (getBattleBackSprite(pet.speciesId) ??
```
new_code:
```
                          : (getBattleBackSprite(pet.speciesId, pet.stage) ??
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx
linenumber: 685
old_code:
```

```
new_code:
```
            {room?.deltaRewards?.map(reward => (
              <p key={reward.enemyId} role="status">Confirmed reward · {reward.element} Delta +{reward.amount}</p>
            ))}
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/petsPage/PetPage.tsx
linenumber: 100
old_code:
```

```
new_code:
```
  delta_balances?: Record<string, number>;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/petsPage/PetPage.tsx
linenumber: 244
old_code:
```

```
new_code:
```
  const [deltaBalances, setDeltaBalances] = useState<Record<string, number> | null>(null);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/petsPage/PetPage.tsx
linenumber: 300
old_code:
```

```
new_code:
```
    setDeltaBalances(null);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/petsPage/PetPage.tsx
linenumber: 336
old_code:
```

```
new_code:
```
        setDeltaBalances(json.delta_balances ?? null);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: frontend/web/src/pages/petsPage/PetPage.tsx
linenumber: 951
old_code:
```
                elementRows={elementRows}
```
new_code:
```
                elementRows={deltaBalances ? elementRows.map(row => row.key === "null" ? row : { ...row, value: deltaBalances[row.key] ?? 0 }) : []}
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/shared/battle/wildwoodTypes.ts
linenumber: 9
old_code:
```

```
new_code:
```
export const WILDWOOD_DISCOVERY_WINDOW_MS = 2_000;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/shared/battle/wildwoodTypes.ts
linenumber: 36
old_code:
```
  itemOpportunity?: { availableAt: string; expiresAt: string } | null;
```
new_code:
```
  itemOpportunity?: { availableAt: string; expiresAt: string; rarity?: number } | null;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: backend/server/src/shared/battle/wildwoodTypes.ts
linenumber: 39
old_code:
```

```
new_code:
```
  deltaRewards?: { enemyId: string; element: string; slug: string; amount: number }[];
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: supabase/migrations/20261212200000_kith_progression_and_delta_rewards.sql
linenumber: 1
old_code: (new/untracked file)
new_code: See complete file at `supabase/migrations/20261212200000_kith_progression_and_delta_rewards.sql`.
description: Added file; registryAdoptions.ts predates this task and only its standard IV budget was adjusted.


filename: tools/check-kith-completion.cjs
linenumber: 1
old_code: (new/untracked file)
new_code: See complete file at `tools/check-kith-completion.cjs`.
description: Added file; registryAdoptions.ts predates this task and only its standard IV budget was adjusted.


filename: tools/check-kith-completion-db.cjs
linenumber: 1
old_code: (new/untracked file)
new_code: See complete file at `tools/check-kith-completion-db.cjs`.
description: Added file; registryAdoptions.ts predates this task and only its standard IV budget was adjusted.


filename: tools/check-battle-engine.cjs
linenumber: 154
old_code:
```
    [p, { ...e, spd: 0 }], [p, { ...e, spd: NaN }],
```
new_code:
```
    [p, { ...e, spd: -1 }], [p, { ...e, spd: NaN }],
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 52
old_code:
```
const pet = { id, user_id: owner, species: 'light_starter', line: 'light', level: 2, xp: 100,
```
new_code:
```
const pet = { id, user_id: owner, stage: 'hatchling', ran_away: false, species: 'light_starter', line: 'light', level: 2, xp: 100,
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 56
old_code:
```
let rpcData = { skill_id: skillId, milestone_key: 'level-2' };
```
new_code:
```
let rpcData = { skill_id: skillId, milestone_key: 'level-2', equipment_decision: 'auto_equipped', equipment_decision_slot: 1 };
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 91
old_code:
```
  await assert.rejects(service.chooseLevel2(owner, id, { skillSlug: 'solen-radiant-bolt' }), e => e.code === 'L2_INELIGIBLE');
```
new_code:
```
  await assert.rejects(service.chooseLevel2(owner, id, { skillSlug: 'solen-radiant-bolt' }), e => e.code === 'SKILL_INELIGIBLE');
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 93
old_code:
```
  await assert.rejects(service.chooseLevel2(owner, id, clodionChoice), e => e.code === 'L2_INELIGIBLE');
```
new_code:
```
  await assert.rejects(service.chooseLevel2(owner, id, clodionChoice), e => e.code === 'SKILL_INELIGIBLE');
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 100
old_code:
```
  assert.deepEqual(rpcCalls[0], { name: 'claim_level2_skill', args: { p_user_id: owner, p_pet_id: id, p_skill_slug: 'solen-angelic-ward' } });
  rpcError = { code: 'P0001', message: 'L2_CONFLICT' };
```
new_code:
```
  assert.equal(rpcCalls[0].name, 'claim_species_skill');
  assert.equal(rpcCalls[0].args.p_user_id, owner);
  assert.equal(rpcCalls[0].args.p_pet_id, id);
  assert.equal(rpcCalls[0].args.p_skill_slug, 'solen-angelic-ward');
  assert.equal(rpcCalls[0].args.p_species, 'light_starter');
  rpcError = { code: 'P0001', message: 'SKILL_CONFLICT' };
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 115
old_code:
```
    error => error.statusCode === 502 && error.code === 'L2_INVALID_RESPONSE');
```
new_code:
```
    error => error.statusCode === 502 && error.code === 'SKILL_INVALID_RESPONSE');
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 130
old_code:
```

```
new_code:
```
  assert.deepEqual(await service.allocateLevel2(owner, id, accumulated), saved);
  assert.equal(rpcCalls.length, callsBeforeNonStarter + 1);
  petData = { ...petData, line: 'null_element' };
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-level-2-foundation.cjs
linenumber: 133
old_code:
```
  assert.equal(rpcCalls.length, callsBeforeNonStarter);
```
new_code:
```

```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 16
old_code:
```
  pet_stats: [{ pet_id: petId, base_hp: 3, base_mana: 2 }],
```
new_code:
```
  pet_stats: [{ pet_id: petId, base_hp: 48, base_atk: 30, base_def: 10, base_spd: 20, base_magi: 10, base_mana: 2 }],
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 86
old_code:
```
      assert.equal(name, 'settle_wildwood_victory_xp');
```
new_code:
```
      assert(['settle_wildwood_victory_xp','settle_wildwood_victory_rewards'].includes(name));
      const response = xp => ({ data: name === 'settle_wildwood_victory_rewards' ? {xp:structuredClone(xp),deltas:[]} : structuredClone(xp), error:null });
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 92
old_code:
```
        if (data.xpRewards) return { data: structuredClone(data.xpRewards), error: null };
```
new_code:
```
        if (data.xpRewards) return response(data.xpRewards);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 101
old_code:
```
        return { data: structuredClone(data.xpRewards), error: null };
```
new_code:
```
        return response(data.xpRewards);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 105
old_code:
```
      if (data.xpReward) return { data: structuredClone(data.xpReward), error: null };
```
new_code:
```
      if (data.xpReward) return response(data.xpReward);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 115
old_code:
```
      return { data: structuredClone(data.xpReward), error: null };
```
new_code:
```
      return response(data.xpReward);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 150
old_code:
```
  assert.equal(initial.team[0].displayHp, 5, "HP display includes level-one allocations, excluding level zero");
```
new_code:
```
  assert.equal(initial.team[0].displayHp, 50, "HP display includes level-one allocations, excluding level zero");
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 170
old_code:
```

```
new_code:
```
    assert(Number.isInteger(enemy.mpMax) && enemy.mpMax >= 0);
    assert.equal(enemy.mpCur, enemy.mpMax);
    assert.equal(enemy.mpMax % 3, 0, "Enemy Mana uses the shared MP multiplier");
    assert.equal(room.battle.participants[0].level, tables.pets[0].level);
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 251
old_code:
```

```
new_code:
```
  const storedDiscovery = tables.wildwood_rooms.find(r => r.id === flavor.room.id).event_payload.discovery;
  const catalog = require('../backend/server/dist/routes/cities/kithna/wildwoodDiscoveries').getWildwoodDiscoveryCatalog();
  assert(catalog.some(item => item.slug === storedDiscovery.slug && item.rarity === storedDiscovery.rarity));
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 260
old_code:
```

```
new_code:
```
  tables.pet_stats[0].base_def = 0;
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.


filename: tools/check-wildwood-integration.cjs
linenumber: 312
old_code:
```
      tables.pet_stats.push({ pet_id: id, base_hp: 3, base_mana: 2 });
```
new_code:
```
      tables.pet_stats.push({ pet_id: id, base_hp: 48, base_atk: 30, base_def: 10, base_spd: 20, base_magi: 10, base_mana: 2 });
```
description: Relevant working-tree replacement for approved progression, reward, evolution, or regression coverage; shared files may include prior changes.
