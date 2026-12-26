import { calculateDamage, calculateMend } from "../../battle/battleMath";
import { Router } from "express";
import { z } from "zod";
import type { Response } from "express";
import { randomUUID } from "crypto";
import { requireUser, type AuthedRequest } from "../../middleware/auth";
import { supabaseAdmin } from "../../lib/supabaseAdmin";
import { logger } from "../../lib/logger";
import { VELUNE } from "../../shared/pets/species/legendary-species";
import { findPetSpeciesById } from "../../shared/pets/species/all-species";
import { fetchTeamPoints } from "../routePets/petsStats";

type BattleElement =
  | "fire"
  | "water"
  | "earth"
  | "air"
  | "ice"
  | "storm"
  | "light"
  | "shadow";

type BattleSide = "player" | "enemy";

type BattleUnit = {
  id: string;
  sourcePetId?: string;
  side: BattleSide;
  name: string;
  element: BattleElement;
  level: number;
  hpMax: number;
  hpCur: number;
  atk: number;
  def: number;
  spd: number;
  magi: number;
  turnMeter: number;
  guarding: boolean;
  status: {
    burn?: number;
    slow?: number;
    exposed?: number;
    weakened?: number;
    stunned?: number;
  };
};

type BattleState = {
  id: string;
  userId: string;
  mode: "pve";
  status: "active" | "victory" | "defeat";
  round: number;
  autoMode: boolean;
  activeUnitId: string | null;
  playerTeam: BattleUnit[];
  enemyTeam: BattleUnit[];
  mendMultiplier: number;
  log: string[];
  createdAt: string;
  updatedAt: string;
};

const playerActionSchema = z.object({
  action: z.enum(["basic_attack", "guard", "skill"]),
  actorId: z.string().min(1),
  targetId: z.string().min(1).optional(),
  skillId: z.enum(["element_strike", "mend", "weaken"]).optional(),
});
type PlayerActionBody = z.infer<typeof playerActionSchema>;

const battleStore = new Map<string, BattleState>();

const BATTLE_TTL_MS = 30 * 60 * 1000;

setInterval(
  () => {
    const now = Date.now();

    for (const [battleId, battle] of battleStore.entries()) {
      const updatedAt = new Date(battle.updatedAt).getTime();

      if (now - updatedAt > BATTLE_TTL_MS) {
        battleStore.delete(battleId);
      }
    }
  },
  5 * 60 * 1000,
);

const MAX_BATTLE_LOG_ENTRIES = 50;
const MAX_ADVANCE_BATTLE_DEPTH = 200;

export const battlePveRouter = Router();

// Single named alpha enemy. Placeholder name, plain string, safe to rename
// anytime. Replaces the previous random "Wild Kith N" generic placeholder
// so PVE battles have one real, consistent opponent for alpha.
const ALPHA_ENEMY_NAME = "Rustfang";
const ALPHA_ENEMY_ELEMENT: BattleElement = "shadow";

const ELEMENTS: BattleElement[] = [
  "fire",
  "water",
  "earth",
  "air",
  "ice",
  "storm",
  "light",
  "shadow",
];

function clampHp(value: number, max: number) {
  return Math.max(0, Math.min(max, value));
}

function isAlive(unit: BattleUnit) {
  return unit.hpCur > 0;
}

function allUnits(state: BattleState) {
  return [...state.playerTeam, ...state.enemyTeam];
}

function getLivingUnits(state: BattleState, side: BattleSide) {
  return allUnits(state).filter((unit) => unit.side === side && isAlive(unit));
}

function getEnemySide(side: BattleSide): BattleSide {
  return side === "player" ? "enemy" : "player";
}

function applyStartOfTurnEffects(state: BattleState, unit: BattleUnit) {
  unit.guarding = false;

  if (unit.status.burn && unit.status.burn > 0) {
    const burnDamage = Math.max(1, Math.round(unit.hpMax * 0.06));
    unit.hpCur = clampHp(unit.hpCur - burnDamage, unit.hpMax);
    unit.status.burn -= 1;

    state.log.push(`${unit.name} takes ${burnDamage} burn damage.`);
  }

  for (const key of ["slow", "exposed", "weakened", "stunned"] as const) {
    if (unit.status[key] && unit.status[key]! > 0) {
      unit.status[key]! -= 1;

      if (unit.status[key]! <= 0) {
        delete unit.status[key];
      }
    }
  }
}

