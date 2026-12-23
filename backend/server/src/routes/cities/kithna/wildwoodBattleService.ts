import { randomInt, randomUUID } from "node:crypto";
import { getDeltaTime } from "../../../lib/deltaTime";
import { rollIV } from "../../../lib/stats/individualValues";
import { maximumMp } from "../../../shared/battle/mana";
import { WILDWOOD_DISCOVERY_WINDOW_MS } from "../../../shared/battle/wildwoodTypes";
import { getWildwoodDiscoveryCatalog, selectWildwoodDiscovery } from "./wildwoodDiscoveries";
import { getKithnaEggsForTime } from "../../../shared/pets/species/kithna-species";
import { z } from "zod";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { fetchTeamPoints } from "../../routePets/petsStats";
import { authorizeSpeciesSkill } from "../../../battle/learnedSpeciesSkills";
import {
  createBattle,
  resolveBattleAction,
  previewBattleOrder,
} from "../../../battle/battleEngine";
import type {
  BattleParticipantInput,
  BattleState,
} from "../../../battle/battleTypes";
import type {
  WildwoodExploreRequest,
  WildwoodRoomView,
  WildwoodSession,
  WildwoodTeamMember,
  WildwoodXpReward,
} from "../../../shared/battle/wildwoodTypes";
import { findPetSpeciesById } from "../../../shared/pets/species/all-species";
import { VELUNE } from "../../../shared/pets/species/legendary-species";
import {
  ASSANTI_FOOD_QUEST_KEY,
  ASSANTI_FOOD_QUEST_TARGET,
  getWildwoodState,
  selectProceduralEvent,
  SOMETHINGS_AFOOT_KEY,
  SOMETHINGS_AFOOT_TARGET,
} from "./wildwoodState";

export class WildwoodError extends Error {
  constructor(
    message: string,
    public readonly status: number = 409,
  ) {
    super(message);
  }
}

export const exploreSchema = z
  .object({
    requestId: z.uuid(),
    previousRoomId: z.uuid().nullable(),
    formation: z
      .array(
        z
          .object({ petId: z.uuid(), row: z.enum(["front", "middle", "back"]) })
          .strict(),
      )
      .min(1)
      .max(4),
  })
  .strict();

type RoomPayload = {
  version: 1;
  pveVersion?: 1;
  revision: number;
  requestId: string;
  message: string;
  battle: BattleState | null;
  images: Record<string, string | null>;
  recordBattleStats?: boolean;
  xpRewardVersion?: 1 | 2;
  xpReward?: WildwoodXpReward;
  xpRewards?: WildwoodXpReward[];
  discovery?: { slug: string; rarity: number };
  deltaRewardVersion?: 1;
  deltaRewards?: { enemyId: string; element: string; slug: string; amount: number }[];

  questProgressTarget: number | null;

  foodQuestProgressTarget?: number | null;
};
type Room = {
  id: string;
  sequence_number: number;
  event_payload: RoomPayload;
  event_kind: WildwoodRoomView["eventKind"];
  status: string;
  item_claimed_at: string | null;
  item_available_at: string | null;
};

const roomColumns =
  "id, sequence_number, event_payload, event_kind, status, item_claimed_at, item_available_at";

// The room payload is server-written, versioned state. Never accept it in a request.
function payload(room: Room): RoomPayload {
  if (room.event_payload?.version !== 1)
    throw new WildwoodError(
      "This expedition uses an unsupported room version. Please contact support.",
    );
  return room.event_payload;
}

