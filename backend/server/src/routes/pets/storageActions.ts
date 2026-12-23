import { Router, type Response } from "express";
import { z } from "zod";
import { requireUser, type AuthedRequest } from "../../middleware/auth";
import { supabaseAdmin } from "../../lib/supabaseAdmin";
import { logger } from "../../lib/logger";

const petId = z.string().uuid();
const slotIndex = z.number().int().min(1).max(4);
export const storageActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign_party"), petId, slotIndex }).strict(),
  z.object({ action: z.literal("return_party"), slotIndex }).strict(),
  z.object({ action: z.literal("store_pet"), petId }).strict(),
  z.object({ action: z.literal("set_active"), petId }).strict(),
  z.object({ action: z.literal("incubate_storage"), petId }).strict(),
  z.object({ action: z.literal("incubate_inventory"), petId }).strict(),
  z.object({ action: z.literal("store_inventory_egg"), petId }).strict(),
  z.object({ action: z.literal("store_hatchery_egg"), petId }).strict(),
]);

export const storageActionsRouter = Router();

const storageMessages = new Set([
  "Invalid storage action.",
  "Party slot must be between 1 and 4.",
  "Pet not found.",
  "Runaway pets cannot be moved or activated.",
  "Eggs cannot join the Main Team.",
  "That pet is not in storage or the Main Team.",
  "Target slot pet not found.",
  "Your Main Team must always keep at least 1 Delta.",
  "That egg is not in the expected location.",
  "Only one egg can be in the incubator at a time.",
  "No open hatchery slot is available right now.",
  "Hatchery slot is no longer available.",
  "Storage is full. Max 50 stored creatures.",
  "Egg storage is full. Max 20 stored eggs.",
  "Pet storage is full. Max 30 stored pets.",
  "Add this Kith to your Main Team before making it active.",
]);

export async function handleStorageAction(req: AuthedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: "Authentication required." });
  const parsed = storageActionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid storage action." });
  const action = parsed.data;
  try {
    const { error } = await supabaseAdmin.rpc("apply_pet_storage_action", {
      p_user_id: req.user.id,
      p_action: action.action,
      p_pet_id: "petId" in action ? action.petId : null,
      p_slot_index: "slotIndex" in action ? action.slotIndex : null,
    });
    if (error) {
      if (error.code === "P0001") {
        return res.status(400).json({
          error: storageMessages.has(error.message) ? error.message : "Storage update failed.",
        });
      }
      throw error;
    }
    return res.json({ success: true });
  } catch (error: unknown) {
    logger.error("[storage] action failed", error);
    return res.status(500).json({ error: "Storage update failed." });
  }
}

storageActionsRouter.post("/storage/action", requireUser, handleStorageAction);

const favoriteSchema = z.object({ petId, favorite: z.boolean() }).strict();
const favoriteUnavailable = "Favorites are unavailable. Please try again later.";
const favoriteMessages = new Set([
  "Invalid favorite update.",
  "Kith not found.",
  "Recover this Kith before marking it as a favorite.",
]);

export async function handleFavoriteList(req: AuthedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: "Authentication required." });
  try {
    const { data, error } = await supabaseAdmin.from("pets")
      .select("id,is_favorite").eq("user_id", req.user.id);
    if (error) throw error;
    return res.json({ pets: data });
  } catch (error: unknown) {
    logger.error("[storage] favorites unavailable", error);
    return res.status(503).json({ error: favoriteUnavailable });
  }
}

export async function handleFavoriteUpdate(req: AuthedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: "Authentication required." });
  const parsed = favoriteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid favorite update." });
  try {
    const { data, error } = await supabaseAdmin.rpc("set_kith_favorite", {
      p_user_id: req.user.id, p_pet_id: parsed.data.petId, p_favorite: parsed.data.favorite,
    });
    if (error) {
      if (error.code === "P0001") {
        return res.status(409).json({
          error: favoriteMessages.has(error.message) ? error.message : favoriteUnavailable,
        });
      }
      throw error;
    }
    return res.json({ favorite: data });
  } catch (error: unknown) {
    logger.error("[storage] favorite update failed", error);
    return res.status(503).json({ error: favoriteUnavailable });
  }
}

storageActionsRouter.get("/storage/favorites", requireUser, handleFavoriteList);
storageActionsRouter.post("/storage/favorite", requireUser, handleFavoriteUpdate);