function pickNextUnit(state: BattleState) {
  if (state.status !== "active") return null;

  const living = allUnits(state).filter(isAlive);

  while (true) {
    for (const unit of living) {
      const speedPenalty = unit.status.slow ? 0.65 : 1;
      unit.turnMeter += Math.max(5, unit.spd * speedPenalty);
    }

    const ready = living
      .filter((unit) => unit.turnMeter >= 100)
      .sort((a, b) => b.turnMeter - a.turnMeter || b.spd - a.spd)[0];

    if (ready) {
      ready.turnMeter = 0;
      return ready;
    }
  }
}

function trimBattleLog(state: BattleState) {
  if (state.log.length > MAX_BATTLE_LOG_ENTRIES) {
    state.log = state.log.slice(-MAX_BATTLE_LOG_ENTRIES);
  }
}

function checkBattleEnd(state: BattleState) {
  const playersAlive = getLivingUnits(state, "player").length > 0;
  const enemiesAlive = getLivingUnits(state, "enemy").length > 0;

  if (!enemiesAlive) {
    state.status = "victory";
    state.activeUnitId = null;
    state.log.push("Victory! Enemy team defeated.");
  }

  if (!playersAlive) {
    state.status = "defeat";
    state.activeUnitId = null;
    state.log.push("Defeat. Your team was knocked out.");
  }
}

function advanceBattle(state: BattleState, depth = 0) {
  checkBattleEnd(state);
  if (state.status !== "active") return;

  if (depth >= MAX_ADVANCE_BATTLE_DEPTH) {
    state.status = "defeat";
    state.activeUnitId = null;
    state.updatedAt = new Date().toISOString();
    state.log.push("Battle stopped after too many automatic turns.");
    return;
  }

  let next = pickNextUnit(state);

  if (!next) return;

  applyStartOfTurnEffects(state, next);
  checkBattleEnd(state);

  if (state.status !== "active") return;

  if (!isAlive(next)) {
    advanceBattle(state, depth + 1);
    return;
  }

  if (next.status.stunned && next.status.stunned > 0) {
    state.log.push(`${next.name} is stunned and loses their turn.`);
    next.status.stunned -= 1;
    advanceBattle(state, depth + 1);
    return;
  }

  state.activeUnitId = next.id;
  state.updatedAt = new Date().toISOString();

  if (next.side === "enemy" || state.autoMode) {
    runAiTurn(state, next);
    advanceBattle(state, depth + 1);
  }
}

function getUnitById(state: BattleState, unitId: string) {
  return allUnits(state).find((unit) => unit.id === unitId) ?? null;
}

function getDefaultTarget(state: BattleState, actor: BattleUnit) {
  const enemies = getLivingUnits(state, getEnemySide(actor.side));
  return enemies.sort((a, b) => a.hpCur - b.hpCur)[0] ?? null;
}

function performBasicAttack(
  state: BattleState,
  actor: BattleUnit,
  target: BattleUnit,
) {
  const damage = calculateDamage({
    attacker: actor,
    defender: target,
    power: 1,
  });

  target.hpCur = clampHp(target.hpCur - damage, target.hpMax);

  state.log.push(`${actor.name} attacks ${target.name} for ${damage} damage.`);
}

function performGuard(state: BattleState, actor: BattleUnit) {
  actor.guarding = true;
  state.log.push(`${actor.name} guards and braces for impact.`);
}

