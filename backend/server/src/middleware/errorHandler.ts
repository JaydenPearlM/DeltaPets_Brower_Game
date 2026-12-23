import type { Request, Response, NextFunction } from "express";
import { AppError } from "../lib/AppError";
import { logger } from "../lib/logger";

// Only reviewed player-facing strings may cross the production response boundary.
const publicMessages = new Set([
  "Invalid request body",
  "Invalid Level 2 request.",
  "Invalid Level 2 database response. Refresh before retrying.",
  "This Level 2 request cannot be completed. Refresh the Kith's state.",
  "Level 2 persistence is unavailable. No success has been confirmed.",
  "Kith not found.",
  "Stat allocation is not enabled for this Kith.",
  "Saved skill state is unavailable. Refresh before retrying.",
  "This skill choice is not eligible for this Kith.",
  "This choice was already resolved differently. Refresh your Kith.",
  "Resolve the oldest skill choice first.",
  "Resolve or decline the pending replacement first.",
  "Saved skills need review before changes can be made. Existing skills are preserved.",
  "Skill definitions are unavailable for this choice.",
  "Skill persistence is unavailable. No change has been confirmed.",
  "No active pet found.",
  "Your pet ran away.",
  "That item cannot be used for care.",
  "This care item's effects are unavailable.",
  "You need an owned care item in your server inventory first.",
  "That care action is still cooling down.",
  "Failed to perform care action.",
  "Your pet changed during care. Please try again.",
]);

const publicCodes = new Set([
  "VALIDATION_ERROR", "L2_INVALID_RESPONSE", "L2_NOT_FOUND", "L2_INELIGIBLE",
  "L2_CONFLICT", "L2_POINTS", "L2_RECONCILIATION_REQUIRED", "L2_CONFIG",
  "L2_UNAVAILABLE", "SKILL_INVALID_RESPONSE", "SKILL_NOT_FOUND", "SKILL_INELIGIBLE",
  "SKILL_CONFLICT", "SKILL_ORDER", "SKILL_PENDING", "SKILL_RECONCILIATION_REQUIRED",
  "SKILL_CONFIG", "SKILL_UNAVAILABLE",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isErrorStatus(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 400 && value <= 599;
}

// Only preserve predictable schema messages, never arbitrary input or database text.
function validationMessage(issue: unknown): string {
  if (typeof issue !== "string") return "Invalid value.";
  if (issue === "Invalid UUID" || issue === "Invalid input") return issue;
  if (issue.startsWith("Too small:")) return "Value is too small.";
  if (issue.startsWith("Too big:")) return "Value is too large.";
  return "Invalid value.";
}

// Rebuild flattened validation errors without echoing submitted keys or values.
function validationDetails(value: unknown) {
  if (!isRecord(value)) return null;
  const { formErrors, fieldErrors } = value;
  if (!Array.isArray(formErrors) || !isRecord(fieldErrors)) return null;
  const fields: Record<string, string[]> = {};
  for (const field of [
    "slug", "quantity", "deltaDay", "lines", "requestId", "previousRoomId",
    "formation", "line", "worldTime", "personalityKey",
  ]) {
    const issues = fieldErrors[field];
    if (Array.isArray(issues) && issues.length) fields[field] = [validationMessage(issues[0])];
  }
  return { formErrors: formErrors.length ? ["Invalid request body"] : [], fieldErrors: fields };
}

function describeError(err: unknown) {
  const value = isRecord(err) ? err : {};
  const { status, statusCode } = value;
  const httpStatus = isErrorStatus(status) ? status : isErrorStatus(statusCode) ? statusCode : 500;
  const fallback = httpStatus < 500 ? "Invalid request" : "Internal server error";
  const development = process.env.NODE_ENV === "development";
  const operational = err instanceof AppError && err.isOperational === true;
  const message = value.message;
  const known = operational && typeof message === "string" && publicMessages.has(message);
  const rawCode = known ? value.code : null;
  const code = typeof rawCode === "string" && publicCodes.has(rawCode) ? rawCode : null;
  const details = code === "VALIDATION_ERROR" && message === "Invalid request body"
    ? validationDetails(value.details) : null;
  const stack = development ? value.stack : undefined;
  return {
    status: httpStatus,
    body: {
      error: (known || development) && typeof message === "string" && message ? message : fallback,
      code,
      details,
      ...(typeof stack === "string" && { stack }),
    },
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  if (res.headersSent) return next(err);

  let response: ReturnType<typeof describeError>;
  try {
    response = describeError(err);
  } catch {
    // Getters and proxies on thrown objects can themselves throw.
    response = { status: 500, body: { error: "Internal server error", code: null, details: null } };
  }

  try {
    logger.error("[errorHandler]", { status: response.status, code: response.body.code });
  } catch {
    // A logging failure must not prevent the error response.
  }
  res.status(response.status).json(response.body);
}
