import { Router, type Response } from "express";
import { z } from "zod";
import { requireUser, type AuthedRequest } from "../../../middleware/auth";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { logger } from "../../../lib/logger";
import { registryHatchDefinition, registryEggPrice, registryEggRarity } from "./registryAdoptions";
import type { EggRow } from "../../routePets/routePets";

export const registryExchangeRouter = Router();
registryExchangeRouter.use(requireUser);
const saleBody = z.object({ eggId: z.string().uuid() }).strict();
const adoptBody = z.object({ listingId: z.string().uuid() }).strict();
const eggColumns = "id,user_id,name,species,line,stage,rarity,location,is_favorite,ran_away,runaway_at";

async function eligibleEggs(userId: string, eggId?: string) {
  let eggQuery = supabaseAdmin.from("pets").select(eggColumns).eq("user_id", userId).eq("stage", "egg")
    .eq("location", "storage").eq("is_favorite", false).eq("ran_away", false).is("runaway_at", null);
  if (eggId) eggQuery = eggQuery.eq("id", eggId);
  const [eggs, hatchery, party, events] = await Promise.all([
    eggQuery,
    supabaseAdmin.from("hatchery_slots").select("pet_id").eq("user_id", userId),
    supabaseAdmin.from("party_slots").select("pet_id").eq("user_id", userId),
    supabaseAdmin.from("legendary_kith_event_state").select("egg_pet_id").eq("user_id", userId),
  ]);
  for (const result of [eggs, hatchery, party, events]) if (result.error) throw result.error;
  const protectedIds = new Set([...hatchery.data ?? [], ...party.data ?? []].map(row => row.pet_id));
  for (const row of events.data ?? []) protectedIds.add(row.egg_pet_id);
  return (eggs.data ?? []).filter(egg => !protectedIds.has(egg.id) && registryHatchDefinition(egg as EggRow) && registryEggPrice(egg as EggRow) !== null);
}

function fail(res: Response, error: unknown) {
  logger.error("[registry/exchange] failed", error);
  const problem = typeof error === "object" && error !== null
    ? error as { code?: unknown; message?: unknown }
    : {};
  const expected = ["Egg is no longer available.",
    "This egg cannot be sold. Only unprotected eggs in storage are eligible.",
    "Kith storage is full. Make room before continuing.", "This Kith has already been adopted.",
    "Not enough Dots or wallet unavailable.", "This egg has no approved Registry price."];
  if (problem.code === "P0001" && typeof problem.message === "string" && expected.includes(problem.message))
    return res.status(409).json({ error: problem.message });
  return res.status(503).json({ error: "The Registry is unavailable. Please try again later." });
}

registryExchangeRouter.get("/eggs", async (req: AuthedRequest, res) => {
  try {
    const eggs = await eligibleEggs(req.user!.id);
    return res.json({ eggs: eggs.map(egg => ({ id: egg.id, name: egg.name, species: egg.species, line: egg.line, rarity: registryEggRarity(egg as EggRow), sale_dots: registryEggPrice(egg as EggRow) })) });
  } catch (error) { return fail(res, error); }
});
registryExchangeRouter.post("/sell", async (req: AuthedRequest, res) => {
  const parsed = saleBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose one eligible egg to sell." });
  try {
    if (!(await eligibleEggs(req.user!.id, parsed.data.eggId)).length)
      return res.status(409).json({ error: "This egg is no longer eligible for sale." });
    const { data, error } = await supabaseAdmin.rpc("registry_sell_egg", { p_user_id: req.user!.id, p_egg_id: parsed.data.eggId });
    if (error) throw error;
    if (data?.success !== true) throw new Error("Sale was not confirmed.");
    return res.json(data);
  } catch (error) { return fail(res, error); }
});
registryExchangeRouter.get("/adoptions", async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from("registry_adoptions")
      .select("id,candidate,cost_dots,available_at").is("adopted_at", null).order("slot").limit(5);
    if (error) throw error;
    return res.json({ adoptions: (data ?? []).map(row => ({ id: row.id, cost_dots: row.cost_dots,
      available_at: row.available_at, pet: row.candidate.pet })) });
  } catch (error) { return fail(res, error); }
});
registryExchangeRouter.post("/adopt", async (req: AuthedRequest, res) => {
  const parsed = adoptBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose an available Kith to adopt." });
  try {
    const { data, error } = await supabaseAdmin.rpc("registry_adopt_kith", { p_user_id: req.user!.id, p_listing_id: parsed.data.listingId });
    if (error) throw error;
    if (data?.success !== true) throw new Error("Adoption was not confirmed.");
    return res.json(data);
  } catch (error) { return fail(res, error); }
});