function view(room: Room | null): WildwoodRoomView | null {
  if (!room) return null;
  const data = payload(room);
  return {
    pveEnabled: data.pveVersion === 1,
    id: room.id,
    sequence: room.sequence_number,
    message: data.message,
    eventKind: room.event_kind,
    battle: data.battle ? { ...data.battle,
      participants: data.battle.participants.map(pet => ({ ...pet, spd: Math.max(1, pet.spd) })),
      ...(data.battle.reserves ? { reserves: data.battle.reserves.map(pet => ({ ...pet, spd: Math.max(1, pet.spd) })) } : {}),
    } : null,
    turnOrder: data.battle ? previewBattleOrder(data.battle) : [],
    corrupted: data.battle !== null,
    images: data.images,
    questProgressTarget: data.questProgressTarget,
    itemClaimed: room.item_claimed_at !== null,
    itemOpportunity: room.item_available_at ? {
      availableAt: room.item_available_at,
      expiresAt: new Date(Date.parse(room.item_available_at) + WILDWOOD_DISCOVERY_WINDOW_MS).toISOString(),
      rarity: data.discovery?.rarity,
    } : null,
    deltaRewards: data.deltaRewards,
    xpReward: data.xpReward ?? null,
    ...(data.xpRewards ? { xpRewards: data.xpRewards } : {}),
  };
}

async function activeExpedition(
  userId: string,
  create: boolean,
): Promise<string | null> {
  const state = await getWildwoodState(userId);

  if (!state.wildwoodUnlocked) {
    if (create) {
      throw new WildwoodError(
        "Accept Somethings Afoot before exploring Wildwood.",
        403,
      );
    }

    return null;
  }

  if (state.expedition) return state.expedition.id;
  if (!create) return null;

  const inserted = await supabaseAdmin
    .from("wildwood_expeditions")
    .insert({ user_id: userId })
    .select("id")
    .single();

  if (!inserted.error) return inserted.data.id;

  // The unique active-expedition index handles simultaneous first visits.
  if (inserted.error.code !== "23505") throw inserted.error;

  const refreshed = await getWildwoodState(userId);

  if (!refreshed.expedition) {
    throw new WildwoodError("Expedition changed. Reload Wildwood.");
  }

  return refreshed.expedition.id;
}

async function latestRoom(expeditionId: string): Promise<Room | null> {
  const result = await supabaseAdmin
    .from("wildwood_rooms")
    .select(roomColumns)
    .eq("expedition_id", expeditionId)
    .order("sequence_number", { ascending: false })
    .limit(1)
    .returns<Room[]>()
    .maybeSingle();

  if (result.error) throw result.error;
  return result.data;
}

async function settleBattleResults(userId: string, room: Room | null) {
  if (!room) return;
  const data = payload(room);
  const battle = data.battle;

  // Older snapshots deliberately remain uncounted.
  if (
    data.recordBattleStats !== true ||
    !battle ||
    (battle.status !== "victory" && battle.status !== "defeat")
  )
    return;

  const petIds = battle.participants
    .filter((pet) => pet.side === "player")
    .map((pet) => pet.sourcePetId ?? pet.id);

  if (
    !petIds.length ||
    petIds.length > 4 ||
    new Set(petIds).size !== petIds.length
  )
    throw new WildwoodError("Invalid battle participants.");

  const owned = await supabaseAdmin
    .from("pets")
    .select("id")
    .eq("user_id", userId)
    .in("id", petIds);

  if (owned.error) throw owned.error;

  const ownedIds = new Set((owned.data ?? []).map((pet) => pet.id));

  if (petIds.some((id) => !ownedIds.has(id)))
    throw new WildwoodError("Battle participant ownership changed.", 403);

  // One database statement: all participants or none. The migration also
  // checks ownership under a row lock, closing the read/write race above.
  const result = await supabaseAdmin.from("pet_battle_results").upsert(
    petIds.map((petId) => ({
      battle_id: battle.id,
      pet_id: petId,
      user_id: userId,
      result: battle.status,
    })),
    { onConflict: "battle_id,pet_id", ignoreDuplicates: true },
  );

  if (result.error) throw result.error;
}

