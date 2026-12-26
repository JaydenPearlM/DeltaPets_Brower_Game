import { z } from "zod";
import { speciesSkill, speciesSkillIds } from "./speciesSkills";
import { calculateDamage, calculateMend } from "./battleMath";
import { hasBattleMp, MEND_MP_COST } from "../shared/battle/mana";
import type {
  BattleAction, BattleEvent, BattleParticipant, BattleParticipantInput, BattleState,
} from "./battleTypes";

// Existing threshold and log limit. Calculated SPD has the approved minimum of one.
const TURN_THRESHOLD = 100;
const MAX_LOG_EVENTS = 50;
const MAX_AUTOMATIC_TURNS = 200;
const idSchema = z.string().trim().min(1);
const statSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const participantSchema = (maxLevel: number) => z.object({
  id: idSchema,
  sourcePetId: idSchema.optional(),
  speciesId: idSchema,
  stage: z.string().optional(),
  name: idSchema,
  side: z.enum(["player", "enemy"]),
  row: z.enum(["front", "middle", "back"]),
  element: z.enum([
    "null_element", "fire", "water", "earth", "air", "ice", "storm", "light", "shadow",
  ]),
  level: z.number().int().min(1).max(maxLevel),
  hpMax: statSchema.positive(),
  hpCur: statSchema,
  mpMax: statSchema.optional(),
  mpCur: statSchema.optional(),
  atk: statSchema,
  def: statSchema,
  magi: statSchema,
  spd: statSchema.transform(value => Math.max(1, value)),
}).strict().refine((pet) => pet.hpCur <= pet.hpMax, "HP exceeds maximum")
  .refine((pet) => pet.mpMax === undefined && pet.mpCur === undefined
    || pet.mpMax !== undefined && pet.mpCur !== undefined && pet.mpCur <= pet.mpMax,
  "MP requires a current value bounded by its maximum");

const actorFields = { actorId: idSchema, turnNumber: statSchema.positive() };
const actionSchema = z.discriminatedUnion("action", [
  z.object({ ...actorFields, action: z.literal("basic_attack"), targetId: idSchema }).strict(),
  z.object({ ...actorFields, action: z.literal("guard") }).strict(),
  z.object({ ...actorFields, action: z.literal("replace"), targetId: idSchema }).strict(),
  z.object({
    ...actorFields, action: z.literal("skill"),
    skillId: z.enum(["basic-strike", "mend", ...speciesSkillIds]), targetId: idSchema,
  }).strict(),
]);

export class BattleRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BattleRuleError";
  }
}

function requireRule(condition: boolean, message: string): asserts condition {
  if (!condition) throw new BattleRuleError(message);
}

function record(state: BattleState, event: Omit<BattleEvent, "turnNumber">) {
  state.log.push({ ...event, turnNumber: state.turnNumber });
  if (state.log.length > MAX_LOG_EVENTS) state.log.shift();
}

function checkEnd(state: BattleState): boolean {
  const playersAlive = state.participants.some((pet) => pet.side === "player" && !pet.defeated && !pet.withdrawn);
  const enemiesAlive = state.participants.some((pet) => pet.side === "enemy" && !pet.defeated && !pet.withdrawn);
  if (playersAlive && enemiesAlive) return false;
  state.status = playersAlive ? "victory" : "defeat";
  state.activeParticipantId = null;
  record(state, { type: state.status });
  return true;
}

function chooseNext(state: BattleState): BattleParticipant {
  const living = state.participants.filter((pet) => !pet.defeated && !pet.withdrawn);
  // Normalize legacy snapshot Speed on the cloned battle, never on owned Kith rows.
  for (const pet of living) pet.spd = Math.max(1, pet.spd);
  // Jump directly to the next ready tick rather than looping once per tick.
  const ticks = Math.max(0, Math.min(...living.map((pet) =>
    pet.turnMeter >= TURN_THRESHOLD ? 0 : Math.ceil((TURN_THRESHOLD - pet.turnMeter) / pet.spd),
  )));
  for (const pet of living) pet.turnMeter += ticks * pet.spd;
  // Stable input order breaks exact ties; pending ready units keep their meter.
  living.sort((a, b) => b.turnMeter - a.turnMeter || b.spd - a.spd);
  const actor = living[0];
  requireRule(actor !== undefined, "No living participant");
  actor.turnMeter -= TURN_THRESHOLD;
  actor.guarding = false;
  state.activeParticipantId = actor.id;
  state.turnNumber += 1;
  return actor;
}

