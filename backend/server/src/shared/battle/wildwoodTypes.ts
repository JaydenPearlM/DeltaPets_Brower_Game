import type {
  BattleAction,
  BattleParticipantInput,
  BattleRow,
  BattleState,
} from "../../battle/battleTypes";

export type { BattleAction, BattleRow, BattleState };
export const WILDWOOD_DISCOVERY_WINDOW_MS = 2_000;
export type WildwoodXpReward = {
  petId: string;
  amount: number;
  previousXp: number;
  xp: number;
  previousLevel: number;
  level: number;
  pointsEarned: number;
};
export type WildwoodTeamMember = BattleParticipantInput & {
  imageUrl: string | null;
  displayHp: number | null;
};
export type WildwoodRoomView = {
  pveEnabled?: boolean;
  id: string;
  sequence: number;
  message: string;
  eventKind: "flavor" | "quest_clue" | "corrupted_battle";
  battle: BattleState | null;
  turnOrder: string[];
  corrupted: boolean;
  images: Record<string, string | null>;
  questProgressTarget: number | null;
  itemClaimed: boolean;
  // Null/absent preserves discoveries created before timed opportunities shipped.
  itemOpportunity?: { availableAt: string; expiresAt: string; rarity?: number } | null;
  xpReward?: WildwoodXpReward | null;
  xpRewards?: WildwoodXpReward[];
  deltaRewards?: { enemyId: string; element: string; slug: string; amount: number }[];
};
export type WildwoodSession = {
  team: WildwoodTeamMember[];
  room: WildwoodRoomView | null;
};
export type WildwoodExploreRequest = {
  requestId: string;
  previousRoomId: string | null;
  formation: { petId: string; row: BattleRow }[];
};
