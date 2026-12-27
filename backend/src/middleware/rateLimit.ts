// middleware/rateLimit.ts
// Per-IP throttling for the endpoints an unauthenticated caller can hammer.
//
// Keying is by req.ip, which is only trustworthy because app.js sets
// `trust proxy` to 2 — read the comment there before changing anything here.
//
// Store: the library's default in-memory MemoryStore. That's the right call
// at this scale for two reasons. We run a single replica (docker-compose.yml),
// so shared counters across processes buy nothing, and a Mongo-backed store
// would add a DB round-trip to every request on the hottest path — including
// the global limiter below. Memory is bounded without a sweeper because
// MemoryStore keeps two Maps and discards the older one wholesale at each
// window boundary. If this ever scales past one replica:
// `npm i rate-limit-redis` and pass `store:` into make() — that option is
// already the seam.
//
// Counters reset on deploy. Acceptable: an attacker can't trigger our deploys.

import rateLimit, { type Options } from "express-rate-limit";
import type { NextFunction, Request, Response } from "express";

const MINUTE = 60 * 1000;

// The codebase is split on error shape — admin/story/feedback controllers
// return { error }, auth/password/progress return { message }. Sending both
// means every existing frontend catch block surfaces the throttle text with
// no changes, and `code` gives the ones we do update something stable to
// branch on for a localized message.
const limitHandler =
  (label: string) => (req: Request, res: Response, _next: NextFunction, options: Options) => {
  const retryAfterSeconds = Math.ceil(options.windowMs / 1000);
  const text = "Too many requests. Please try again later.";

  res.setHeader("Retry-After", String(retryAfterSeconds));
  console.warn(`[ratelimit] ${label} ip=${req.ip} path=${req.originalUrl}`);

  res.status(429).json({
    error: text,
    message: text,
    code: "RATE_LIMITED",
    retryAfterSeconds,
  });
};

// RATE_LIMITS_DISABLED=true turns every limiter below into a pass-through, for
// clicking through signup/login repeatedly on a dev or preview backend. It is
// IGNORED when NODE_ENV=production, so a copied env file cannot switch off
// brute-force protection on the live site. Read per request rather than at
// import, so it never depends on the order dotenv and this module load in.
const limitsDisabled = (): boolean =>
  process.env.RATE_LIMITS_DISABLED === "true" && process.env.NODE_ENV !== "production";

if (limitsDisabled()) {
  console.warn("[ratelimit] RATE_LIMITS_DISABLED=true — every rate limiter is OFF");
}

const make = (label: string, windowMs: number, max: number, extra: Partial<Options> = {}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: "draft-7", // RateLimit + RateLimit-Policy
    legacyHeaders: false, // drop the deprecated X-RateLimit-* set
    handler: limitHandler(label),
    skip: limitsDisabled,
    ...extra,
  });

// APPLIED to POST /api/admin/login (routes/admin.routes.js).
//
// The admin panel is gated by a single shared code word, so without a limiter
// that code word can be brute-forced at line speed, and a hit grants the Story
// Builder, the ban button and currency granting. This is the ceiling; code-word
// entropy (a long random ADMIN_CODES value, not a memorable word) is still the
// thing actually protecting the panel.
//
// skipSuccessfulRequests: an admin re-entering the panel legitimately is never
// locked out — only wrong guesses count against the budget. That is why 10 is
// safe here: it is 10 *failures* per 15 minutes, enough to absorb typos and
// avoid the friction that got this limiter removed once already, while still
// capping an attacker at 40 guesses/hour against one secret.
export const adminLoginLimiter = make("admin-login", 15 * MINUTE, 10, {
  skipSuccessfulRequests: true,
});
// Costs real money and IO per call (a Resend send plus a user lookup), so
// unlike the login tiers this counts successes too — the cost is incurred
// either way, and it doubles as anti-mailbomb protection for the recipient.
export const passwordResetLimiter = make("password-reset", 60 * MINUTE, 3);

// Credential-stuffing surface.
export const loginLimiter = make("login", 15 * MINUTE, 10, {
  skipSuccessfulRequests: true,
});
export const signupLimiter = make("signup", 60 * MINUTE, 5);
// APPLIED to POST /api/guest-login (staging tester accounts). Looser than
// signup: a tester legitimately makes several in a sitting, and the password
// page in front of staging is the real gate. This only stops a runaway loop.
export const guestLoginLimiter = make("guest-login", 60 * MINUTE, 30);
export const phoneVerificationLimiter = make("phone-verification", 15 * MINUTE, 10);

// POST /api/sessions/evict is the only unauthenticated route that can remove
// something. Its ticket is unguessable and expires in five minutes, so this is
// not the primary defence — it is a ceiling on how fast a stolen ticket could
// be used to clear an account's devices before it expires. Successes count:
// legitimately freeing more than a handful of slots in an hour is not a thing
// a real user does.
export const evictLimiter = make("session-evict", 60 * MINUTE, 10);

