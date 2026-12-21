// services/testBankServices.ts
//
// The admin Test Bank's calls (/api/admin/test-items): the items the listening
// tests are drawn from. Server side: backend/src/controllers/testItems.controller.ts,
// rules in backend/src/helpers/testItems.ts, design in docs/testing-engine.md.
// Same admin token and error handling as adminServices.ts.

import { API_URL, authHeaders, parseOrThrow } from "./adminServices";
import type { CefrLevel, TestTaskKind } from "../modules/testing/testLevels";

export type TestItemStatus = "draft" | "approved" | "retired";
export type TestItemGenre = "dialogue" | "monologue" | "announcement" | "interview" | "story";

export const TEST_ITEM_GENRES: TestItemGenre[] = ["dialogue", "monologue", "announcement", "interview", "story"];

/** Must match backend/src/helpers/testItems.ts. */
export const OPTION_COUNT = 4;
export const GAP = "___";

export type TestTask =
  | { id: string; kind: "quiz"; question: string; options: string[]; answer: number }
  | { id: string; kind: "gapFill"; sentence: string; options: string[]; answer: number }
  | { id: string; kind: "dictation"; start: number; end: number; answer: string }
  | { id: string; kind: "words"; phrase: string; options: string[]; answer: number };

/**
 * Something that stands between an item and approval. `task` is the task's
 * index, or null for the item as a whole. `code` is translated under
 * `testBank.problems.<code>` in the studio namespace, with `params` as values.
 */
export interface TestItemProblem {
  task: number | null;
  code:
    | "noAudio"
    | "noTitle"
    | "noScript"
    | "tooFewTasks"
    | "kindNotUsed"
    | "questionEmpty"
    | "optionEmpty"
    | "optionsSame"
    | "sentenceEmpty"
    | "gapCount"
    | "phraseEmpty"
    | "answerEmpty"
    | "clipBackwards"
    | "clipTooLong"
    | "clipPastEnd";
  params?: Record<string, string | number>;
}

export interface TestItemSummary {
  id: string;
  level: CefrLevel;
  status: TestItemStatus;
  source: "manual" | "generated";
  title: string;
  genre: TestItemGenre;
  topic: string;
  hasAudio: boolean;
  durationSeconds: number | null;
  taskCount: number;
  problemCount: number;
  approvedAt: string | null;
  approvedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TestItem extends TestItemSummary {
  script: string;
  tasks: TestTask[];
  /** Signed, lives an hour; null without audio. */
  audioUrl: string | null;
  problems: TestItemProblem[];
}

export interface TestItemCount {
  level: CefrLevel;
  status: TestItemStatus;
  count: number;
}

/** The fields a save may change. Only a draft can be saved. */
export type TestItemPatch = Partial<Pick<TestItem, "level" | "genre" | "title" | "topic" | "script" | "tasks">>;

const BASE = `${API_URL}/api/admin/test-items`;

const json = (token: string) => ({ ...authHeaders(token), "Content-Type": "application/json" });

export async function fetchTestItems(
  token: string,
  filter: { level?: CefrLevel; status?: TestItemStatus } = {},
): Promise<{ items: TestItemSummary[]; counts: TestItemCount[] }> {
  const query = new URLSearchParams();
  if (filter.level) query.set("level", filter.level);
  if (filter.status) query.set("status", filter.status);
  const res = await fetch(`${BASE}?${query}`, { headers: authHeaders(token) });
  return parseOrThrow(res);
}

export async function fetchTestItem(token: string, id: string): Promise<TestItem> {
  const res = await fetch(`${BASE}/${id}`, { headers: authHeaders(token) });
  return (await parseOrThrow(res)).item;
}

export async function createTestItem(
  token: string,
  fields: TestItemPatch & { level: CefrLevel },
): Promise<TestItem> {
  const res = await fetch(BASE, { method: "POST", headers: json(token), body: JSON.stringify(fields) });
  return (await parseOrThrow(res)).item;
}

export async function saveTestItem(token: string, id: string, patch: TestItemPatch): Promise<TestItem> {
  const res = await fetch(`${BASE}/${id}`, { method: "PATCH", headers: json(token), body: JSON.stringify(patch) });
  return (await parseOrThrow(res)).item;
}

/** `durationSeconds` is measured in the browser (e.g. from an <audio> element's loadedmetadata). */
export async function uploadTestItemAudio(
  token: string,
  id: string,
  file: File,
  durationSeconds: number,
): Promise<TestItem> {
  const form = new FormData();
  form.append("durationSeconds", String(durationSeconds));
  form.append("file", file);
  const res = await fetch(`${BASE}/${id}/audio`, { method: "POST", headers: authHeaders(token), body: form });
  return (await parseOrThrow(res)).item;
}

/**
 * Allowed moves: draft -> approved | retired, approved -> draft | retired,
 * retired -> draft. Approving an item with problems is refused (HTTP 422):
 * the thrown Error then carries them as `problems`.
 */
export async function setTestItemStatus(token: string, id: string, status: TestItemStatus): Promise<TestItem> {
  const res = await fetch(`${BASE}/${id}/status`, {
    method: "POST",
    headers: json(token),
    body: JSON.stringify({ status }),
  });
  if (res.status === 422) {
    const data = await res.json().catch(() => ({}));
    throw Object.assign(new Error(data.error ?? "The item is not ready."), {
      problems: (data.problems ?? []) as TestItemProblem[],
    });
  }
  return (await parseOrThrow(res)).item;
}

/** Only a draft that was never approved; anything else is retired instead. */
export async function deleteTestItem(token: string, id: string): Promise<void> {
  const res = await fetch(`${BASE}/${id}`, { method: "DELETE", headers: authHeaders(token) });
  if (res.status === 204) return;
  await parseOrThrow(res);
}

/** A new task of a kind, blank, with an id unique enough for one item. */
export function blankTask(kind: TestTaskKind): TestTask {
  const id = `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const options = Array.from({ length: OPTION_COUNT }, () => "");
  switch (kind) {
    case "quiz":
      return { id, kind, question: "", options, answer: 0 };
    case "gapFill":
      return { id, kind, sentence: "", options, answer: 0 };
    case "words":
      return { id, kind, phrase: "", options, answer: 0 };
    case "dictation":
      return { id, kind, start: 0, end: 0, answer: "" };
  }
}
