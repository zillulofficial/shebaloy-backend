import type { Response } from "express";
import type { Types } from "mongoose";
import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { sessionLifetimeMs, setSessionCookie } from "../../utils/cookies.js";
import { DUMMY_PASSWORD_HASH, hashPassword, randomToken, sha256, verifyPassword } from "../../utils/crypto.js";
import { email, phone } from "../../utils/query.js";
import { AccountRequestModel } from "../account-request/accountRequest.model.js";
import { sendSetupCode } from "../account-request/accountRequest.service.js";
import { createPatient } from "../patient/patient.service.js";
import { permissionsOf } from "../role/role.service.js";
import { UserModel, type UserDoc } from "../user/user.model.js";
import { assertUsernameFree, createUser } from "../user/user.service.js";
import type { changePasswordSchema, loginSchema, resetSchema, sendCodeSchema, setupSchema, verifyCodeSchema } from "./auth.validator.js";
import { dropTicket, readTicket, sendCode, verifyCode } from "./otp.service.js";
import { SessionModel } from "./session.model.js";

const MAX_ATTEMPTS = 8;
const LOCK_MS = 15 * 60 * 1000;

export const publicUser = async (user: UserDoc) => ({
  id: user.id as string,
  name: user.name,
  phone: user.phone,
  email: user.email,
  username: user.username,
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

/** People may type their username, mobile number or email. */
function accountFilter(identifier: string) {
  const byPhone = phone.safeParse(identifier);
  if (byPhone.success) return { phone: byPhone.data };
  const byEmail = email.safeParse(identifier);
  return byEmail.success ? { email: byEmail.data } : { username: identifier.trim().toLowerCase() };
}

const openRequest = (identifier: string) => AccountRequestModel.findOne({ ...accountFilter(identifier), status: "approved" });
/** Someone an administrator made an account for, who has not entered the code yet. */
const invited = (identifier: string) => UserModel.findOne({ ...accountFilter(identifier), isInvited: true, isActive: true });

/** Sends a code when there is something to send it to, and never says when there is not. */
export async function sendAccountCode({ purpose, identifier, channel }: z.infer<typeof sendCodeSchema>) {
  if (purpose === "setup") {
    const guest = await invited(identifier);
    if (guest?.email) return void (await sendCode({ purpose, targetId: guest._id, channel: "email", to: guest.email }));
    const request = await openRequest(identifier);
    if (request) await sendSetupCode(request);
    return;
  }
  const user = await UserModel.findOne({ ...accountFilter(identifier), isActive: true });
  const to = channel === "email" ? user?.email : user?.phone;
  if (user && to) await sendCode({ purpose, targetId: user._id, channel, to });
}

export async function verifyAccountCode({ purpose, identifier, code }: z.infer<typeof verifyCodeSchema>) {
  const target = purpose === "setup" ? ((await invited(identifier)) ?? (await openRequest(identifier))) : await UserModel.findOne({ ...accountFilter(identifier), isActive: true });
  return { ticket: await verifyCode(purpose, target?._id, code) };
}

/** An invited person chooses a username and password. Returns null when the ticket is not from an invitation. */
async function acceptInvitation(userId: Types.ObjectId, username: string, password: string) {
  const open = { _id: userId, isInvited: true, isActive: true };
  if (!(await UserModel.exists(open))) return null;
  await assertUsernameFree(username);
  return UserModel.findOneAndUpdate(open, { $set: { username, passwordHash: await hashPassword(password), isInvited: false, mustChangePassword: false, failedLogins: 0 }, $unset: { lockedUntil: 1 } }, { returnDocument: "after" });
}

/** Finishes an invited account, or makes the patient and the login of an approved request. */
export async function setupAccount({ ticket, username, password }: z.infer<typeof setupSchema>) {
  const targetId = await readTicket("setup", ticket);
  const guest = await acceptInvitation(targetId, username, password);
  if (guest) {
    await dropTicket(ticket);
    return guest;
  }
  const request = await AccountRequestModel.findOne({ _id: targetId, status: "approved" });
  if (!request) throw new AppError(409, "This account is already set up. Please sign in.");
  const { name, phone, gender, dateOfBirth } = request;
  const email = request.email ?? undefined;
  const { user } = await createUser({ name, phone, email, role: "patient", username, password });
  try {
    const patient = await createPatient({ name, phone, email, gender, dateOfBirth, userId: user._id });
    user.patientId = patient._id;
    await user.save();
  } catch (err) {
    await UserModel.deleteOne({ _id: user._id });
    throw err;
  }
  request.set({ status: "completed", isOpen: false });
  await request.save();
  await dropTicket(ticket);
  return user;
}

export async function resetWithCode({ ticket, password }: z.infer<typeof resetSchema>) {
  const userId = await readTicket("reset", ticket);
  const passwordHash = await hashPassword(password);
  // The ticket works once
  if (!(await dropTicket(ticket)).deletedCount) throw new AppError(400, "This code was already used");
  const user = await UserModel.findOneAndUpdate({ _id: userId, isActive: true }, { $set: { passwordHash, mustChangePassword: false, isInvited: false, failedLogins: 0 }, $unset: { lockedUntil: 1 } }, { returnDocument: "after" });
  if (!user) throw new AppError(403, "This account is closed. Please contact the hospital.");
  // Whoever knew the old password is signed out
  await SessionModel.deleteMany({ userId });
  return user;
}

export async function login({ identifier, password }: z.infer<typeof loginSchema>) {
  const user = await UserModel.findOne(accountFilter(identifier)).select("+passwordHash");

  // Same work and same answer whether or not the account exists
  const matches = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (user?.lockedUntil && user.lockedUntil > new Date()) throw new AppError(429, "Too many wrong passwords. Try again in 15 minutes.");
  if (!user || !matches) {
    if (user) {
      const failed = await UserModel.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { returnDocument: "after" });
      if (failed && failed.failedLogins >= MAX_ATTEMPTS) await UserModel.updateOne({ _id: user._id }, { lockedUntil: new Date(Date.now() + LOCK_MS), failedLogins: 0 });
    }
    throw new AppError(401, "Wrong username, mobile number, email or password");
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
  if (input.username && input.username !== user.username) {
    await assertUsernameFree(input.username);
    user.username = input.username;
  }
  await user.save();
  // Other devices must sign in again
  await SessionModel.deleteMany({ userId, _id: { $ne: sessionId } });
  return user;
}
