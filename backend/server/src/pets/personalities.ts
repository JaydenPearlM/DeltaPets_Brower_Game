import { supabaseAdmin } from "../lib/supabaseAdmin";
import { logger } from "../lib/logger";

export type PersonalityRow = {
  id: string;
  key: string;
};

export async function getAllPersonalities(): Promise<PersonalityRow[]> {
  const { data, error } = await supabaseAdmin
    .from("personalities")
    .select("id, key")
    .order("key", { ascending: true });

  if (error) {
    logger.error("[personalities] failed to load personalities", {
      error: error.message,
    });
    throw new Error("Personality selection is unavailable.");
  }

  return data ?? [];
}

export async function rollPersonality(): Promise<PersonalityRow | null> {
  const all = await getAllPersonalities();
  if (all.length === 0) return null;
  return all[Math.floor(Math.random() * all.length)];
}

/** Only an unassigned egg may roll. Both stored fields must match the same row. */
export async function resolvePersonality(
  id?: string | null,
  key?: string | null,
): Promise<PersonalityRow | null> {
  if (id == null && key == null) return rollPersonality();

  let query = supabaseAdmin.from("personalities").select("id, key");
  if (id != null) query = query.eq("id", id);
  if (key != null) query = query.eq("key", key);

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data?.id || !data.key || (id != null && data.id !== id) ||
      (key != null && data.key !== key)) {
    throw new Error("Stored personality requires review.");
  }
  return data;
}
