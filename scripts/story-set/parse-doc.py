"""Pull one set out of a story-set .docx (the Claude Docs export) as JSON.

    python -I scripts/story-set/parse-doc.py "<doc>.docx" <set number> > set.json

The doc is laid out as: a level-2 heading "Set N — <name>", then per story a
level-3 heading "N.M <title>", the script paragraphs, five "Question k." blocks
(four "A) .." options and a "Correct answer: X" line), and a word table read as
a flat run of cells after the "Word / phrase | Type | Meaning" header.

Output is the doc's content only. Matching it against the audio folder, and
the Russian text for each word (the doc has none), are the next step's job.
"""

import json
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def paragraphs(path):
    """(style, text, all_italic). Styles are "2"/"3" in the Desktop export and
    "Heading2"/"Heading3" in the claude.ai export; both become "2"/"3"."""
    root = ET.fromstring(zipfile.ZipFile(path).read("word/document.xml"))
    for p in root.iter(W + "p"):
        style = p.find(f"{W}pPr/{W}pStyle")
        style = style.get(W + "val") if style is not None else ""
        style = re.sub(r"^Heading(\d)$", r"\1", style)
        runs = [r for r in p.iter(W + "r") if "".join(t.text or "" for t in r.iter(W + "t")).strip()]
        italic = bool(runs) and all(r.find(f"{W}rPr/{W}i") is not None for r in runs)
        text = "".join(t.text or "" for t in p.iter(W + "t")).strip()
        if text:
            yield style, text, italic


def parse_set(path, set_number):
    out = {"set": set_number, "name": None, "parts": []}
    inside = False
    part = None
    mode = None  # "script" | "quiz" | "table"
    table = []

    def close_part():
        if part is None:
            return
        cells = table[3:] if table[:3] == ["Word / phrase", "Type", "Meaning"] else table
        part["docVocab"] = [
            {"term": cells[i], "type": cells[i + 1], "meaning": cells[i + 2]}
            for i in range(0, len(cells) - 2, 3)
        ]
        part["transcript"] = "\n\n".join(part.pop("_script"))
        out["parts"].append(part)

    for style, text, italic in paragraphs(path):
        if style == "2":
            m = re.match(r"Set (\d+)\s*[—-]\s*(.+)", text)
            if inside:
                break
            if m and int(m.group(1)) == set_number:
                inside = True
                out["name"] = m.group(2).strip()
            continue
        if not inside:
            continue
        if style == "3":
            close_part()
            m = re.match(r"(\d+)\.(\d+)\s+(.+)", text)
            part = {"number": int(m.group(2)), "title": m.group(3).strip(), "_script": [], "quiz": []}
            mode, table = "script", []
            continue
        if part is None:
            continue
        q = re.match(r"Question (\d+)\.\s*(.+)", text)
        if q:
            mode = "quiz"
            part["quiz"].append({"question": q.group(2).strip(), "options": [], "correct": None})
            continue
        if mode == "quiz":
            opt = re.match(r"([A-D])\)\s*(.+)", text)
            ans = re.match(r"Correct answer:\s*([A-D])", text)
            if opt:
                part["quiz"][-1]["options"].append(opt.group(2).strip())
            elif ans:
                part["quiz"][-1]["correct"] = "ABCD".index(ans.group(1))
            elif text == "Word / phrase":
                mode = "table"
                table.append(text)
            continue
        if mode == "table":
            table.append(text)
            continue
        # A wholly italic paragraph in the script is a scene note for the
        # author ("A dialogue. Sunday dinner at …"), not something said.
        # Not every note is italic (1.1's isn't), so the opening words count too.
        if italic or (not part["_script"] and re.match(r"A (dialogue|monologue)\b", text)):
            part.setdefault("sceneNotes", []).append(text)
            continue
        part["_script"].append(text)
    close_part()
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(parse_set(sys.argv[1], int(sys.argv[2])), ensure_ascii=False, indent=2))
