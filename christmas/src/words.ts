// Everything the game teaches: clothes, colours, verbs, and the sentences built from them.

export type Who = "santa" | "elf" | "snowman";
export type Slot = "head" | "face" | "neck" | "top" | "waist" | "hands" | "legs" | "feet";
export type Tab = "head" | "neck" | "body" | "hands" | "legs" | "feet";
export type Gender = "m" | "f" | "n" | "p";
export type Fastener = "zip" | "button" | "tie";

export const PEOPLE: { id: Who; en: string; ru: string; hello: { en: string; ru: string } }[] = [
  { id: "santa", en: "Santa", ru: "Санта", hello: { en: "Let's dress Santa!", ru: "Давай оденем Санту!" } },
  { id: "elf", en: "Elf", ru: "Эльф", hello: { en: "Let's dress the elf!", ru: "Давай оденем эльфа!" } },
  { id: "snowman", en: "Snowman", ru: "Снеговик", hello: { en: "Let's dress the snowman!", ru: "Давай оденем снеговика!" } },
];

export const TABS: { id: Tab; en: string; ru: string; slots: Slot[] }[] = [
  { id: "head", en: "Head", ru: "Голова", slots: ["head", "face"] },
  { id: "neck", en: "Neck", ru: "Шея", slots: ["neck"] },
  { id: "body", en: "Body", ru: "Тело", slots: ["top", "waist"] },
  { id: "hands", en: "Hands", ru: "Руки", slots: ["hands"] },
  { id: "legs", en: "Legs", ru: "Ноги", slots: ["legs"] },
  { id: "feet", en: "Feet", ru: "Ступни", slots: ["feet"] },
];

interface ItemDef {
  slot: Slot;
  en: string;
  /** Russian: as a label, and after a verb ("Надень ..."). */
  ru: string;
  ruAcc: string;
  g: Gender;
  /** "These are boots", not "This is a boots". */
  plural?: boolean;
  color: ColorId;
  fastener?: Fastener;
}

export const COLORS = {
  red: { hex: "#dd2f3f", m: "красный", f: "красная", n: "красное", p: "красные" },
  orange: { hex: "#f58a2c", m: "оранжевый", f: "оранжевая", n: "оранжевое", p: "оранжевые" },
  yellow: { hex: "#fbcb3a", m: "жёлтый", f: "жёлтая", n: "жёлтое", p: "жёлтые" },
  green: { hex: "#2c9a5b", m: "зелёный", f: "зелёная", n: "зелёное", p: "зелёные" },
  blue: { hex: "#2f6fe0", m: "синий", f: "синяя", n: "синее", p: "синие" },
  purple: { hex: "#8450c8", m: "фиолетовый", f: "фиолетовая", n: "фиолетовое", p: "фиолетовые" },
  pink: { hex: "#f585b4", m: "розовый", f: "розовая", n: "розовое", p: "розовые" },
  brown: { hex: "#8a5836", m: "коричневый", f: "коричневая", n: "коричневое", p: "коричневые" },
  black: { hex: "#30303c", m: "чёрный", f: "чёрная", n: "чёрное", p: "чёрные" },
  white: { hex: "#f6f6fa", m: "белый", f: "белая", n: "белое", p: "белые" },
} as const;
export type ColorId = keyof typeof COLORS;
export const COLOR_IDS = Object.keys(COLORS) as ColorId[];

