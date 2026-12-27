// pages/Kopilka.tsx: the копилка (/kopilka), every word the learner has proven
// by ear.
//
// Top to bottom: the jar (how many, the next milestone, mastered and due),
// Today (the spaced review, plus the word game and the dictation on a set of
// words), search and order, the stage bar with its filters (new, reviewing,
// mastered, bookmarks), then the words: on story shelves under each story's
// cover, or as one list by newest or A–Z. A tap on a word opens its window
// (components/Kopilka/WordSheet). The pure rules are modules/vocab/kopilkaModel.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useBackLayer, useGoBack } from "../hooks/useBackNav";
import { useTranslation } from "react-i18next";
import { IoBookmark, IoBookmarkOutline, IoChevronBack, IoChevronDown, IoClose, IoSearch, IoVolumeHigh } from "react-icons/io5";
import { HUB_ENABLED } from "../config/features";
import { useAuth } from "../context/AuthContext";
import { useVocabProgress } from "../components/Player/hooks/useVocabProgress";
import { useVocabAudio } from "../components/Player/hooks/useVocabAudio";
import { WordBoard } from "../components/Player/Vocabulary/WordBoard";
import { DictationBoard } from "../components/Player/Vocabulary/DictationBoard";
import { useVocabBookmarks } from "../modules/vocab/vocabBookmarks";
import type { WindowWord } from "../modules/vocab/textShape";
import {
  fetchVocabStages,
  lookupVocabPlaces,
  type VocabPlace,
  type VocabStage,
} from "../services/vocabProgressServices";
import { fetchPublishedStoriesList } from "../services/storyServices";
import { CHARACTER_COVER, type DifficultySlug } from "../types/storyGroups";
import { buttonPrimary } from "../components/ui/buttonStyles";
import { englishSpelling } from "../modules/vocab/spelling";
import { loadLastPlayed, lastPlayedHref } from "../services/lastPlayed";
import { useVocabDue } from "../modules/vocab/useVocabDue";
import { dueText } from "../components/Review/dueText";
import {
  bucketOf,
  bySpot,
  countStages,
  keeps,
  shelvesOf,
  sortFlat,
  type KopilkaFilter,
  type KopilkaSort,
  type StageBucket,
} from "../modules/vocab/kopilkaModel";
import { KopilkaHero, StageDot, TodayCard, type PracticeSet } from "../components/Kopilka/KopilkaCards";
import WordSheet from "../components/Kopilka/WordSheet";
import KopilkaHowItWorks from "../components/Kopilka/KopilkaHowItWorks";
import GuideButton from "../components/PenguinGuide/GuideButton";
import { useGuide } from "../components/PenguinGuide/useGuide";

const PRACTICE_LIMIT = 21;
const SORTS: KopilkaSort[] = ["newest", "az", "story"];
const STAGE_FILTERS: StageBucket[] = ["new", "reviewing", "mastered"];

type Practice = { mode: "game" | "dictation"; words: WindowWord[]; eyebrow: string };

const toWindowWord = (p: VocabPlace): WindowWord => ({
  key: p.key,
  word: p.word,
  audioKey: p.key,
  audioUrl: p.audioUrl ?? "",
  phrasal: p.kind === "phrasal",
});

/** Each story's own cover, from the published lists of the levels the words come from. */
const useStoryCovers = (difficulties: string[]) => {
  const [covers, setCovers] = useState<Map<string, string>>(new Map());
  const asked = useRef<Set<string>>(new Set());
  const key = difficulties.slice().sort().join(",");

  useEffect(() => {
    const todo = difficulties.filter((d) => !asked.current.has(d));
    if (todo.length === 0) return;
    todo.forEach((d) => asked.current.add(d));
    let alive = true;
    (async () => {
      const lists = await Promise.all(todo.map((d) => fetchPublishedStoriesList(d)));
      if (!alive) return;
      setCovers((prev) => {
        const next = new Map(prev);
        lists.forEach((list, i) =>
          list.stories.forEach((s) => {
            if (s.coverUrl) next.set(`${todo[i]}/${s.storyId}`, s.coverUrl);
          }),
        );
        return next;
      });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the list
  }, [key]);

  return useCallback(
    (p: { difficulty: string; storyId: string }) =>
      covers.get(`${p.difficulty}/${p.storyId}`) ?? CHARACTER_COVER[p.difficulty as DifficultySlug] ?? null,
    [covers],
  );
};

/** Every learned word's review stage, signed-in only; an empty map for a guest or on failure. */
const useVocabStages = (enabled: boolean, learnedSize: number) => {
  const [stages, setStages] = useState<Map<string, VocabStage> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const token = localStorage.getItem("token");
    if (!token) return;
    let alive = true;
    (async () => {
      try {
        const words = await fetchVocabStages(token);
        if (alive) setStages(new Map(words.map((w) => [w.word, w])));
      } catch {
        // The page still works without stages: the filters by stage hide.
      }
    })();
    return () => {
      alive = false;
    };
    // A word learned in the word game on this page comes back with a stage.
  }, [enabled, learnedSize]);
  return stages;
};

