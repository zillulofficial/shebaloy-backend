import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { resetPassword } from "../user/user.service.js";
import * as service from "./doctor.service.js";
import { doctorListQuery, doctorProfileSchema, doctorSchema } from "./doctor.validator.js";

const ownId = (req: Parameters<RequestHandler>[0]) => {
  const { doctorId } = currentUser(req);
  if (!doctorId) throw new AppError(403, "For doctor accounts only");
  return doctorId;
};

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listDoctors(doctorListQuery.parse(req.query)));
};

export const get: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.getDoctor(idParam(req.params)));
};

export const create: RequestHandler = async (req, res) => {
  const result = await service.createDoctor(doctorSchema.parse(req.body));
  await audit(req, "doctor.create", `Added doctor ${result.doctor.name}`, { type: "doctor", id: result.doctor.id });
  sendSuccess(res, { doctor: result.doctor, phone: result.doctor.phone, temporaryPassword: result.temporaryPassword }, "Doctor added", 201);
};

export const update: RequestHandler = async (req, res) => {
  const doctor = await service.updateDoctor(idParam(req.params), doctorSchema.parse(req.body));
  await audit(req, "doctor.update", `Updated doctor ${doctor.name}`, { type: "doctor", id: doctor.id });
  sendSuccess(res, doctor, "Doctor updated");
};

/** With a picture in the body it is saved, without one it is removed. */
export const setPhoto = (own: boolean): RequestHandler => async (req, res) => {
  const removing = req.method === "DELETE";
  const doctor = await service.setPhoto(own ? ownId(req) : idParam(req.params), removing ? undefined : (req.body ?? null));
  await audit(req, "doctor.photo", `${removing ? "Removed" : "Changed"} the photo of ${doctor.name}`, { type: "doctor", id: doctor.id });
  sendSuccess(res, doctor, removing ? "Photo removed" : "Photo saved");
};

const activate = (isActive: boolean): RequestHandler => async (req, res) => {
  const doctor = await service.setActive(idParam(req.params), isActive);
  await audit(req, isActive ? "doctor.restore" : "doctor.remove", `${isActive ? "Restored" : "Removed"} doctor ${doctor.name}`, { type: "doctor", id: doctor.id });
  sendSuccess(res, doctor, isActive ? "Doctor restored" : "Doctor removed");
};
export const remove = activate(false);
export const restore = activate(true);

export const login: RequestHandler = async (req, res) => {
  const doctor = await service.getDoctor(idParam(req.params));
  const temporaryPassword = await resetPassword(doctor.userId!);
  await audit(req, "doctor.login", `Gave ${doctor.name} a temporary password`, { type: "doctor", id: doctor.id });
  sendSuccess(res, { phone: doctor.phone, temporaryPassword }, "Temporary password ready");
};

export const me: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.getDoctor(ownId(req)));
};

export const updateMe: RequestHandler = async (req, res) => {
  const doctor = await service.updateDoctor(ownId(req), doctorProfileSchema.parse(req.body));
  await audit(req, "doctor.update", "Updated their own profile", { type: "doctor", id: doctor.id });
  sendSuccess(res, doctor, "Profile updated");
};
