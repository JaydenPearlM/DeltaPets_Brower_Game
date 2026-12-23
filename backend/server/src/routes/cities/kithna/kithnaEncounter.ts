// ========================================
// routes/cities/kithna/kithnaEncounter.ts
// Roam encounter: player may find a Kithna non-starter egg while
// navigating between pages. Alpha scope only.
// ========================================

import { Router, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { registryExchangeRouter } from "./registryExchange";
import { getWildwoodState } from "./wildwoodState";
import { randomInt as cryptoRandomInt } from "node:crypto";
import { requireUser, type AuthedRequest } from "../../../middleware/auth";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { logger } from "../../../lib/logger";
import { getDeltaTime } from "../../../lib/deltaTime";
import { rollIV } from "../../../lib/stats/individualValues";
import { HATCH_ALLOCATION_POINTS } from "../../routePets/petsType";
import { awardXpToActivePet } from "../../../pets/petProgression";
import { insertBaseStats, fetchTotalPoints } from "../../routePets/petsStats";
import {
  getKithnaEggsForTime,
  type KithnaNonStarterSpecies,
} from "../../../shared/pets/species/kithna-species";
import { rollNonStarterEggQuality } from "../../../shared/pets/eggQualityRoll";
import {
  isVoidborneLine,
  VOIDBORNE_ENCOUNTER_CHANCE_PERMILLE,
} from "../../../shared/pets/species/voidborne";
import {
  VELUNE_ELIGIBLE_LOCATION_KEYS,
  VELUNE_SIGHTING_CHANCE_PERCENT,
  VELUNE_SIGHTING_MESSAGES,
} from "../../../shared/pets/species/legendary-species";

export const kithnaRouter = Router();
kithnaRouter.use("/registry", registryExchangeRouter);

const ALIUNE_SIGNAL_QUEST_KEY = "aliune_signal_test";
const ALIUNE_SIGNAL_QUEST_TARGET = 5;

// ============================================================
// GET /api/kithna/aliune-signal/quest
//
// Returns the authenticated player's Aliune Signal quest state.
// If no quest row exists yet, the quest is available to accept.
// ============================================================
kithnaRouter.get(
  "/aliune-signal/quest",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user!.id;

      const { data: quest, error } = await supabaseAdmin
        .from("player_quests")
        .select(
          "quest_key, status, progress, target, accepted_at, completed_at, reward_claimed_at",
        )
        .eq("user_id", userId)
        .eq("quest_key", ALIUNE_SIGNAL_QUEST_KEY)
        .maybeSingle();

      if (error) throw error;

      if (!quest) {
        return res.json({
          quest_key: ALIUNE_SIGNAL_QUEST_KEY,
          status: "available",
          progress: 0,
          target: ALIUNE_SIGNAL_QUEST_TARGET,
          accepted_at: null,
          completed_at: null,
          reward_claimed_at: null,
        });
      }

      return res.json(quest);
    } catch (err: unknown) {
      logger.error("[kithna/aliune-signal/quest] failed", err);

      return res.status(500).json({
        error: "Unable to load Aliune Signal quest.",
      });
    }
  },
);

// Alpha tuning. Move to game_config later if this needs to be adjustable
// without a redeploy.
const ROAM_FIND_CHANCE_PERCENT = 45;
const MERCHANT_FIND_CHANCE_PERCENT = 15;
const ROAM_COOLDOWN_MS = 60_000; // 60 seconds between rolls per user

// Lost Kith Registry tuning.
const LOST_REGISTRY_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours to recover

const RECOVERY_BASE_DOTS = 150;
const RECOVERY_DOTS_PER_LEVEL = 40;
const RECOVERY_DOTS_PER_STAT_POINT = 3;
const RECOVERY_MAX_BOND_DISCOUNT = 0.5; // up to 50% off at bond 100

const RECOVERY_BASE_CRYSTALS = 3;
const RECOVERY_CRYSTALS_PER_LEVELS = 5; // +1 crystal every 5 levels

