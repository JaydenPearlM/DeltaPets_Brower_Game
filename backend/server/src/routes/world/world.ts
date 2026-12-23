import { Router } from "express";
import { supabaseAdmin } from "../../lib/supabaseAdmin";
import { logger } from "../../lib/logger";
import { getEggLossChancePermille, HATCH_CORRUPTION_ROLL_MAX } from "../../shared/pets/eggCorruption";

// Only one Hatchery exists. Never attribute another region's global report to it.
const hatcheryRegion = "Kithna";

export const worldRouter = Router();

worldRouter.get("/aliune-signal", async (_req, res) => {
  const now = new Date().toISOString();

  const { data, error } = await supabaseAdmin
    .from("aliune_signal_reports")
    .select(
      "condition, region, town, corruption, report_text, starts_at, ends_at, created_at",
    )
    .eq("enabled", true)
    .or(`starts_at.is.null,starts_at.lte.${now}`)
    .or(`ends_at.is.null,ends_at.gte.${now}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.error("[aliune-signal] failed:", error.message);

    return res.status(500).json({
      error: "Failed to load Aliune Signal",
    });
  }

  if (!data) {
    return res.json({
      condition: "stable",
      region: hatcheryRegion,
      hatchery: { region: hatcheryRegion, corruptionPercent: null },
      town: "Tutorial Island",
      corruption: "none",
      report_text:
        "The signal remains synchronized with Aliune's core systems. No irregular egg patterns have been detected.",
      starts_at: null,
      ends_at: null,
    });
  }

  return res.json({
    hatchery: {
      region: hatcheryRegion,
      corruptionPercent: data.region === hatcheryRegion
        ? (getEggLossChancePermille(data) * 100) / HATCH_CORRUPTION_ROLL_MAX
        : null,
    },
    condition: data.condition,
    region: data.region,
    town: data.town,
    corruption: data.corruption,
    report_text: data.report_text,
    starts_at: data.starts_at,
    ends_at: data.ends_at,
  });
});
