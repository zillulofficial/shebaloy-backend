import { rateLimit } from "express-rate-limit";
import { isProd } from "../config/env.js";

const message = { success: false, message: "Too many requests. Please try again later." };
const common = { windowMs: 15 * 60 * 1000, standardHeaders: "draft-8", legacyHeaders: false, message } as const;

/** Generous: a whole hospital can share one address, so this only stops floods. */
export const apiRateLimiter = rateLimit({ ...common, limit: 5000 });
/** Sign-in and registration. Repeated wrong passwords also lock the account itself (see auth.service). */
export const authRateLimiter = rateLimit({ ...common, limit: isProd ? 60 : 1000 });
/** The contact form on the public site, which needs no sign-in. */
export const contactRateLimiter = rateLimit({ ...common, limit: isProd ? 20 : 1000 });