function performSkill(
  state: BattleState,
  actor: BattleUnit,
  target: BattleUnit,
  skillId: PlayerActionBody["skillId"],
) {
  if (skillId === "mend") {
    const allyTarget = target.side === actor.side ? target : actor;
    const heal = calculateMend(
      actor.magi,
      actor.level,
      actor.side === "player" ? state.mendMultiplier : 1,
    );
    allyTarget.hpCur = clampHp(allyTarget.hpCur + heal, allyTarget.hpMax);
    state.log.push(`${actor.name} mends ${allyTarget.name} for ${heal} HP.`);
    return;
  }

  if (skillId === "weaken") {
    target.status.weakened = 2;
    target.status.exposed = 1;
    state.log.push(`${actor.name} weakens ${target.name}.`);
    return;
  }

  const damage = calculateDamage({
    attacker: actor,
    defender: target,
    power: 1.25,
    useMagi: true,
    elemental: true,
  });

  target.hpCur = clampHp(target.hpCur - damage, target.hpMax);

  if (actor.element === "fire") target.status.burn = 2;
  if (actor.element === "water" || actor.element === "ice")
    target.status.slow = 2;
  if (actor.element === "storm")
    target.turnMeter = Math.max(0, target.turnMeter - 25);
  if (actor.element === "shadow") target.status.weakened = 2;
  if (actor.element === "light")
    actor.hpCur = clampHp(actor.hpCur + Math.round(damage * 0.25), actor.hpMax);

  state.log.push(
    `${actor.name} uses Element Strike on ${target.name} for ${damage} damage.`,
  );
}

function runAiTurn(state: BattleState, actor: BattleUnit) {
  const enemies = getLivingUnits(state, getEnemySide(actor.side));
  const allies = getLivingUnits(state, actor.side);

  if (!isAlive(actor) || enemies.length === 0) return;

  const lowAlly = allies.find((ally) => ally.hpCur / ally.hpMax <= 0.35);

  if (actor.magi >= actor.atk && lowAlly && actor.side === "player") {
    performSkill(state, actor, lowAlly, "mend");
    return;
  }

  const target = enemies.sort((a, b) => a.hpCur - b.hpCur)[0];

  if (actor.hpCur / actor.hpMax <= 0.25 && actor.def >= actor.atk) {
    performGuard(state, actor);
    return;
  }

  if (actor.magi >= actor.atk && lowAlly && actor.side === "enemy") {
    performSkill(state, actor, lowAlly, "mend");
    return;
  }

  performBasicAttack(state, actor, target);
}

function createEnemyTeam(playerLevelAverage: number): BattleUnit[] {
  // Alpha scope: exactly one named enemy per battle, not a randomized
  // team of four. See ALPHA_ENEMY_NAME / ALPHA_ENEMY_ELEMENT above.
  const level = Math.max(1, playerLevelAverage);

  return [
    {
      id: `enemy-1-${randomUUID()}`,
      side: "enemy",
      name: ALPHA_ENEMY_NAME,
      element: ALPHA_ENEMY_ELEMENT,
      level,
      hpMax: 24 + level * 6,
      hpCur: 24 + level * 6,
      atk: 6 + level * 2,
      def: 5 + level * 2,
      spd: 5 + level * 2,
      magi: 5 + level * 2,
      turnMeter: 0,
      guarding: false,
      status: {},
    },
  ];
}

function normalizePetToBattleUnit(
  pet: { id: string; name: string | null; level: number; hp_cur: number },
  index: number,
  element: BattleElement,
  points: { hp_display: number; total: Pick<BattleUnit, "atk" | "def" | "spd" | "magi"> },
): BattleUnit {
  return {
    id: `player-${index + 1}-${pet.id}`,
    sourcePetId: pet.id,
    side: "player",
    name: pet.name ?? `Kith ${index + 1}`,
    element,
    level: pet.level,
    hpMax: points.hp_display,
    hpCur: clampHp(pet.hp_cur, points.hp_display),
    atk: points.total.atk,
    def: points.total.def,
    spd: points.total.spd,
    magi: points.total.magi,
    turnMeter: 0,
    guarding: false,
    status: {},
  };
}

/**
 * POST /api/battle/pve/start
 *
 * Body:
 * {
 *   "petIds": ["uuid1", "uuid2", "uuid3", "uuid4"]
 * }
 */
