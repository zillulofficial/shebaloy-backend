import type { Types } from "mongoose";
import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextCount, nextNumber } from "../../utils/counter.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { localDate, localTime } from "../../utils/time.js";
import { DoctorModel } from "../doctor/doctor.model.js";
import { PatientModel } from "../patient/patient.model.js";
import { getSlots } from "../schedule/schedule.service.js";
import type { UserDoc } from "../user/user.model.js";
import { AppointmentModel, type AppointmentStatus } from "./appointment.model.js";
import type { appointmentListQuery, bookSchema, moveSchema, statusSchema } from "./appointment.validator.js";

type Id = Types.ObjectId | string;

export const appointmentPeople = [
  { path: "patientId", select: "name patientNo phone gender dateOfBirth" },
  { path: "doctorId", select: "name specialization chamber" },
  { path: "departmentId", select: "name" },
];

/** Which status may follow which, and who may set it. */
const NEXT: Record<AppointmentStatus, Partial<Record<AppointmentStatus, ("desk" | "doctor" | "patient")[]>>> = {
  requested: { confirmed: ["desk", "doctor"], cancelled: ["desk", "doctor", "patient"] },
  confirmed: { checked_in: ["desk"], cancelled: ["desk", "doctor", "patient"], no_show: ["desk", "doctor"] },
  checked_in: { in_consultation: ["doctor"], cancelled: ["desk", "doctor"] },
  in_consultation: { completed: ["doctor"] },
  completed: {},
  cancelled: {},
  no_show: {},
};
const CLOSED: AppointmentStatus[] = ["completed", "cancelled", "no_show"];

const MOVABLE: AppointmentStatus[] = ["requested", "confirmed"];
type Time = { doctorId: string; date: string; time: string };

async function doctorWithFreeTime({ doctorId, date, time }: Time) {
  const doctor = await DoctorModel.findOne({ _id: doctorId, isActive: true });
  if (!doctor) throw new AppError(404, "Doctor not found");
  const { slots } = await getSlots(doctorId, date);
  if (!slots.some((s) => s.time === time && s.available)) throw new AppError(409, "This time is no longer free. Please pick another.");
  return doctor;
}

/** The unique indexes stop double booking. This turns their error into words. */
async function timeConflict(err: unknown, patientId: Id, { date, time }: Time) {
  if ((err as { code?: number }).code !== 11000) return err;
  const own = await AppointmentModel.exists({ patientId, date, time, holdsSlot: true });
  return new AppError(409, own ? "This patient already has an appointment at that time" : "Someone just took this time. Please pick another.");
}

export async function book(patientId: Id, input: z.infer<typeof bookSchema>, by: { name: string; from: "patient" | "desk" }) {
  if (!(await PatientModel.exists({ _id: patientId, isArchived: false }))) throw new AppError(404, "Patient not found");
  const doctor = await doctorWithFreeTime(input);

  // The desk confirms as it books. A patient's own booking waits for the desk.
  const status = by.from === "desk" ? "confirmed" : "requested";
  try {
    return await AppointmentModel.create({ ...input, patientId, departmentId: doctor.departmentId, fee: doctor.consultationFee, appointmentNo: await nextNumber("A"), status, bookedBy: by.from, history: [{ status, by: by.name }] });
  } catch (err) {
    throw await timeConflict(err, patientId, input);
  }
}

/** Another doctor or time for an open appointment. It keeps its number, its status and its history. */
export async function moveAppointment(id: Id, to: z.infer<typeof moveSchema>, by: string) {
  const old = await AppointmentModel.findById(id).populate<{ doctorId: { _id: Types.ObjectId; name: string } }>("doctorId", "name");
  if (!old) throw new AppError(404, "Appointment not found");
  if (!MOVABLE.includes(old.status)) throw new AppError(409, "Only an appointment that has not started can be moved");
  const doctor = await doctorWithFreeTime(to);
  // The agreed fee stays, unless the patient now sees someone else
  const newDoctor = String(old.doctorId._id) !== to.doctorId && { doctorId: doctor._id, departmentId: doctor.departmentId, fee: doctor.consultationFee };
  try {
    const moved = await AppointmentModel.findOneAndUpdate(
      { _id: id, status: old.status, doctorId: old.doctorId._id, date: old.date, time: old.time },
      { $set: { date: to.date, time: to.time, ...newDoctor }, $push: { history: { status: old.status, by, note: `Moved from ${old.doctorId.name}, ${old.date} ${old.time}` } } },
      { returnDocument: "after" },
    ).populate(appointmentPeople);
    if (!moved) throw new AppError(409, "Someone just updated this appointment. Refresh and try again.");
    return moved;
  } catch (err) {
    throw await timeConflict(err, old.patientId, to);
  }
}

