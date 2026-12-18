import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDays, buildReport, csvEscape, matchUsers, parseArgs, parseCohortCsv, parseCsv, toCsv, withBom,
} from "./pilotReport.lib.js";

describe("parseArgs", () => {
  it("parses the options and defaults day0 and out", () => {
    const a = parseArgs(["--cohort", "c.csv", "--from", "2026-12-10", "--to=2026-12-24"]);
    assert.deepEqual(a, { cohort: "c.csv", from: "2026-12-10", to: "2026-12-24", day0: "2026-12-10", out: "./pilot-out" });
    const b = parseArgs(["--cohort", "c", "--from", "2026-12-10", "--to", "2026-12-24", "--day0", "2026-12-11", "--out", "x"]);
    assert.equal(b.day0, "2026-12-11");
    assert.equal(b.out, "x");
  });
  it("rejects missing, malformed and reversed input", () => {
    assert.throws(() => parseArgs(["--from", "2026-12-10", "--to", "2026-12-24"]), /--cohort/);
    assert.throws(() => parseArgs(["--cohort", "c", "--from", "2026-13-10", "--to", "2026-12-24"]), /real date/);
    assert.throws(() => parseArgs(["--cohort", "c", "--from", "2026-12-10", "--to", "2026-12-01"]), /before/);
    assert.throws(() => parseArgs(["--cohort", "c", "--from", "2026-12-10", "--to", "2026-12-24", "--nope", "1"]), /Unknown/);
  });
});

describe("dates", () => {
  it("adds days across month and year ends", () => {
    assert.equal(addDays("2026-12-30", 3), "2027-01-02");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  });
});

describe("csv", () => {
  it("escapes commas, quotes and newlines", () => {
    assert.equal(csvEscape('a,"b"\nc'), '"a,""b""\nc"');
    assert.equal(csvEscape("plain"), "plain");
    assert.equal(csvEscape(null), "");
    assert.equal(csvEscape(0), "0");
  });
  it("round-trips through parseCsv", () => {
    const rows = [{ a: 'x,"y"', b: "line1\nline2" }, { a: "Привет", b: "" }];
    const parsed = parseCsv(toCsv(["a", "b"], rows));
    assert.deepEqual(parsed, [["a", "b"], ['x,"y"', "line1\nline2"], ["Привет", ""]]);
  });
  it("adds a BOM", () => assert.equal(withBom("a")[0], "﻿"));
  it("reads a cohort file with BOM, CRLF and blank lines", () => {
    const got = parseCohortCsv("﻿Email,Cohort\r\nA@x.ru,A\r\n\r\nbob, B \r\n");
    assert.deepEqual(got, [{ email: "A@x.ru", cohort: "A" }, { email: "bob", cohort: "B" }]);
    assert.throws(() => parseCohortCsv("foo,bar\n1,2"), /header/);
  });
});

describe("matchUsers", () => {
  it("matches email case-insensitively, then username", () => {
    const users = [{ id: "1", email: "Ann@X.ru", username: "ann" }, { id: "2", email: null, username: "Bob" }];
    const m = matchUsers([{ email: "ann@x.RU", cohort: "A" }, { email: "bob", cohort: "B" }, { email: "zed", cohort: "B" }], users);
    assert.deepEqual(m.map((x) => x.user?.id ?? null), ["1", "2", null]);
  });
});

describe("buildReport", () => {
  const users = [{
    id: "u1", email: "a@x.ru", username: "a", created_at: new Date("2026-12-09T10:00:00Z"),
    onboarding_english_level: "B1", onboarding_listening_experience: null,
    streak_longest: 4, total_listening_seconds: 3600, last_active_at: new Date("2026-12-20T10:00:00Z"),
  }];
  const act = (day, ls, q = 0, p = 0) => ({ user_id: "u1", day, heartbeats: 2, listening_seconds: ls, quiz_submissions: q, parts_passed: p });
  const base = {
    lines: [{ email: "A@x.ru", cohort: "A" }, { email: "ghost@x.ru", cohort: "B" }],
    users,
    activity: [act("2026-12-10", 600, 1, 1), act("2026-12-12", 330, 2, 1), act("2026-12-18", 60), act("2026-12-30", 999)],
    results: [
      { user_id: "u1", completed: true, correct_answers: 4, total_questions: 5 },
      { user_id: "u1", completed: false, correct_answers: 1, total_questions: 5 },
    ],
    learned: new Map([["u1", 12]]),
    feedback: [
      { user_id: "u1", created_at: new Date("2026-12-11T10:00:00Z"), page: "/x", name: "A", message: "hi, there" },
      { user_id: "other", created_at: new Date("2026-12-11T10:00:00Z"), page: null, name: "Z", message: "no" },
    ],
    from: "2026-12-10", to: "2026-12-24", day0: "2026-12-10",
  };

  it("aggregates one tester and flags a missing one", () => {
    const { userRows, dayRows, feedbackRows } = buildReport(base);
    assert.equal(userRows.length, 2);
    assert.deepEqual(userRows[1], { email: "ghost@x.ru", cohort: "B", found: "no" });
    const u = userRows[0];
    assert.equal(u.found, "yes");
    assert.equal(u.active_days, 3); // 12-30 is outside the window
    assert.equal(u.active_days_week1, 2); // 12-10 and 12-12; 12-18 is past day0+6
    assert.equal(u.returned_after_week1, "yes");
    assert.equal(u.listening_minutes_window, 16.5);
    assert.equal(u.quiz_submissions, 3);
    assert.equal(u.parts_passed, 2);
    assert.equal(u.quiz_accuracy_pct, 50);
    assert.equal(u.parts_completed_window, 1);
    assert.equal(u.words_learned_total, 12);
    assert.equal(u.total_listening_minutes_lifetime, 60);
    assert.equal(u.onboarding_listening_experience, "");
    assert.equal(u.feedback_count, 1);
    assert.equal(dayRows.length, 3);
    assert.equal(dayRows[0].day, "2026-12-10");
    assert.equal(feedbackRows.length, 1);
    assert.equal(feedbackRows[0].email, "A@x.ru");
  });

  it("returned_after_week1 is no when only week one is active, and accuracy is blank without results", () => {
    const { userRows } = buildReport({ ...base, activity: [act("2026-12-16", 60)], results: [] });
    assert.equal(userRows[0].returned_after_week1, "no");
    assert.equal(userRows[0].quiz_accuracy_pct, "");
  });

  it("honours a later day0", () => {
    const { userRows } = buildReport({ ...base, day0: "2026-12-12" });
    assert.equal(userRows[0].active_days_week1, 2); // 12-12 and 12-18
    assert.equal(userRows[0].returned_after_week1, "no"); // 12-18 is the last day of week one
  });
});
