import { useEffect, useRef, useState } from "react";
import { FaArrowLeft, FaCheck, FaRedo, FaStar, FaTshirt, FaVolumeMute, FaVolumeUp } from "react-icons/fa";
import { GiTurtle } from "react-icons/gi";
import Stage from "./Stage";
import type { Mood } from "./Character";
import { Picture } from "./icons";
import { ROUND, START, applyMove, isDone, nextTask, nudge, wornItem } from "./game";
import type { Move, Outfit, Task } from "./game";
import { COLORS, COLOR_IDS, ITEMS, ITEM_IDS, PEOPLE, TABS, canWear, colorIs, name, order, verbLabel } from "./words";
import type { ColorId, ItemId, Line, Tab, Verb, Who } from "./words";
import { say, setSound, sound } from "./voice";
import santaPic from "./people/santa.webp";
import elfPic from "./people/elf.webp";
import snowmanPic from "./people/snowman.webp";
import type { Cue } from "./story";
import "./christmas.css";

const PORTRAIT: Record<Who, string> = { santa: santaPic, elf: elfPic, snowman: snowmanPic };

const HELLO: Line = { en: "Choose the clothes!", ru: "Выбери одежду!" };
const PRAISE: Line[] = [
  { en: "Well done!", ru: "Молодец!" },
  { en: "Great job!", ru: "Отличная работа!" },
  { en: "That's right!", ru: "Правильно!" },
];
const tabOf = (item: ItemId): Tab => TABS.find((t) => t.slots.includes(ITEMS[item].slot))!.id;

