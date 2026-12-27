// What Santa does, how it is said, and where in the house it happens.
export type Room = "kitchen" | "living" | "bedroom" | "bathroom";
export type ActionId =
  | "cook" | "breakfast" | "water"
  | "tv" | "book" | "games" | "karaoke"
  | "sleep" | "dance"
  | "shower" | "teeth" | "fishing";

/** x, z on the floor. */
export type Spot = [x: number, z: number];

export interface Task {
  room: Room;
  /** The verb as in a dictionary, for the hint, and the rest of the sentence after "-ing". */
  verb: string;
  en: string;
  /** Around the furniture, from the middle of the room; the last point is where he stops walking. In the room's own coordinates. */
  way: Spot[];
  /** Where he then sits, lies or climbs in, if that is not the last point. */
  seat?: [x: number, y: number, z: number];
  /** Which way he looks: 0 is towards +z, positive turns to +x. */
  yaw: number;
  /** What the teacher presses to send him here: a box around the furniture, in the room's own coordinates. */
  place: { name: string; at: [x: number, y: number, z: number]; size: [x: number, y: number, z: number]; pin?: [x: number, y: number, z: number] };
  /** Middle of the picture, and how much of it to show. */
  look?: [x: number, y: number, z: number];
}

export const QUESTION = "What is Santa doing?";

export const TASKS: Record<ActionId, Task> = {
  cook: { room: "kitchen", verb: "to cook", en: "He is cooking.", way: [[-0.6, 3.3], [-2.6, 3.2], [-2.85, 1.4]], yaw: 1.35, look: [-2, 1.4, 1.4], place: { name: "Cooker", at: [-1.15, 0.8, 1.4], size: [1.2, 1.7, 2.1], pin: [-1.15, 1.15, 1.7] } },
  breakfast: { room: "kitchen", verb: "to have breakfast", en: "He is having breakfast.", way: [[0.6, 0.6], [0.5, -1.7]], seat: [2.3, 0.22, -2.45], yaw: 0.1, look: [2.2, 1.4, -1.6], place: { name: "Table", at: [2.3, 0.9, -1.3], size: [2, 1.8, 3.2], pin: [2.3, 1.1, -0.65] } },
  water: { room: "kitchen", verb: "to drink water", en: "He is drinking water.", way: [[0.6, 0.6], [-1.1, -1.5]], yaw: 0.6, look: [-0.8, 1.7, -1.7], place: { name: "Kitchen sink", at: [-0.4, 1.1, -3.5], size: [2.4, 1.6, 1.2], pin: [0.15, 1.4, -3.4] } },
  tv: { room: "living", verb: "to watch TV", en: "He is watching TV.", way: [[-0.9, -1.1]], seat: [-2.75, 0.3, -1.3], yaw: 1.35, look: [-1.5, 1.5, -2], place: { name: "TV", at: [-0.6, 1.6, -3.6], size: [3, 2.4, 0.7], pin: [-0.6, 1.9, -3.6] } },
  book: { room: "living", verb: "to read a book", en: "He is reading a book.", way: [[2.3, -0.4]], seat: [2.6, 0.3, -2.2], yaw: 0.45, look: [2.5, 1.6, -2.2], place: { name: "Armchair", at: [2.5, 1.4, -2.9], size: [2.4, 2.8, 2.4], pin: [2.65, 1.1, -2.1] } },
  games: { room: "living", verb: "to play video games", en: "He is playing video games.", way: [[-0.9, -0.1]], seat: [-2.75, 0.3, -0.1], yaw: 1.3, look: [-1.5, 1.5, -1.7], place: { name: "Sofa", at: [-3, 0.8, -0.65], size: [1.9, 1.7, 3.8], pin: [-2.75, 1, -0.1] } },
  karaoke: { room: "living", verb: "to sing karaoke", en: "He is singing karaoke.", way: [[0.5, 0.3]], yaw: 0.75, look: [0, 1.7, -0.6], place: { name: "Speaker", at: [3.55, 1, 0.6], size: [1, 2.1, 0.9], pin: [3.55, 1.2, 0.9] } },
  sleep: { room: "bedroom", verb: "to sleep", en: "He is sleeping.", way: [[-0.4, 0.9]], seat: [-2.65, 1.36, -0.5], yaw: 0, look: [-2.4, 1.3, -1.7], place: { name: "Bed", at: [-2.65, 0.8, -2], size: [2.6, 1.3, 4], pin: [-2.65, 1.1, -1.4] } },
  dance: { room: "bedroom", verb: "to dance in front of the mirror", en: "He is dancing in front of the mirror.", way: [[-0.1, -0.9]], yaw: 2.86, look: [0.3, 1.7, -1.7], place: { name: "Mirror", at: [0.75, 1.7, -3.1], size: [1.9, 3.5, 0.7] } },
  shower: { room: "bathroom", verb: "to have a shower", en: "He is having a shower.", way: [[0.6, 0.2], [-0.7, -2.3]], seat: [-2.85, 0.16, -2.75], yaw: 0.75, look: [-2.7, 1.8, -2.6], place: { name: "Shower", at: [-2.9, 1.9, -2.9], size: [2.3, 3.8, 2.3], pin: [-2.9, 1.4, -2.9] } },
  teeth: { room: "bathroom", verb: "to brush his teeth", en: "He is brushing his teeth.", way: [[-0.1, -1.7]], yaw: 0.6, look: [0.3, 1.7, -2.2], place: { name: "Washbasin", at: [1.05, 1.4, -3.6], size: [1.8, 2.8, 1.1], pin: [1.05, 1.2, -3.4] } },
  fishing: { room: "bathroom", verb: "to fish in the bath", en: "He is fishing in the bath.", way: [[0.6, 1.2], [-0.5, 0.6]], seat: [-2.7, 0.3, -0.05], yaw: 0, look: [-2.6, 1.5, 0.7], place: { name: "Bath", at: [-2.7, 0.7, 0.85], size: [2.4, 1.5, 3.7], pin: [-2.7, 1, 0.85] } },
};
export const ACTION_IDS = Object.keys(TASKS) as ActionId[];

