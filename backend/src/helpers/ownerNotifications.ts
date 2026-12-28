// helpers/ownerNotifications.ts
//
// What the owner is told on Telegram, one function per event. Add new events
// here. Messages leave Russia for Google and Telegram, so they carry nothing a
// person typed or can be named by: no username, feedback text, email, phone
// number or IP address. They say that something happened; the admin panel says who.

import type { Request } from "express";

import type { PaymentWithItems } from "../db/repos/payments.repo.js";
import { notify } from "../services/telegram.service.js";
import { safePath } from "./errorAlerts.js";
import { describeRequest } from "./sessionStore.js";

export function notifySignup(req: Request): void {
  notify(`New account\nDevice: ${describeRequest(req).deviceLabel}`);
}

export function notifyLogin(req: Request): void {
  notify(`Login\nDevice: ${describeRequest(req).deviceLabel}`);
}

export function notifyFeedback(page: string | null, signedIn: boolean): void {
  const where = page ? `\nPage: ${safePath(page)}` : "";
  notify(`New feedback (${signedIn ? "signed in" : "not signed in"})${where}\nRead it in the admin panel.`);
}

export function notifyPayment(outcome: "granted" | "amount_mismatch", payment: PaymentWithItems): void {
  const title =
    outcome === "granted"
      ? "Purchase"
      : "Payment needs checking: the amount paid does not match the order, nothing was granted";
  notify(
    [
      title,
      `Items: ${payment.items.map((item) => item.sku).join(", ")}`,
      `Order total: ${(payment.amountMinor / 100).toFixed(2)} ${payment.currency}`,
      `Order: ${payment.id}`,
    ].join("\n"),
  );
}
