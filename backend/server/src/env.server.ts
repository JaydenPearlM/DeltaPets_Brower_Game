// backend/server/src/env.server.ts

import path from "node:path";
import fs from "node:fs";
import dotenv from "dotenv";

// Prefer .env in the current working directory (workspace-safe),
// fallback to backend/server/.env relative to this file.
const envByCwd = path.resolve(process.cwd(), ".env");
const envByServerRoot = path.resolve(__dirname, "../.env"); // backend/server/.env

const envPath = fs.existsSync(envByCwd) ? envByCwd : envByServerRoot;

dotenv.config({ path: envPath });

function required(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(`[env] Missing required variable: ${name}`);
  }
  return v;
}

function optional(name: string, fallback?: string): string | undefined {
  return process.env[name] ?? fallback;
}

const MAX_TIMER_MS = 2_147_483_647;

function numericSetting(
  name: string,
  fallback: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const raw = optional(name);

  if (raw === undefined) return fallback;

  const normalized = raw.trim();
  const value = Number(normalized);

  if (
    !/^\d+$/.test(normalized) ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `[env] Invalid ${name}: expected an integer between ${min} and ${max}.`,
    );
  }

  return value;
}

export const env = {
  // Defaults to "production" so the server fails closed if NODE_ENV is
  // missing from the environment. A missing env var should never silently
  // enable /api/debug or other dev-only behavior in a live deploy.
  NODE_ENV: optional("NODE_ENV", "production")!,
  PORT: numericSetting("PORT", 4000, 0, 65535),
  // Any non-false value fails closed; changing this requires a process restart.
  RESCUE_MAINTENANCE: !["false", "0"].includes(optional("RESCUE_MAINTENANCE", "false")!.toLowerCase()),

  // ---------------------------------------------------------------------------
  // Supabase
  // ---------------------------------------------------------------------------
  SUPABASE_URL: required("SUPABASE_URL"),
  SUPABASE_SECRET_KEY: required("SUPABASE_SECRET_KEY"),
  ALPHA_ACCESS_PASSWORD: optional("ALPHA_ACCESS_PASSWORD", ""),
  // ---------------------------------------------------------------------------
  // Rate limiting / request shaping
  // ---------------------------------------------------------------------------
  RATE_LIMIT_WINDOW_MS: numericSetting("RATE_LIMIT_WINDOW_MS", 60000, 1, MAX_TIMER_MS),
  RATE_LIMIT_MAX: numericSetting("RATE_LIMIT_MAX", 120, 1),

  SLOW_DOWN_WINDOW_MS: numericSetting("SLOW_DOWN_WINDOW_MS", 60000, 1, MAX_TIMER_MS),
  SLOW_DOWN_AFTER: numericSetting("SLOW_DOWN_AFTER", 60, 0),
  SLOW_DOWN_DELAY_MS: numericSetting("SLOW_DOWN_DELAY_MS", 250, 0, MAX_TIMER_MS),

  AUTH_RATE_LIMIT_WINDOW_MS: numericSetting(
    "AUTH_RATE_LIMIT_WINDOW_MS", 60000, 1, MAX_TIMER_MS,
  ),
  AUTH_RATE_LIMIT_MAX: numericSetting("AUTH_RATE_LIMIT_MAX", 20, 1),
};
