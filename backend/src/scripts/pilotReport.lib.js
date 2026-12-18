// scripts/pilotReport.lib.js
//
// The pure parts of pilotReport.js: argument parsing, CSV reading and writing,
// date arithmetic and the per-tester aggregation over plain row arrays. No
// database access here, so it is unit-tested without one.
//
// Days are "YYYY-MM-DD" strings (Moscow dates, like user_activity_day.day).

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in "YYYY-MM-DD" form. */
export function isDay(s) {
  if (typeof s !== "string" || !DAY_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A day plus `n` calendar days (n may be negative). */
export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Start of a Moscow day as an ISO instant. Moscow has been UTC+3 all year
 * since 2014, so a fixed offset is exact.
 */
export function moscowStart(day) {
  return new Date(`${day}T00:00:00+03:00`);
}

/** @returns {{cohort: string, from: string, to: string, day0: string, out: string}} */
export function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Error(`Unexpected argument: ${a}`);
    const eq = a.indexOf("=");
    const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
    if (!["cohort", "from", "to", "day0", "out"].includes(name)) throw new Error(`Unknown option: --${name}`);
    const value = eq === -1 ? argv[++i] : a.slice(eq + 1);
    if (value === undefined || value.startsWith("--")) throw new Error(`--${name} needs a value`);
    opts[name] = value;
  }
  if (!opts.cohort) throw new Error("--cohort <file.csv> is required");
  if (!opts.from) throw new Error("--from YYYY-MM-DD is required");
  if (!opts.to) throw new Error("--to YYYY-MM-DD is required");
  const day0 = opts.day0 ?? opts.from;
  for (const [k, v] of [["from", opts.from], ["to", opts.to], ["day0", day0]]) {
    if (!isDay(v)) throw new Error(`--${k} must be a real date as YYYY-MM-DD, got "${v}"`);
  }
  if (opts.to < opts.from) throw new Error("--to must not be before --from");
  return { cohort: opts.cohort, from: opts.from, to: opts.to, day0, out: opts.out ?? "./pilot-out" };
}

// ── CSV ────────────────────────────────────────────────────────────────────

/** One field, quoted when it holds a comma, quote, CR or LF. */
export function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const s = value instanceof Date ? value.toISOString() : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** `rows` are objects; `columns` the keys, in order, which are also the header. */
export function toCsv(columns, rows) {
  const lines = [columns.map(csvEscape).join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvEscape(row[c])).join(","));
  return lines.join("\r\n") + "\r\n";
}

/** The file contents: UTF-8 BOM first so Excel reads Cyrillic correctly. */
export const withBom = (text) => "\uFEFF" + text;

/** RFC 4180 reader: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** cohort.csv (header `email,cohort`) to [{ email, cohort }], blank lines skipped. */
export function parseCohortCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error("The cohort file is empty");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const ei = header.indexOf("email");
  const ci = header.indexOf("cohort");
  if (ei === -1 || ci === -1) throw new Error('The cohort file needs the header "email,cohort"');
  return rows.slice(1).map((r) => ({ email: (r[ei] ?? "").trim(), cohort: (r[ci] ?? "").trim() })).filter((r) => r.email);
}

// ── Aggregation ────────────────────────────────────────────────────────────

const yesNo = (b) => (b ? "yes" : "no");
const round1 = (n) => Math.round(n * 10) / 10;
const iso = (d) => (d ? new Date(d).toISOString() : "");

export const USER_COLUMNS = [
  "email", "cohort", "found", "user_id", "username", "signed_up_at",
  "onboarding_english_level", "onboarding_listening_experience",
  "active_days", "active_days_week1", "returned_after_week1",
  "listening_minutes_window", "quiz_submissions", "parts_passed", "quiz_accuracy_pct",
  "parts_completed_window", "words_learned_total", "streak_longest",
  "total_listening_minutes_lifetime", "last_active_at", "feedback_count",
];
export const DAY_COLUMNS = ["email", "cohort", "day", "heartbeats", "listening_seconds", "quiz_submissions", "parts_passed"];
export const FEEDBACK_COLUMNS = ["email", "cohort", "created_at", "page", "name", "message"];

/**
 * Match cohort lines to users: email first (case-insensitive), then username
 * in the same column when no email matched. `users` rows use the DB's column
 * names (id, email, username, ...).
 *
 * @returns {Array<{line: {email: string, cohort: string}, user: object|null}>}
 */
