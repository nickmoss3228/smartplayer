import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import { config } from "../config/env.js";
import { ADMIN_AUDIENCE, ADMIN_ISSUER } from "../controllers/admin.controller.js";

/** The claims an admin token carries (admin.controller.js signs them). */
interface AdminClaims {
  role?: unknown;
  admin?: string;
  sid?: string;
  iat?: number;
}

export const adminAuth = (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing admin token." });
  }

  const token = header.split(" ")[1];

  try {
    // A bare string payload has no role, so it is refused just below.
    const payload = jwt.verify(token as string, config.jwtSecret as string, {
      audience: ADMIN_AUDIENCE,
      issuer: ADMIN_ISSUER,
    }) as AdminClaims;
    if (payload.role !== "admin") throw new Error("Not admin");

    // This used to verify the token and then throw the payload away, which is
    // exactly why no controller could name who did anything. middleware/
    // auditLog.js reads req.admin — and its ABSENCE is also what excludes the
    // public POST /api/feedback from the audit log, since that route shares a
    // router with the admin-only DELETE /api/feedback/:id.
    req.admin = {
      name: payload.admin ?? "admin", // legacy tokens carry no name
      sessionId: payload.sid ?? null,
      tokenIssuedAt: payload.iat ? new Date(payload.iat * 1000) : null,
    };

    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired admin token." });
  }
};