async function settleXp(userId: string, room: Room | null) {
  if (!room) return;
  const data = payload(room);
  // No retroactive rewards for encounters created before progression shipped.
  if ((data.xpRewardVersion !== 1 && data.xpRewardVersion !== 2) || data.battle?.status !== "victory") return;
  const result = await supabaseAdmin.rpc(data.deltaRewardVersion === 1 ? "settle_wildwood_victory_rewards" : "settle_wildwood_victory_xp", {
    p_user_id: userId,
    p_room_id: room.id,
  });
  if (result.error) throw result.error;
  let xpData = result.data;
  if (data.deltaRewardVersion === 1) {
    const rewards = z.object({ xp: z.unknown(), deltas: z.array(z.object({
      enemyId: z.string(), element: z.string(), slug: z.string(), amount: z.literal(1),
    })).max(1) }).safeParse(result.data);
    if (!rewards.success) throw new WildwoodError("Battle rewards could not be confirmed. Reload to recover them.");
    xpData = rewards.data.xp;
    data.deltaRewards = rewards.data.deltas;
  }
  const rewardSchema = z.object({
    petId: z.uuid(), amount: z.literal(25),
    previousXp: z.number().int().nonnegative(), xp: z.number().int().nonnegative(),
    previousLevel: z.number().int().min(1).max(30), level: z.number().int().min(1).max(30),
    pointsEarned: z.number().int().min(0).max(29),
  });
  if (data.xpRewardVersion === 2) {
    const rewards = rewardSchema.array().min(1).max(4).safeParse(xpData);
    const ids = data.battle.participants.filter(p => p.side === "player").map(p => p.sourcePetId ?? p.id);
    if (!rewards.success || rewards.data.length !== ids.length ||
        new Set(rewards.data.map(r => r.petId)).size !== ids.length ||
        rewards.data.some(r => !ids.includes(r.petId)))
      throw new WildwoodError("Party XP could not be confirmed. Reload to recover your rewards.");
    data.xpRewards = rewards.data;
    return;
  }
  const reward = rewardSchema.safeParse(xpData);
  if (!reward.success) throw new WildwoodError("XP could not be confirmed. Reload to recover your reward.");
  data.xpReward = reward.data;
}

/** A persisted victory carries absolute targets, never repeatable +1 requests. */
async function settleQuest(userId: string, room: Room | null) {
  if (!room) return;

  const data = payload(room);

  if (data.battle?.status !== "victory") {
    return;
  }

  if (data.questProgressTarget !== null) {
    const target = Math.min(SOMETHINGS_AFOOT_TARGET, data.questProgressTarget);

    const result = await supabaseAdmin
      .from("player_quests")
      .update({
        progress: target,
        status:
          target === SOMETHINGS_AFOOT_TARGET ? "ready_to_turn_in" : "active",
      })
      .eq("user_id", userId)
      .eq("quest_key", SOMETHINGS_AFOOT_KEY)
      .eq("status", "active")
      .lt("progress", target);

    if (result.error) {
      throw result.error;
    }
  }

  if (
    data.foodQuestProgressTarget !== undefined &&
    data.foodQuestProgressTarget !== null
  ) {
    const target = Math.min(
      ASSANTI_FOOD_QUEST_TARGET,
      data.foodQuestProgressTarget,
    );

    const result = await supabaseAdmin
      .from("player_quests")
      .update({
        progress: target,
        status:
          target === ASSANTI_FOOD_QUEST_TARGET ? "ready_to_turn_in" : "active",
      })
      .eq("user_id", userId)
      .eq("quest_key", ASSANTI_FOOD_QUEST_KEY)
      .eq("status", "active")
      .lt("progress", target);

    if (result.error) {
      throw result.error;
    }
  }
}

const petSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  species: z.string(),
  line: z.string(),
  level: z.number().int().min(1).max(30),
  stage: z.string(),
  ran_away: z.boolean(),
  hp_max: z.number().int().positive(),
  hp_cur: z.number().int().nonnegative(),
  atk: z.number().int().nonnegative(),
  def: z.number().int().nonnegative(),
  magi: z.number().int().nonnegative(),
  spd: z.number().int().nonnegative().transform(value => Math.max(1, value)),
  passive_trait_id: z.string().nullish(),
  passive_trait_key: z.string().nullish(),
  growth_strong_stats: z.array(z.string()).nullish(),
  growth_weak_stat: z.string().nullish(),
  portrait_url: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  sprite_url: z.string().nullable().optional(),
});

