import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROUND, START, applyMove, isDone, nextTask, nudge } from "./src/game";
import type { Task } from "./src/game";
import { COLOR_IDS, ITEM_IDS, PEOPLE, canWear, order } from "./src/words";
// @ts-expect-error plain JS on purpose: it runs in a bare node image
import { createGameServer } from "./server.mjs";

describe("tasks", () => {
  it("are always possible, never already done, and end", () => {
    for (const { id: who } of PEOPLE) {
      for (let run = 0; run < 200; run++) {
        let outfit = START[who];
        const past: Task[] = [];
        while (past.length < ROUND) {
          const t = nextTask(who, outfit, past);
          expect(canWear(who, t.item)).toBe(true);
          expect(isDone(t, outfit)).toBe(false);
          expect(t.item).not.toBe(past[past.length - 1]?.item);
          outfit = applyMove(outfit, t);
          expect(isDone(t, outfit)).toBe(true);
          past.push(t);
        }
        const used = past.flatMap((t) => t.color ?? []);
        expect(new Set(used).size).toBe(used.length);
        expect(past.some((t) => t.verb === "fasten")).toBe(true);
      }
    }
  });

  it("names a wrong garment and repeats the task", () => {
    const t: Task = { verb: "putOn", item: "scarf", color: "red" };
    const boots = { verb: "putOn", item: "boots" } as const;
    expect(nudge(t, boots, applyMove({}, boots)).en).toBe("These are boots. Put on the red scarf.");
    const blue = { verb: "putOn", item: "scarf", color: "blue" } as const;
    expect(nudge(t, blue, applyMove({}, blue)).en).toBe("The scarf is blue. Put on the red scarf.");
  });
});

it("writes correct Russian and English orders", () => {
  expect(order("putOn", "jacket", "blue")).toEqual({ en: "Put on the blue jacket.", ru: "Надень синюю куртку." });
  expect(order("putOn", "coat", "red").ru).toBe("Надень красное пальто.");
  expect(order("fasten", "jacket").en).toBe("Zip up the jacket.");
  expect(order("unfasten", "scarf")).toEqual({ en: "Untie the scarf.", ru: "Развяжи шарф." });
  for (const i of ITEM_IDS) for (const c of COLOR_IDS) expect(order("putOn", i, c).ru).not.toContain("undefined");
});

describe("server", () => {
  let now = Date.parse("2026-12-31T12:00:00+03:00");
  let server: ReturnType<typeof createGameServer>;
  let url = "";
  const dir = mkdtempSync(join(tmpdir(), "xmas-"));
  beforeAll(async () => {
    writeFileSync(join(dir, "index.html"), "THE GAME");
    server = createGameServer({ password: "test-pass", day: "2026-12-31", dir, now: () => now });
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/christmas`;
  });
  afterAll(() => server.close());
  const login = (password: string, ip = "1.1.1.1") =>
    fetch(`${url}/login`, { method: "POST", body: new URLSearchParams({ password }), redirect: "manual", headers: { "x-forwarded-for": ip, "x-forwarded-proto": "https" } });

  it("does not start without a password or a real day", () => {
    expect(() => createGameServer({ password: "", day: "2026-12-31", dir })).toThrow();
    expect(() => createGameServer({ password: "x", day: undefined, dir })).toThrow();
  });

  it("shows the game only after the right password", async () => {
    const shut = await fetch(`${url}/`);
    expect(shut.status).toBe(401);
    expect(await shut.text()).not.toContain("THE GAME");
    expect((await fetch(`${url}/`, { headers: { cookie: "christmas_pass=nope" } })).status).toBe(401);
    expect((await login("wrong")).status).toBe(401);
    const ok = await login("test-pass");
    expect(ok.status).toBe(303);
    const cookie = ok.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly.*Secure/);
    const open = await fetch(`${url}/`, { headers: { cookie: cookie.split(";")[0] } });
    expect(await open.text()).toBe("THE GAME");
  });

  it("stops guessing after ten tries, for that visitor only", async () => {
    for (let i = 0; i < 10; i++) await login("wrong", "2.2.2.2");
    expect((await login("test-pass", "2.2.2.2")).status).toBe(429);
    expect((await login("test-pass", "3.3.3.3")).status).toBe(303);
  });

  it("closes at midnight in Moscow, password or not", async () => {
    const cookie = (await login("test-pass", "4.4.4.4")).headers.get("set-cookie")!.split(";")[0];
    now = Date.parse("2026-12-31T23:59:59+03:00");
    expect((await fetch(`${url}/`, { headers: { cookie } })).status).toBe(200);
    now = Date.parse("2027-01-01T00:00:00+03:00");
    expect((await fetch(`${url}/`, { headers: { cookie } })).status).toBe(410);
  });
});
