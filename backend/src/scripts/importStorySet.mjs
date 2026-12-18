// Put a ready story set (audio folder + manifest) into a story through the
// admin API — the same endpoints the Story Builder calls, so every validator
// and the bucket key layout apply exactly as they do in /admin.
//
//   node src/scripts/importStorySet.mjs --manifest <set.json> --folder "<audio dir>" [--api URL] [--commit] [--overwrite [sections]]
//
// Dry run by default: it logs in, reads the story, and prints what it would do.
// --commit uploads and saves. Without --overwrite, anything the story already
// has (a quiz, a word list, a transcript, a preview card, part audio that
// differs from the file) is left alone and reported, never replaced.
//
// The admin code comes from STORY_ADMIN_CODE. Only when --api is localhost does
// it fall back to ADMIN_CODE in backend/.env (a local dev value). Production's
// code is never read from a file: whoever runs it sets the variable.
//
// Where the files land is decided by the backend it talks to: the local
// backend writes to the STAGING bucket, the production backend to production.
//
// Manifest shape (paths are relative to --folder):
// {
//   "difficulty": "easy", "storyId": "leos-new-car", "storyName": "Leo's New Car",
//   "localized": { "title": { "en": "", "ru": "" }, "description": { "en": "", "ru": "" } },
//   "parts": [{
//     "partNumber": 1, "title": "Can You Help Me, Dad?", "audio": "1.1 .../part.mp3",
//     "intro": { "title": { "en": "", "ru": "" } } | null,
//     "transcript": "...",
//     "quiz": [{ "question": "", "options": ["", "", "", ""], "correctAnswer": 0, "fast": "Quiz/q1fast.mp3", "slow": "Quiz/q1slow.mp3" }],
//     "vocabulary":   [{ "audioKey": "lend", "word": "одолжить", "definition": "", "file": "Vocabulary/lend.mp3" }],
//     "phrasalVerbs": [{ ...same }]
//   }]
// }

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const manifestPath = option("manifest");
const folder = option("folder");
const api = option("api", "http://localhost:3000").replace(/\/$/, "");
const commit = flag("commit");
// --overwrite alone = every section; --overwrite transcript,vocabulary = only those.
const SECTIONS = ["audio", "intro", "transcript", "quiz", "vocabulary", "phrasalVerbs"];
const overwriteArg = flag("overwrite") ? option("overwrite", "") : null;
const overwriteSet =
  overwriteArg === null
    ? new Set()
    : !overwriteArg || overwriteArg.startsWith("--")
      ? new Set(SECTIONS)
      : new Set(overwriteArg.split(",").map((s) => s.trim()));
for (const s of overwriteSet) {
  if (!SECTIONS.includes(s)) {
    console.error(`Unknown --overwrite section "${s}". Use: ${SECTIONS.join(",")}`);
    process.exit(2);
  }
}
const may = (section) => overwriteSet.has(section);
const overwrite = overwriteSet.size > 0;

if (!manifestPath || !folder) {
  console.error('Usage: node src/scripts/importStorySet.mjs --manifest <set.json> --folder "<audio dir>" [--api URL] [--commit] [--overwrite]');
  process.exit(2);
}

