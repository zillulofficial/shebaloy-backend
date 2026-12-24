import type { Response } from "express";
import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { sessionLifetimeMs, setSessionCookie } from "../../utils/cookies.js";
import { DUMMY_PASSWORD_HASH, hashPassword, randomToken, sha256, verifyPassword } from "../../utils/crypto.js";
import { email, phone } from "../../utils/query.js";
import { createPatient } from "../patient/patient.service.js";
import { permissionsOf } from "../role/role.service.js";
import { UserModel, type UserDoc } from "../user/user.model.js";
import { createUser } from "../user/user.service.js";
import type { changePasswordSchema, loginSchema, registerSchema } from "./auth.validator.js";
import { SessionModel } from "./session.model.js";

const MAX_ATTEMPTS = 8;
const LOCK_MS = 15 * 60 * 1000;

export const publicUser = async (user: UserDoc) => ({
  id: user.id as string,
  name: user.name,
  phone: user.phone,
  email: user.email,
  role: user.role,
  patientId: user.patientId,
  doctorId: user.doctorId,
  mustChangePassword: user.mustChangePassword,
  permissions: await permissionsOf(user.role),
});

export async function startSession(res: Response, user: UserDoc, persistent: boolean) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + sessionLifetimeMs(persistent));
  await SessionModel.create({ userId: user._id, tokenHash: sha256(token), persistent, expiresAt });
  setSessionCookie(res, token, expiresAt, persistent);
}

export async function register({ password, ...input }: z.infer<typeof registerSchema>) {
  const { user } = await createUser({ name: input.name, phone: input.phone, email: input.email, role: "patient", password });
  try {
    const patient = await createPatient({ ...input, userId: user._id });
    user.patientId = patient._id;
    return await user.save();
  } catch (err) {
    await UserModel.deleteOne({ _id: user._id });
    throw err;
  }
}

export async function login({ identifier, password }: z.infer<typeof loginSchema>) {
  const byPhone = phone.safeParse(identifier);
  const byEmail = email.safeParse(identifier);
  const filter = byPhone.success ? { phone: byPhone.data } : byEmail.success ? { email: byEmail.data } : null;
  const user = filter && (await UserModel.findOne(filter).select("+passwordHash"));

  // Same work and same answer whether or not the account exists
  const matches = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (user?.lockedUntil && user.lockedUntil > new Date()) throw new AppError(429, "Too many wrong passwords. Try again in 15 minutes.");
  if (!user || !matches) {
    if (user) {
      const failed = await UserModel.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { returnDocument: "after" });
      if (failed && failed.failedLogins >= MAX_ATTEMPTS) await UserModel.updateOne({ _id: user._id }, { lockedUntil: new Date(Date.now() + LOCK_MS), failedLogins: 0 });
    }
    throw new AppError(401, "Wrong mobile number, email or password");
  }
  if (!user.isActive) throw new AppError(403, "This account is closed. Please contact the hospital.");

  user.set({ failedLogins: 0, lockedUntil: undefined, lastLoginAt: new Date() });
  return user.save();
}

export async function changePassword(userId: string, sessionId: string, input: z.infer<typeof changePasswordSchema>) {
  const user = await UserModel.findById(userId).select("+passwordHash");
  if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) throw new AppError(400, "Your current password is wrong");
  if (input.currentPassword === input.newPassword) throw new AppError(400, "Choose a password you have not used here");
  user.passwordHash = await hashPassword(input.newPassword);
  user.mustChangePassword = false;
  await user.save();
  // Other devices must sign in again
  await SessionModel.deleteMany({ userId, _id: { $ne: sessionId } });
  return user;
}
