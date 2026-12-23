import { Router } from "express";
import { supabaseAdmin } from "../lib/supabaseAdmin";

export const healthRouter = Router();

healthRouter.get("/health", async (_req, res, next) => {
  try {
    const { error } = await supabaseAdmin
      .from("profiles")
      .select("user_id")
      .limit(1);

    if (error) {
      res.status(503).json({
        ok: false,
        uptime: Math.floor(process.uptime()),
        database: "down",
        error: "Database unavailable.",
      });
      return;
    }

    res.json({
      ok: true,
      uptime: Math.floor(process.uptime()),
      database: "up",
    });
  } catch (error: unknown) {
    next(error);
  }
});
