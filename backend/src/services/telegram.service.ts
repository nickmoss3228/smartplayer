// services/telegram.service.ts
//
// Sends short notifications to the owner's Telegram chat.
//
// Not to api.telegram.org: the production server is in Russia, where that host
// times out. Messages go to a Google Apps Script (telegram-relay/Code.gs) that
// passes them on and holds the bot token. Setup: docs/telegram-bot.md.
//
// A notification must never slow down or break the request it reports on, so
// notify() only queues and returns. The queue lives in memory: a message still
// undelivered when the process dies is lost, which is fine for a heads-up. The
// database stays the record of what happened.

import { config } from "../config/env.js";

// Telegram refuses anything longer than 4096 characters.
const MAX_TEXT = 4000;
// Bounds memory if the relay is down while somebody floods an endpoint.
const MAX_QUEUE = 200;
const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [2_000, 15_000];

const queue: string[] = [];
let draining: Promise<void> | null = null;

async function post(url: string, secret: string, text: string): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, text }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`relay answered HTTP ${response.status}`);
  // Apps Script answers 200 whatever happened; the body says how it went. A
  // wrongly shared script answers with an HTML sign-in page instead.
  const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (!result) throw new Error("relay did not answer with JSON (is it deployed for Anyone?)");
  if (!result.ok) throw new Error(result.error ?? "relay refused the message");
}

async function deliver(text: string, retryDelays: readonly number[]): Promise<void> {
  const { relayUrl, relaySecret } = config.telegram;
  if (!relayUrl || !relaySecret) return;
  for (let attempt = 0; ; attempt++) {
    try {
      return await post(relayUrl, relaySecret, text);
    } catch (error) {
      const delay = retryDelays[attempt];
      if (delay === undefined) {
        // The text is not logged: it can hold a person's name or words.
        console.error("[telegram] notification dropped:", (error as Error).message);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

// One at a time, which keeps messages in order and under Telegram's limit of
// about one message a second per chat.
async function drain(retryDelays: readonly number[]): Promise<void> {
  while (queue.length) await deliver(queue.shift()!, retryDelays);
}

/** Queue a message. Does nothing when the bot is not configured. */
export function notify(text: string, retryDelays: readonly number[] = RETRY_DELAYS_MS): void {
  if (!config.telegram.relayUrl || !config.telegram.relaySecret) return;
  if (queue.length >= MAX_QUEUE) {
    console.error("[telegram] queue full, notification dropped");
    return;
  }
  queue.push(text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}...` : text);
  draining ??= drain(retryDelays).finally(() => {
    draining = null;
  });
}

/** Resolves when everything queued was sent or dropped, or after `timeoutMs`. */
export async function flushNotifications(timeoutMs: number): Promise<void> {
  if (!draining) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    draining,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
}