async function computeRecoveryCost(pet: {
  id: string;
  level?: number | null;
  bond?: number | null;
}) {
  const level = Math.max(1, pet.level ?? 1);
  const bond = Math.max(0, Math.min(100, pet.bond ?? 0));

  const pointsResult = await fetchTotalPoints(pet.id);
  const totalPoints = pointsResult?.total_points ?? 17;

  const rawDots =
    RECOVERY_BASE_DOTS +
    level * RECOVERY_DOTS_PER_LEVEL +
    totalPoints * RECOVERY_DOTS_PER_STAT_POINT;

  const bondDiscount = (bond / 100) * RECOVERY_MAX_BOND_DISCOUNT;
  const dots = Math.max(1, Math.round(rawDots * (1 - bondDiscount)));

  const crystals =
    RECOVERY_BASE_CRYSTALS + Math.floor(level / RECOVERY_CRYSTALS_PER_LEVELS);

  return { dots, crystals };
}

// In-memory cooldown tracker. Alpha-only, same pattern as the battle store
// in battlePve.ts, resets on server restart, fine for a handful of testers.
const lastRoamAttemptByUser = new Map<string, number>();

// ============================================================
// POST /api/kithna/velune/roam
//
// Durable, server-controlled Legendary sighting roll. The database function
// serializes requests per account and creates the egg and completion state in
// one transaction. A local-only forceOutcome switch keeps each branch
// testable without exposing a production reward override.
// ============================================================
kithnaRouter.post(
  "/velune/roam",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const locationKey = String(req.body?.locationKey ?? "").trim();

      if (
        !VELUNE_ELIGIBLE_LOCATION_KEYS.includes(
          locationKey as (typeof VELUNE_ELIGIBLE_LOCATION_KEYS)[number],
        )
      ) {
        return res.json({
          attempted: false,
          sighted: false,
          egg_awarded: false,
          reason: "ineligible_location",
          retry_after_ms: 0,
          egg_id: null,
          message: null,
        });
      }

      const requestedOutcome =
        process.env.NODE_ENV === "development" && typeof req.body?.forceOutcome === "string"
          ? req.body.forceOutcome.trim()
          : "";
      const forceOutcome =
        requestedOutcome === "none" || requestedOutcome === "sighting" || requestedOutcome === "egg"
          ? requestedOutcome
          : null;

      let sightingRoll =
        cryptoRandomInt(100) < VELUNE_SIGHTING_CHANCE_PERCENT ? 0 : 99;
      let eggRoll = cryptoRandomInt(100);

      if (forceOutcome === "none") {
        sightingRoll = 99;
      } else if (forceOutcome === "sighting") {
        sightingRoll = 0;
        eggRoll = 99;
      } else if (forceOutcome === "egg") {
        sightingRoll = 0;
        eggRoll = 0;
      }

      const { data, error } = await supabaseAdmin.rpc("roll_velune_encounter", {
        p_user_id: userId,
        p_location_key: locationKey,
        p_sighting_roll: sightingRoll,
        p_egg_roll: eggRoll,
        p_bypass_cooldown: forceOutcome !== null,
      });

      if (error) throw error;

      const result = Array.isArray(data) ? data[0] : data;

      if (!result) {
        throw new Error("Velune encounter returned no result.");
      }

      const sighted = Boolean(result.sighted);
      const eggAwarded = Boolean(result.egg_awarded);

      const message = sighted
        ? VELUNE_SIGHTING_MESSAGES[
            cryptoRandomInt(VELUNE_SIGHTING_MESSAGES.length)
          ]
        : null;

      if (sighted) {
        logger.info("[kithna/velune] sighting", {
          userId,
          locationKey,
          eggAwarded,
          eggId: result.egg_id ?? null,
        });
      }

      return res.json({
        attempted: Boolean(result.attempted),
        sighted,
        egg_awarded: eggAwarded,
        reason: result.reason ?? null,
        retry_after_ms: Number(result.retry_after_ms ?? 0),
        egg_id: result.egg_id ?? null,
        message,
      });
    } catch (err: any) {
      logger.error("[kithna/velune] failed", err);

      return res.status(500).json({
        error: "Velune encounter failed.",
      });
    }
  },
);

type PendingKithnaEncounter = {
  wildwoodRoomId?: string;
  encounterId?: string;
  species: KithnaNonStarterSpecies;
  eggQuality: Awaited<ReturnType<typeof rollNonStarterEggQuality>>;
  timeOfDay: "day" | "night";
};

const pendingRoamEncounterByUser = new Map<string, PendingKithnaEncounter>();