battlePveRouter.post(
  "/start",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const petIds = Array.isArray(req.body?.petIds) ? req.body.petIds : [];

      if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      if (petIds.length < 1 || petIds.length > 4) {
        return res.status(400).json({
          error: "PVE battles require 1 to 4 petIds.",
        });
      }

      if (!z.array(z.string().uuid()).safeParse(petIds).success ||
          new Set(petIds.map((id: string) => id.toLowerCase())).size !== petIds.length) {
        return res.status(400).json({ error: "Invalid pet IDs." });
      }

      const { data: pets, error } = await supabaseAdmin
        .from("pets")
        .select(
          "id, name, stage, ran_away, level, hp_cur, line, species, passive_trait_id, passive_trait_key, growth_strong_stats, growth_weak_stat",
        )
        .eq("user_id", userId)
        .in("id", petIds);

      if (error) {
        throw error;
      }

      if (!pets || pets.length !== petIds.length) {
        return res.status(404).json({
          error: "One or more pets were not found for this user.",
        });
      }
      if (pets.some(pet => "stage" in pet && pet.stage === "pre_hatchling")) {
        return res.status(409).json({ error: "Pre-Hatchlings cannot enter combat." });
      }

      if (pets.some(pet => pet.stage === "egg" || pet.ran_away)) {
        return res.status(409).json({ error: "Only hatched, available Kith can enter battle." });
      }

      if (
        (pets as Array<{ species?: string | null }>).some(
          (pet) => pet.species === VELUNE.id,
        )
      ) {
        const { data: trainerProgression, error: trainerProgressionError } =
          await supabaseAdmin
            .from("trainer_progression")
            .select("trainer_level")
            .eq("user_id", userId)
            .maybeSingle();

        if (trainerProgressionError) {
        throw trainerProgressionError;
        }

        const trainerLevel = Number(
          trainerProgression?.trainer_level ?? 1,
        );
        if (trainerLevel < VELUNE.requiredTrainerLevel) {
          return res.status(403).json({
            error:
              "Trainer Level 10 required to use Mythical Legendary Kith.",
            trainer_level: trainerLevel,
            required_trainer_level: VELUNE.requiredTrainerLevel,
          });
        }
      }

      const elements: BattleElement[] = [];
      for (const pet of pets) {
        const species = findPetSpeciesById(pet.species);
        const element = ELEMENTS.find(line => line === pet.line);
        if (!species || !element || element !== ("line" in species ? species.line : species.primaryElement)) {
          return res.status(409).json({ error: "A Kith has an unsupported battle element." });
        }
        elements.push(element);
      }

      const pointsByPet = await fetchTeamPoints(pets, { requireHatchAllocation: true });
      const playerTeam: BattleUnit[] = [];
      for (const [index, pet] of pets.entries()) {
        const points = pointsByPet.get(pet.id);
        if (!points || !Number.isSafeInteger(pet.hp_cur) || pet.hp_cur < 0 ||
            !Number.isSafeInteger(pet.level) || pet.level < 1 || pet.level > 30) {
          return res.status(409).json({ error: "A Kith has incomplete battle statistics." });
        }
        playerTeam.push(normalizePetToBattleUnit(pet, index, elements[index], points));
      }
      const avgLevel = Math.max(
        1,
        Math.round(
          playerTeam.reduce((sum, pet) => sum + pet.level, 0) /
            playerTeam.length,
        ),
      );

      const { data: profile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("active_title")
        .eq("user_id", userId)
        .maybeSingle();

      if (profileError) {
        throw profileError;
      }

      const mendMultiplier = profile?.active_title === "Alpha Pro" ? 1.05 : 1;

      const now = new Date().toISOString();

      const state: BattleState = {
        id: randomUUID(),
        userId,
        mode: "pve",
        status: "active",
        round: 1,
        autoMode: false,
        activeUnitId: null,
        playerTeam,
        enemyTeam: createEnemyTeam(avgLevel),
        mendMultiplier,
        log: ["A wild enemy team appears."],
        createdAt: now,
        updatedAt: now,
      };

      advanceBattle(state);
      trimBattleLog(state);
      battleStore.set(state.id, state);

      return res.status(201).json({ battle: state });
    } catch (err) {
      logger.error("[POST /api/battle/pve/start]", err);
      return res.status(500).json({ error: "Failed to start PVE battle." });
    }
  },
);