export function matchUsers(lines, users) {
  const byEmail = new Map();
  const byName = new Map();
  for (const u of users) {
    if (u.email) byEmail.set(u.email.toLowerCase(), u);
    if (u.username) byName.set(u.username.toLowerCase(), u);
  }
  return lines.map((line) => {
    const key = line.email.toLowerCase();
    return { line, user: byEmail.get(key) ?? byName.get(key) ?? null };
  });
}

const group = (rows, key) => {
  const m = new Map();
  for (const r of rows) {
    const k = r[key];
    if (k == null) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
};

/**
 * @param {object} input
 * @param {Array<{email: string, cohort: string}>} input.lines
 * @param {object[]} input.users            users rows (id, email, username, created_at, onboarding_*, streak_longest, total_listening_seconds, last_active_at)
 * @param {object[]} input.activity         user_activity_day rows already limited to [from, to] (user_id, day, heartbeats, listening_seconds, quiz_submissions, parts_passed)
 * @param {object[]} input.results          progress_level_result rows joined to user_id, already limited to completed_at in the window (user_id, completed, correct_answers, total_questions)
 * @param {Map<string, number>|Record<string, number>} input.learned  learned-word count per user id
 * @param {object[]} input.feedback         feedback rows already limited to the window (user_id, created_at, page, name, message)
 * @param {string} input.from
 * @param {string} input.to
 * @param {string} input.day0
 */
export function buildReport({ lines, users, activity, results, learned, feedback, from, to, day0 }) {
  const week1End = addDays(day0, 6);
  const learnedOf = (id) => (learned instanceof Map ? learned.get(id) : learned?.[id]) ?? 0;
  const matched = matchUsers(lines, users);
  const actBy = group(activity, "user_id");
  const resBy = group(results, "user_id");
  const fbBy = group(feedback, "user_id");
  const cohortOf = new Map();

  const userRows = [];
  const dayRows = [];
  for (const { line, user } of matched) {
    if (!user) {
      userRows.push({ email: line.email, cohort: line.cohort, found: "no" });
      continue;
    }
    cohortOf.set(user.id, line);
    const days = (actBy.get(user.id) ?? []).filter((r) => r.day >= from && r.day <= to);
    const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const res = resBy.get(user.id) ?? [];
    const correct = sum(res, "correct_answers");
    const total = sum(res, "total_questions");
    const fb = fbBy.get(user.id) ?? [];

    userRows.push({
      email: line.email,
      cohort: line.cohort,
      found: "yes",
      user_id: user.id,
      username: user.username,
      signed_up_at: iso(user.created_at),
      onboarding_english_level: user.onboarding_english_level ?? "",
      onboarding_listening_experience: user.onboarding_listening_experience ?? "",
      active_days: new Set(days.map((r) => r.day)).size,
      active_days_week1: new Set(days.filter((r) => r.day >= day0 && r.day <= week1End).map((r) => r.day)).size,
      returned_after_week1: yesNo(days.some((r) => r.day > week1End)),
      listening_minutes_window: round1(sum(days, "listening_seconds") / 60),
      quiz_submissions: sum(days, "quiz_submissions"),
      parts_passed: sum(days, "parts_passed"),
      quiz_accuracy_pct: total > 0 ? round1((correct / total) * 100) : "",
      parts_completed_window: res.filter((r) => r.completed).length,
      words_learned_total: learnedOf(user.id),
      streak_longest: user.streak_longest ?? 0,
      total_listening_minutes_lifetime: round1((user.total_listening_seconds ?? 0) / 60),
      last_active_at: iso(user.last_active_at),
      feedback_count: fb.length,
    });
    for (const r of [...days].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
      dayRows.push({
        email: line.email, cohort: line.cohort, day: r.day,
        heartbeats: r.heartbeats, listening_seconds: r.listening_seconds,
        quiz_submissions: r.quiz_submissions, parts_passed: r.parts_passed,
      });
    }
  }

  const feedbackRows = [];
  for (const f of [...feedback].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
    const line = cohortOf.get(f.user_id);
    if (!line) continue;
    feedbackRows.push({
      email: line.email, cohort: line.cohort, created_at: iso(f.created_at),
      page: f.page ?? "", name: f.name, message: f.message,
    });
  }
  return { userRows, dayRows, feedbackRows };
}
