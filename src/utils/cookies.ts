import type { CookieOptions, Response } from "express";
import { env, isProd } from "../config/env.js";

export const SESSION_COOKIE = "shebaloy_session";

const base: CookieOptions = { httpOnly: true, secure: isProd, sameSite: "lax", path: "/" };
const DAY_MS = 24 * 60 * 60 * 1000;

/** "Remember me" on: SESSION_DAYS. Off: half a day, and it ends when the browser closes. */
export const sessionLifetimeMs = (persistent: boolean) => (persistent ? env.SESSION_DAYS * DAY_MS : DAY_MS / 2);

export function setSessionCookie(res: Response, token: string, expiresAt: Date, persistent: boolean) {
  res.cookie(SESSION_COOKIE, token, persistent ? { ...base, expires: expiresAt } : base);
}

export const clearSessionCookie = (res: Response) => res.clearCookie(SESSION_COOKIE, base);
