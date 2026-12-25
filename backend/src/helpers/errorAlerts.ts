// helpers/errorAlerts.ts
//
// Tells the owner on Telegram that the server failed at something.
//
// One broken endpoint, or the database going down, can produce thousands of
// errors a minute. So alerts work in windows: the first few DIFFERENT problems
// are sent at once, everything else is counted, and one summary closes the
// window.
//
// Error messages are never sent. A database error quotes the query's values,
// which can be a person's phone number or a password hash. The alert says where
// to look; the text is in the server log.

import type { NextFunction, Request, Response } from "express";

import { notify } from "../services/telegram.service.js";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_IMMEDIATE = 5;
const MAX_TRACKED = 100;

let counts = new Map<string, number>();
let sent = new Set<string>();
let windowTimer: ReturnType<typeof setTimeout> | null = null;

/** Close the window: report what was only counted. Exported for the tests. */
export function closeAlertWindow(): void {
  if (windowTimer) clearTimeout(windowTimer);
  windowTimer = null;
  const held = [...counts]
    .map(([what, count]) => ({ what, more: count - (sent.has(what) ? 1 : 0) }))
    .filter(({ more }) => more > 0)
    .sort((a, b) => b.more - a.more);
  counts = new Map();
  sent = new Set();
  if (!held.length) return;
  const lines = held.slice(0, 15).map(({ what, more }) => `${more} x ${what}`);
  if (held.length > 15) lines.push(`and ${held.length - 15} other kinds`);
  notify(`More server errors in the last 10 minutes:\n${lines.join("\n")}`);
}

/** Report a problem. `what` must be free of personal data and stay the same for repeats. */
export function alertError(what: string): void {
  if (!windowTimer) {
    windowTimer = setTimeout(closeAlertWindow, WINDOW_MS);
    windowTimer.unref(); // never the reason the process stays alive
  }
  const key = counts.has(what) || counts.size < MAX_TRACKED ? what : "other errors";
  const count = (counts.get(key) ?? 0) + 1;
  counts.set(key, count);
  if (count === 1 && sent.size < MAX_IMMEDIATE) {
    sent.add(key);
    notify(`Server error\n${key}`);
  }
}

/** An error's type, code and place in our code, without its message. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const cause = error.cause as { code?: unknown } | undefined;
  const code = (error as { code?: unknown }).code ?? cause?.code;
  const place = error.stack?.match(/[\\/]((?:src|node_modules)[\\/][^\s():]+:\d+)/)?.[1];
  return [error.name, code, place && `at ${place}`].filter(Boolean).join(" ");
}

/** The path without its query, and with ids and tokens blanked. */
export function safePath(url: string): string {
  return url
    .split("?")[0]!
    .split("/")
    .map((part) => (/^\d+$/.test(part) || part.length >= 20 || /[%@+]/.test(part) ? ":id" : part))
    .join("/");
}

/**
 * Watches every response, because most controllers catch their own errors and
 * answer 500 themselves: those never reach Express's error handler.
 */
export function alertServerErrors(req: Request, res: Response, next: NextFunction): void {
  res.on("finish", () => {
    if (res.statusCode >= 500) alertError(`${res.statusCode} ${req.method} ${safePath(req.originalUrl)}`);
  });
  next();
}