// ── Currency-minting endpoints ─────────────────────────────────────────────
// These two are keyed by USER, not IP. Both sit behind authenticateToken and
// both add coins, so the thing worth capping is "how much can one account mint"
// — an IP key would let one account mint freely from several networks, and
// would also lump a whole school computer lab into one bucket.
//
// keyGenerator can safely assume req.user because the limiter is mounted AFTER
// authenticateToken in progress.routes.js. The req.ip fallback only fires if
// that order is ever changed, and fails closed rather than throwing.
const byUser = (req: Request): string => (req.user?._id ? `u:${req.user._id}` : `ip:${req.ip}`);

// A repeat cycle is bounded by real audio playback — a segment has to actually
// play through two or three times before this fires. 200/hour is far above any
// genuine listening session and still 20x tighter than the global ceiling this
// endpoint used to sit behind. NOTE: this is a bound, not a fix. The endpoint
// still cannot verify that a repeat happened at all; that needs story/marker
// context from the client. See docs/improvement-backlog.md 0.3.
export const phraseRepeatLimiter = make("phrase-repeat", 60 * MINUTE, 200, {
  keyGenerator: byUser,
});

// A finished sentence, sent as it finishes. A sentence is at least a second or
// two of real audio and most are repeated, so an hour of steady listening stays
// well below this; the retry of a dropped request fits too.
export const listeningLimiter = make("listening", 60 * MINUTE, 1800, { keyGenerator: byUser });

// Words heard, sent in batches of a few seconds' taps.
export const wordsHeardLimiter = make("words-heard", 60 * MINUTE, 400, { keyGenerator: byUser });

// One submission carries a whole vocab round (capped at MAX_WORDS_PER_SUBMISSION
// in the controller), so a legitimate student needs very few of these per hour.
export const vocabCompleteLimiter = make("vocab-complete", 60 * MINUTE, 60, {
  keyGenerator: byUser,
});

// A quiz pass pays only on a part's first pass, so this is a second line, not
// the fix: it caps how fast one account can hammer the grader. A student who
// passes a part every few minutes, retries included, stays far below it.
export const quizCompleteLimiter = make("quiz-complete", 60 * MINUTE, 120, {
  keyGenerator: byUser,
});

// A guest's history is folded in once, right after sign-in. A handful an hour
// covers retries after a dropped connection; nobody needs more.
export const migrateGuestLimiter = make("migrate-guest", 60 * MINUTE, 10, {
  keyGenerator: byUser,
});

// Bookmarking a word is one tap and pays nothing; the ceiling only stops a
// script from churning the table. A student going through a long part and
// changing their mind a few times stays far below it.
export const vocabBookmarkLimiter = make("vocab-bookmark", 60 * MINUTE, 400, {
  keyGenerator: byUser,
});

// The копилка page looks its words up once per visit (and a guest's lives in
// the browser, so this is public). Per IP, like the other public endpoints.
export const vocabLookupLimiter = make("vocab-lookup", 1 * MINUTE, 30);

// Creating an order is cheap for us but calls out to the payment provider, and
// each one leaves a `pending` row for the reconciler to chase. Keyed by USER
// like the two above: the thing worth capping is how many orders one account
// can open, and an IP key would lump a whole school computer lab into one
// bucket. Generous, because abandoning a checkout and starting again is normal
// behaviour, not abuse.
export const orderLimiter = make("payment-order", 60 * MINUTE, 30, {
  keyGenerator: byUser,
});

// POST /api/change-password checks the CURRENT password, so without a ceiling
// a borrowed session could guess it at line speed and then lock the owner out.
// Keyed by user for the same reason as the minting limiters: the account is
// what is being attacked, whatever network the guesses come from. Only
// failures count, so someone changing their password twice is never blocked.
export const passwordChangeLimiter = make("password-change", 15 * MINUTE, 5, {
  keyGenerator: byUser,
  skipSuccessfulRequests: true,
});

// Spam surface — an unmoderated row straight into Mongo.
export const feedbackLimiter = make("feedback", 60 * MINUTE, 5);

// «Послушай себя» share links: an upload of a few MB, open to guests. Ten an
// hour is several parts' worth for a student and little use to anyone
// treating the endpoint as file hosting.
export const voiceShareLimiter = make("voice-share", 60 * MINUTE, 10);

// Public quiz endpoints (guests take quizzes before signing up). Generous:
// a student legitimately fires one check-answer per question.
export const publicQuizLimiter = make("public-quiz", 1 * MINUTE, 60);

// Broad default for everything under /api. Sized against real client
// behaviour: useHeartbeat polls every 45s (~20 req/15min/user) and
// ProgressContext fans out 3 requests on mount, so 1000/15min leaves headroom
// for roughly 20 concurrent users sharing one NAT/CGNAT egress IP — a school
// computer lab, which is exactly this app's audience.
export const apiLimiter = make("api", 15 * MINUTE, 1000);
