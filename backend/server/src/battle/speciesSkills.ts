import catalog from "../shared/pets/characterProfiles/skillCatalog.json";
import { z } from "zod";

export const speciesSkillIds = [
  "solen-angelic-ward", "solen-gleam-jab", "solen-mending-light", "solen-radiant-bolt",
  "clodion-stormfeather-guard", "clodion-thunder-talon", "clodion-gentle-updraft", "clodion-static-gust",
] as const;
export type SpeciesSkillId = typeof speciesSkillIds[number];

const approvedSkill = z.object({
  skill_id: z.enum(speciesSkillIds),
  species_ids: z.array(z.string().min(1)).min(1),
  approval_status: z.literal("approved_initial_testing"),
  unlock_level: z.number().int().positive(),
  definition: z.object({
    proposed_skill_id: z.string(),
    proposed_unlock_level: z.number().int().positive(),
    implementation_approved: z.literal(true),
    combat_enabled: z.literal(true),
    status: z.literal("APPROVED_INITIAL_TESTING"),
    element: z.string().min(1),
    mana_cost: z.number().int().nonnegative(),
    role: z.enum(["tank", "healer", "dps", "sorcerer"]),
    target: z.enum(["self", "living_ally", "enemy"]),
  }),
}).refine(({ skill_id, unlock_level, definition: d }) =>
  d.proposed_skill_id === skill_id && d.proposed_unlock_level === unlock_level &&
  d.target === (d.role === "tank" ? "self" : d.role === "healer" ? "living_ally" : "enemy"));

// A missing, ambiguous or malformed definition never grants combat access.
const approved = new Map<string, z.infer<typeof approvedSkill>>();
for (const id of speciesSkillIds) {
  const matches = catalog.skills.filter(entry => entry.skill_id === id);
  if (matches.length !== 1) continue;
  const result = approvedSkill.safeParse(matches[0]);
  if (result.success) approved.set(id, result.data);
}

export function speciesSkill(id: string) {
  return approved.get(id);
}
