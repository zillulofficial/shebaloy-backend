import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import * as service from "./appointment.service.js";
import { appointmentListQuery, bookSchema, deskBookSchema, moveSchema, statusSchema } from "./appointment.validator.js";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listAppointments(currentUser(req), appointmentListQuery.parse(req.query)));
};

export const get: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.getAppointment(currentUser(req), idParam(req.params)));
};

export const bookAtDesk: RequestHandler = async (req, res) => {
  const { patientId, ...input } = deskBookSchema.parse(req.body);
  const appointment = await service.book(patientId, input, { name: currentUser(req).name, from: "desk" });
  await audit(req, "appointment.book", `Booked ${appointment.appointmentNo}`, { type: "appointment", id: appointment.id });
  sendSuccess(res, appointment, "Appointment booked", 201);
};

export const mine: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listMine(currentUser(req).patientId!));
};

export const bookMine: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  const appointment = await service.book(user.patientId!, bookSchema.parse(req.body), { name: user.name, from: "patient" });
  await audit(req, "appointment.book", `Requested ${appointment.appointmentNo}`, { type: "appointment", id: appointment.id });
  sendSuccess(res, appointment, "Request sent. The hospital will confirm it.", 201);
};

export const move: RequestHandler = async (req, res) => {
  const appointment = await service.moveAppointment(idParam(req.params), moveSchema.parse(req.body), currentUser(req).name);
  await audit(req, "appointment.move", `Moved ${appointment.appointmentNo} to ${appointment.date} ${appointment.time}`, { type: "appointment", id: appointment.id });
  sendSuccess(res, appointment, "Appointment moved");
};

/** Shared by staff and patients: the service decides who may do what. */
export const setStatus: RequestHandler = async (req, res) => {
  const appointment = await service.setStatus(currentUser(req), idParam(req.params), statusSchema.parse(req.body));
  await audit(req, "appointment.status", `${appointment.appointmentNo} is now ${appointment.status.replace("_", " ")}`, { type: "appointment", id: appointment.id });
  sendSuccess(res, appointment, "Appointment updated");
};
