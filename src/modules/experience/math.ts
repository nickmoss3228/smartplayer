// modules/experience/math.ts
//
// The XP, milk and level rules, by VALUE from the server's own file, so the
// numbers on screen are worked out exactly as the server pays them. That file
// imports nothing at runtime; the zod schemas beside it are types only here
// (import them from "@api/economy").
export * from "../../../backend/src/api/economyMath";
