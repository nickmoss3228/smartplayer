"""
alignPhrases.py: the text of every phrase (marker to marker) of a story part.

The player splits a part into phrases by its markers, but nothing stored says
which words each phrase holds. This works it out: a local speech-to-text model
(faster-whisper, CPU, no account) gives a time for every spoken word, and the
words are then matched to the part's official transcript, so the text shown
to learners is the script's own wording and spelling, not the model's
guesses. Script words the model missed take their time from their neighbours.

Used by the gap-fill exercise (and to find the phrase a quiz answer is in).

Input JSON (a list of parts):
  [{"key": "easy/leo/1", "audio": "<path to mp3>", "transcript": "...",
    "markers": [0.1, 2.5, ...]}]
Output JSON:
  {"easy/leo/1": [{"n": 1, "start": 0.1, "text": "Here I am. I am Leo."}, ...]}

Run with the venv from the malako-name-story-clips skill:
  ~/.malako-name-clips/venv/Scripts/python -I alignPhrases.py in.json out.json
"""

import difflib
import json
import re
import sys

TAG = re.compile(r"\[[^\]]*\]")


def norm(token: str) -> str:
    return re.sub(r"[^a-z0-9']", "", token.lower().replace("’", "'"))


def transcript_tokens(text: str) -> list[str]:
    return [t for t in TAG.sub(" ", text).split() if t.strip()]


def align(words, tokens):
    """A time for every transcript token, from the matched spoken words."""
    a = [norm(w[2]) for w in words]
    b = [norm(t) for t in tokens]
    times = [None] * len(tokens)
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    for block in sm.get_matching_blocks():
        for k in range(block.size):
            w = words[block.a + k]
            times[block.b + k] = (w[0] + w[1]) / 2
    # Unmatched tokens: between their known neighbours.
    known = [i for i, t in enumerate(times) if t is not None]
    if not known:
        return None
    for i in range(len(times)):
        if times[i] is not None:
            continue
        prev = max((k for k in known if k < i), default=None)
        nxt = min((k for k in known if k > i), default=None)
        if prev is None:
            times[i] = times[nxt]
        elif nxt is None:
            times[i] = times[prev]
        else:
            frac = (i - prev) / (nxt - prev)
            times[i] = times[prev] + frac * (times[nxt] - times[prev])
    return times


def phrases_for(words, transcript, markers):
    tokens = transcript_tokens(transcript)
    times = align(words, tokens)
    if times is None:
        return []
    ms = sorted(markers)
    buckets = [[] for _ in ms]
    for tok, t in zip(tokens, times):
        idx = max((j for j, m in enumerate(ms) if m <= t + 0.05), default=0)
        buckets[idx].append(tok)
    return [{"n": j + 1, "start": ms[j], "text": " ".join(b)} for j, b in enumerate(buckets)]


def main():
    src, out = sys.argv[1], sys.argv[2]
    parts = json.load(open(src, encoding="utf-8"))
    from faster_whisper import WhisperModel

    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    result = {}
    for part in parts:
        segs, _ = model.transcribe(part["audio"], word_timestamps=True, language="en")
        words = [[w.start, w.end, w.word.strip()] for s in segs for w in s.words]
        result[part["key"]] = phrases_for(words, part["transcript"], part["markers"])
        print(part["key"], len(result[part["key"]]), "phrases", flush=True)
    json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