/** Staff list. Doctors only get their own appointments. */
export async function listAppointments(user: UserDoc, { search, from, to, status, doctorId, patientId, ...page }: z.infer<typeof appointmentListQuery>) {
  const people = search ? await PatientModel.distinct("_id", searchFilter(search, ["name", "phone", "patientNo"])) : [];
  const filter = {
    ...(status && { status }),
    ...(patientId && { patientId }),
    ...(user.role === "doctor" ? { doctorId: user.doctorId } : doctorId && { doctorId }),
    ...((from || to) && { date: { ...(from && { $gte: from }), ...(to && { $lte: to }) } }),
    ...(search && { $or: [{ patientId: { $in: people } }, searchFilter(search, ["appointmentNo"])] }),
  };
  // From a chosen day onwards the nearest visit comes first, otherwise the newest
  return paginate(AppointmentModel, filter, { ...page, sort: { date: from ? 1 : -1, time: 1 }, populate: appointmentPeople });
}

export async function listMine(patientId: Id) {
  return AppointmentModel.find({ patientId }).sort({ date: -1, time: -1 }).limit(200).populate(appointmentPeople.slice(1)).lean();
}

export async function getAppointment(user: UserDoc, id: Id) {
  const appointment = await AppointmentModel.findById(id).populate(appointmentPeople);
  if (!appointment) throw new AppError(404, "Appointment not found");
  if (user.role === "doctor") assertOwn(user, appointment.doctorId);
  return appointment;
}

function assertOwn(user: UserDoc, doctorId: { _id?: Types.ObjectId } | Types.ObjectId) {
  if (String("_id" in doctorId ? doctorId._id : doctorId) !== String(user.doctorId)) throw new AppError(403, "This is another doctor's appointment");
}

export async function setStatus(user: UserDoc, id: Id, { status, reason }: { status: z.infer<typeof statusSchema>["status"] | "completed"; reason?: string }) {
  const appointment = await AppointmentModel.findById(id);
  if (!appointment) throw new AppError(404, "Appointment not found");
  const actor = user.role === "patient" ? "patient" : user.role === "doctor" ? "doctor" : "desk";
  if (actor === "patient" && String(appointment.patientId) !== String(user.patientId)) throw new AppError(404, "Appointment not found");
  if (actor === "doctor") assertOwn(user, appointment.doctorId);
  if (!NEXT[appointment.status][status]?.includes(actor)) throw new AppError(409, `You can't change this appointment from ${appointment.status.replace("_", " ")} to ${status.replace("_", " ")}`);

  const today = localDate();
  if (status === "checked_in" && appointment.date !== today) throw new AppError(409, "Check-in opens on the day of the appointment");
  if (status === "no_show" && `${appointment.date} ${appointment.time}` > `${today} ${localTime()}`) throw new AppError(409, "This appointment has not started yet");

  const token = status === "checked_in" ? await nextCount(`token-${String(appointment.doctorId)}-${appointment.date}`) : undefined;
  // Matching the old status makes sure two people cannot both move it
  const updated = await AppointmentModel.findOneAndUpdate(
    { _id: id, status: appointment.status },
    { $set: { status, holdsSlot: !CLOSED.includes(status), ...(token && { token }), ...(status === "cancelled" && { cancelReason: reason }) }, $push: { history: { status, by: user.name } } },
    { returnDocument: "after" },
  ).populate(appointmentPeople);
  if (!updated) throw new AppError(409, "Someone just updated this appointment. Refresh and try again.");
  return updated;
}