async function loadTeam(userId: string): Promise<WildwoodTeamMember[]> {
  const slots = await supabaseAdmin
    .from("party_slots")
    .select("pet_id, slot_index")
    .eq("user_id", userId)
    .order("slot_index");

  if (slots.error) throw slots.error;

  const ids: string[] = (slots.data ?? []).map((slot) => slot.pet_id);
  if (!ids.length) return [];

  if (ids.length > 4 || new Set(ids).size !== ids.length)
    throw new WildwoodError("Your team has invalid slots. Check the Hatchery.");

  const result = await supabaseAdmin
    .from("pets")
    .select("*")
    .eq("user_id", userId)
    .in("id", ids);

  if (result.error) throw result.error;

  const parsed = z.array(petSchema).safeParse(result.data);

  if (!parsed.success || parsed.data.length !== ids.length)
    throw new WildwoodError(
      "A team member has incomplete battle stats. Check your team in the Hatchery.",
    );

  if (parsed.data.some((pet) => pet.species === VELUNE.id)) {
    const trainer = await supabaseAdmin
      .from("trainer_progression")
      .select("trainer_level")
      .eq("user_id", userId)
      .maybeSingle();

    if (trainer.error) throw trainer.error;

    if ((trainer.data?.trainer_level ?? 1) < VELUNE.requiredTrainerLevel)
      throw new WildwoodError(
        "Trainer Level 10 is required to battle with Velune.",
        403,
      );
  }

  const team = ids.flatMap(id => {
    const pet = parsed.data.find(p => p.id === id);
    if (!pet) throw new WildwoodError("Your team has invalid slots. Check the Hatchery.");
    return pet.stage === "pre_hatchling" ? [] : [pet];
  });
  const eligible = team.map(pet => {
    const species = findPetSpeciesById(pet.species);

    if (!species || pet.stage === "egg" || pet.ran_away)
      throw new WildwoodError(
        "Only hatched, available Kith can enter battle.",
      );

    const element = z
      .enum([
        "null_element",
        "fire",
        "water",
        "earth",
        "air",
        "ice",
        "storm",
        "light",
        "shadow",
      ])
      .safeParse(pet.line);

    if (!element.success)
      throw new WildwoodError("A team member has an unsupported element.");

    return { pet, species, element };
  });
  const pointsByPetId = await fetchTeamPoints(team);
  return eligible.map(({ pet, species, element }, index): WildwoodTeamMember => {
    const points = pointsByPetId.get(pet.id);
    if (points?.mpMax == null)
      throw new WildwoodError("A team member's Mana is unavailable. Check your team in the Hatchery.");

    return {
      id: pet.id,
      sourcePetId: pet.id,
      speciesId: pet.species,
      stage: pet.stage,
      name:
        pet.name ||
        ("displayName" in species
          ? species.displayName
          : species.evolution.hatchling),
      side: "player",
      row: index === 0 ? "front" : index === 3 ? "back" : "middle",
      element: element.data,
      level: pet.level,
      hpMax: points.hp_display,
      hpCur: Math.min(pet.hp_cur, points.hp_display),
      mpMax: points.mpMax,
      mpCur: points.mpMax,
      atk: points.total.atk,
      def: points.total.def,
      magi: points.total.magi,
      spd: points.total.spd,
      imageUrl: pet.portrait_url || pet.image_url || pet.sprite_url || null,
      // Same HP stat shown by /pet's Stats Chamber; not battle health.
      displayHp: points?.total.hp ?? null,
    };
  });
}

function corruptedEnemy(): BattleParticipantInput {
  const pool = getKithnaEggsForTime(getDeltaTime(new Date()).timeOfDay);

  if (!pool.length)
    throw new WildwoodError("No Wildwood encounters are available right now.");

  let roll = randomInt(
    pool.reduce((sum, species) => sum + species.rules.encounterWeight, 0),
  );

  const species = pool.find((entry) => {
    roll -= entry.rules.encounterWeight;
    return roll < 0;
  })!;

  const base = species.eggBaseStats;
  const iv = rollIV();
  const mp = maximumMp(base.mana + iv.mana);

  if (mp === null) {
    throw new WildwoodError(
      "Wildwood encounter Mana is unavailable."
    );
  }

  // First slice: a normal level-one Kith roll, with corruption as encounter metadata.
  return {
    id: randomUUID(),
    speciesId: species.id,
    name: `Corrupted ${species.evolution.hatchling}`,
    side: "enemy",
    row: "front",
    element: species.line,
    level: 1,
    mpMax: mp,
    mpCur: mp,
    hpMax: (base.hp + iv.hp) * 2,
    hpCur: (base.hp + iv.hp) * 2,
    atk: base.atk + iv.atk,
    def: base.def + iv.def,
    magi: base.magi + iv.magi,
    spd: Math.max(1, base.spd + iv.spd),
  };
}

