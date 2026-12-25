import app from "./app.js";
import { connectDB } from "./config/db.js";
import type { Server } from "node:http";
import { config } from "./config/env.js";
import { closeDb } from "./db/index.js";
import { alertError, describeError } from "./helpers/errorAlerts.js";
import { startReconciliation } from "./jobs/reconcilePayments.js";
import { flushNotifications } from "./services/telegram.service.js";
import {
  assertProvidersValid,
  assertPaymentsSafeForEnvironment,
  getProvider,
  type FakeControls,
  type PaymentDriver,
} from "./services/payments/index.js";

// Docker sends SIGTERM and waits 10 s before SIGKILL. In-flight requests get
// most of that; anything still open after it is cut so the process exits on
// its own terms rather than being killed mid-write.
const SHUTDOWN_GRACE_MS = 8_000;
// Part of the above: how long a queued Telegram message may hold up the exit.
const NOTIFICATION_FLUSH_MS = 3_000;

// ── Process-level safety nets ───────────────────────────────────────────────
//
// Express 5 passes a rejected promise from a route handler to the error
// handler, but a rejection anywhere else (a timer, a fire-and-forget call)
// still reaches the process, and Node 22's default for an unhandled rejection
// is to crash it — taking every other student's request with it.
// Logged instead, and the server stays up. A synchronous uncaught exception
// still exits (state may be corrupt), and Docker's restart policy brings the
// backend back.
process.on("unhandledRejection", (reason) => {
  console.error("[process] unhandled promise rejection:", reason);
  alertError(`Unhandled rejection: ${describeError(reason)}`);
});
process.on("uncaughtException", (error) => {
  console.error("[process] uncaught exception, exiting:", error);
  alertError(`The server crashed and is restarting: ${describeError(error)}`);
  // Exits as soon as the alert is out, and after NOTIFICATION_FLUSH_MS regardless.
  void flushNotifications(NOTIFICATION_FLUSH_MS).finally(() => process.exit(1));
});

async function start() {
  // Every registered driver satisfies the contract. Deliberately a hard throw
  // before the server ever listens: a driver missing parseCallback fails at the
  // first webhook otherwise, which is to say on a customer's payment rather than
  // on whoever wrote the driver.
  assertProvidersValid();

  await connectDB();

  // Needs config.payments and the driver together, so it cannot live in
  // config/env.ts — env.ts is what the driver registry reads. Refuses to run a
  // driver that moves no money in production, and says which driver is live
  // otherwise.
  assertPaymentsSafeForEnvironment();

  let reconcileTimer: ReturnType<typeof setInterval> | null = null;

  const server: Server = app.listen(config.port, async (error?: Error) => {
    // Express 5 also calls this when listening fails (the port is taken), with
    // the error. server.on("error") below reports that and exits; starting the
    // sweeps on the way out would only add noise.
    if (error) return;
    console.log(`Server is running on http://localhost:${config.port}`);
    console.log("Starting application...");
    // Background sweeps live here rather than in app.js: app.js builds the
    // request pipeline, server.ts owns the process lifecycle. Also means
    // importing app.ts in a test never starts a timer.
    reconcileTimer = startReconciliation();

    // A real acquirer's retry queue survives its own restarts. The fake's has to
    // survive nodemon, or restarting the backend during a delivery delay strands
    // the payment — the exact failure the fake exists to let us rehearse.
    if (config.payments.enabled) {
      const driver: PaymentDriver & Partial<FakeControls> = getProvider();
      if (typeof driver.resumePendingDeliveries === "function") {
        await driver
          .resumePendingDeliveries()
          .catch((error) =>
            console.error("[payments] resuming fake deliveries failed:", (error as Error).message)
          );
      }
    }
  });

  // The port is taken: almost always a second `npm run dev` still running from
  // another terminal. Under `tsx watch` both restart on every save and the one
  // that binds second dies here, so say that instead of an unhandled 'error'
  // event and a stack trace.
  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EADDRINUSE") throw error;
    console.error(
      `[server] Port ${config.port} is already in use — another backend is probably still running ` +
        `(a second "npm run dev"?). Stop it, then save any backend file to restart this one.`,
    );
    process.exit(1);
  });

  // ── Graceful shutdown ─────────────────────────────────────────────────────
  //
  // Every deploy stops this container. Without a handler, SIGTERM killed the
  // process at once: requests mid-response were cut, and a transaction mid-way
  // (a purchase, a payment settlement, a quiz completion) was rolled back by
  // Postgres with the client never told. Now: stop accepting connections, let
  // the open ones finish, close the pool, exit.
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] ${signal} received — finishing open requests, then exiting`);

    if (reconcileTimer) clearInterval(reconcileTimer);

    const forceExit = setTimeout(() => {
      console.error(`[server] requests still open after ${SHUTDOWN_GRACE_MS} ms — exiting anyway`);
      process.exit(1);
    }, SHUTDOWN_GRACE_MS);
    forceExit.unref();

    server.close(async () => {
      await flushNotifications(NOTIFICATION_FLUSH_MS);
      try {
        await closeDb();
      } catch (error) {
        console.error("[server] closing the database pool failed:", (error as Error).message);
      }
      console.log("[server] shut down cleanly");
      process.exit(0);
    });
    // Idle keep-alive sockets would otherwise hold server.close() open until
    // they time out on their own.
    server.closeIdleConnections?.();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

// A failed boot (database unreachable, a bad payments config) must still exit
// non-zero: the unhandledRejection logger above would otherwise leave a process
// that never listens, and Docker would not restart it.
start().catch((error) => {
  console.error("[server] failed to start:", error);
  process.exit(1);
});
