import { writeSync } from "node:fs";
import { createApp } from "./app";
import { env } from "./env.server";
import { logger } from "./lib/logger";
import { setCareDecayLogger } from "./shared/pets/care/CareDecay";
import { rescueGate } from "./lib/rescueGate";
import { createRescueShutdown } from "./lib/rescueMaintenance";
import { startRegistryAdoptionScheduler } from "./routes/cities/kithna/registryAdoptions";

function exitAfterFatalError(
  event: "uncaughtException" | "unhandledRejection",
): never {
  try {
    writeSync(
      2,
      `[${new Date().toISOString()}] [ERROR] [process] ${event}\n`,
    );
  } finally {
    process.exit(1);
  }
}

process.on("uncaughtException", () => {
  exitAfterFatalError("uncaughtException");
});

process.on("unhandledRejection", () => {
  exitAfterFatalError("unhandledRejection");
});

setCareDecayLogger((kind, payload) => {
  logger.debug(`[care/decay] ${kind}`, payload);
});

const app = createApp();

let stopRegistryScheduler: (() => Promise<void>) | undefined;

const server = app.listen(env.PORT, () => {
  logger.info("[server] listening", { url: `http://localhost:${env.PORT}` });
  stopRegistryScheduler = startRegistryAdoptionScheduler();
  server.once("close", () => {
    void stopRegistryScheduler?.();
  });
});

const shutdownGate = {
  ...rescueGate,
  async drained(): Promise<void> {
    await Promise.all([
      rescueGate.drained(),
      stopRegistryScheduler?.(),
    ]);
  },
};

const shutdown = createRescueShutdown(server, shutdownGate,
  (event, state) => logger.info(`[shutdown] ${event}`, state), code => process.exit(code));
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
// Operator-only Linux signal: close rescue admission without restarting the server.
process.on("SIGUSR2", () => {
  rescueGate.begin();
  void rescueGate.drained().then(() => logger.info("[rescue] maintenance_drained", rescueGate.state()));
});