export function discardPendingWildwoodEgg(userId: string) {
  if (pendingRoamEncounterByUser.get(userId)?.wildwoodRoomId)
    pendingRoamEncounterByUser.delete(userId);
}

function pickRandomSpecies(
  pool: KithnaNonStarterSpecies[],
): KithnaNonStarterSpecies {
  const voidborneSpecies = pool.find((species) =>
    isVoidborneLine(species.line),
  );

  if (
    voidborneSpecies &&
    cryptoRandomInt(1000) < VOIDBORNE_ENCOUNTER_CHANCE_PERMILLE
  ) {
    return voidborneSpecies;
  }

  const standardPool = pool.filter((species) => !isVoidborneLine(species.line));

  const totalWeight = standardPool.reduce(
    (sum, species) => sum + species.rules.encounterWeight,
    0,
  );

  let roll = cryptoRandomInt(totalWeight);

  for (const species of standardPool) {
    roll -= species.rules.encounterWeight;

    if (roll < 0) {
      return species;
    }
  }

  return standardPool[standardPool.length - 1];
}

// ============================================================
// POST /api/kithna/roam
//
// Call this on client-side page navigation. Rolls a chance to find
// a Kithna non-starter egg. Cooldown gated per user, in memory.
// ============================================================
kithnaRouter.post(
  "/roam",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const now = Date.now();

      const origin = z.object({ wildwoodRoomId: z.uuid().optional() }).safeParse(req.body ?? {});
      if (!origin.success) return res.status(400).json({ error: "Invalid encounter location." });
      const wildwoodRoomId = origin.data.wildwoodRoomId;
      if (wildwoodRoomId) {
        const state = await getWildwoodState(userId);
        if (!state.expedition) return res.status(409).json({ error: "No active Wildwood visit." });
        const { data: room, error } = await supabaseAdmin.from("wildwood_rooms")
          .select("id, event_kind, status, event_payload")
          .eq("id", wildwoodRoomId).eq("expedition_id", state.expedition.id).maybeSingle();
        if (error) throw error;
        if (!room || room.status !== "resolved" || room.event_payload?.battle !== null)
          return res.status(409).json({ error: "No completed Wildwood discovery is available." });
        if (room.event_payload?.eggTreasure || room.event_payload?.eggTreasureClosed)
          return res.json({ found: false, reason: "no_find" });
      }

      const pendingEncounter = pendingRoamEncounterByUser.get(userId);

      if (pendingEncounter) {
        if (pendingEncounter.wildwoodRoomId !== wildwoodRoomId)
          return res.status(409).json({ error: "Finish or leave the previous egg encounter first." });
        return res.json({
          found: true,
          egg_name: pendingEncounter.species.evolution.egg,
          egg_visual: pendingEncounter.species.eggVisual,
          time_of_day: pendingEncounter.timeOfDay,
        });
      }

      const lastAttempt = lastRoamAttemptByUser.get(userId) ?? 0;

      if (now - lastAttempt < ROAM_COOLDOWN_MS) {
        return res.json({
          found: false,
          reason: "cooldown",
          retry_after_ms: ROAM_COOLDOWN_MS - (now - lastAttempt),
        });
      }

      lastRoamAttemptByUser.set(userId, now);

      // Block encounters until the player has at least one hatched pet.
      const { data: hatchedPets, error: hatchedError } = await supabaseAdmin
        .from("pets")
        .select("id")
        .eq("user_id", userId)
        .neq("stage", "egg")
        .eq("ran_away", false)
        .limit(1);

      if (hatchedError) {
        if (wildwoodRoomId) throw hatchedError;
        logger.error("[kithna/roam] hatch check failed", hatchedError);

        return res.json({
          found: false,
          reason: "no_find",
        });
      }

      if (!hatchedPets || hatchedPets.length === 0) {
        return res.json({
          found: false,
          reason: "no_hatched_pet",
        });
      }

      const roll = cryptoRandomInt(100);

      if (roll >= ROAM_FIND_CHANCE_PERCENT) {
        return res.json({
          found: false,
          reason: "no_find",
        });
      }

      const timeOfDay = getDeltaTime(new Date(now)).timeOfDay;
      const pool = getKithnaEggsForTime(timeOfDay);

      if (!pool.length) {
        logger.error("[kithna/roam] no species configured for time", {
          timeOfDay,
        });

        return res.json({
          found: false,
          reason: "no_pool",
        });
      }

      const species = pickRandomSpecies(pool);

      const eggQuality = await rollNonStarterEggQuality(
        species.rarity ?? "common",
        isVoidborneLine(species.line),
      );

      pendingRoamEncounterByUser.set(userId, {
        wildwoodRoomId,
        encounterId: randomUUID(),
        species,
        eggQuality,
        timeOfDay,
      });

      logger.info("[kithna/roam] egg encounter found", {
        userId,
        speciesId: species.id,
        timeOfDay,
      });

      return res.json({
        found: true,
        egg_name: species.evolution.egg,
        egg_visual: species.eggVisual,
        time_of_day: timeOfDay,
      });
    } catch (err: any) {
      logger.error("[kithna/roam] failed", err);

      return res.status(500).json({
        error: "Roam failed.",
      });
    }
  },
);

