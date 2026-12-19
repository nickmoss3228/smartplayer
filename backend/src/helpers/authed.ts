// helpers/authed.ts
//
// Marks a handler as one that runs behind authenticateToken, so it may take an
// AuthedRequest (req.user always set) instead of a plain Request.
//
// TYPE-ONLY. At runtime this returns the very function it was given: no
// wrapper, no check, no extra frame. The guarantee comes from authenticateToken
// sitting before it in the route; this only lets the compiler know about it.
// So it belongs in exactly one place, the route line, right after the
// middleware that makes it true:
//
//   router.get("/user/profile", authenticateToken, authed(getProfile));
//
// Using it on a route without authenticateToken compiles and then fails at
// runtime on the first req.user read. That is the price of keeping it free.

import type { NextFunction, RequestHandler, Response } from "express";
import type { AuthedRequest } from "../types/express.js";

export type AuthedHandler = (req: AuthedRequest, res: Response, next: NextFunction) => unknown;

export function authed(handler: AuthedHandler): RequestHandler {
  return handler as unknown as RequestHandler;
}