export async function getWildwoodSession(
  userId: string,
): Promise<WildwoodSession> {
  const expeditionId = await activeExpedition(userId, false);
  const room = expeditionId ? await latestRoom(expeditionId) : null;

  await settleBattleResults(userId, room);
  await settleXp(userId, room);
  await settleQuest(userId, room);

  // An ongoing battle remains recoverable even if the party changed elsewhere.
  const team =
    room && payload(room).battle?.status === "active"
      ? []
      : await loadTeam(userId);

  return { team, room: view(room) };
}

export async function exploreWildwood(
  userId: string,
  request: WildwoodExploreRequest,
): Promise<WildwoodSession> {
  const expeditionId = await activeExpedition(userId, true);

  if (!expeditionId) throw new WildwoodError("No active expedition.");

  const previous = await latestRoom(expeditionId);

  if (previous && payload(previous).requestId === request.requestId)
    return getWildwoodSession(userId);

  if ((previous?.id ?? null) !== request.previousRoomId)
    throw new WildwoodError(
      "Wildwood changed in another tab. Reload before exploring.",
    );

  if (previous && payload(previous).battle?.status === "active")
    throw new WildwoodError(payload(previous).pveVersion === 1 ? "Finish your current battle before exploring." : "An unfinished legacy battle blocks exploration until encounter recovery is supported.");

  await settleBattleResults(userId, previous);
  await settleXp(userId, previous);
  await settleQuest(userId, previous);

  const team = await loadTeam(userId);

  if (!team.length || !team.some((pet) => pet.hpCur > 0))
    throw new WildwoodError("Your team needs a living Kith before exploring.");

  const chosen = new Map(
    request.formation.map((entry) => [entry.petId, entry.row]),
  );

  if (
    chosen.size !== team.length ||
    request.formation.length !== team.length ||
    team.some((pet) => !chosen.has(pet.id))
  )
    throw new WildwoodError("Your team changed. Reload your formation.");

  const wildwoodState = await getWildwoodState(userId);

  const quest = wildwoodState.quest;
  const foodQuest = wildwoodState.foodQuest;

  const event = selectProceduralEvent(0, true);

  let battleMultiplier = 1;

  if (event === "corrupted_battle") {
    const profile = await supabaseAdmin
      .from("profiles")
      .select("active_title")
      .eq("user_id", userId)
      .maybeSingle();

    if (profile.error) throw profile.error;

    battleMultiplier =
      profile.data?.active_title === "Alpha Pro" ? 1.05 : 1;
  }

  // Version-2 XP settlement supports party encounters.
  const partyCombat = process.env.WILDWOOD_PARTY_COMBAT_ENABLED !== "false";
  const living = request.formation.map(entry => team.find(pet => pet.id === entry.petId)!).filter(pet => pet.hpCur > 0);
  const players = living.slice(0, partyCombat ? 3 : 1).map(
    ({ imageUrl: _image, displayHp: _displayHp, ...pet }) => ({
      ...pet,
      row: chosen.get(pet.id)!,
    }),
  );

  const reserves = partyCombat ? living.slice(3, 4).map(
    ({ imageUrl: _image, displayHp: _displayHp, ...pet }) => ({ ...pet, row: chosen.get(pet.id)! }),
  ) : undefined;

  const battle =
    event === "corrupted_battle"
      ? createBattle(
          randomUUID(),
          [...players, corruptedEnemy()],
          battleMultiplier,
          30,
          reserves,
        )
      : null;

  const images = Object.fromEntries(team.map((pet) => [pet.id, pet.imageUrl]));
  // Roll once with the existing uniform catalog selector, before showing rarity.
  const discovery = event === "flavor"
    ? selectWildwoodDiscovery(getWildwoodDiscoveryCatalog()) : null;

  const data: RoomPayload = {
    version: 1,
    pveVersion: 1,
    revision: 0,
    requestId: request.requestId,
    battle,
    recordBattleStats: battle !== null,
    ...(battle ? { xpRewardVersion: partyCombat ? 2 as const : 1 as const, deltaRewardVersion: 1 as const } : {}),
    images,
    ...(discovery ? { discovery: { slug: discovery.slug, rarity: discovery.rarity } } : {}),

    message: battle
      ? "A corrupted Kith emerges from the brush!"
      : "The trees rustle softly around you.",

    questProgressTarget:
      battle && quest.status === "active"
        ? Math.min(quest.progress + 1, SOMETHINGS_AFOOT_TARGET)
        : null,

    foodQuestProgressTarget:
      battle && foodQuest.status === "active"
        ? Math.min(foodQuest.progress + 1, ASSANTI_FOOD_QUEST_TARGET)
        : null,
  };

  const inserted = await supabaseAdmin
    .from("wildwood_rooms")
    .insert({
      expedition_id: expeditionId,
      sequence_number: (previous?.sequence_number ?? 0) + 1,
      event_kind: event,
      event_payload: data,
      battle_id: battle?.id ?? null,
      status: battle?.status === "active" ? "unresolved" : "resolved",
      resolved_at: battle?.status === "active" ? null : new Date().toISOString(),
    })
    .select(roomColumns)
    .returns<Room[]>()
    .single();

  if (inserted.error) {
    if (inserted.error.code === "23505")
      throw new WildwoodError(
        "Another exploration was already processed. Reload Wildwood.",
      );

    throw inserted.error;
  }

  await settleBattleResults(userId, inserted.data);
  await settleXp(userId, inserted.data);
  await settleQuest(userId, inserted.data);

  return { team, room: view(inserted.data) };
}