// ============================================================
// POST /api/kithna/roam/take
//
// Accepts the current pending Kithna egg encounter and creates the
// egg in the player's storage.
// ============================================================
kithnaRouter.post(
  "/roam/take",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const pendingEncounter = pendingRoamEncounterByUser.get(userId);

      if (!pendingEncounter) {
        return res.status(409).json({
          error: "No Kithna egg is waiting.",
        });
      }

      const { species, eggQuality, timeOfDay } = pendingEncounter;

      if (pendingEncounter.wildwoodRoomId) {
        const { data, error } = await supabaseAdmin.rpc("hold_wildwood_egg", {
          p_user_id: userId, p_room_id: pendingEncounter.wildwoodRoomId,
          p_encounter_id: pendingEncounter.encounterId,
          p_egg: {
            origin_region: "Kithna", origin_location: "Wildwood",
            acquisition_method: "wildwood", egg_iv: rollIV(HATCH_ALLOCATION_POINTS),
            name: species.evolution.egg, species: species.id, rarity: species.rarity, line: species.line,
            pending_hatch_minutes: species.rules.hatchMinutes?.min ?? eggQuality.hatch_minutes,
            hatch_time_alignment: timeOfDay, growth_strong_stats: eggQuality.growth_strong_stats,
            growth_weak_stat: eggQuality.growth_weak_stat, passive_trait_id: eggQuality.passive_trait_id,
            passive_trait_key: eggQuality.passive_trait_key, mutation_capacity: eggQuality.mutation_capacity,
          },
          p_base_stats: species.eggBaseStats, p_xp: species.findXpReward,
        });
        if (error) throw error;
        if (data?.success !== true || data.held !== true)
          return res.status(409).json({ error: "This Wildwood egg is no longer available." });
        pendingRoamEncounterByUser.delete(userId);
        return res.json({ taken: true, held: true, egg_id: data.encounterId,
          egg_name: species.evolution.egg, location: "treasure", xp_awarded: data.xp_awarded });
      }

      pendingRoamEncounterByUser.delete(userId);

      const eggRecord = {
          user_id: userId,
          name: species.evolution.egg,
          species: species.id,
          rarity: species.rarity,
          line: species.line,
          stage: "egg",
          energy: 100,
          hatch_ends_at: null,
          pending_hatch_minutes:
            species.rules.hatchMinutes?.min ?? eggQuality.hatch_minutes,
          is_active: false,
          location: "storage",
          hatch_time_alignment: timeOfDay,
          growth_strong_stats: eggQuality.growth_strong_stats,
          growth_weak_stat: eggQuality.growth_weak_stat,
          passive_trait_id: eggQuality.passive_trait_id,
          passive_trait_key: eggQuality.passive_trait_key,
          mutation_capacity: eggQuality.mutation_capacity,
      };
      const insertEgg = (row: typeof eggRecord) => supabaseAdmin.from("pets").insert(row).select("*").single();
      const regionalEgg = { ...eggRecord, origin_region: "Kithna", acquisition_method: "roam",
        egg_iv: rollIV(HATCH_ALLOCATION_POINTS) };
      let inserted = await insertEgg(regionalEgg);
      // Before migration, PostgREST rejects unknown columns before executing the insert.
      if (inserted.error?.code === "PGRST204" && /egg_iv|origin_region|acquisition_method/.test(inserted.error.message))
        inserted = await insertEgg(eggRecord);
      const { data: insertedPet, error: insertError } = inserted;

      if (insertError) {
        // Only retry a confirmed rejection. A transport failure may follow a committed insert.
        if (/^(?:23[A-Z0-9]{3}|40001|40P01|42501|P0001|PGRST204)$/.test(insertError.code)
          && !pendingRoamEncounterByUser.has(userId)) {
          pendingRoamEncounterByUser.set(userId, pendingEncounter);
        }

        logger.error("[kithna/roam/take] pet insert failed", insertError);

        return res.status(500).json({
          error: "Failed to add the egg.",
        });
      }

      try {
        await insertBaseStats(insertedPet.id, species.eggBaseStats);
      } catch (statsError: unknown) {
        logger.error("[kithna/roam/take] insertBaseStats failed", statsError);
        try {
          const { data: removed, error: rollbackError } = await supabaseAdmin
            .from("pets").delete()
            .eq("id", insertedPet.id)
            .eq("user_id", userId)
            .eq("stage", "egg")
            .eq("location", "storage")
            .select("id").maybeSingle();

          if (rollbackError || !removed || removed.id !== insertedPet.id) {
            logger.error("[kithna/roam/take] egg rollback unconfirmed", rollbackError ?? { petId: insertedPet.id });
          } else if (!pendingRoamEncounterByUser.has(userId)) {
            pendingRoamEncounterByUser.set(userId, pendingEncounter);
          }
        } catch (rollbackError) {
          logger.error("[kithna/roam/take] egg rollback unconfirmed", rollbackError);
        }

        return res.status(500).json({
          error: "Failed to insert egg base stats",
        });
      }

      let xpAwarded = 0;
      try {
        const award = await awardXpToActivePet(userId, species.findXpReward);
        xpAwarded = award?.amount ?? 0;
      } catch (xpError) {
        logger.error("[kithna/roam/take] XP grant failed", xpError);
      }

      logger.info("[kithna/roam/take] egg taken", {
        userId,
        petId: insertedPet.id,
        speciesId: species.id,
        timeOfDay,
      });

      return res.json({
        taken: true,
        egg_id: insertedPet.id,
        egg_name: species.evolution.egg,
        location: "storage",
        xp_awarded: xpAwarded,
      });
    } catch (err: any) {
      logger.error("[kithna/roam/take] failed", err);

      return res.status(500).json({
        error: pendingRoamEncounterByUser.get(req.user!.id)?.wildwoodRoomId
          ? "Could not confirm the Wildwood egg. Please retry."
          : "Taking the egg failed.",
      });
    }
  },
);

