import { z } from "zod";
import { dateString, email, phone, required } from "../../utils/query.js";

export const password = z.string().min(8, "Use at least 8 characters").max(100).regex(/[A-Za-z]/, "Add at least one letter").regex(/\d/, "Add at least one number");

export const registerSchema = z.object({
  name: required(80),
  phone,
  email: email.optional(),
  password,
  gender: z.enum(["male", "female", "other"]),
  dateOfBirth: dateString,
});

export const loginSchema = z.object({ identifier: required(120), password: z.string().min(1).max(100), remember: z.boolean().default(false) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(100), newPassword: password });
