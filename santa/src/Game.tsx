import { useCallback, useEffect, useRef, useState } from "react";
import { FaCheck, FaLightbulb, FaPlay, FaRandom, FaRedo, FaTimes, FaVolumeMute, FaVolumeUp } from "react-icons/fa";
import Stage from "./Stage";
import type { Insets, Pins } from "./Stage";
import { ACTION_IDS, gapped, pick, QUESTION, TASKS, unseen } from "./tasks";
import type { ActionId, Room } from "./tasks";
import { say, setSound, sound } from "./voice";
import "./game.css";

const GOING: Record<Room, string> = {
  kitchen: "Santa is going to the kitchen.",
  living: "Santa is going to the living room.",
  bedroom: "Santa is going to the bedroom.",
  bathroom: "Santa is going to the bathroom.",
};

const NOTHING: ActionId[] = [];

type Marks = Partial<Record<ActionId, boolean>>;
type Photos = Partial<Record<ActionId, string>>;

export default function Game() {
  const [screen, setScreen] = useState<"start" | "play" | "end">("start");
  /** Everything asked in this round, in order; the last one is the current one while `task` is set. */
  const [order, setOrder] = useState<ActionId[]>([]);
  /** Where Santa is going or what he is asked about; null: a place has to be chosen. */
  const [task, setTask] = useState<ActionId | null>(null);
  const [doing, setDoing] = useState<ActionId | null>(null);
  const [hints, setHints] = useState(0);
  const [shown, setShown] = useState(false);
  const [marks, setMarks] = useState<Marks>({});
  const [photos, setPhotos] = useState<Photos>({});
  const [voice, setVoice] = useState(true);
  const snap = useRef<((url: string) => void) | null>(null);

  /** Actions seen since all twelve last came up; it outlives a round that was finished early. */
  const seen = useRef<ActionId[]>([]);
  const pins: Pins = useRef({});
  const choosing = screen === "play" && task === null;
  const left = ACTION_IDS.filter((id) => !order.includes(id));
  const asking = screen === "play" && task !== null && doing === task;

  // the picture for the results: once he has settled into it, and again with the answer
  const takePhoto = useCallback((id: ActionId) => {
    snap.current = (url) => setPhotos((p) => ({ ...p, [id]: url }));
  }, []);
  useEffect(() => {
    if (!asking || !task) return;
    const timer = setTimeout(() => takePhoto(task), 1500);
    return () => clearTimeout(timer);
  }, [asking, task, takePhoto]);

  const start = () => {
    setOrder([]);
    setTask(null);
    setMarks({});
    setPhotos({});
    setScreen("play");
    sound("pop");
  };
  const goTo = useCallback((id: ActionId) => {
    setOrder((o) => [...o, id]);
    const now = new Set([...seen.current, id]);
    seen.current = now.size === ACTION_IDS.length ? [] : [...now];
    setTask(id);
    setHints(0);
    setShown(false);
    sound("pop");
  }, []);
  const reveal = () => {
    if (!task) return;
    setShown(true);
    if (!photos[task]) takePhoto(task);
    say(TASKS[task].en);
  };
  const next = (right: boolean) => {
    if (!task) return;
    snap.current = null;
    setMarks((m) => ({ ...m, [task]: right }));
    sound(right ? "win" : "pop");
    setTask(null);
    if (!left.length) setScreen("end");
  };

  const top = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState<Insets>({ top: 60, bottom: 180 });
  useEffect(() => {
    const measure = () => setInsets({ top: (top.current?.offsetHeight ?? 0) + 4, bottom: (card.current?.offsetHeight ?? 0) + 24 });
    measure();
    const watch = new ResizeObserver(measure);
    if (card.current) watch.observe(card.current);
    if (top.current) watch.observe(top.current);
    return () => watch.disconnect();
  }, [screen, choosing]);

  // the main button always has the focus, so Space or Enter is enough to run the lesson
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => { main.current?.focus({ preventScroll: true }); }, [asking, choosing, shown, screen]);

  const right = Object.values(marks).filter(Boolean).length;
  const now = task ? TASKS[task] : null;

  return (
    <main className={`game game-${screen}`}>
      <Stage task={task} doing={doing} onDoing={setDoing} home={screen !== "play" || choosing} insets={insets} snap={snap} open={choosing ? left : NOTHING} pins={pins} onPlace={goTo} />

      {choosing && ACTION_IDS.map((id) => (
        <button
          key={id} type="button" className="pin" disabled={!left.includes(id)} title={TASKS[id].place.name} aria-label={TASKS[id].place.name}
          ref={(el) => { pins.current[id] = el; }} onClick={() => goTo(id)}
        >
          {!left.includes(id) && <FaCheck />}
        </button>
      ))}

      <header ref={top}>
        {screen === "play" ? (
          <ol className="dots" aria-label={`${Object.keys(marks).length} of ${ACTION_IDS.length} answered`}>
            {ACTION_IDS.map((_, i) => {
              const id = order[i];
              return <li key={i} className={!id ? "" : marks[id] === undefined ? "now" : marks[id] ? "yes" : "no"} />;
            })}
          </ol>
        ) : <span />}
        <button type="button" className="tool" aria-pressed={voice} aria-label={voice ? "Turn sound off" : "Turn sound on"} onClick={() => { setVoice(!voice); setSound(!voice); }}>
          {voice ? <FaVolumeUp /> : <FaVolumeMute />}
        </button>
      </header>

      {screen === "start" && (
        <div className="card" ref={card}>
          <h1>{QUESTION}</h1>
          <p className="note">Santa is busy all over the house. Say what he is doing right now.</p>
          <div className="row"><button type="button" ref={main} className="go" onClick={start}><FaPlay /> Start</button></div>
        </div>
      )}

      {choosing && (
        <div className="card" ref={card}>
          <h1>Where is Santa going?</h1>
          <p className="note">Press a place in the house.</p>
          <div className="row">
            <button type="button" ref={main} className="go" onClick={() => goTo(pick(unseen(left, seen.current), doing && TASKS[doing].room))}><FaRandom /> Any place</button>
            {order.length > 0 && <button type="button" className="soft" onClick={() => setScreen("end")}>Finish</button>}
          </div>
        </div>
      )}

      {screen === "play" && now && task && (
        <div className="card" ref={card} aria-live="polite">
          {!asking ? (
            <><p className="walk">{GOING[now.room]}</p></>
          ) : shown ? (
            <>
              <button type="button" className="line" onClick={() => say(now.en)} aria-label={`Listen: ${now.en}`}><strong>{now.en}</strong><FaVolumeUp /></button>
              <div className="row">
                <button type="button" ref={main} className="go yes" onClick={() => next(true)}><FaCheck /> Correct</button>
                <button type="button" className="soft" onClick={() => next(false)}><FaTimes /> Not correct</button>
              </div>
            </>
          ) : (
            <>
              <h1>{QUESTION}</h1>
              {hints > 0 && <p className="hint"><b>{gapped(task)}</b>{hints > 1 && <span>{now.verb}</span>}</p>}
              <div className="row">
                <button type="button" ref={main} className="go" onClick={reveal}>Show the answer</button>
                {hints < 2 && <button type="button" className="soft" onClick={() => setHints(hints + 1)}><FaLightbulb /> {hints ? "One more hint" : "Hint"}</button>}
              </div>
            </>
          )}
        </div>
      )}

      {screen === "end" && (
        <section className="results">
          <div className="score">
            <h1>{right} out of {order.length}</h1>
            <p>{right === order.length ? "All the answers are correct! Press a picture to hear the sentence." : "Correct answers. Press a picture to hear the sentence."}</p>
            <button type="button" ref={main} className="go" onClick={start}><FaRedo /> Play again</button>
          </div>
          <ul>
            {order.map((id) => (
              <li key={id}>
                <button type="button" onClick={() => say(TASKS[id].en)}>
                  {photos[id] ? <img src={photos[id]} alt="" /> : <span className="blank" />}
                  <i className={marks[id] ? "yes" : "no"} aria-label={marks[id] ? "correct" : "not correct"}>{marks[id] ? <FaCheck /> : <FaTimes />}</i>
                  <b>{TASKS[id].en}</b>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