// ============================================================
// POST /api/kithna/roam/leave
//
// Declines the current pending encounter without creating an egg.
// ============================================================
kithnaRouter.post(
  "/roam/leave",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;

    pendingRoamEncounterByUser.delete(userId);

    logger.info("[kithna/roam/leave] egg left", {
      userId,
    });

    return res.json({
      left: true,
    });
  },
);

// ============================================================
// GET /api/kithna/lost-registry
//
// Lists the current user's runaway pets still inside the 48 hour
// recovery window, each with a computed recovery cost. Independent of
// team size, this fires whenever any pet has run away, not just when
// every pet is gone.
// ============================================================
kithnaRouter.get(
  "/lost-registry",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const now = Date.now();

      const cutoff = new Date(now - LOST_REGISTRY_WINDOW_MS).toISOString();

      const { data, error } = await supabaseAdmin
        .from("pets")
        .select("id, name, species, line, level, bond, stage, runaway_at")
        .eq("user_id", userId)
        .eq("ran_away", true)
        .gte("runaway_at", cutoff)
        .order("runaway_at", {
          ascending: true,
        });

      if (error) throw error;

      const pets = data ?? [];

      const entries = await Promise.all(
        pets.map(async (pet: any) => {
          const cost = await computeRecoveryCost(pet);

          const runawayAtMs = new Date(pet.runaway_at).getTime();

          const expiresAtMs = runawayAtMs + LOST_REGISTRY_WINDOW_MS;

          return {
            pet_id: pet.id,
            name: pet.name,
            species: pet.species,
            line: pet.line,
            level: pet.level,
            bond: pet.bond,
            stage: pet.stage,
            runaway_at: pet.runaway_at,
            expires_at: new Date(expiresAtMs).toISOString(),
            hours_remaining: Math.max(
              0,
              Math.round((expiresAtMs - now) / (60 * 60 * 1000)),
            ),
            dots_cost: cost.dots,
            crystals_cost: cost.crystals,
          };
        }),
      );

      return res.json({
        entries,
      });
    } catch (err: any) {
      logger.error("[kithna/lost-registry] failed", err);

      return res.status(500).json({
        error: "Failed to load lost registry.",
      });
    }
  },
);