/** "He is cooking." becomes "He is ______ing.": what is missing is what the student has to say. */
export const gapped = (id: ActionId) => TASKS[id].en.replace(/ is (\w+?)ing\b/, " is ______ing").replace(/ing .*\.$/, "ing …");

/** What a random choice may take: nothing seen before, also in earlier rounds, until all twelve have been seen. */
export function unseen(left: ActionId[], seen: ActionId[]): ActionId[] {
  const fresh = left.filter((id) => !seen.includes(id));
  return fresh.length ? fresh : left;
}

/** Lets Santa choose for himself among what is left: another room than the one he is in, while there is one. */
export function pick(left: ActionId[], room: Room | null, random = Math.random): ActionId {
  const one = (list: ActionId[]) => list[Math.floor(random() * list.length)];
  const count = (r: Room) => left.filter((id) => TASKS[id].room === r).length;
  const away = left.filter((id) => TASKS[id].room !== room);
  if (!away.length) return one(left);
  // a room with more than half of what is left has to go now, or its jobs would end up next to each other
  const full = away.filter((id) => count(TASKS[id].room) * 2 > left.length);
  return one(full.length ? full : away);
}

/* ───────────── the way through the house ───────────── */

/** Rooms meet in a ring: each has a door to the one before it and the one after it. */
const RING: Room[] = ["kitchen", "living", "bedroom", "bathroom"];
export const HALF = 4.1;
export const ORIGIN: Record<Room, Spot> = { kitchen: [-HALF, -HALF], living: [HALF, -HALF], bedroom: [HALF, HALF], bathroom: [-HALF, HALF] };
/** The free middle of every room; two neighbours' middles see each other through the door. */
export const HUB: Spot = [2.3, 2.3];

const world = (room: Room, [x, z]: Spot): Spot => [ORIGIN[room][0] + x, ORIGIN[room][1] + z];

/** Points to walk through, after where he stands now. */
export function route(from: ActionId | null, to: ActionId, random = Math.random): Spot[] {
  const start = from ? TASKS[from] : null;
  const end = TASKS[to];
  const a = RING.indexOf(start?.room ?? "living");
  const b = RING.indexOf(end.room);
  const ahead = (b - a + 4) % 4;
  const step = ahead === 1 || (ahead === 2 && random() < 0.5) ? 1 : -1;
  const out: Spot[] = start ? start.way.slice(0, -1).reverse().map((p) => world(start.room, p)) : [];
  for (let i = a; ; i = (i + step + 4) % 4) {
    out.push(world(RING[i], HUB));
    if (i === b) break;
  }
  return [...out, ...end.way.map((p) => world(end.room, p))];
}
