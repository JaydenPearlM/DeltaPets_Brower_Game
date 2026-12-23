// backend/server/src/lib/logger.ts
import * as fs from "fs";
import * as path from "path";

export type LogLevel = "info" | "warn" | "error" | "debug";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  tag: string;
  message: string;
  color: string;
  data?: unknown;
}

const logBuffer: LogEntry[] = [];
const MAX_LOG_BUFFER = 500;
const REDACTED = "[redacted]";
const sensitiveKey = /password|passwd|secret|token|authorization|cookie|apikey|email|session|credential|privatekey|connectionstring|databaseurl|servicekey|userid|headers|stack|details|hint|query|sql|message|error|body|cause/i;

function cleanText(text: string): string {
  if (text.length > 1024) return "[oversized text]";
  return text
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .replace(/\b(?:bearer|basic)\s+\S+|[^\s@]+@[^\s@]+|(?:postgres(?:ql)?|https?):\/\/\S+|(?:[A-Za-z]:[\\/]|\/(?:home|var|usr|etc|opt|app|Users)\/)\S+/gi, REDACTED)
    .replace(/\b(?:eyJ[\w.-]+|sb_(?:secret|publishable)_[\w-]+|[\w-]{32,})\b/g, REDACTED)
    .replace(/(?:password|passwd|secret|token|authorization|cookie|api[_-]?key|email|session|credential|private[_-]?key|user[_-]?id)["']?\s*[:=].*/i, REDACTED);
}

// Copy only plain data. Never retain caller objects or invoke getters/toJSON.
function snapshot(data: unknown, production: boolean, level: LogLevel, startup: boolean): unknown {
  const seen = new WeakSet<object>();
  let remaining = 64;
  let chars = 4096;

  function visit(value: unknown, depth: number): unknown {
    if (--remaining < 0 || depth > 4 || chars <= 0) return "[truncated]";
    if (value == null || typeof value === "boolean" || typeof value === "number") return value;
    if (typeof value === "string") {
      const text = cleanText(value);
      chars -= text.length;
      return chars < 0 ? "[truncated]" : text;
    }
    if (typeof value !== "object") return REDACTED;
    if (value instanceof Error) {
      const message = Object.getOwnPropertyDescriptor(value, "message")?.value;
      return !production && typeof message === "string" ? visit(message, depth + 1) : "[error]";
    }
    if (seen.has(value)) return "[circular]";
    seen.add(value);
    const array = Array.isArray(value);
    const result: Record<string, unknown> = Object.create(null);
    let count = 0;
    for (const key in value) {
      if (++count > 20 || remaining <= 0 || chars <= 0) break;
      if (!Object.hasOwn(value, key) || key.length > 64 || !/^[\w.-]+$/.test(key)) continue;
      if (array && !/^(?:0|[1-9]\d?)$/.test(key)) continue;
      if (cleanText(key) !== key || key === "toJSON") continue;
      const field = Object.getOwnPropertyDescriptor(value, key);
      chars -= key.length;
      const hidden = !field || !("value" in field) || sensitiveKey.test(key.replace(/[^a-z0-9]/gi, ""));
      result[key] = visit(hidden ? REDACTED : field.value, depth + 1);
    }
    return array ? Object.values(result) : result;
  }

  try {
    if (startup && data && typeof data === "object") {
      const url = Object.getOwnPropertyDescriptor(data, "url")?.value;
      const match = typeof url === "string"
        && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([0-9]{1,5})\/?$/.exec(url);
      if (match && Number(match[1]) <= 65535) return { url };
    }
    // Production failures may contain arbitrary provider payloads or stack traces.
    if (production && level === "error" && data != null) {
      const status = Object.getOwnPropertyDescriptor(data, "status")?.value;
      return Number.isInteger(status) && status >= 400 && status <= 599 ? { status } : REDACTED;
    }
    return visit(data, 0);
  } catch {
    return "[unavailable]";
  }
}

const colors = {
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  gray: "\x1b[90m",
  cyan: "\x1b[36m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  white: "\x1b[97m",
  reset: "\x1b[0m",
};

const elementColors = new Set([
  "fire",
  "water",
  "earth",
  "air",
  "ice",
  "storm",
  "light",
  "shadow",
]);

function splitTag(message: string): { tag: string; message: string } {
  const match = message.match(/^\[([^\]]+)\]\s*(.*)$/);

  if (!match) {
    return { tag: "app", message };
  }

  return { tag: match[1], message: match[2] || message };
}

function readDataField(data: unknown, key: string): string | null {
  if (!data || typeof data !== "object") return null;

  const value = (data as Record<string, unknown>)[key];

  if (typeof value !== "string") return null;

  const normalized = value.trim().toLowerCase();

  return normalized || null;
}

function getElementColor(data: unknown): string | null {
  const element = readDataField(data, "element");
  const line = readDataField(data, "line");

  if (element && elementColors.has(element)) return element;
  if (line && elementColors.has(line)) return line;

  return null;
}

function getLogColor(level: LogLevel, tag: string, data: unknown): string {
  if (level === "error") return "error";
  if (level === "warn") return "warn";

  if (tag === "hatch") {
    return getElementColor(data) ?? "normal";
  }

  return "normal";
}

export function log(level: LogLevel, message: string, data?: unknown): void {
  const production = (process.env.NODE_ENV ?? "production") === "production";
  if (production && level === "debug") return;
  const parsed = splitTag(message.length > 2048 ? "[oversized text]" : message);
  const safeData = snapshot(
    data,
    production,
    level,
    level === "info" && message === "[server] listening",
  );

  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    tag: cleanText(parsed.tag),
    message: cleanText(parsed.message),
    color: getLogColor(level, parsed.tag, safeData),
    data: safeData,
  };

  logBuffer.push(entry);

  if (logBuffer.length > MAX_LOG_BUFFER) {
    logBuffer.shift();
  }

  try {
    printToConsole(entry);
  } catch {
    // Console failures must not interrupt a gameplay request.
  }
}

export const logger = {
  info: (message: string, data?: unknown) => log("info", message, data),
  warn: (message: string, data?: unknown) => log("warn", message, data),
  error: (message: string, data?: unknown) => log("error", message, data),
  debug: (message: string, data?: unknown) => log("debug", message, data),
};

function serializeData(data: unknown): string {
  if (data == null) return "";

  if (typeof data === "string") {
    return data;
  }

  try {
    return JSON.stringify(data);
  } catch {
    return "[unavailable]";
  }
}

function getConsoleColor(entry: LogEntry): string {
  if (entry.color === "error") return colors.red;
  if (entry.color === "warn") return colors.yellow;
  if (entry.color === "fire") return colors.red;
  if (entry.color === "water") return colors.blue;
  if (entry.color === "earth") return colors.green;
  if (entry.color === "air") return colors.cyan;
  if (entry.color === "ice") return colors.cyan;
  if (entry.color === "storm") return colors.magenta;
  if (entry.color === "light") return colors.white;
  if (entry.color === "shadow") return colors.magenta;

  return colors.green;
}

function printToConsole(entry: LogEntry): void {
  const { timestamp, level, tag, message, data } = entry;
  const status = level === "error" ? "ERROR" : level === "warn" ? "WARN" : "OK";
  const color = getConsoleColor(entry);

  const dataText = serializeData(data);
  const output = `${colors.gray}[${timestamp}]${colors.reset} ${color}[${status}]${colors.reset} [${tag}] ${message}${
    dataText ? ` ${dataText}` : ""
  }`;

  if (level === "error") {
    console.error(output);
    return;
  }

  if (level === "warn") {
    console.warn(output);
    return;
  }

  console.log(output);
}

export function flushLogsToCsv(outputPath?: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = outputPath ?? path.join("logs", `delta_${timestamp}.csv`);

  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const header = "timestamp,level,tag,message,data\n";
  const rows = logBuffer
    .map((entry) => {
      return [entry.timestamp, entry.level, entry.tag, entry.message, serializeData(entry.data)]
        .map((field) => `"${field.replace(/^(?=\s*[=+@-])/, "'").replace(/"/g, '""')}"`)
        .join(",");
    })
    .join("\n");

  fs.writeFileSync(filePath, header + rows, "utf-8");
  logger.info("[logger] CSV flushed", { filePath, entries: logBuffer.length });

  return filePath;
}

export function getLogBuffer(): LogEntry[] {
  return structuredClone(logBuffer);
}

export function clearLogBuffer(): void {
  logBuffer.length = 0;
}
