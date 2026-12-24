import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { clearSessionCookie } from "../../utils/cookies.js";
import { audit } from "../audit-log/auditLog.service.js";
import * as service from "./auth.service.js";
import { changePasswordSchema, loginSchema, registerSchema } from "./auth.validator.js";
import { SessionModel } from "./session.model.js";

export const register: RequestHandler = async (req, res) => {
  const user = await service.register(registerSchema.parse(req.body));
  await service.startSession(res, user, false);
  req.user = user;
  await audit(req, "auth.register", "Created a patient account", { type: "user", id: user.id });
  sendSuccess(res, await service.publicUser(user), "Welcome to Shebaloy", 201);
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