/**
 * GET /api/battle/pve/:battleId
 */
battlePveRouter.get(
  "/:battleId",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    const userId = req.user?.id;
    const battle = battleStore.get(req.params.battleId);

    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (!battle || battle.userId !== userId) {
      return res.status(404).json({ error: "Battle not found." });
    }

    return res.json({ battle });
  },
);

/**
 * PATCH /api/battle/pve/:battleId/auto
 *
 * Body:
 * {
 *   "autoMode": true
 * }
 */
battlePveRouter.patch(
  "/:battleId/auto",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    const userId = req.user?.id;
    const battle = battleStore.get(req.params.battleId);

    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (!battle || battle.userId !== userId) {
      return res.status(404).json({ error: "Battle not found." });
    }

    if (typeof req.body?.autoMode !== "boolean") {
      return res.status(400).json({ error: "Invalid auto mode." });
    }
    battle.autoMode = req.body.autoMode;
    battle.log.push(`Auto Mode ${battle.autoMode ? "enabled" : "disabled"}.`);

    if (battle.autoMode) {
      advanceBattle(battle);
    }

    trimBattleLog(battle);

    return res.json({ battle });
  },
);

/**
 * POST /api/battle/pve/:battleId/action
 *
 * Body:
 * {
 *   "actorId": "player-1-pet_uuid",
 *   "action": "basic_attack",
 *   "targetId": "enemy-1-uuid"
 * }
 *
 * Skills:
 * {
 *   "actorId": "...",
 *   "action": "skill",
 *   "skillId": "element_strike",
 *   "targetId": "..."
 * }
 */
battlePveRouter.post(
  "/:battleId/action",
  requireUser,
  async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const battle = battleStore.get(req.params.battleId);

      if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      if (!battle || battle.userId !== userId) {
        return res.status(404).json({ error: "Battle not found." });
      }

      if (battle.status !== "active") {
        return res.status(400).json({ error: "Battle is already finished." });
      }

      const parsed = playerActionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid battle action." });
      }
      const body = parsed.data;
      const actor = getUnitById(battle, body.actorId);

      if (!actor || actor.side !== "player") {
        return res.status(400).json({ error: "Invalid player actor." });
      }

      if (battle.activeUnitId !== actor.id) {
        return res.status(400).json({
          error: "It is not this pet's turn.",
          activeUnitId: battle.activeUnitId,
        });
      }

      if (!isAlive(actor)) {
        return res.status(400).json({ error: "Actor is knocked out." });
      }

      const target = body.action === "guard" ? actor : body.targetId
        ? getUnitById(battle, body.targetId)
        : getDefaultTarget(battle, actor);

      if (!target || !isAlive(target) ||
          (body.action === "skill" && body.skillId !== "mend" && target.side === actor.side)) {
        return res.status(400).json({ error: "No valid target found." });
      }

      if (body.action === "basic_attack") {
        if (target.side === actor.side) {
          return res
            .status(400)
            .json({ error: "Basic attack needs an enemy target." });
        }

        performBasicAttack(battle, actor, target);
      } else if (body.action === "guard") {
        performGuard(battle, actor);
      } else if (body.action === "skill") {
        performSkill(battle, actor, target, body.skillId ?? "element_strike");
      } else {
        return res.status(400).json({ error: "Unknown action." });
      }

      battle.activeUnitId = null;
      battle.updatedAt = new Date().toISOString();

      checkBattleEnd(battle);

      if (battle.status === "active") {
        advanceBattle(battle);
      }

      trimBattleLog(battle);

      return res.json({ battle });
    } catch (err) {
      logger.error("[POST /api/battle/pve/:battleId/action]", err);
      return res
        .status(500)
        .json({ error: "Failed to perform battle action." });
    }
  },
);