// ============================================================
// POST /api/kithna/lost-registry/recover
//
// Recovers a specific runaway pet if it's still inside the window and
// the user can afford it in the chosen currency. Kith restoration and
// wallet deduction are atomic in recover_runaway_pet_with_payment.
// ============================================================
kithnaRouter.post(
  "/lost-registry/recover",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user!.id;

      const petId = String(req.body?.petId ?? "").trim();

      const currency = req.body?.currency === "crystals" ? "crystals" : "dots";

      if (!petId) {
        return res.status(400).json({
          error: "petId is required.",
        });
      }

      const { data: pet, error: petError } = await supabaseAdmin
        .from("pets")
        .select("id, user_id, level, bond, ran_away, runaway_at")
        .eq("id", petId)
        .eq("user_id", userId)
        .maybeSingle();

      if (petError) throw petError;

      if (!pet) {
        return res.status(404).json({
          error: "That Delta was not found.",
        });
      }

      if (!pet.ran_away || !pet.runaway_at) {
        return res.status(400).json({
          error: "That Delta has not run away.",
        });
      }

      const runawayAtMs = new Date(pet.runaway_at).getTime();

      if (Date.now() - runawayAtMs >= LOST_REGISTRY_WINDOW_MS) {
        return res.status(400).json({
          error: "The recovery window for that Delta has expired.",
        });
      }

      const cost = await computeRecoveryCost(pet);

      const amount = currency === "crystals" ? cost.crystals : cost.dots;

      const { data: recoveryRows, error: recoveryError } =
        await supabaseAdmin.rpc("recover_runaway_pet_with_payment", {
          p_user_id: userId,
          p_pet_id: petId,
          p_dots: currency === "dots" ? amount : 0,
          p_crystals: currency === "crystals" ? amount : 0,
        });

      if (recoveryError) {
        if (recoveryError.message === "Not enough recovery currency.") {
          return res.status(400).json({
            error: `Not enough ${currency} to recover this Delta.`,
          });
        }
        if (recoveryError.code === "P0001" && [
          "That Delta was not found.", "That Delta has not run away.",
          "The recovery window for that Delta has expired.",
          "Kith storage is full. Make room before continuing.",
        ].includes(recoveryError.message)) {
          return res.status(409).json({ error: recoveryError.message });
        }
        throw recoveryError;
      }

      const recovery = Array.isArray(recoveryRows)
        ? recoveryRows[0]
        : recoveryRows;

      if (!recovery) {
        throw new Error("Recovery completed without a destination.");
      }

      const rawPartySlot = Number(recovery.party_slot ?? 0);

      const assignedPartySlot =
        Number.isInteger(rawPartySlot) && rawPartySlot >= 1 && rawPartySlot <= 4
          ? rawPartySlot
          : null;

      const destination: "party" | "storage" =
        recovery.destination === "party" ? "party" : "storage";

      const message =
        typeof recovery.message === "string" && recovery.message.trim()
          ? recovery.message
          : destination === "party"
            ? "Pet has returned home, stats all care maxed."
            : "Pet has returned to storage, stats all care maxed.";

      logger.info("[kithna/lost-registry] pet recovered", {
        userId,
        petId,
        currency,
        amount,
        destination,
        partySlot: assignedPartySlot,
      });

      return res.json({
        success: true,
        pet_id: petId,
        currency,
        amount,
        destination,
        party_slot: assignedPartySlot,
        message,
      });
    } catch (err: any) {
      logger.error("[kithna/lost-registry/recover] failed", err);

      return res.status(500).json({
        error: "Could not recover this Kith. Please refresh the Registry and try again.",
      });
    }
  },
);