export async function actInWildwood(
  userId: string,
  battleId: string,
  input: unknown,
): Promise<WildwoodSession> {
  const expeditionId = await activeExpedition(userId, false);
  const room = expeditionId ? await latestRoom(expeditionId) : null;

  if (!room || payload(room).battle?.id !== battleId)
    throw new WildwoodError("Battle not found.", 404);

  const data = payload(room);

  if (!data.battle) throw new WildwoodError("Battle not found.", 404);

  if (data.pveVersion !== 1) throw new WildwoodError("This legacy encounter requires recovery support; it has not been changed.");

  const ownedParticipants = [...data.battle.participants.filter(p => p.side === "player"), ...(data.battle.reserves ?? [])];
  const owned = await supabaseAdmin.from("pets").select("id").eq("user_id", userId).in("id", ownedParticipants.map(p => p.sourcePetId ?? p.id));
  if (owned.error) throw owned.error;
  if (ownedParticipants.some(p => !owned.data?.some(o => o.id === (p.sourcePetId ?? p.id)))) throw new WildwoodError("Battle participant ownership changed.", 403);

  const learnedSkills = await authorizeSpeciesSkill(userId, data.battle, input);
  const next = resolveBattleAction(data.battle, input, learnedSkills);

  const updated = await supabaseAdmin
    .from("wildwood_rooms")
    .update({
      event_payload: { ...data, revision: data.revision + 1, battle: next },
      status: next.status === "active" ? "unresolved" : "resolved",
      resolved_at: next.status === "active" ? null : new Date().toISOString(),
    })
    .eq("id", room.id)
    .eq("expedition_id", expeditionId)
    .eq("event_payload->>revision", String(data.revision))
    .select(roomColumns)
    .returns<Room[]>()
    .maybeSingle();

  if (updated.error) throw updated.error;

  if (!updated.data)
    throw new WildwoodError(
      "That turn was already processed. Reload the battle.",
    );

  await settleBattleResults(userId, updated.data);
  await settleXp(userId, updated.data);
  await settleQuest(userId, updated.data);

  return { team: [], room: view(updated.data) };
}
