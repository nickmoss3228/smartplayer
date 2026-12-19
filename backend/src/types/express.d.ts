// What our middleware attaches to an Express request, so every handler that
// moves to TypeScript sees these fields typed instead of `any`.
//
// Set by:
//   req.user, req.session  middleware/auth.ts (authenticateToken, optionalAuth)
//   req.admin              middleware/adminAuth.ts
//   req._auditAttached     middleware/auditLog.js (double-mount guard)
//
// All are optional on the base Request because most routes never run the
// middleware that sets them. A handler behind authenticateToken can take an
// AuthedRequest instead, which promises a user.

import type { Request } from "express";
import type { UserDoc } from "../db/userDoc.js";
import type { UserSession } from "../db/schema.js";

/** The device this request came from: one row of user.sessions (db/userDoc.ts). */
export type RequestSession = Pick<
  UserSession,
  "jti" | "deviceId" | "deviceLabel" | "ipPrefix" | "createdAt" | "lastSeenAt"
>;

/** Who is acting in the admin panel, from the admin token (middleware/adminAuth.ts). */
export interface AdminIdentity {
  /** The operator's name from ADMIN_CODES; "admin" for legacy tokens. */
  name: string;
  sessionId: string | null;
  tokenIssuedAt: Date | null;
}

declare global {
  // Express's own extension point: declaration merging into this namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /**
       * The signed-in learner. Set by authenticateToken (always a user) and by
       * optionalAuth (null for a guest). Undefined on routes that run neither.
       */
      user?: UserDoc | null;
      /**
       * The session row of the device that sent the request. Null for a guest,
       * and for a legacy token minted before sessions existed (no jti).
       */
      session?: RequestSession | null;
      /** Set by adminAuth on admin routes; its absence is what keeps public routes out of the audit log. */
      admin?: AdminIdentity;
      _auditAttached?: boolean;
    }
  }
}

/** A request that passed authenticateToken: there is always a user. */
export type AuthedRequest = Request & {
  user: UserDoc;
  session: RequestSession | null;
};