const Kopilka: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const goBack = useGoBack();
  const location = useLocation();
  const { learnedWords, markLearned } = useVocabProgress(!!user);
  const bookmarks = useVocabBookmarks();
  const { playVocabWord } = useVocabAudio("kopilka");
  const review = useVocabDue(!!user);
  const stages = useVocabStages(!!user, learnedWords.size);
  // The penguin explains the page: open by itself the first time on this device.
  const guide = useGuide("kopilka");
  const stageMap = useMemo(() => stages ?? new Map<string, VocabStage>(), [stages]);

  const [places, setPlaces] = useState<VocabPlace[]>([]);
  const [lookedUp, setLookedUp] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<KopilkaFilter>("all");
  const [sort, setSort] = useState<KopilkaSort>("story");
  const [query, setQuery] = useState("");
  const [openShelves, setOpenShelves] = useState<Record<string, boolean>>({});
  const [practice, setPractice] = useState<Practice | null>(null);
  const [openWord, setOpenWord] = useState<string | null>(null);
  const fetched = useRef<Set<string>>(new Set());
  // A request in flight is kept when more keys arrive (each request asks only
  // for keys nobody asked for yet, so dropping one would lose its keys for
  // good); only leaving the page discards answers.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const autoOpened = useRef(false);

  const ru = i18n.language.startsWith("ru");
  const pick = useCallback(
    (v: { en: string; ru: string } | null | undefined) => (ru ? v?.ru || v?.en : v?.en || v?.ru) ?? "",
    [ru],
  );

  // One lookup for everything shown here. The learned set arrives on its own
  // schedule, so keys that show up later are fetched too, but never twice.
  const allKeys = useMemo(
    () => Array.from(new Set([...learnedWords, ...bookmarks.keys])),
    [learnedWords, bookmarks.keys],
  );
  useEffect(() => {
    if (!bookmarks.ready) return;
    const missing = allKeys.filter((k) => !fetched.current.has(k));
    if (missing.length === 0) {
      setLookedUp(true);
      return;
    }
    missing.forEach((k) => fetched.current.add(k));
    (async () => {
      try {
        const found = await lookupVocabPlaces(missing, localStorage.getItem("token"));
        if (!alive.current) return;
        setPlaces((prev) => [...prev, ...found]);
        setFailed(false);
      } catch {
        // Let a later visit (or a later key) try these again.
        missing.forEach((k) => fetched.current.delete(k));
        if (alive.current) setFailed(true);
      } finally {
        if (alive.current) setLookedUp(true);
      }
    })();
  }, [allKeys, bookmarks.ready]);

  const coverFor = useStoryCovers(useMemo(() => Array.from(new Set(places.map((p) => p.difficulty))), [places]));

  const marks = useMemo(() => new Set(bookmarks.keys), [bookmarks.keys]);
  const learnedOrder = useMemo(() => Array.from(learnedWords), [learnedWords]);
  const counts = useMemo(() => countStages(learnedWords, stageMap), [learnedWords, stageMap]);
  const learnedCount = learnedWords.size;
  const markCount = bookmarks.keys.length;

  const kept = useMemo(
    () => places.filter((p) => keeps(p, { learned: learnedWords, marks, stages: stageMap, filter, query })),
    [places, learnedWords, marks, stageMap, filter, query],
  );
  const shelves = useMemo(() => (sort === "story" ? shelvesOf(kept, stageMap) : []), [sort, kept, stageMap]);
  const flat = useMemo(
    () => (sort === "story" ? [] : sortFlat(kept, sort, stageMap, learnedOrder)),
    [sort, kept, stageMap, learnedOrder],
  );

  // What the word game and the dictation practise: the words due today, else
  // the bookmarks, else the newest words. Only words with a clip can be asked.
  const practiceOf = useMemo((): { set: PracticeSet; words: WindowWord[] } => {
    const withClip = (list: VocabPlace[]) =>
      sortFlat(list, "newest", stageMap, learnedOrder)
        .filter((p) => p.audioUrl)
        .slice(0, PRACTICE_LIMIT)
        .map(toWindowWord);
    const due = withClip(places.filter((p) => stageMap.get(p.key)?.due));
    if (due.length > 0) return { set: "due", words: due };
    const marked = withClip(places.filter((p) => marks.has(p.key)));
    if (marked.length > 0) return { set: "marks", words: marked };
    return { set: "newest", words: withClip(places.filter((p) => learnedWords.has(p.key))) };
  }, [places, stageMap, marks, learnedWords, learnedOrder]);

  const markWords = useMemo(
    () =>
      sortFlat(places.filter((p) => marks.has(p.key)), "newest", stageMap, learnedOrder)
        .filter((p) => p.audioUrl)
        .slice(0, PRACTICE_LIMIT)
        .map(toWindowWord),
    [places, marks, stageMap, learnedOrder],
  );

  // The hub's «Повторить закладки» lands here with #review: the word game on the bookmarks.
  useEffect(() => {
    if (autoOpened.current || location.hash !== "#review") return;
    if (markWords.length === 0) return;
    autoOpened.current = true;
    setFilter("marks");
    setPractice({ mode: "game", words: markWords, eyebrow: t("kopilka.reviewEyebrow") });
  }, [location.hash, markWords, t]);

  useBackLayer(practice !== null, () => setPractice(null));
  useEffect(() => {
    if (!practice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPractice(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [practice]);

  // The empty page's way on: the part this browser last opened (the word game
  // opens after its listen), or the levels when nothing was opened yet.
  const startHref = useMemo(() => {
    const last = loadLastPlayed();
    return last ? lastPlayedHref(last) : null;
  }, []);

  const loading = !bookmarks.ready || !lookedUp;
  const signedIn = !!user;
  // A student's копилка is a tab, and a tab has no arrow. A guest has no tabs.
  const isTab = HUB_ENABLED && signedIn;
  const hasStages = signedIn && stages !== null;
  const playUrl = (url: string | null) => (url ? playVocabWord(url) : null);

  const openPractice = (mode: Practice["mode"]) =>
    setPractice({ mode, words: practiceOf.words, eyebrow: t("kopilka.title") });

  const stageLine = (p: VocabPlace) => {
    if (!hasStages || !learnedWords.has(p.key)) return null;
    const s = stageMap.get(p.key)?.stage ?? 0;
    const bucket = bucketOf(s);
    return {
      bucket,
      label: bucket === "reviewing" ? t("kopilka.stage.reviewing", { n: s }) : t(`kopilka.stage.${bucket}`),
    };
  };

  const renderRow = (p: VocabPlace, withStory: boolean) => {
    const marked = bookmarks.has(p.key);
    const learned = learnedWords.has(p.key);
    const spelled = learned ? englishSpelling(p.key) : null;
    const stage = stageLine(p);
    return (
      <li key={`${p.key}-${p.storyId}-${p.partNumber}`} className="flex min-h-[64px] items-center gap-3 border-t border-[#eef2f5] first:border-t-0">
        <button
          type="button"
          onClick={() => playUrl(p.audioUrl)}
          disabled={!p.audioUrl}
          aria-label={t("wordGame.hear", { word: p.word })}
          className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full bg-ink text-white transition hover:opacity-90 disabled:opacity-45
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          <IoVolumeHigh size={16} />
        </button>
        <button
          type="button"
          onClick={() => setOpenWord(p.key)}
          aria-haspopup="dialog"
          className="min-w-0 flex-1 py-2 text-left focus-visible:outline-2 focus-visible:outline-signal"
        >
          <span className="block truncate text-[17px] font-extrabold leading-snug text-ink">{spelled ?? p.word}</span>
          <span className="block truncate text-[13px] text-dim">
            {spelled ? p.word : !learned ? t("kopilka.spellingLocked") : ""}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] font-bold text-dim">
            {stage && (
              <>
                <StageDot bucket={stage.bucket} />
                {stage.label} ·{" "}
              </>
            )}
            {withStory ? `${pick(p.storyTitle)} · ` : ""}
            {t("kopilka.part", { n: p.partNumber })}
          </span>
        </button>
        <button
          type="button"
          onClick={() => bookmarks.toggle(p.key)}
          aria-pressed={marked}
          aria-label={marked ? t("words.bookmarked") : t("words.bookmark")}
          className="flex h-11 w-10 flex-none items-center justify-center text-ink focus-visible:outline-2 focus-visible:outline-signal"
        >
          {marked ? <IoBookmark size={19} /> : <IoBookmarkOutline size={19} />}
        </button>
      </li>
    );
  };

  const chip = (on: boolean) =>
    `inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold transition-colors
     focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
       on ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:border-ink"
     }`;

  const filters: { id: KopilkaFilter; label: string; count: number; bucket?: StageBucket }[] = [
    { id: "all", label: t("kopilka.filter.all"), count: learnedCount },
    ...(hasStages
      ? STAGE_FILTERS.map((b) => ({ id: b, label: t(`kopilka.filter.${b}`), count: counts[b], bucket: b }))
      : []),
    { id: "marks", label: t("kopilka.tabMarks"), count: markCount },
  ];

  const openSheetPlaces = useMemo(
    () => (openWord ? places.filter((p) => p.key === openWord).sort(bySpot) : []),
    [openWord, places],
  );

  const nothingLearned = learnedCount === 0 && markCount === 0;
  const listEmpty = sort === "story" ? shelves.length === 0 : flat.length === 0;

  return (
    <div className="min-h-screen bg-room px-4 pb-10 pt-(--page-top) sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className={`mb-4 flex items-center gap-1 ${isTab ? "" : "-ml-2"}`}>
          {!isTab && (
            <button
              type="button"
              onClick={goBack}
              aria-label={t("kopilka.back")}
              className="flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-black/5"
            >
              <IoChevronBack size={22} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-[26px] font-extrabold leading-tight tracking-[-0.03em] text-ink">{t("kopilka.title")}</h1>
            <p className="m-0 mt-0.5 text-[13px] text-dim">{t("kopilka.subtitle")}</p>
          </div>
          {(!guide.seen || guide.open) && (
            <GuideButton
              onClick={guide.open ? guide.close : guide.show}
              label={t("guide.kopilka.title")}
              expanded={guide.open}
            />
          )}
        </div>

        {guide.open && <KopilkaHowItWorks onClose={guide.close} />}

        <div className={`grid gap-3 ${signedIn ? "sm:grid-cols-2" : ""}`}>
          <KopilkaHero
            count={learnedCount}
            mastered={hasStages ? counts.mastered : review?.mastered ?? null}
            due={signedIn ? review?.due ?? null : null}
          />
          {signedIn && (
            <TodayCard
              due={review?.due ?? 0}
              nextWhen={dueText(t, review?.nextDueAt)}
              practiceSet={practiceOf.set}
              practiceCount={practiceOf.words.length}
              onGame={() => openPractice("game")}
              onDictation={() => openPractice("dictation")}
            />
          )}
        </div>

        {!signedIn && <p className="m-0 mt-3 text-[13px] text-dim">{t("kopilka.guestNote")}</p>}

        {nothingLearned && !loading ? (
          <div className="mt-6 rounded-card border border-line bg-white p-4 sm:p-6">
            <p className="m-0 text-[14px] leading-relaxed text-dim">{t("kopilka.emptyWords")}</p>
            <Link to={startHref ?? "/levels"} className={`${buttonPrimary} mt-4 w-full sm:w-auto sm:px-8`}>
              {startHref ? t("kopilka.emptyCta") : t("kopilka.emptyCtaLevels")}
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <label className="flex h-[46px] flex-1 items-center gap-2.5 rounded-card border border-line bg-white px-3.5 focus-within:border-ink">
                <IoSearch size={18} className="flex-none text-dim" aria-hidden="true" />
                <span className="sr-only">{t("kopilka.search.label")}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("kopilka.search.placeholder")}
                  className="min-w-0 flex-1 border-0 bg-transparent text-[14px] font-medium text-ink outline-none placeholder:text-muted"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label={t("kopilka.search.clear")}
                    className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-dim hover:bg-black/5"
                  >
                    <IoClose size={16} />
                  </button>
                )}
              </label>
              <div role="radiogroup" aria-label={t("kopilka.sort.label")} className="flex gap-1 rounded-full bg-[#e8eef3] p-1 sm:w-[300px]">
                {SORTS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={sort === s}
                    onClick={() => setSort(s)}
                    className={`min-h-9 flex-1 rounded-full text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
                      sort === s ? "bg-white text-ink shadow-[0_1px_4px_rgba(15,21,28,0.12)]" : "text-dim hover:text-ink"
                    }`}
                  >
                    {t(`kopilka.sort.${s}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              {hasStages && learnedCount > 0 && (
                <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                  <span style={{ flex: counts.new }} className="bg-line-strong" />
                  <span style={{ flex: counts.reviewing }} className="bg-[#6b7a88]" />
                  <span style={{ flex: counts.mastered }} className="bg-ink" />
                </div>
              )}
              <div role="radiogroup" aria-label={t("kopilka.filter.label")} className="mt-3 flex flex-wrap gap-1.5">
                {filters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={chip(filter === f.id)}
                  >
                    {f.bucket && <StageDot bucket={f.bucket} />}
                    {f.label}
                    <span className="opacity-60 tabular-nums">{f.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              {loading ? (
                <p className="m-0 rounded-card border border-line bg-white p-4 text-[14px] text-dim">{t("kopilka.loading")}</p>
              ) : failed ? (
                <p role="alert" className="m-0 rounded-card border border-line bg-white p-4 text-[14px] text-dim">
                  {t("kopilka.error")}
                </p>
              ) : listEmpty ? (
                <p className="m-0 rounded-card border border-line bg-white p-4 text-[14px] text-dim">
                  {query ? t("kopilka.noResults") : filter === "marks" ? t("kopilka.emptyMarks") : t("kopilka.noneHere")}
                </p>
              ) : sort === "story" ? (
                <div className="flex flex-col gap-2.5">
                  {shelves.map((s, i) => {
                    const open = query ? true : openShelves[s.id] ?? i === 0;
                    const cover = coverFor(s);
                    const listId = `shelf-${s.id.replace(/[^a-z0-9]/gi, "-")}`;
                    return (
                      <section key={s.id} className="overflow-hidden rounded-card border border-line bg-white">
                        <button
                          type="button"
                          onClick={() => setOpenShelves((prev) => ({ ...prev, [s.id]: !open }))}
                          aria-expanded={open}
                          aria-controls={listId}
                          className="flex w-full items-center gap-3 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal"
                        >
                          {cover ? (
                            <img src={cover} alt="" className="h-[58px] w-[46px] flex-none rounded-[6px] object-cover grayscale" />
                          ) : (
                            <span className="h-[58px] w-[46px] flex-none rounded-[6px] bg-room" aria-hidden="true" />
                          )}
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="truncate text-[15px] font-extrabold text-ink">{pick(s.title)}</span>
                            <span className="text-[12px] text-dim">
                              {t("kopilka.words", { count: s.words })}
                              {hasStages ? ` · ${t("kopilka.shelf.mastered", { count: s.counts.mastered })}` : ""}
                            </span>
                            {hasStages && (
                              <span className="flex h-1 max-w-40 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                                <span style={{ flex: s.counts.new }} className="bg-line-strong" />
                                <span style={{ flex: s.counts.reviewing }} className="bg-[#6b7a88]" />
                                <span style={{ flex: s.counts.mastered }} className="bg-ink" />
                              </span>
                            )}
                          </span>
                          <IoChevronDown
                            size={18}
                            aria-hidden="true"
                            className={`flex-none text-dim transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                          />
                        </button>
                        {open && (
                          <ul id={listId} className="m-0 list-none px-3 pb-1.5 pt-0">
                            {s.rows.map((p) => renderRow(p, false))}
                          </ul>
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <ul className="m-0 list-none rounded-card border border-line bg-white px-3 py-0.5">
                  {flat.map((p) => renderRow(p, true))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      {openWord && openSheetPlaces.length > 0 && (
        <WordSheet
          places={openSheetPlaces}
          learned={learnedWords.has(openWord)}
          stage={stageMap.get(openWord)}
          marked={bookmarks.has(openWord)}
          onToggleMark={() => bookmarks.toggle(openWord)}
          onPlay={(url) => playVocabWord(url)}
          coverFor={coverFor}
          pick={pick}
          onClose={() => setOpenWord(null)}
        />
      )}

      {practice && (
        <div className="dialog-backdrop-in fixed inset-0 z-50 bg-black/70">
          <div className="mx-auto flex h-[100dvh] w-full max-w-[720px] flex-col p-3 sm:p-6">
            {/* Above the game, not over it: the game's own top row holds the jar. */}
            <button
              type="button"
              onClick={() => setPractice(null)}
              aria-label={t("kopilka.close")}
              className="mb-1 flex h-11 w-11 shrink-0 items-center justify-center self-end rounded-full text-white hover:bg-white/10"
            >
              <IoClose size={24} />
            </button>
            {practice.mode === "game" ? (
              <WordBoard
                words={practice.words}
                onPlay={(_k, url) => playVocabWord(url)}
                learnedWords={learnedWords}
                onComplete={(keys) => markLearned(keys)}
                eyebrow={practice.eyebrow}
                onClose={() => setPractice(null)}
              />
            ) : (
              <DictationBoard
                words={practice.words}
                onPlay={(_k, url) => playVocabWord(url)}
                eyebrow={practice.eyebrow}
                onClose={() => setPractice(null)}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Kopilka;