const defs = {
  santaHat: { slot: "head", en: "Santa hat", ru: "колпак Санты", ruAcc: "колпак Санты", g: "m", color: "red" },
  woollyHat: { slot: "head", en: "woolly hat", ru: "вязаная шапка", ruAcc: "вязаную шапку", g: "f", color: "blue" },
  topHat: { slot: "head", en: "top hat", ru: "цилиндр", ruAcc: "цилиндр", g: "m", color: "black" },
  earmuffs: { slot: "head", en: "earmuffs", ru: "меховые наушники", ruAcc: "меховые наушники", g: "p", plural: true, color: "pink" },
  glasses: { slot: "face", en: "glasses", ru: "очки", ruAcc: "очки", g: "p", plural: true, color: "black" },
  scarf: { slot: "neck", en: "scarf", ru: "шарф", ruAcc: "шарф", g: "m", color: "red", fastener: "tie" },
  bowTie: { slot: "neck", en: "bow tie", ru: "галстук-бабочка", ruAcc: "галстук-бабочку", g: "f", color: "purple" },
  sweater: { slot: "top", en: "sweater", ru: "свитер", ruAcc: "свитер", g: "m", color: "green" },
  jacket: { slot: "top", en: "jacket", ru: "куртка", ruAcc: "куртку", g: "f", color: "blue", fastener: "zip" },
  coat: { slot: "top", en: "coat", ru: "пальто", ruAcc: "пальто", g: "n", color: "red", fastener: "button" },
  belt: { slot: "waist", en: "belt", ru: "ремень", ruAcc: "ремень", g: "m", color: "black" },
  mittens: { slot: "hands", en: "mittens", ru: "варежки", ruAcc: "варежки", g: "p", plural: true, color: "yellow" },
  gloves: { slot: "hands", en: "gloves", ru: "перчатки", ruAcc: "перчатки", g: "p", plural: true, color: "black" },
  trousers: { slot: "legs", en: "trousers", ru: "брюки", ruAcc: "брюки", g: "p", plural: true, color: "red" },
  shorts: { slot: "legs", en: "shorts", ru: "шорты", ruAcc: "шорты", g: "p", plural: true, color: "orange" },
  skirt: { slot: "legs", en: "skirt", ru: "юбка", ruAcc: "юбку", g: "f", color: "green" },
  boots: { slot: "feet", en: "boots", ru: "сапоги", ruAcc: "сапоги", g: "p", plural: true, color: "brown" },
  shoes: { slot: "feet", en: "shoes", ru: "ботинки", ruAcc: "ботинки", g: "p", plural: true, color: "red" },
  socks: { slot: "feet", en: "socks", ru: "носки", ruAcc: "носки", g: "p", plural: true, color: "purple" },
} satisfies Record<string, ItemDef>;

export type ItemId = keyof typeof defs;
export const ITEMS: Record<ItemId, ItemDef> = defs;
export const ITEM_IDS = Object.keys(defs) as ItemId[];

/** A snowman has no legs, so nothing to wear on them. */
export const canWear = (who: Who, item: ItemId) => !(who === "snowman" && ITEMS[item].slot === "legs");

export type Verb = "putOn" | "takeOff" | "fasten" | "unfasten" | "paint";
export interface Line {
  en: string;
  ru: string;
}

const FASTEN_EN: Record<Fastener, [string, string]> = {
  zip: ["Zip up", "Unzip"],
  button: ["Button up", "Unbutton"],
  tie: ["Tie", "Untie"],
};
const FASTEN_RU: Record<Fastener, [string, string]> = {
  zip: ["Застегни", "Расстегни"],
  button: ["Застегни", "Расстегни"],
  tie: ["Завяжи", "Развяжи"],
};

export function verbLabel(verb: Verb, item: ItemId): Line {
  if (verb === "putOn") return { en: "Put on", ru: "Надень" };
  if (verb === "takeOff") return { en: "Take off", ru: "Сними" };
  if (verb === "paint") return { en: "Make", ru: "Сделай" };
  const f = ITEMS[item].fastener ?? "zip";
  const i = verb === "fasten" ? 0 : 1;
  return { en: FASTEN_EN[f][i], ru: FASTEN_RU[f][i] };
}

/** красная -> красную, синяя -> синюю; for things the other genders keep their form. */
const accColor = (c: ColorId, g: Gender) =>
  g === "f" ? COLORS[c].f.replace(/ая$/, "ую").replace(/яя$/, "юю") : COLORS[c][g];

/** An order: "Put on the red hat." */
export function order(verb: Verb, item: ItemId, color?: ColorId): Line {
  const it = ITEMS[item];
  const v = verbLabel(verb, item);
  if (verb === "paint" && color) {
    return { en: `Make the ${it.en} ${color}.`, ru: `Перекрась ${it.ruAcc}: нужен ${COLORS[color].m} цвет.` };
  }
  return {
    en: `${v.en} the ${color ? `${color} ` : ""}${it.en}.`,
    ru: `${v.ru} ${color ? `${accColor(color, it.g)} ` : ""}${it.ruAcc}.`,
  };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "This is a scarf." / "These are boots." */
export function name(item: ItemId): Line {
  const it = ITEMS[item];
  return { en: it.plural ? `These are ${it.en}.` : `This is a ${it.en}.`, ru: `Это ${it.ru}.` };
}

/** "The scarf is green." */
export function colorIs(item: ItemId, color: ColorId): Line {
  const it = ITEMS[item];
  return { en: `The ${it.en} ${it.plural ? "are" : "is"} ${color}.`, ru: `${cap(it.ru)}: ${COLORS[color][it.g]}.` };
}