const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(api);
let code = process.env.STORY_ADMIN_CODE;
if (!code && isLocal) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const env = dotenv.config({ path: path.join(here, "../../.env"), processEnv: {} }).parsed ?? {};
  code = env.ADMIN_CODE ?? env.ADMIN_CODES?.split(",")[0]?.split(":").pop();
}
if (!code) {
  console.error("Set STORY_ADMIN_CODE (it is only read from backend/.env for a localhost --api).");
  process.exit(2);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const report = { done: [], skipped: [], wouldDo: [] };
const note = (bucket, line) => {
  report[bucket].push(line);
  console.log(`${bucket === "done" ? "  done " : bucket === "skipped" ? "  SKIP " : "  plan "} ${line}`);
};

let token;
// A dropped connection ("fetch failed") is retried: every call here is safe
// to repeat — uploads land on fixed keys and saves replace whole lists.
async function fetchWithRetry(url, init, attempts = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (i >= attempts) throw error;
      console.log(`  (network error, retry ${i}/${attempts - 1}: ${error.cause?.code ?? error.message})`);
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

async function call(method, route, body) {
  const res = await fetchWithRetry(`${api}/api${route}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${route} → ${res.status} ${data.error ?? ""}`.trim());
  return data;
}

const fileAt = (rel) => {
  const full = path.join(folder, rel);
  if (!fs.existsSync(full)) throw new Error(`Missing file: ${full}`);
  return full;
};

// The backend versions every upload as ?v=<first 8 hex of sha256>, so a stored
// URL tells us whether it already holds this exact file.
const hash8 = (full) => crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex").slice(0, 8);
const sameFile = (url, full) => !!url && new URL(url).searchParams.get("v") === hash8(full);

async function upload(storyPk, partNumber, rel, kind, query = {}) {
  const full = fileAt(rel);
  const form = new FormData();
  form.append("file", new Blob([fs.readFileSync(full)], { type: "audio/mpeg" }), path.basename(full));
  const qs = new URLSearchParams({ kind, ...query }).toString();
  const { url } = await call("POST", `/admin/stories/${storyPk}/parts/${partNumber}/upload?${qs}`, form);
  return url;
}

async function main() {
  console.log(`${commit ? "COMMIT" : "DRY RUN"} → ${api}${overwrite ? ` (overwrite: ${[...overwriteSet].join(",")})` : ""}`);
  ({ token } = await call("POST", "/admin/login", { code }));

  const { difficulty, storyId } = manifest;
  const { stories } = await call("GET", `/admin/stories?difficulty=${difficulty}`);
  let summary = stories.find((s) => s.storyId === storyId);

  if (!summary) {
    if (!commit) {
      note("wouldDo", `create ${difficulty}/${storyId} with ${manifest.parts.length} parts (unpublished)`);
      return;
    }
    const created = await call("POST", "/admin/stories/import", {
      difficulty,
      storyId,
      storyName: manifest.storyName,
      description: manifest.description ?? "",
      localized: manifest.localized,
      totalParts: manifest.parts.length,
      parts: manifest.parts.map((p) => ({ partNumber: p.partNumber, title: p.title ?? "" })),
    });
    summary = created.story;
    note("done", `created ${difficulty}/${storyId} (unpublished)`);
  } else {
    console.log(`Found ${difficulty}/${storyId} — published: ${summary.published}`);
  }

  const storyPk = summary._id ?? summary.id;
  const { story } = await call("GET", `/admin/stories/${storyPk}`);

  for (const mp of manifest.parts) {
    const part = story.parts.find((p) => p.partNumber === mp.partNumber);
    const tag = `part ${mp.partNumber}`;
    console.log(`\n${tag} — ${mp.title ?? ""}`);
    if (!part) {
      note("skipped", `${tag}: the story has no such part`);
      continue;
    }

    // Audio
    if (mp.audio) {
      const full = fileAt(mp.audio);
      if (sameFile(part.audioUrl, full)) note("skipped", `${tag} audio: already this exact file`);
      else if (part.audioUrl && !may("audio")) note("skipped", `${tag} audio: a DIFFERENT file is stored; not replaced`);
      else if (!commit) note("wouldDo", `${tag} audio: upload ${mp.audio}`);
      else {
        const url = await upload(storyPk, mp.partNumber, mp.audio, "audio");
        await call("PATCH", `/admin/stories/${storyPk}/parts/${mp.partNumber}/markers`, {
          timeMarkers: part.timeMarkers ?? [],
          audioUrl: url,
        });
        note("done", `${tag} audio uploaded`);
      }
    }

    // Preview card (its title is what the player calls the part)
    if (mp.intro) {
      if (part.intro && !may("intro")) note("skipped", `${tag} card: already has one`);
      else if (!commit) note("wouldDo", `${tag} card: title "${mp.intro.title?.en}" / "${mp.intro.title?.ru}"`);
      else {
        await call("PUT", `/admin/stories/${storyPk}/parts/${mp.partNumber}/intro`, { intro: mp.intro });
        note("done", `${tag} card saved`);
      }
    }

    // Transcript
    if (mp.transcript) {
      if (part.transcript && !may("transcript")) note("skipped", `${tag} transcript: already has one`);
      else if (!commit) note("wouldDo", `${tag} transcript: ${mp.transcript.length} chars`);
      else {
        await call("PUT", `/admin/stories/${storyPk}/parts/${mp.partNumber}/transcript`, { transcript: mp.transcript });
        note("done", `${tag} transcript saved`);
      }
    }

    // Quiz
    if (mp.quiz?.length) {
      if (part.quiz?.length && !may("quiz")) note("skipped", `${tag} quiz: already has ${part.quiz.length} questions`);
      else if (!commit) {
        mp.quiz.forEach((q) => [q.fast, q.slow].filter(Boolean).forEach(fileAt));
        note("wouldDo", `${tag} quiz: ${mp.quiz.length} questions, ${mp.quiz.filter((q) => q.fast).length} fast + ${mp.quiz.filter((q) => q.slow).length} slow clips`);
      } else {
        const quiz = [];
        for (const [index, q] of mp.quiz.entries()) {
          const fast = q.fast ? await upload(storyPk, mp.partNumber, q.fast, "quizFast", { index }) : null;
          const slow = q.slow ? await upload(storyPk, mp.partNumber, q.slow, "quizSlow", { index }) : null;
          quiz.push({
            question: q.question,
            options: q.options,
            correctAnswer: q.correctAnswer,
            referenceTime: q.referenceTime ?? 0,
            audio: { fast, slow },
          });
        }
        await call("PUT", `/admin/stories/${storyPk}/parts/${mp.partNumber}/quiz`, { quiz });
        note("done", `${tag} quiz saved (${quiz.length})`);
      }
    }

    // Words: the two lists have their own endpoints and upload kinds
    for (const [listName, endpoint, kind] of [
      ["vocabulary", "vocabulary", "vocab"],
      ["phrasalVerbs", "phrasal-verbs", "phrasal"],
    ]) {
      const words = mp[listName] ?? [];
      if (!words.length) continue;
      if (part[listName]?.length && !may(listName)) {
        note("skipped", `${tag} ${listName}: already has ${part[listName].length} words`);
        continue;
      }
      if (!commit) {
        words.forEach((w) => fileAt(w.file));
        note("wouldDo", `${tag} ${listName}: ${words.length} words`);
        continue;
      }
      const saved = [];
      for (const w of words) {
        const audioUrl = await upload(storyPk, mp.partNumber, w.file, kind, { audioKey: w.audioKey });
        saved.push({ word: w.word, definition: w.definition ?? "", audioKey: w.audioKey, audioUrl });
      }
      await call("PUT", `/admin/stories/${storyPk}/parts/${mp.partNumber}/${endpoint}`, { [listName]: saved });
      note("done", `${tag} ${listName} saved (${saved.length})`);
    }
  }
}

main()
  .then(() => {
    console.log(`\n${report.done.length} done, ${report.wouldDo.length} planned, ${report.skipped.length} skipped.`);
  })
  .catch((error) => {
    console.error(`\nStopped: ${error.message}`);
    process.exit(1);
  });
