// The rules, with no React and no 3D in them.
import { COLOR_IDS, ITEMS, ITEM_IDS, canWear, colorIs, name, order } from "./words";
import type { ColorId, ItemId, Line, Slot, Verb, Who } from "./words";

export interface Worn {
  item: ItemId;
  color: ColorId;
  /** Zipped up, buttoned up or tied. */
  done: boolean;
}
export type Outfit = Partial<Record<Slot, Worn>>;
export interface Task {
  verb: Verb;
  item: ItemId;
  color?: ColorId;
}
export type Move = Task;

export const ROUND = 8;

export const START: Record<Who, Outfit> = {
  santa: {
    head: { item: "santaHat", color: "red", done: false },
    feet: { item: "boots", color: "black", done: false },
  },
  elf: {
    legs: { item: "skirt", color: "green", done: false },
    feet: { item: "socks", color: "red", done: false },
  },
  snowman: {
    head: { item: "topHat", color: "black", done: false },
    neck: { item: "scarf", color: "orange", done: false },
  },
};

export const wornItem = (o: Outfit, item: ItemId): Worn | undefined => {
  const w = o[ITEMS[item].slot];
  return w?.item === item ? w : undefined;
};

export function applyMove(o: Outfit, m: Move): Outfit {
  const slot = ITEMS[m.item].slot;
  const worn = wornItem(o, m.item);
  if (m.verb === "putOn") return { ...o, [slot]: { item: m.item, color: m.color ?? ITEMS[m.item].color, done: false } };
  if (!worn) return o;
  if (m.verb === "takeOff") {
    const next = { ...o };
    delete next[slot];
    return next;
  }
  if (m.verb === "paint") return { ...o, [slot]: { ...worn, color: m.color ?? worn.color } };
  return { ...o, [slot]: { ...worn, done: m.verb === "fasten" } };
}

export function isDone(t: Task, o: Outfit): boolean {
  const w = wornItem(o, t.item);
  if (t.verb === "takeOff") return !w;
  if (!w) return false;
  if (t.verb === "fasten") return w.done;
  if (t.verb === "unfasten") return !w.done;
  return !t.color || w.color === t.color;
}

/** What to say when a move did not finish the task. Never "wrong": it names what the child just did. */
export function nudge(t: Task, m: Move, o: Outfit): Line {
  const w = wornItem(o, m.item);
  const goal = order(t.verb, t.item, t.color);
  const seen = m.item === t.item && w && t.color ? colorIs(m.item, w.color) : m.item === t.item ? null : name(m.item);
  return seen ? { en: `${seen.en} ${goal.en}`, ru: `${seen.ru} ${goal.ru}` } : goal;
}

const pick = <T>(list: T[], rnd: () => number): T => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];

/** The next task: always possible right now, never already done, never the same item twice running. */
export function nextTask(who: Who, o: Outfit, past: Task[], rnd: () => number = Math.random): Task {
  const last = past[past.length - 1];
  const fresh = (i: ItemId) => i !== last?.item;
  const worn = Object.values(o).filter((w) => fresh(w.item));
  // Something still to be zipped, buttoned or tied is not swapped for another garment before that.
  const waiting = (i: ItemId) => {
    const w = o[ITEMS[i].slot];
    return !!w && !w.done && !!ITEMS[w.item].fastener;
  };
  const off = ITEM_IDS.filter((i) => canWear(who, i) && !wornItem(o, i) && !waiting(i) && fresh(i) && !past.some((t) => t.verb === "putOn" && t.item === i));
  // a round has fewer tasks than there are colours, so none has to come twice
  const colors = COLOR_IDS.filter((c) => !past.some((t) => t.color === c));
  const options: Partial<Record<Verb, Task[]>> = {
    putOn: off.map((item) => ({ verb: "putOn", item, color: pick(colors, rnd) })),
    takeOff: worn.map((w) => ({ verb: "takeOff", item: w.item })),
    fasten: worn.filter((w) => ITEMS[w.item].fastener && !w.done).map((w) => ({ verb: "fasten", item: w.item })),
    unfasten: worn.filter((w) => ITEMS[w.item].fastener && w.done).map((w) => ({ verb: "unfasten", item: w.item })),
    paint: worn.map((w) => ({ verb: "paint", item: w.item, color: pick(colors.filter((c) => c !== w.color), rnd) })),
  };
  // Dressing comes first and most often; the first thing on can be zipped, buttoned or tied later.
  const plan: Verb[] = ["putOn", "putOn", "fasten", "putOn", "paint", "takeOff", "putOn", "unfasten"];
  const wanted = plan[past.length % plan.length];
  if (past.length === 0) {
    const withFastener = options.putOn!.filter((t) => ITEMS[t.item].fastener);
    if (withFastener.length) return pick(withFastener, rnd);
  }
  for (const verb of [wanted, "fasten", "putOn", "paint", "takeOff"] as Verb[]) {
    const list = options[verb]!;
    if (list.length) return pick(list, rnd);
  }
  return { verb: "putOn", item: "mittens", color: "red" };
}