/** The whole game. It keeps its own state and uses nothing from the app. */
export default function ChristmasGame() {
  const [screen, setScreen] = useState<"choose" | "play" | "finish" | "ending">("choose");
  const [mode, setMode] = useState<"free" | "tasks">("free");
  const [who, setWho] = useState<Who>("santa");
  const [outfits, setOutfits] = useState<Record<Who, Outfit>>(START);
  const [tab, setTab] = useState<Tab>("head");
  const [item, setItem] = useState<ItemId | null>("santaHat");
  const [line, setLine] = useState<Line>(HELLO);
  const [good, setGood] = useState(false);
  const [showRu, setShowRu] = useState(true);
  const [audio, setAudio] = useState(true);
  const [past, setPast] = useState<Task[]>([]);
  const [task, setTask] = useState<Task | null>(null);
  const [locked, setLocked] = useState(false);
  const [mood, setMood] = useState<Mood | null>(null);
  const [showing, setShowing] = useState(0);
  const [ended, setEnded] = useState(false);
  const yaw = useRef(0);
  const moodId = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => { window.clearTimeout(timer.current); setSound(false); }, []);

  const outfit = outfits[who];
  const worn = item ? wornItem(outfit, item) : undefined;
  const tabDef = TABS.find((t) => t.id === tab)!;

  const feel = (kind: Mood["kind"]) => setMood({ kind, id: ++moodId.current });
  const tell = (l: Line, ok = false) => {
    setLine(l);
    setGood(ok);
    say(l.en);
  };
  const giveTask = (person: Who, o: Outfit, done: Task[]) => {
    const t = nextTask(person, o, done);
    setTask(t);
    setLocked(false);
    tell(order(t.verb, t.item, t.color));
  };

  function choose(next: Who) {
    setSound(audio);
    sound("pop");
    yaw.current = 0;
    setWho(next);
    openTab("head", next);
    setScreen("play");
    feel("hello");
    tell(PEOPLE.find((p) => p.id === next)!.hello);
  }

  /** Back to the three pictures. What everyone wears is kept. */
  function leave() {
    window.clearTimeout(timer.current);
    setLocked(false);
    setTask(null);
    setPast([]);
    setMode("free");
    setScreen("choose");
    say("Who do you want to dress?");
  }

  /** "Done!": from here the story plays by itself. */
  function finish() {
    if (locked) return;
    yaw.current = 0;
    setTask(null);
    setPast([]);
    setMode("free");
    setEnded(false);
    setGood(false);
    setLine({ en: "Done!", ru: "Готово!" });
    sound("win");
    setShowing((n) => n + 1);
    setScreen("ending");
  }

  function cue(c: Cue) {
    if (c.line) tell(c.line);
    if (c.sound) sound(c.sound);
  }

  function openTab(next: Tab, person: Who = who) {
    setTab(next);
    const slots = TABS.find((t) => t.id === next)!.slots;
    setItem(slots.map((s) => outfits[person][s]?.item).find(Boolean) ?? null);
  }

  function chooseMode(next: "free" | "tasks") {
    if (next === mode || locked) return;
    setMode(next);
    setPast([]);
    if (next === "tasks") giveTask(who, outfit, []);
    else {
      setTask(null);
      tell(HELLO);
    }
  }

  function move(verb: Verb, target: ItemId, color?: ColorId) {
    if (locked) return;
    const m: Move = { verb, item: target, color };
    const next = applyMove(outfit, m);
    if (next === outfit) return;
    yaw.current = 0;
    setOutfits({ ...outfits, [who]: next });
    sound("pop");
    if (!task) return tell(verb === "paint" && color ? colorIs(target, color) : order(verb, target));

    if (!isDone(task, next)) {
      if (target !== task.item) feel("puzzled");
      return tell(nudge(task, m, next));
    }
    const done = [...past, task];
    setPast(done);
    setLocked(true);
    sound("win");
    feel("happy");
    tell(PRAISE[done.length % PRAISE.length], true);
    timer.current = window.setTimeout(() => {
      if (done.length < ROUND) return giveTask(who, next, done);
      setLocked(false);
      setTask(null);
      setMode("free");
      setScreen("finish");
      sound("win");
      feel("happy");
      say("Fantastic! You did it! Merry Christmas!");
    }, 1900);
  }

  function tapItem(target: ItemId) {
    if (locked) return;
    setItem(target);
    if (wornItem(outfit, target)) tell(name(target));
    else move("putOn", target);
  }

  function tapScene(target: ItemId | null) {
    if (screen !== "play" || locked || !target) return;
    setTab(tabOf(target));
    setItem(target);
    tell(name(target));
  }

  const repeat = (slow: boolean) => say(line.en, slow);
  const toggleAudio = () => {
    setSound(!audio);
    setAudio(!audio);
  };
  const again = () => {
    setPast([]);
    setScreen("play");
    setMode("tasks");
    giveTask(who, outfit, []);
  };

  const verbs: Verb[] = item && worn ? ["takeOff", ...(ITEMS[item].fastener ? [worn.done ? "unfasten" : "fasten"] as Verb[] : [])] : [];

  return (
    <div className={`xmas xmas-${screen}${screen === "ending" && who === "santa" ? " xmas-night" : ""}`}>
      {screen === "choose" ? (
        <section className="choose">
          <h1><b lang="en">Who do you want to dress?</b><span>Кого будем наряжать?</span></h1>
          <div className="cards">
            {PEOPLE.map((p) => (
              <button key={p.id} onClick={() => choose(p.id)}>
                <img src={PORTRAIT[p.id]} alt="" width={640} height={800} />
                <b lang="en">{p.en}</b>
                <span>{p.ru}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <Stage who={who} outfit={outfit} mood={mood} cardHeight={screen === "finish" ? 350 : 0} yaw={yaw} onTap={tapScene}
          ending={screen === "ending" ? showing : 0} onCue={cue} onEnd={() => setEnded(true)} />
      )}

      {screen === "finish" && (
        <section className="card finish">
          <div className="stars" aria-hidden>{[0, 1, 2].map((i) => <FaStar key={i} />)}</div>
          <h1>Merry Christmas!</h1>
          <p>Все {ROUND} заданий готовы. Вот что ты теперь понимаешь:</p>
          <ul>
            {past.map((t, i) => {
              const l = order(t.verb, t.item, t.color);
              return <li key={i}><button onClick={() => say(l.en)}><FaVolumeUp aria-hidden />{l.en}</button></li>;
            })}
          </ul>
          <div className="row">
            <button className="go" onClick={finish}><FaCheck aria-hidden /> <b lang="en">Done!</b></button>
            <button className="soft" onClick={again}>Ещё задания</button>
          </div>
        </section>
      )}

      {(screen === "play" || screen === "ending") && (
        <>
          <header>
            <button className="back" onClick={leave}><FaArrowLeft aria-hidden /> Выбрать героя</button>
            <div className="tools">
              <button aria-pressed={showRu} aria-label="Перевод на русский" onClick={() => setShowRu(!showRu)}>RU</button>
              <button aria-label={audio ? "Выключить звук" : "Включить звук"} onClick={toggleAudio}>{audio ? <FaVolumeUp /> : <FaVolumeMute />}</button>
            </div>
          </header>

          <div className={`phrase${good ? " good" : ""}`}>
            {task && (
              <div className="progress" role="img" aria-label={`Выполнено ${past.length} из ${ROUND}`}>
                {Array.from({ length: ROUND }, (_, i) => <FaStar key={i} className={i < past.length ? "on" : ""} />)}
              </div>
            )}
            <div className="say">
              <button aria-label="Послушать ещё раз" onClick={() => repeat(false)}><FaVolumeUp /></button>
              <p aria-live="polite"><b lang="en">{line.en}</b>{showRu && <span>{line.ru}</span>}</p>
              <button className="slow" aria-label="Послушать медленно" onClick={() => repeat(true)}><GiTurtle /></button>
            </div>
          </div>

          {screen === "play" && mode === "free" && (
            <button className="done" onClick={finish}><FaCheck aria-hidden /><span><b lang="en">Done!</b>{showRu && <i>Готово!</i>}</span></button>
          )}
          {screen === "ending" && ended && (
            <div className="after">
              <button className="go" onClick={leave}>Выбрать героя</button>
              <button className="soft" onClick={finish}><FaRedo aria-hidden /> Ещё раз</button>
            </div>
          )}
          {screen === "ending" && <div key={showing} className="wipe" aria-hidden />}

          {screen === "play" && <section className="drawer" aria-label="Одежда">
            <div className="modes" role="group" aria-label="Режим">
              <button aria-pressed={mode === "free"} onClick={() => chooseMode("free")}><FaTshirt aria-hidden /> Наряжаю сам</button>
              <button aria-pressed={mode === "tasks"} onClick={() => chooseMode("tasks")}><FaStar aria-hidden /> Задания</button>
            </div>
            <div className="tabs" role="group" aria-label="Часть тела">
              {TABS.filter((t) => t.id !== "legs" || who !== "snowman").map((t) => (
                <button key={t.id} aria-pressed={tab === t.id} onClick={() => { openTab(t.id); if (!task) tell({ en: `${t.en}.`, ru: `${t.ru}.` }); }}>
                  <b lang="en">{t.en}</b>{showRu && <span>{t.ru}</span>}
                </button>
              ))}
            </div>
            <div className="items">
              {ITEM_IDS.filter((i) => tabDef.slots.includes(ITEMS[i].slot) && canWear(who, i)).map((i) => {
                const w = wornItem(outfit, i);
                return (
                  <button key={i} className={w ? "worn" : ""} aria-pressed={item === i} onClick={() => tapItem(i)}>
                    <Picture item={i} color={COLORS[w?.color ?? ITEMS[i].color].hex} />
                    <b lang="en">{ITEMS[i].en}</b>
                    {showRu && <span>{ITEMS[i].ru}</span>}
                  </button>
                );
              })}
            </div>
            <div className="verbs">
              {item && worn ? (
                verbs.map((v) => {
                  const l = verbLabel(v, item);
                  return <button key={v} onClick={() => move(v, item)}><b lang="en">{l.en}</b>{showRu && <span>{l.ru}</span>}</button>;
                })
              ) : (
                <p>Нажми на вещь, чтобы надеть её.</p>
              )}
            </div>
            <div className="colors" role="group" aria-label="Цвет">
              {COLOR_IDS.map((c) => (
                <button key={c} disabled={!worn} aria-pressed={worn?.color === c} onClick={() => item && move("paint", item, c)}>
                  <i style={{ background: COLORS[c].hex }} /><span lang="en">{c}</span>
                </button>
              ))}
            </div>
          </section>}
        </>
      )}
    </div>
  );
}
