// services/testingServices.ts
//
// Taking a listening test (/api/testing). Server side:
// backend/src/controllers/testing.controller.js, rules in
// backend/src/helpers/testAttempts.js, design in docs/testing-engine.md §5.
//
// The server owns everything that decides a result: which recordings a test
// gets, how many plays are left, the deadline and the marking. While a test is
// in progress the attempt carries no answers, scripts or audio addresses; a
// play is asked for one at a time and answered with a short-lived link.

import axios from "axios";
import { API_BASE } from "./apiClient";
import type { CefrLevel } from "../modules/testing/testLevels";

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

// ── shapes ──────────────────────────────────────────────────────────────────

interface ChoiceTaskBase {
  key: string;
  options: string[];
  /** Only once submitted: the index of the right option. */
  correct?: number;
  points?: number;
  maxPoints?: number;
}

export type AttemptTask =
  | (ChoiceTaskBase & { kind: "quiz"; question: string })
  /** `sentence` holds the gap as "___". */
  | (ChoiceTaskBase & { kind: "gapFill"; sentence: string })
  /** "What does this phrase from the recording mean?" */
  | (ChoiceTaskBase & { kind: "words"; phrase: string })
  | {
      key: string;
      kind: "dictation";
      /** Played with playClip(attempt, clip): a short stretch of the recording. */
      clip: string;
      clipSeconds: number;
      playsLeft: number;
      /** Only once submitted: the words spoken. */
      correct?: string;
      points?: number;
      maxPoints?: number;
    };

export interface AttemptSection {
  /** Played with playClip(attempt, clip). */
  clip: string;
  durationSeconds: number;
  playsLeft: number;
  /** Only once submitted. */
  title?: string;
  script?: string;
  tasks: AttemptTask[];
}

export interface AttemptResult {
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  passPercent: number;
  /** Closed by the clock rather than by the student. */
  timedOut: boolean;
  submittedAt: string;
}

/** An option index for a choice, the typed text for a dictation. */
export type AnswerValue = number | string;

export interface Attempt {
  id: string;
  level: CefrLevel;
  status: "in_progress" | "submitted";
  startedAt: string;
  deadlineAt: string;
  playsPerClip: number;
  answers: Record<string, AnswerValue>;
  sections: AttemptSection[];
  result: AttemptResult | null;
}

/**
 * A listening-test certificate as anyone with its code may see it. One per
 * student and level; a better pass updates it and keeps the code.
 */
export interface Certificate {
  /** "MLK-7Q4K-2M9X"; the public page is /certificate/<code>. */
  code: string;
  level: CefrLevel;
  /** The name to print; null until the holder gives one. */
  holderName: string | null;
  score: number;
  maxScore: number;
  percent: number;
  issuedAt: string;
  updatedAt: string;
  /** False once an admin has revoked it. */
  valid: boolean;
  revokedAt: string | null;
  /** True when the signed-in person holds it (and may set the name). */
  mine: boolean;
}

/** An attempt as the screen gets it; `certificate` is set once a submitted attempt passed. */
export interface AttemptWithCertificate {
  attempt: Attempt;
  certificate: Certificate | null;
}

export interface LevelStanding {
  id: CefrLevel;
  /** False: not enough new recordings for this student yet ("being prepared"). */
  enoughItems: boolean;
  /** Set when the student must wait (a day after the last try). */
  availableAt: string | null;
  attempts: number;
  passed: boolean;
  bestPercent: number | null;
  last: { id: string; percent: number; passed: boolean; submittedAt: string } | null;
  certificate: Certificate | null;
}

export interface LevelsOverview {
  openAttempt: { id: string; level: CefrLevel; deadlineAt: string } | null;
  levels: LevelStanding[];
}

export interface Play {
  url: string;
  /** Seconds into the recording to start at. */
  start: number;
  /** Seconds to stop at; null plays to the end. */
  end: number | null;
  playsLeft: number;
}

/**
 * A refusal the screen should explain rather than show as a failure:
 * - `in_progress`: another test is open (`attemptId`, `level` say which);
 * - `cooldown`: too soon after the last try at this level (`availableAt`);
 * - `not_enough_items`: new tests for this level are being prepared;
 * - `no_plays_left`: this clip's plays are used up;
 * - `closed`: the test is finished (the clock ran out); `attempt` is the result
 *   and `certificate` is set if it passed.
 */
