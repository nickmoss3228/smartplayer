import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { domainToUnicode } from "node:url";

// Yandex Cloud Postbox speaks the Amazon SES v2 API, so the stock AWS client
// works once pointed at Postbox's endpoint. The credentials are a static
// access key of smartplayer-postbox-sa, which holds ONLY postbox.sender — a
// separate SA from the Object Storage one on purpose, so a leaked storage key
// cannot send mail as малако.рф and vice versa.
//
// Credentials are passed explicitly rather than left to the SDK's default
// chain: that chain would happily pick up AWS_* variables or ~/.aws from the
// host and send with whatever it found. Unlike the old Resend client, this
// constructor does not throw on a missing key, so the check happens at send
// time (see below) and a blank key no longer crashes the process at boot.
const POSTBOX_ENDPOINT = "https://postbox.cloud.yandex.net";

const postbox = new SESv2Client({
  region: "ru-central1",
  endpoint: POSTBOX_ENDPOINT,
  credentials: {
    accessKeyId: process.env.POSTBOX_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.POSTBOX_SECRET_ACCESS_KEY ?? "",
  },
});

// Postbox refuses to send from an address whose domain it has not verified
// (DKIM CNAMEs in DNS), so there is no sensible fallback sender — the old
// 'onboarding@resend.dev' default only ever delivered to the Resend account
// owner's own inbox.
function senderAddress(): string {
  const from = process.env.EMAIL_FROM;
  if (!from || !process.env.POSTBOX_ACCESS_KEY_ID || !process.env.POSTBOX_SECRET_ACCESS_KEY) {
    throw new Error(
      "Email is not configured: EMAIL_FROM, POSTBOX_ACCESS_KEY_ID and POSTBOX_SECRET_ACCESS_KEY must all be set."
    );
  }
  return from;
}

// Renders the A-label host (xn--80aa4acdq.xn--p1ai) back as its U-label
// (малако.рф) for DISPLAY ONLY. The href must keep the punycode form: it is
// the canonical URL, and ASCII is handled reliably by every mail client and
// link scanner, whereas IDN support in email is patchy. But the visible text
// should read малако.рф — a password-reset mail whose only visible link is
// https://xn--80aa4acdq.xn--p1ai/... looks precisely like the phishing that
// this email is meant to be the trustworthy alternative to.
//
// Built by string concatenation on purpose: assigning a Unicode string to
// URL#hostname does NOT work, because the URL parser normalises hostnames
// straight back to their ASCII form.
//
// `node:url`'s domainToUnicode, not `node:punycode`'s toUnicode — the latter
// produces identical output here but is deprecated (DEP0040) and prints a
// warning on every boot under Node 22.
//
// try/catch with a fallback to the untouched URL: a cosmetic nicety must never
// be able to break password reset.
function toDisplayUrl(url: string): string {
  try {
    const u = new URL(url);
    const unicodeHost = domainToUnicode(u.hostname);
    // domainToUnicode returns "" for input it cannot process.
    if (!unicodeHost || unicodeHost === u.hostname) return url; // not an IDN
    return `${u.protocol}//${unicodeHost}${u.port ? `:${u.port}` : ""}${u.pathname}${u.search}${u.hash}`;
  } catch {
    return url;
  }
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The reset email, in Russian like the app. Plain tables and inline styles,
 * because mail clients drop everything else. The username is typed by whoever
 * signed up, so it is escaped before it goes into the HTML.
 */
export function passwordResetEmail(resetUrl: string, username: string): { subject: string; html: string; text: string } {
  const href = escapeHtml(resetUrl);
  const font = "font-family:Manrope,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const html = `<!DOCTYPE html>
<html lang="ru">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f8fa;${font};color:#0f151c">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8fa"><tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
      <tr><td style="padding:0 4px 16px;font-size:20px;font-weight:800">малако</td></tr>
      <tr><td style="background:#ffffff;border:1px solid #e0e7ed;border-radius:22px;padding:32px 28px">
        <h1 style="margin:0 0 16px;font-size:26px;line-height:1.2;font-weight:800">Новый пароль</h1>
        <p style="margin:0 0 24px;font-size:16px;line-height:1.6">Привет, ${escapeHtml(username)}! Нажми на кнопку и придумай новый пароль для малако.</p>
        <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#0f151c;border-radius:8px">
          <a href="${href}" style="display:inline-block;padding:16px 28px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none">Придумать пароль</a>
        </td></tr></table>
        <p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#5b6b7a">Ссылка действует 1 час и сработает один раз. После смены пароля нужно будет войти заново на всех устройствах.</p>
        <p style="margin:16px 0 0;font-size:14px;line-height:1.6;color:#5b6b7a">Если это письмо запросил кто-то другой, просто не открывай ссылку: пароль останется прежним.</p>
        <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e0e7ed;font-size:13px;line-height:1.6;color:#5b6b7a;word-break:break-all">Кнопка не работает? Скопируй ссылку в браузер:<br><a href="${href}" style="color:#0f151c">${escapeHtml(toDisplayUrl(resetUrl))}</a></p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`;

  // A plain-text alternative alongside the HTML: HTML-only mail scores worse
  // with spam filters (Mail.ru and Yandex included), and it is what a text-only
  // client or a screen reader in plain mode actually shows.
  const text = [
    `Привет, ${username}!`,
    "",
    "Открой ссылку и придумай новый пароль для малако:",
    resetUrl,
    "",
    "Ссылка действует 1 час и сработает один раз. После смены пароля нужно будет войти заново на всех устройствах.",
    "Если это письмо запросил кто-то другой, просто не открывай ссылку: пароль останется прежним.",
  ].join("\n");

  return { subject: "Новый пароль для малако", html, text };
}

export async function sendPasswordResetEmail(
  email: string,
  resetUrl: string,
  username: string,
): Promise<{ success: true; data: { id: string | undefined } }> {
  // Neither the URL nor the address is logged. The URL carries a live token
  // good for a full account takeover for the next hour, and the address in the
  // log would say who has an account. Postbox's message id is enough to trace
  // a delivery.
  const { subject, html, text } = passwordResetEmail(resetUrl, username);
  const result = await postbox.send(
    new SendEmailCommand({
      FromEmailAddress: senderAddress(),
      Destination: { ToAddresses: [email] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: "UTF-8" },
          Body: {
            Html: { Data: html, Charset: "UTF-8" },
            Text: { Data: text, Charset: "UTF-8" },
          },
        },
      },
    }),
  );
  console.log("[email] password reset sent, message id:", result.MessageId);
  return { success: true, data: { id: result.MessageId } };
}
