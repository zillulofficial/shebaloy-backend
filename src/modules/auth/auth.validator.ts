import { z } from "zod";
import { CHANNELS } from "../../utils/notify.js";
import { required } from "../../utils/query.js";
import { OTP_PURPOSES } from "./otp.model.js";

export const password = z.string().min(8, "Use at least 8 characters").max(100).regex(/[A-Za-z]/, "Add at least one letter").regex(/\d/, "Add at least one number");

/** Starts with a letter, so it can never look like a mobile number. */
export const username = z.string().trim().toLowerCase().pipe(z.string().regex(/^[a-z][a-z0-9._]{3,29}$/, "Use 4 to 30 letters, numbers, dots or underscores, and start with a letter"));
const ticket = z.string().min(20).max(100);
const purpose = z.enum(OTP_PURPOSES);

export const loginSchema = z.object({ identifier: required(120), password: z.string().min(1).max(100), remember: z.boolean().default(false) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(100), newPassword: password, username: z.union([z.literal("").transform(() => undefined), username]).optional() });
export const sendCodeSchema = z.object({ purpose, identifier: required(120), channel: z.enum(CHANNELS) });
export const verifyCodeSchema = z.object({ purpose, identifier: required(120), code: z.string().trim().regex(/^\d{6}$/, "Enter the 6 numbers from the message") });
export const setupSchema = z.object({ ticket, username, password });
export const resetSchema = z.object({ ticket, password });
