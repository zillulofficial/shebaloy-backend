import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { resetPassword } from "../user/user.service.js";
import * as service from "./staff.service.js";
import { staffListQuery, staffSchema } from "./staff.validator.js";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listStaff(staffListQuery.parse(req.query)));
};

export const create: RequestHandler = async (req, res) => {
  const result = await service.createStaff(staffSchema.parse(req.body));
  await audit(req, "staff.create", `Added ${result.staff.designation} ${result.staff.name}`, { type: "staff", id: result.staff.id });
  sendSuccess(res, result, "Staff member added", 201);
};

export const update: RequestHandler = async (req, res) => {
  const result = await service.updateStaff(idParam(req.params), staffSchema.parse(req.body), currentUser(req).id);
  await audit(req, "staff.update", `Updated ${result.staff.name}`, { type: "staff", id: result.staff.id });
  sendSuccess(res, result, "Staff member updated");
};

const activate = (isActive: boolean): RequestHandler => async (req, res) => {
  const staff = await service.setActive(idParam(req.params), isActive, currentUser(req).id);
  await audit(req, isActive ? "staff.restore" : "staff.remove", `${isActive ? "Restored" : "Removed"} ${staff.name}`, { type: "staff", id: staff.id });
  sendSuccess(res, staff, isActive ? "Staff member restored" : "Staff member removed");
};
export const remove = activate(false);
export const restore = activate(true);

export const login: RequestHandler = async (req, res) => {
  const staff = await service.getStaff(idParam(req.params));
  if (!staff.userId || !staff.loginRole) throw new AppError(400, "Give this person a login role first");
  const temporaryPassword = await resetPassword(staff.userId);
  await audit(req, "staff.login", `Gave ${staff.name} a temporary password`, { type: "staff", id: staff.id });
  sendSuccess(res, { phone: staff.phone, temporaryPassword }, "Temporary password ready");
};