function performAction(state: BattleState, action: BattleAction) {
  requireRule(action.action !== "replace" && !state.replacementForId, "Choose a reserve replacement first");
  requireRule(state.status === "active", "Battle is already finished");
  requireRule(action.turnNumber === state.turnNumber, "Stale battle turn");
  const actor = state.participants.find((pet) => pet.id === action.actorId);
  requireRule(actor !== undefined, "Actor does not exist");
  requireRule(actor.hpCur > 0 && !actor.defeated, "Actor is defeated");
  requireRule(actor.id === state.activeParticipantId, "It is not this participant's turn");

  const species = action.action === "skill" ? speciesSkill(action.skillId) : undefined;
  const role = species?.definition.role;
  const manaCost = species?.definition.mana_cost ??
    (action.action === "skill" && action.skillId === "mend" ? MEND_MP_COST : 0);
  const spendMana = () => {
    if (manaCost === 0) return;
    if (role === "healer" || !species) {
      requireRule(hasBattleMp(actor), "MP is unavailable for this older battle. Finish it with Attack or Guard.");
      requireRule(actor.mpCur >= manaCost, `Not enough MP. Mend requires ${manaCost} MP.`);
    } else {
      requireRule(hasBattleMp(actor) && actor.mpCur >= manaCost, `Not enough MP. This skill requires ${manaCost} MP.`);
    }
    actor.mpCur -= manaCost;
  };
  if (action.action === "guard" || role === "tank") {
    if (action.action === "skill") requireRule(action.targetId === actor.id, "Guard requires self");
    spendMana();
    actor.guarding = true;
    record(state, { type: "guard", actorId: actor.id });
    return;
  }

  const target = state.participants.find((pet) => pet.id === action.targetId);
  requireRule(target !== undefined, "Target does not exist");
  requireRule(target.hpCur > 0 && !target.defeated && !target.withdrawn, "Target is defeated");
  const healing = action.action === "skill" && (action.skillId === "mend" || role === "healer");
  requireRule(
    healing ? actor.side === target.side : actor.side !== target.side,
    healing ? "Mend requires a living ally" : "Hostile actions require an enemy",
  );

  spendMana();
  if (healing) {
    const amount = Math.min(target.hpMax - target.hpCur, calculateMend(
      actor.magi, actor.level, actor.side === "player" ? state.mendMultiplier : 1,
    ));
    target.hpCur += amount;
    record(state, { type: "heal", actorId: actor.id, targetId: target.id, skillId: action.action === "skill" ? action.skillId : "mend", amount });
    return;
  }

  const skill = action.action === "skill";
  const amount = Math.min(target.hpCur, calculateDamage({
    attacker: actor, defender: target, power: skill ? 1.25 : 1,
    useMagi: role === "sorcerer", elemental: skill,
  }));
  target.hpCur -= amount;
  target.defeated = target.hpCur === 0;
  record(state, {
    type: skill ? "skill" : "attack", actorId: actor.id, targetId: target.id,
    ...(skill ? { skillId: action.skillId } : {}),
  });
  record(state, { type: "damage", actorId: actor.id, targetId: target.id, amount });
  if (target.defeated) record(state, { type: "participant_defeated", targetId: target.id });
}

function advanceToPlayer(state: BattleState) {
  state.activeParticipantId = null;
  let automaticTurns = 0;
  while (true) {
    const vacancy = state.participants.find(p => p.side === "player" && p.defeated && !p.withdrawn);
    if (vacancy && state.reserves?.some(p => !p.defeated && p.hpCur > 0)) {
      state.replacementForId = vacancy.id;
      return;
    }
    if (checkEnd(state)) return;
    const actor = chooseNext(state);
    if (actor.side === "player") return;
    requireRule(automaticTurns < MAX_AUTOMATIC_TURNS, "Automatic turn safety limit exceeded");
    automaticTurns += 1;
    // Same lowest-current-HP target preference as the existing PvE prototype.
    const target = state.participants.filter((pet) => pet.side === "player" && !pet.defeated && !pet.withdrawn)
      .sort((a, b) => a.hpCur - b.hpCur)[0];
    requireRule(target !== undefined, "No living player target");
    performAction(state, {
      action: "basic_attack", actorId: actor.id, targetId: target.id,
      turnNumber: state.turnNumber,
    });
    state.activeParticipantId = null;
  }
}

