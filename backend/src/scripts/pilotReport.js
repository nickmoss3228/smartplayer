// scripts/pilotReport.js
//
// Turns the database into per-tester CSVs for the pilot analysis:
//   users.csv     one row per line of the cohort file
//   days.csv      one row per tester per active day (long format, for charts)
//   feedback.csv  feedback the testers sent inside the window
// Files are UTF-8 with a BOM so Excel opens Cyrillic correctly.
//
// STRICTLY READ-ONLY: every statement below is a SELECT. Nothing is written to
// the database; the only files written are the three CSVs in --out.
//
// cohort.csv has the header `email,cohort`. The email is matched
// case-insensitively against users.email; if nothing matches, the same value is
// tried as a username. Days are Moscow dates, like user_activity_day.day.
//
// Usage (from backend/, against whatever DATABASE_URL points at):
//   node --import tsx src/scripts/pilotReport.js --cohort cohort.csv \
//     --from 2026-12-10 --to 2026-12-24 [--day0 2026-12-10] [--out ./pilot-out]
//
// Against production: keep this open in another terminal
//   ssh -N -L 15432:localhost:5432 smartplayer
// then, for that one command only, point DATABASE_URL at the tunnel:
//   DATABASE_URL=postgres://<user>:<password>@localhost:15432/smartplayer_prod \
//     node --import tsx src/scripts/pilotReport.js ...
// (add PGSSL=disable if the connection complains about TLS).

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { closeDb, db, ping } from "../db/index.js";
import {
  DAY_COLUMNS,
  FEEDBACK_COLUMNS,
  USER_COLUMNS,
  addDays,
  buildReport,
  matchUsers,
  moscowStart,
  parseArgs,
  parseCohortCsv,
  toCsv,
  withBom,
} from "./pilotReport.lib.js";

const list = (ids) =>
  sql.join(
    ids.map((i) => sql`${i}`),
    sql`, `,
  );
const rowsOf = (res) => res.rows ?? res;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const lines = parseCohortCsv(fs.readFileSync(args.cohort, "utf8"));
  const { database } = await ping();
  console.log(`Database: ${database} (read-only)`);

  const keys = [...new Set(lines.map((l) => l.email.toLowerCase()))];
  const users = keys.length
    ? rowsOf(
        await db().execute(sql`
          SELECT id, email, username, created_at, onboarding_english_level,
                 onboarding_listening_experience, streak_longest,
                 total_listening_seconds, last_active_at
          FROM users
          WHERE lower(email) IN (${list(keys)}) OR lower(username) IN (${list(keys)})`),
      )
    : [];
  const ids = [...new Set(matchUsers(lines, users).flatMap((m) => (m.user ? [m.user.id] : [])))];

  // The window is whole Moscow days, so the timestamp filters use Moscow midnights.
  const winStart = moscowStart(args.from).toISOString();
  const winEnd = moscowStart(addDays(args.to, 1)).toISOString();
  let activity = [];
  let results = [];
  let learned = new Map();
  let feedback = [];
  if (ids.length) {
    activity = rowsOf(
      await db().execute(sql`
        SELECT user_id, day::text AS day, heartbeats, listening_seconds, quiz_submissions, parts_passed
        FROM user_activity_day
        WHERE user_id IN (${list(ids)}) AND day >= ${args.from}::date AND day <= ${args.to}::date`),
    );
    results = rowsOf(
      await db().execute(sql`
        SELECT p.user_id, r.completed, r.correct_answers, r.total_questions
        FROM progress_level_result r JOIN progress p ON p.id = r.progress_id
        WHERE p.user_id IN (${list(ids)})
          AND r.completed_at >= ${winStart}::timestamptz
          AND r.completed_at < ${winEnd}::timestamptz`),
    );
    learned = new Map(
      rowsOf(
        await db().execute(sql`
          SELECT user_id, count(*)::int AS n FROM user_learned_word
          WHERE user_id IN (${list(ids)}) GROUP BY user_id`),
      ).map((r) => [r.user_id, r.n]),
    );
    feedback = rowsOf(
      await db().execute(sql`
        SELECT user_id, created_at, page, name, message FROM feedback
        WHERE user_id IN (${list(ids)})
          AND created_at >= ${winStart}::timestamptz
          AND created_at < ${winEnd}::timestamptz`),
    );
  }

  const { userRows, dayRows, feedbackRows } = buildReport({ lines, users, activity, results, learned, feedback, ...args });

  fs.mkdirSync(args.out, { recursive: true });
  const write = (name, columns, rows) =>
    fs.writeFileSync(path.join(args.out, name), withBom(toCsv(columns, rows)), "utf8");
  write("users.csv", USER_COLUMNS, userRows);
  write("days.csv", DAY_COLUMNS, dayRows);
  write("feedback.csv", FEEDBACK_COLUMNS, feedbackRows);

  const missing = userRows.filter((r) => r.found === "no");
  console.log(
    `${userRows.length} cohort line(s), ${userRows.length - missing.length} found; ` +
      `${dayRows.length} day row(s), ${feedbackRows.length} feedback row(s) -> ${path.resolve(args.out)}`,
  );
  if (missing.length) console.log(`Not found: ${missing.map((r) => r.email).join(", ")}`);
}

// Only when run directly, so tests can import without side effects.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .catch((err) => {
      console.error(err.message ?? err);
      process.exitCode = 1;
    })
    .finally(closeDb);
}
