import { randomInt } from "node:crypto";
import type { Types } from "mongoose";
import { AppError } from "../../utils/appError.js";
import { hashPassword, randomToken, sha256, verifyPassword } from "../../utils/crypto.js";
import { notify, type Channel } from "../../utils/notify.js";
import { env } from "../../config/env.js";
import { getHospital } from "../setting/setting.service.js";
import { OtpModel, type OTP_PURPOSES } from "./otp.model.js";

export type Purpose = (typeof OTP_PURPOSES)[number];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** An approval can come when the person is not looking, so that code lives longer. */
const LIFETIME: Record<Purpose, { ms: number; text: string }> = { setup: { ms: DAY, text: "24 hours" }, reset: { ms: 10 * MINUTE, text: "10 minutes" } };
const TICKET_MS = 15 * MINUTE;
const RESEND_AFTER_MS = MINUTE;
const MAX_SENDS_A_DAY = 6;
const MAX_ATTEMPTS = 5;
const WRONG = "This code is wrong or has expired";

/** Returns false, and sends nothing, when a code went out less than a minute ago or the daily limit is reached. */
export async function sendCode({ purpose, targetId, channel, to }: { purpose: Purpose; targetId: Types.ObjectId; channel: Channel; to: string }) {
  const now = Date.now();
  const before = await OtpModel.findOne({ purpose, targetId });
  const sameDay = before !== null && now - before.firstSentAt.getTime() < DAY;
  if (before && (now - before.sentAt.getTime() < RESEND_AFTER_MS || (sameDay && before.sends >= MAX_SENDS_A_DAY))) return false;

  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const fresh = {
    codeHash: await hashPassword(code),
    codeExpiresAt: new Date(now + LIFETIME[purpose].ms),
    attempts: 0,
    sentAt: new Date(now),
    sends: sameDay ? before.sends + 1 : 1,
    firstSentAt: sameDay ? before.firstSentAt : new Date(now),
    expiresAt: new Date(now + 2 * DAY),
  };
  if (before) {
    // Two requests at the same moment send one code
    const updated = await OtpModel.updateOne({ _id: before._id, sentAt: before.sentAt }, { $set: fresh, $unset: { ticketHash: 1, ticketExpiresAt: 1 } });
    if (!updated.modifiedCount) return false;
  } else {
    try {
      await OtpModel.create({ purpose, targetId, ...fresh });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return false;
      throw err;
    }
  }

  const { name } = await getHospital();
  const message =
    purpose === "setup"
      ? { subject: `Your ${name} account is approved`, text: `${name}: your account is approved. Your code is ${code}, valid for ${LIFETIME.setup.text}. Enter it at ${env.CLIENT_URL}/activate` }
      : { subject: `Your ${name} password code`, text: `${name}: your code to set a new password is ${code}, valid for ${LIFETIME.reset.text}. Do not share it with anyone.` };
  try {
    await notify(channel, to, message);
  } catch (err) {
    // Nothing arrived, so the person may try again at once
    await OtpModel.updateOne({ purpose, targetId }, { $set: { sentAt: new Date(0) } });
    throw err;
  }
  return true;
}

/** Trades the right code for a ticket. Each try is counted before the code is checked, so tries at the same moment cannot pass the limit. */
export async function verifyCode(purpose: Purpose, targetId: Types.ObjectId | undefined, code: string) {
  const otp = targetId && (await OtpModel.findOneAndUpdate({ purpose, targetId, codeHash: { $exists: true }, codeExpiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } }, { $inc: { attempts: 1 } }, { returnDocument: "after" }));
  if (!otp || !(await verifyPassword(code, otp.codeHash!))) throw new AppError(400, WRONG, { code: [WRONG] });
  const ticket = randomToken();
  // The code works once
  const used = await OtpModel.updateOne({ _id: otp._id, codeHash: otp.codeHash }, { $set: { ticketHash: sha256(ticket), ticketExpiresAt: new Date(Date.now() + TICKET_MS) }, $unset: { codeHash: 1 } });
  if (!used.modifiedCount) throw new AppError(400, WRONG, { code: [WRONG] });
  return ticket;
}

/** Who a ticket belongs to. */
export async function readTicket(purpose: Purpose, ticket: string) {
  const otp = await OtpModel.findOne({ purpose, ticketHash: sha256(ticket), ticketExpiresAt: { $gt: new Date() } });
  if (!otp) throw new AppError(400, "This took too long. Ask for a new code and try again.");
  return otp.targetId;
}

export const dropTicket = (ticket: string) => OtpModel.deleteOne({ ticketHash: sha256(ticket) });
