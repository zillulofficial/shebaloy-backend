import type { Types } from "mongoose";
import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { channels } from "../../utils/notify.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { sendCode } from "../auth/otp.service.js";
import { UserModel } from "../user/user.model.js";
import { AccountRequestModel, type AccountRequestDoc } from "./accountRequest.model.js";
import type { accountRequestListQuery, accountRequestSchema } from "./accountRequest.validator.js";

type Id = Types.ObjectId | string;

export async function createRequest(input: z.infer<typeof accountRequestSchema>) {
  if (await UserModel.exists({ phone: input.phone })) throw new AppError(409, "This mobile number already has an account. Sign in, or use Forgot password.");
  if (input.email && (await UserModel.exists({ email: input.email }))) throw new AppError(409, "This email already has an account. Sign in, or use Forgot password.");
  try {
    return await AccountRequestModel.create(input);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new AppError(409, "This mobile number already has a request. We will send you a code once it is approved.");
    throw err;
  }
}

export async function listRequests({ status, search, ...page }: z.infer<typeof accountRequestListQuery>) {
  return paginate(AccountRequestModel, { ...(status && { status }), ...searchFilter(search, ["name", "phone", "email"]) }, page);
}

/** Sends the code that lets this person choose a username and password. */
export async function sendSetupCode(request: AccountRequestDoc) {
  // Someone who asked for SMS while it is off still gets the code when we have an email
  const channel = request.channel === "sms" && !channels.sms && request.email ? "email" : request.channel;
  return sendCode({ purpose: "setup", targetId: request._id, channel, to: channel === "email" ? request.email! : request.phone });
}

/** Only a pending request can be decided, so two administrators never decide the same one. */
async function decide(id: Id, changes: object) {
  const request = await AccountRequestModel.findOneAndUpdate({ _id: id, status: "pending" }, { ...changes, decidedAt: new Date() }, { returnDocument: "after" });
  if (!request) throw new AppError(409, "This request was already answered");
  return request;
}

/** The approval stands even when the message fails, so the code can be sent again. */
export async function approveRequest(id: Id, decidedBy: string) {
  const request = await decide(id, { status: "approved", decidedBy });
  try {
    await sendSetupCode(request);
    return { request, problem: undefined };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    return { request, problem: err.message };
  }
}

export const rejectRequest = (id: Id, decidedBy: string, rejectReason?: string) => decide(id, { status: "rejected", isOpen: false, decidedBy, rejectReason });

export async function resendCode(id: Id) {
  const request = await AccountRequestModel.findOne({ _id: id, status: "approved" });
  if (!request) throw new AppError(409, "Only an approved request can get a code");
  if (!(await sendSetupCode(request))) throw new AppError(429, "A code was just sent, or too many were sent today. Wait a minute and try again.");
  return request;
}
