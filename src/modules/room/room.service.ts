import { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { objectId, paisa, required, text } from "../../utils/query.js";
import { PatientModel } from "../patient/patient.model.js";
import { AdmissionModel, ROOM_TYPES, RoomModel } from "./room.model.js";

export const roomSchema = z.object({ roomNo: required(12), type: z.enum(ROOM_TYPES), floor: required(20), beds: z.number().int().min(1).max(60), dailyRate: paisa, isActive: z.boolean().default(true) });
export const admitSchema = z.object({ patientId: objectId, roomId: objectId, bed: z.number().int().min(1), note: text(200).optional() });

const DAY_MS = 24 * 60 * 60 * 1000;
/** Every started day counts, with at least one. */
export const stayDays = (from: Date, to: Date) => Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));

/** All rooms, each with who is in which bed. */
export async function listRooms() {
  const [rooms, admissions] = await Promise.all([RoomModel.find().sort({ roomNo: 1 }).lean(), AdmissionModel.find({ isActive: true }).populate("patientId", "name patientNo").lean()]);
  return rooms.map((room) => ({ ...room, occupied: admissions.filter((a) => String(a.roomId) === String(room._id)) }));
}

export async function updateRoom(id: string, input: z.infer<typeof roomSchema>) {
  const highest = await AdmissionModel.findOne({ roomId: id, isActive: true }).sort({ bed: -1 });
  if (highest && (!input.isActive || highest.bed > input.beds)) throw new AppError(409, `Bed ${highest.bed} is in use. Discharge that patient first.`);
  const room = await RoomModel.findByIdAndUpdate(id, input, { returnDocument: "after" });
  if (!room) throw new AppError(404, "Room not found");
  return room;
}

export async function admit({ patientId, roomId, bed, note }: z.infer<typeof admitSchema>) {
  const [room, patient] = await Promise.all([RoomModel.findOne({ _id: roomId, isActive: true }), PatientModel.exists({ _id: patientId, isArchived: false })]);
  if (!room || bed > room.beds) throw new AppError(404, "Bed not found");
  if (!patient) throw new AppError(404, "Patient not found");
  try {
    return await AdmissionModel.create({ patientId, roomId, bed, note, dailyRate: room.dailyRate, admissionNo: await nextNumber("AD") });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    throw new AppError(409, (await AdmissionModel.exists({ patientId, isActive: true })) ? "This patient already has a bed" : "This bed was just taken");
  }
}

export async function discharge(id: string) {
  const admission = await AdmissionModel.findOneAndUpdate({ _id: id, isActive: true }, { isActive: false, dischargedAt: new Date() }, { returnDocument: "after" });
  if (!admission) throw new AppError(409, "This patient was already discharged");
  return admission;
}
