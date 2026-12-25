// helpers/ownerNotifications.ts
//
// What the owner is told on Telegram, one function per event. Add new events
// here. Messages carry the username and nothing more identifying: no email,
// phone number or IP address, because they leave for Google and Telegram.

import type { Request } from "express";

import { userDocs } from "../db/index.js";
import type { PaymentWithItems } from "../db/repos/payments.repo.js";
import { notify } from "../services/telegram.service.js";
import { describeRequest } from "./sessionStore.js";

export function notifySignup(username: string, req: Request): void {
  notify(`New account: ${username}\nDevice: ${describeRequest(req).deviceLabel}`);
}

export function notifyLogin(username: string, req: Request): void {
  notify(`Login: ${username}\nDevice: ${describeRequest(req).deviceLabel}`);
}

export function notifyFeedback(
  feedback: { name: string; message: string; page?: string | null },
  username: string | null,
): void {
  const from = username ? `${feedback.name} (account: ${username})` : `${feedback.name} (not signed in)`;
  const page = feedback.page ? `\nPage: ${feedback.page}` : "";
  notify(`Feedback from ${from}${page}\n\n${feedback.message}`);
}

/** Never rejects: the money is already settled, whatever happens here. */
export async function notifyPayment(
  outcome: "granted" | "amount_mismatch",
  payment: PaymentWithItems,
): Promise<void> {
  try {
    const user = await userDocs.loadUser(payment.userId);
    const title =
      outcome === "granted"
        ? "Purchase"
        : "Payment needs checking: the amount paid does not match the order, nothing was granted";
    notify(
      [
        title,
        `User: ${user?.username ?? "deleted account"}`,
        `Items: ${payment.items.map((item) => item.sku).join(", ")}`,
        `Order total: ${(payment.amountMinor / 100).toFixed(2)} ${payment.currency}`,
        `Order: ${payment.id}`,
      ].join("\n"),
    );
  } catch (error) {
    console.error("[telegram] payment notification failed:", (error as Error).message);
  }
}
