"""Join a parsed set (parse-doc.py), a word list and the audio folder into the
manifest that backend/src/scripts/importStorySet.mjs reads.

    python -I scripts/story-set/build-manifest.py <set.json> <words.json> "<folder>" > manifest.json

Folder layout (one subfolder per part, sorted by name = part order):
    <part folder>/<the part's audio>.mp3      exactly one mp3 at this level
    <part folder>/Quiz/q<k>fast.mp3, q<k>slow.mp3
    <part folder>/Vocabulary/<audioKey>.mp3

words.json: { "story": {...}, "parts": { "<n>": { "titleRu", "words": [{audioKey, kind, word, definition}],
"skip": {"<clip stem>": "reason"} } } }

Exits 1 (and prints why to stderr) when a vocabulary clip has no entry and no
"skip" reason, or an entry has no clip, so nothing half-matched is imported.
"""

import json
import os
import re
import sys

# "LEO:", "KATRIN:", "LEO (NARRATOR):", "UNCLE GREG:"
SPEAKER = re.compile(r"^[A-ZÀ-Ý][A-ZÀ-Ý .'-]{0,30}(\([A-ZÀ-Ý .'-]+\))?:\s*")


def folder_title(folder_name, doc_title):
    """The folder name is the right title. Folders can't hold "?" etc., so when
    the two agree apart from case and punctuation, the doc's spelling is kept."""
    title = re.sub(r"^\d+(\.\d+)*\.?\s+", "", folder_name).strip()
    squash = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
    return doc_title if squash(title) == squash(doc_title) else title


def main(set_path, words_path, folder):
    doc = json.load(open(set_path, encoding="utf-8"))
    words = json.load(open(words_path, encoding="utf-8"))
    dirs = sorted(d for d in os.listdir(folder) if os.path.isdir(os.path.join(folder, d)) and not d.startswith(("_", ".")))
    problems = []
    if len(dirs) != len(doc["parts"]):
        problems.append(f"{len(dirs)} part folders but the doc has {len(doc['parts'])} stories")

    parts = []
    for p, d in zip(doc["parts"], dirs):
        n = p["number"]
        spec = words["parts"].get(str(n), {})
        top = [f for f in os.listdir(os.path.join(folder, d)) if f.lower().endswith(".mp3")]
        if len(top) != 1:
            problems.append(f"part {n}: expected one part mp3 in '{d}', found {top}")

        quiz = []
        for k, q in enumerate(p["quiz"], start=1):
            entry = {"question": q["question"], "options": q["options"], "correctAnswer": q["correct"]}
            for speed in ("fast", "slow"):
                rel = os.path.join(d, "Quiz", f"q{k}{speed}.mp3")
                if os.path.exists(os.path.join(folder, rel)):
                    entry[speed] = rel
                else:
                    problems.append(f"part {n}: no {rel}")
            if len(q["options"]) != 4 or q["correct"] is None:
                problems.append(f"part {n} question {k}: needs 4 options and a correct answer")
            quiz.append(entry)

        vocab_dir = os.path.join(folder, d, "Vocabulary")
        clips = {f[:-4] for f in os.listdir(vocab_dir) if f.lower().endswith(".mp3")} if os.path.isdir(vocab_dir) else set()
        listed = {w["audioKey"] for w in spec.get("words", [])}
        skipped = set(spec.get("skip", {}))
        for c in sorted(clips - listed - skipped):
            problems.append(f"part {n}: clip '{c}' has no word entry")
        for w in sorted(listed - clips):
            problems.append(f"part {n}: word '{w}' has no clip")

        lists = {"vocabulary": [], "phrasalVerbs": []}
        for w in spec.get("words", []):
            target = "phrasalVerbs" if w["kind"] == "phrasal" else "vocabulary"
            lists[target].append({
                "audioKey": w["audioKey"],
                "word": w["word"],
                "definition": w.get("definition", ""),
                "file": os.path.join(d, "Vocabulary", w["audioKey"] + ".mp3"),
            })

        transcript = "\n\n".join(SPEAKER.sub("", para) for para in p["transcript"].split("\n\n"))
        title = folder_title(d, p["title"])
        parts.append({
            "partNumber": n,
            "title": title,
            "audio": os.path.join(d, top[0]) if len(top) == 1 else None,
            "intro": {"title": {"en": title, "ru": spec["titleRu"]}} if spec.get("titleRu") else None,
            "transcript": transcript,
            "quiz": quiz,
            **lists,
        })

    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit(1)
    print(json.dumps({**words["story"], "parts": parts}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(*sys.argv[1:4])
