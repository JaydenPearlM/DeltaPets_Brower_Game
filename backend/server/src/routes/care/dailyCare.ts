import { Router, type Response } from "express";
import { requireUser, type AuthedRequest } from "../../middleware/auth";
import { supabaseAdmin } from "../../lib/supabaseAdmin";
import { getDeltaDay, getNextDeltaResetMs } from "../../lib/deltaTime";
import { logger } from "../../lib/logger";
export const dailyCareRouter = Router();

function isSameDeltaDay(aIso: string, nowMs: number) {
  const completedMs = Date.parse(aIso);
  if (!Number.isFinite(completedMs)) return false;

  return getDeltaDay(completedMs) === getDeltaDay(nowMs);
}

function alreadyCompletedResponse(
  res: Response,
  nowMs: number,
  resetMs: number,
) {
  return res.status(409).json({
    error: "Daily care already completed today.",
    server_now: new Date(nowMs).toISOString(),
    completed_today: true,
    next_reset_at: new Date(resetMs).toISOString(),
    remaining_ms: Math.max(0, resetMs - nowMs),
  });
}

dailyCareRouter.get(
  "/status",
  requireUser,
  async (req: AuthedRequest, res: Response, next) => {
    try {
      const userId = req.user!.id;
      const nowMs = Date.now();

      const { data, error } = await supabaseAdmin
        .from("daily_care")
        .select("last_completed_at, streak, alpha_ribbon_awarded")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        logger.error("[dailyCare] status lookup failed", error);
        return res.status(500).json({
          error: "Failed to check daily care status",
        });
      }

      const last = data?.last_completed_at ?? null;

      const completed_today = !!last && isSameDeltaDay(last, nowMs);
      const available = !completed_today;

      const resetMs = getNextDeltaResetMs(nowMs);
      const remaining_ms = Math.max(0, resetMs - nowMs);

      return res.json({
        server_now: new Date(nowMs).toISOString(),
        available,
        completed_today,
        next_reset_at: new Date(resetMs).toISOString(),
        remaining_ms,
        last_completed_at: last,
        streak: data?.streak ?? 0,
        alpha_ribbon_awarded: data?.alpha_ribbon_awarded ?? false,
      });
    } catch (error) {
      next(new Error("Unexpected daily care failure", { cause: error }));
    }
  },
);

dailyCareRouter.post(
  "/complete",
  requireUser,
  async (req: AuthedRequest, res: Response, next) => {
    try {
      const userId = req.user!.id;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const deltaDateKey = getDeltaDay(nowMs);

      const resetMs = getNextDeltaResetMs(nowMs);

      // Guard the write with the completion snapshot.
      const { data: existing, error: readErr } = await supabaseAdmin
        .from("daily_care")
        .select("last_completed_at, streak")
        .eq("user_id", userId)
        .maybeSingle();

      if (readErr) {
        logger.error("[dailyCare] failed to read existing:", readErr);
        return res
          .status(500)
          .json({ error: "Failed to check daily care status" });
      }

      // Skip the write when this read already shows completion.
      const alreadyDoneToday = existing?.last_completed_at
        ? isSameDeltaDay(existing.last_completed_at, nowMs)
        : false;

      if (alreadyDoneToday) {
        return alreadyCompletedResponse(res, nowMs, resetMs);
      }

      const retryMessage = "Daily care changed. Please refresh and try again.";
      // A delayed request must not overwrite a completion from the next Delta day.
      if (existing?.last_completed_at && Date.parse(existing.last_completed_at) > nowMs) {
        return res.status(409).json({ error: retryMessage });
      }

      const completion = {
        last_completed_at: nowIso,
        streak: (existing?.streak ?? 0) + 1,
        completed_delta_day: deltaDateKey,
      };

      const columns = "last_completed_at, streak, alpha_ribbon_awarded";
      const writeCompletion = async () => {
        if (!existing) {
          return supabaseAdmin
            .from("daily_care")
            .insert({ user_id: userId, ...completion, alpha_ribbon_awarded: false })
            .select(columns)
            .maybeSingle();
        }

        const update = supabaseAdmin
          .from("daily_care")
          .update(completion)
          .eq("user_id", userId)
          .eq("streak", existing.streak);

        const guarded = existing.last_completed_at == null
          ? update.is("last_completed_at", null)
          : update.eq("last_completed_at", existing.last_completed_at);

        return guarded.select(columns).maybeSingle();
      };

      const { data: saved, error: writeErr } = await writeCompletion();
      if (writeErr && writeErr.code !== "23505") {
        logger.error("[dailyCare] completion failed:", writeErr);
        return res.status(500).json({ error: "Failed to complete daily care" });
      }

      if (writeErr || !saved) {
        const { data: latest, error: conflictErr } = await supabaseAdmin
          .from("daily_care")
          .select("last_completed_at")
          .eq("user_id", userId)
          .maybeSingle();

        if (conflictErr) {
          logger.error("[dailyCare] conflict check failed:", conflictErr);
          return res.status(500).json({ error: "Failed to complete daily care" });
        }

        if (latest?.last_completed_at && isSameDeltaDay(latest.last_completed_at, nowMs)) {
          return alreadyCompletedResponse(res, nowMs, resetMs);
        }

        return res.status(409).json({ error: retryMessage });
      }

      return res.json({
        server_now: nowIso,
        available: false,
        completed_today: true,
        next_reset_at: new Date(resetMs).toISOString(),
        remaining_ms: Math.max(0, resetMs - nowMs),
        last_completed_at: saved.last_completed_at,
        streak: saved.streak,
        alpha_ribbon_awarded: saved.alpha_ribbon_awarded,
        ribbon_awarded_now: false,
      });
    } catch (error) {
      next(new Error("Unexpected daily care failure", { cause: error }));
    }
  },
);