export class TestingRefusal extends Error {
  constructor(
    readonly code: "in_progress" | "cooldown" | "not_enough_items" | "no_plays_left" | "closed",
    readonly details: {
      attemptId?: string;
      level?: CefrLevel;
      availableAt?: string;
      attempt?: Attempt;
      certificate?: Certificate | null;
    },
  ) {
    super(code);
    this.name = "TestingRefusal";
  }
}

/** Turns a 409 with a known code into a TestingRefusal; rethrows anything else. */
async function call<T>(request: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await request()).data;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 409 && typeof err.response.data?.code === "string") {
      const { code, ...details } = err.response.data;
      throw new TestingRefusal(code, details);
    }
    throw err;
  }
}

// ── calls ───────────────────────────────────────────────────────────────────

export const fetchTestingLevels = (token: string): Promise<LevelsOverview> =>
  call(() => axios.get(`${API_BASE}/api/testing/levels`, auth(token)));

/** Starts a test at a level. Throws TestingRefusal for in_progress, cooldown or not_enough_items. */
export const startTestAttempt = async (token: string, level: CefrLevel): Promise<Attempt> =>
  (await call<{ attempt: Attempt }>(() => axios.post(`${API_BASE}/api/testing/attempts`, { level }, auth(token))))
    .attempt;

/** The attempt as it stands; one whose time ran out comes back submitted. */
export const fetchTestAttempt = (token: string, id: string): Promise<AttemptWithCertificate> =>
  call(() => axios.get(`${API_BASE}/api/testing/attempts/${id}`, auth(token)));

/**
 * Uses one play of a clip and returns where to play it from. Call it when the
 * student presses play, not ahead of time: the link only lives two minutes.
 * Throws TestingRefusal for no_plays_left or closed.
 */
export const playTestClip = (token: string, attemptId: string, clip: string): Promise<Play> =>
  call(() => axios.post(`${API_BASE}/api/testing/attempts/${attemptId}/play`, { clip }, auth(token)));

/** Saves answers as the student goes; null clears one. Returns every saved answer. */
export const saveTestAnswers = async (
  token: string,
  attemptId: string,
  answers: Record<string, AnswerValue | null>,
): Promise<Record<string, AnswerValue>> =>
  (
    await call<{ answers: Record<string, AnswerValue> }>(() =>
      axios.put(`${API_BASE}/api/testing/attempts/${attemptId}/answers`, { answers }, auth(token)),
    )
  ).answers;

/**
 * Saves any last answers, marks the test and returns it with the result, and
 * the level's certificate if it passed. Safe to send twice.
 */
export const submitTestAttempt = (
  token: string,
  attemptId: string,
  answers?: Record<string, AnswerValue | null>,
): Promise<AttemptWithCertificate> =>
  call(() =>
    axios.post(`${API_BASE}/api/testing/attempts/${attemptId}/submit`, answers ? { answers } : {}, auth(token)),
  );

// ── certificates ────────────────────────────────────────────────────────────

/** Public: checks a certificate by its code. Null when there is none. A token, if given, says whether it is mine. */
export const fetchCertificate = async (code: string, token?: string | null): Promise<Certificate | null> => {
  try {
    const res = await axios.get(
      `${API_BASE}/api/certificates/${encodeURIComponent(code)}`,
      token ? auth(token) : undefined,
    );
    return res.data.certificate;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 404) return null;
    throw err;
  }
};

export const fetchMyCertificates = async (token: string): Promise<Certificate[]> =>
  (await axios.get(`${API_BASE}/api/certificates/mine`, auth(token))).data.certificates;

/**
 * Sets the name printed on the student's certificates (all of them, so they
 * match). 1–80 characters with at least one letter; the server answers 400 otherwise.
 */
export const setCertificateName = async (token: string, code: string, name: string): Promise<Certificate> =>
  (await axios.put(`${API_BASE}/api/certificates/${encodeURIComponent(code)}/name`, { name }, auth(token))).data
    .certificate;
