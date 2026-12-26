import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { clearSessionCookie } from "../../utils/cookies.js";
import { channels as available } from "../../utils/notify.js";
import { audit } from "../audit-log/auditLog.service.js";
import { createRequest } from "../account-request/accountRequest.service.js";
import { accountRequestSchema } from "../account-request/accountRequest.validator.js";
import * as service from "./auth.service.js";
import { changePasswordSchema, loginSchema, resetSchema, sendCodeSchema, setupSchema, verifyCodeSchema } from "./auth.validator.js";
import { SessionModel } from "./session.model.js";

export const register: RequestHandler = async (req, res) => {
  await createRequest(accountRequestSchema.parse(req.body));
  sendSuccess(res, null, "Request sent", 201);
};

export const channels: RequestHandler = (_req, res) => {
  sendSuccess(res, available);
};

/** Says the same whether or not the account exists. */
export const sendCode: RequestHandler = async (req, res) => {
  await service.sendAccountCode(sendCodeSchema.parse(req.body));
  sendSuccess(res, null, "If the details match an account, a code is on its way");
};

export const verifyCode: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.verifyAccountCode(verifyCodeSchema.parse(req.body)), "Code accepted");
};

/** The last step of a new account: a username and a password. */
export const setup: RequestHandler = async (req, res) => {
  const user = await service.setupAccount(setupSchema.parse(req.body));
  await service.startSession(res, user, false);
  req.user = user;
  await audit(req, "auth.register", "Created a patient account", { type: "user", id: user.id });
  sendSuccess(res, await service.publicUser(user), "Your account is ready", 201);
};

export const reset: RequestHandler = async (req, res) => {
  const user = await service.resetWithCode(resetSchema.parse(req.body));
  await service.startSession(res, user, false);
  req.user = user;
  await audit(req, "auth.reset", "Set a new password with a code", { type: "user", id: user.id });
  sendSuccess(res, await service.publicUser(user), "Your new password is saved");
};

export const login: RequestHandler = async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await service.login(input);
  await service.startSession(res, user, input.remember);
  req.user = user;
  await audit(req, "auth.login", "Signed in", { type: "user", id: user.id });
  sendSuccess(res, await service.publicUser(user), "Signed in");
};

export const logout: RequestHandler = async (req, res) => {
  await SessionModel.deleteOne({ _id: req.sessionId });
  clearSessionCookie(res);
  sendSuccess(res, null, "Signed out");
};

export const me: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.publicUser(currentUser(req)));
};

export const changePassword: RequestHandler = async (req, res) => {
  const user = await service.changePassword(currentUser(req).id, req.sessionId!, changePasswordSchema.parse(req.body));
  await audit(req, "auth.password", "Changed their password", { type: "user", id: user.id });
  sendSuccess(res, await service.publicUser(user), "Password changed");
};