/** Inputs must come from trusted server pet/team data, never a request's stats. */
export function createBattle(
  id: string,
  participants: readonly BattleParticipantInput[],
  mendMultiplier = 1,
  maxLevel: 10 | 30 = 10,
  reserves?: readonly BattleParticipantInput[],
): BattleState {
  requireRule(maxLevel === 10 || maxLevel === 30, "Invalid battle level cap");
  const parsed = z.array(participantSchema(maxLevel)).min(2).max(8).safeParse(participants);
  requireRule(idSchema.safeParse(id).success, "Invalid battle ID");
  requireRule(parsed.success, `Invalid participants: require bounded HP, level 1–${maxLevel} and positive SPD`);
  requireRule(Number.isFinite(mendMultiplier) && mendMultiplier > 0, "Invalid Mend multiplier");
  const pets = parsed.data;
  const parsedReserves = z
    .array(participantSchema(maxLevel))
    .max(1)
    .safeParse(reserves ?? []);
  requireRule(parsedReserves.success, "Invalid battle reserves");
  const reservePets = parsedReserves.data;
  requireRule(reservePets.every(p => p.side === "player" && p.hpCur > 0), "Reserve must be a living player Kith");
  if (reserves !== undefined) {
    requireRule(pets.filter(p => p.side === "player").length <= 3, "Party battle permits at most three active Kith");
    const all = [...pets, ...reservePets];
    requireRule(new Set(all.map(p => p.id)).size === all.length, "Duplicate reserve participant ID");
    const ownedIds = all.flatMap(p => p.sourcePetId ? [p.sourcePetId] : []);
    requireRule(new Set(ownedIds).size === ownedIds.length, "Duplicate reserve pet ID");
  } else {
    requireRule(new Set(pets.map((pet) => pet.id)).size === pets.length, "Duplicate participant ID");
    const petIds = pets.flatMap((pet) => pet.sourcePetId ? [pet.sourcePetId] : []);
    requireRule(new Set(petIds).size === petIds.length, "Duplicate pet ID");
  }
  for (const side of ["player", "enemy"] as const) {
    const count = pets.filter((pet) => pet.side === side).length;
    requireRule(count >= 1 && count <= 4, "Each side requires 1–4 participants");
  }
  requireRule(pets.some((pet) => pet.hpCur > 0), "Battle requires a living participant");
  const state: BattleState = {
    id, status: "active", activeParticipantId: null, turnNumber: 0, mendMultiplier,
    participants: pets.map((pet) => ({
      ...pet, turnMeter: 0, guarding: false, defeated: pet.hpCur === 0,
    })),
    log: [],
    ...(reserves !== undefined ? { reserves: reservePets.map(p => ({ ...p, turnMeter: 0, guarding: false, defeated: false })) } : {}),
  };
  record(state, { type: "battle_started" });
  advanceToPlayer(state);
  return state;
}

/** Returns a new server snapshot; validation failures leave the input untouched. */
export function resolveBattleAction(state: BattleState, input: unknown, learnedSkillIds: readonly string[] = []): BattleState {
  const parsed = actionSchema.safeParse(input);
  requireRule(parsed.success, "Invalid battle action");
  if (parsed.data.action === "replace") {
    const action = parsed.data;
    requireRule(state.status === "active" && action.turnNumber === state.turnNumber, "Stale or finished replacement");
    const forced = Boolean(state.replacementForId);
    requireRule(forced ? state.replacementForId === action.targetId : state.activeParticipantId === action.targetId, "Select the current Kith to switch");
    const reserve = state.reserves?.find(p => p.id === action.actorId);
    requireRule(reserve !== undefined && reserve.side === "player" && !reserve.defeated && reserve.hpCur > 0, "Reserve is unavailable");
    const vacancy = state.participants.find(p => p.id === action.targetId);
    requireRule(vacancy?.side === "player" && !vacancy.withdrawn && (forced ? vacancy.defeated && vacancy.hpCur === 0 : !vacancy.defeated && vacancy.hpCur > 0), "Replacement requires a fainted active Kith");
    const next = structuredClone(state);
    const index = next.participants.findIndex(p => p.id === action.targetId);
    const departed = next.participants[index];
    next.participants = next.participants.filter(p => p.id !== reserve.id);
    const slot = next.participants.findIndex(p => p.id === departed.id);
    next.participants[slot] = { ...reserve, withdrawn: false, row: departed.row, turnMeter: 0, guarding: false };
    next.participants.push({ ...departed, withdrawn: true });
    next.reserves = forced ? [] : [{ ...departed, withdrawn: false, turnMeter: 0, guarding: false }];
    delete next.replacementForId;
    advanceToPlayer(next);
    return next;
  }
  const actor = state.participants.find((pet) => pet.id === parsed.data.actorId);
  requireRule(actor?.side === "player", "Only player decisions may be submitted");
  if (parsed.data.action === "skill") {
    const entry = speciesSkill(parsed.data.skillId);
    if (parsed.data.skillId !== "basic-strike" && parsed.data.skillId !== "mend") {
      requireRule(entry !== undefined, "Skill definition unavailable");
      requireRule(entry.species_ids.includes(actor.speciesId) && actor.level >= entry.unlock_level
        && actor.element === entry.definition.element, "Species skill is ineligible");
      requireRule(learnedSkillIds.includes(entry.skill_id), "Skill has not been learned");
    }
  }
  const next = structuredClone(state);
  performAction(next, parsed.data);
  advanceToPlayer(next);
  return next;
}

/** Initiative preview only; later knockouts can change the actual order. */
export function previewBattleOrder(state: BattleState, count = 6): string[] {
  if (state.status !== "active" || state.replacementForId) return [];
  const copy = structuredClone(state);
  const order = copy.activeParticipantId ? [copy.activeParticipantId] : [];
  while (order.length < Math.max(0, Math.min(12, count))) order.push(chooseNext(copy).id);
  return order;
}
