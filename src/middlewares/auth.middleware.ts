import type { Request, RequestHandler } from "express";
import type { Permission } from "../config/permissions.js";
import { SessionModel } from "../modules/auth/session.model.js";
import { permissionsOf } from "../modules/role/role.service.js";
import { UserModel, type UserDoc } from "../modules/user/user.model.js";
import { AppError } from "../utils/appError.js";
import { clearSessionCookie, SESSION_COOKIE, sessionLifetimeMs, setSessionCookie } from "../utils/cookies.js";
import { sha256 } from "../utils/crypto.js";

/** The signed-in user. Only call it behind authenticate. */
export function currentUser(req: Request): UserDoc {
  if (!req.user) throw new AppError(401, "Please sign in");
  return req.user;
}

export const allowed = (req: Request, ...permissions: Permission[]) => permissions.some((p) => req.permissions?.includes(p));
/** For routes that patients and staff share. */
export function requireAccess(req: Request, ...permissions: Permission[]) {
  if (!allowed(req, ...permissions)) throw new AppError(403, "You don't have access to this");
}

/** Requires a valid session. A temporary password only opens the auth routes until it is changed. */
export const authenticate: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string" || token.length < 20) throw new AppError(401, "Please sign in");

  const session = await SessionModel.findOne({ tokenHash: sha256(token) });
  const user = session && session.expiresAt > new Date() ? await UserModel.findById(session.userId) : null;
  if (!session || !user?.isActive) {
    clearSessionCookie(res);
    throw new AppError(401, "Please sign in");
  }

  // Rolling session: extend it when less than half of its life is left
  const lifetime = sessionLifetimeMs(session.persistent);
  if (session.expiresAt.getTime() - Date.now() < lifetime / 2) {
    session.expiresAt = new Date(Date.now() + lifetime);
    await session.save();
    setSessionCookie(res, token, session.expiresAt, session.persistent);
  }

  req.user = user;
  // Read on every request, so a change on the Roles page works at once
  req.permissions = await permissionsOf(user.role);
  req.sessionId = session.id;
  if (user.mustChangePassword && !req.baseUrl.endsWith("/auth")) throw new AppError(403, "Choose your own password first", { code: "PASSWORD_CHANGE_REQUIRED" });
  next();
};

/** Needs at least one of the permissions. Use after authenticate. */
export const authorize =
  (...permissions: Permission[]): RequestHandler =>
  (req, _res, next) => {
    requireAccess(req, ...permissions);
    next();
  };

/** Patient portal routes. */
export const requirePatient: RequestHandler = (req, _res, next) => {
  if (!currentUser(req).patientId) throw new AppError(403, "For patient accounts only");
  next();
};
