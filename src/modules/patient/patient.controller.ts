import type { RequestHandler } from "express";
import { can } from "../../config/permissions.js";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { resetPassword } from "../user/user.service.js";
import * as service from "./patient.service.js";
import { patientListQuery, patientSchema, patientUpdateSchema, profileSchema } from "./patient.validator.js";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listPatients(currentUser(req), patientListQuery.parse(req.query)));
};

export const create: RequestHandler = async (req, res) => {
  const result = await service.registerAtDesk(patientSchema.parse(req.body));
  await audit(req, "patient.create", `Registered patient ${result.patient.patientNo}`, { type: "patient", id: result.patient.id });
  sendSuccess(res, result, "Patient registered", 201);
};

export const get: RequestHandler = async (req, res) => {
  const id = idParam(req.params);
  await service.assertPatientAccess(currentUser(req), id);
  sendSuccess(res, await service.getPatient(id));
};

export const update: RequestHandler = async (req, res) => {
  const patient = await service.updatePatient(idParam(req.params), patientUpdateSchema.parse(req.body));
  await audit(req, "patient.update", `Updated patient ${patient.patientNo}`, { type: "patient", id: patient.id });
  sendSuccess(res, patient, "Patient updated");
};

const archive = (isArchived: boolean): RequestHandler => async (req, res) => {
  const patient = await service.setArchived(idParam(req.params), isArchived);
  await audit(req, isArchived ? "patient.archive" : "patient.restore", `${isArchived ? "Archived" : "Restored"} patient ${patient.patientNo}`, { type: "patient", id: patient.id });
  sendSuccess(res, patient, isArchived ? "Patient archived" : "Patient restored");
};
export const remove = archive(true);
export const restore = archive(false);

/** Opens a portal login, or gives a new temporary password when there is one already. */
export const login: RequestHandler = async (req, res) => {
  const patient = await service.getPatient(idParam(req.params));
  if (patient.isArchived) throw new AppError(409, "Restore this patient first");
  const access = patient.userId ? { phone: patient.phone, temporaryPassword: await resetPassword(patient.userId) } : await service.openLogin(patient.id);
  await audit(req, "patient.login", `Gave ${patient.patientNo} a temporary password`, { type: "patient", id: patient.id });
  sendSuccess(res, access, "Temporary password ready");
};

export const record: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  const id = idParam(req.params);
  if (!can(user.role, "record.view")) throw new AppError(403, "You don't have access to this");
  await service.assertPatientAccess(user, id);
  const patient = await service.getPatient(id);
  const data = await service.getRecord(user, id);
  await audit(req, "record.view", `Opened the medical history of ${patient.patientNo}`, { type: "patient", id });
  sendSuccess(res, data);
};

export const me: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.getPatient(currentUser(req).patientId!));
};

export const updateMe: RequestHandler = async (req, res) => {
  const patient = await service.updatePatient(currentUser(req).patientId!, profileSchema.parse(req.body));
  await audit(req, "patient.update", "Updated their own profile", { type: "patient", id: patient.id });
  sendSuccess(res, patient, "Profile updated");
};

export const myRecord: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  sendSuccess(res, await service.getRecord(user, user.patientId!));
};
