// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript, no types
import { createGameServer } from "./server.mjs";
import { ACTION_IDS, gapped, HUB, ORIGIN, pick, route, TASKS, unseen } from "./src/tasks";
import type { Room } from "./src/tasks";

describe("a round", () => {
  it("lets Santa choose every place once, changing rooms each time", () => {
    for (let i = 0; i < 500; i++) {
      let left = [...ACTION_IDS];
      let room: Room | null = null;
      while (left.length) {
        const id = pick(left, room);
        expect(left).toContain(id);
        expect(TASKS[id].room).not.toBe(room);
        room = TASKS[id].room;
        left = left.filter((x) => x !== id);
      }
    }
    // the teacher may have left only places in the room he is in
    expect(pick(["cook"], "kitchen")).toBe("cook");
  });

  it("does not bring an action back after a round that was finished early", () => {
    for (let i = 0; i < 200; i++) {
      const first = [...ACTION_IDS].sort(() => Math.random() - 0.5).slice(0, 5);
      const seen = [...first];
      // a new round: every place is open again, but the choice falls on the other seven first
      for (let k = 0; k < 7; k++) {
        const id = pick(unseen(ACTION_IDS.filter((a) => !seen.slice(5).includes(a)), seen), null);
        expect(seen).not.toContain(id);
        seen.push(id);
      }
      expect(new Set(seen).size).toBe(12);
    }
  });

  it("hints without giving the verb away", () => {
    expect(gapped("cook")).toBe("He is ______ing.");
    expect(gapped("teeth")).toBe("He is ______ing …");
    for (const id of ACTION_IDS) {
      expect(TASKS[id].en).toMatch(/^He is \w+ing\b.*\.$/);
      expect(gapped(id)).toMatch(/^He is ______ing( …|\.)$/);
    }
  });
});

it("has no Russian anywhere", () => {
  const files = [...readdirSync(join(__dirname, "src")).map((f) => join("src", f)), "index.html", "server.mjs"];
  for (const f of files) expect(readFileSync(join(__dirname, f), "utf8"), f).not.toMatch(/[\u0400-\u04ff]/);
});

it("walks between rooms only through their doors", () => {
  for (const from of [null, ...ACTION_IDS]) for (const to of ACTION_IDS) for (const r of [0.1, 0.9]) {
    const way = route(from, to, () => r);
    const end = TASKS[to];
    const [x, z] = end.way[end.way.length - 1];
    expect(way[way.length - 1]).toEqual([ORIGIN[end.room][0] + x, ORIGIN[end.room][1] + z]);
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]];
      for (const axis of [0, 1]) if (a[axis] * b[axis] < 0) {
        // crossing the wall between two rooms: exactly in line with the doorway
        const along = 1 - axis;
        expect(a[along]).toBeCloseTo(b[along]);
        expect([ORIGIN.kitchen[1] + HUB[1], ORIGIN.bedroom[1] + HUB[1]].some((d) => Math.abs(d - a[along]) < 0.01)).toBe(true);
      }
    }
  }
});

describe("server", () => {
  let now = Date.parse("2026-12-28T12:00:00+03:00");
  let server: ReturnType<typeof createGameServer>;
  let url = "";
  const dir = mkdtempSync(join(tmpdir(), "santa-"));
  beforeAll(async () => {
    writeFileSync(join(dir, "index.html"), "THE GAME");
    server = createGameServer({ password: "test-pass", day: "2026-12-31", dir, now: () => now });
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/santa`;
  });
  afterAll(() => server.close());
  const login = (password: string, ip = "1.1.1.1") =>
    fetch(`${url}/login`, { method: "POST", body: new URLSearchParams({ password }), redirect: "manual", headers: { "x-forwarded-for": ip, "x-forwarded-proto": "https" } });

  it("shows the game only after the right password, whatever the capitals and spaces", async () => {
    const shut = await fetch(`${url}/`);
    expect(shut.status).toBe(401);
    expect(await shut.text()).not.toContain("THE GAME");
    expect((await login("wrong")).status).toBe(401);
    expect((await login(" Test-Pass ")).status).toBe(303);
    const cookie = (await login("test-pass")).headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly.*Secure/);
    expect(await (await fetch(`${url}/`, { headers: { cookie: cookie.split(";")[0] } })).text()).toBe("THE GAME");
  });

  it("stops guessing after ten tries, for that visitor only", async () => {
    for (let i = 0; i < 10; i++) await login("wrong", "2.2.2.2");
    expect((await login("test-pass", "2.2.2.2")).status).toBe(429);
    expect((await login("test-pass", "3.3.3.3")).status).toBe(303);
  });

  it("closes at the end of the last day, Moscow time", async () => {
    const cookie = (await login("test-pass", "4.4.4.4")).headers.get("set-cookie")!.split(";")[0];
    now = Date.parse("2027-01-01T00:00:00+03:00");
    expect((await fetch(`${url}/`, { headers: { cookie } })).status).toBe(410);
  });
});
