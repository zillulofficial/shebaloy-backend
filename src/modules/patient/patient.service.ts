import type { Types } from "mongoose";
import type { z } from "zod";
import { can } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { ConsultationModel } from "../consultation/consultation.model.js";
import { DocumentModel } from "../document/document.model.js";
import { LabOrderModel } from "../lab/lab.model.js";
import { PrescriptionModel } from "../prescription/prescription.model.js";
import type { UserDoc } from "../user/user.model.js";
import { createUser, updateUser } from "../user/user.service.js";
import { PatientModel } from "./patient.model.js";
import type { patientListQuery, patientSchema, patientUpdateSchema, profileSchema } from "./patient.validator.js";

type Id = Types.ObjectId | string;
type NewPatient = Omit<z.infer<typeof patientSchema>, "createLogin"> & { userId?: Id };

export async function createPatient(input: NewPatient) {
  return PatientModel.create({ ...input, patientNo: await nextNumber("P") });
}

/** The desk registers a patient, and can open a portal login at the same time. */
export async function registerAtDesk({ createLogin, ...input }: z.infer<typeof patientSchema>) {
  const patient = await createPatient(input);
  if (!createLogin) return { patient };
  try {
    return { patient, ...(await openLogin(patient.id)) };
  } catch (err) {
    await PatientModel.deleteOne({ _id: patient._id });
    throw err;
  }
}

export async function openLogin(patientId: Id) {
  const patient = await getPatient(patientId);
  if (patient.userId) throw new AppError(409, "This patient already has a login");
  const { user, temporaryPassword } = await createUser({ name: patient.name, phone: patient.phone, email: patient.email ?? undefined, role: "patient", patientId: patient._id });
  await PatientModel.updateOne({ _id: patient._id }, { userId: user._id });
  return { phone: user.phone, temporaryPassword };
}

/** Doctors only see patients who have, or had, an appointment with them. */
async function scope(user: UserDoc) {
  if (user.role !== "doctor") return {};
  return { _id: { $in: await AppointmentModel.distinct("patientId", { doctorId: user.doctorId }) } };
}

export async function listPatients(user: UserDoc, { archived, search, ...page }: z.infer<typeof patientListQuery>) {
  return paginate(PatientModel, { ...(await scope(user)), isArchived: archived === "true", ...searchFilter(search, ["name", "phone", "patientNo"]) }, page);
}

export async function getPatient(id: Id) {
  const patient = await PatientModel.findById(id);
  if (!patient) throw new AppError(404, "Patient not found");
  return patient;
}

/** Throws unless this staff member may open this patient. */
export async function assertPatientAccess(user: UserDoc, patientId: Id) {
  if (user.role === "doctor" && !(await AppointmentModel.exists({ doctorId: user.doctorId, patientId }))) throw new AppError(403, "This patient is not on your list");
}

export async function updatePatient(id: Id, input: z.infer<typeof patientUpdateSchema> | z.infer<typeof profileSchema>) {
  const patient = await getPatient(id);
  // The account has its own unique phone and email, so check it first
  if (patient.userId) await updateUser(patient.userId, { name: input.name, email: input.email ?? "", ...("phone" in input && { phone: input.phone }) });
  patient.set({ ...input, bloodGroup: input.bloodGroup, email: input.email, emergencyPhone: input.emergencyPhone });
  return patient.save();
}

export async function setArchived(id: Id, isArchived: boolean) {
  const patient = await getPatient(id);
  if (isArchived && (await AppointmentModel.exists({ patientId: id, holdsSlot: true }))) throw new AppError(409, "This patient still has open appointments");
  patient.isArchived = isArchived;
  await patient.save();
  if (patient.userId) await updateUser(patient.userId, { isActive: !isArchived });
  return patient;
}

/** The medical history. Patients don't get staff-only notes or unfinished lab work. */
export async function getRecord(viewer: UserDoc, patientId: Id) {
  const isStaff = can(viewer.role, "record.view");
  const [consultations, prescriptions, labOrders, documents] = await Promise.all([
    ConsultationModel.find({ patientId }).select(isStaff ? "" : "-notes").sort({ createdAt: -1 }).populate("doctorId", "name specialization").lean(),
    PrescriptionModel.find({ patientId }).sort({ createdAt: -1 }).populate("doctorId", "name specialization qualifications bmdcNo").lean(),
    LabOrderModel.find({ patientId }).sort({ createdAt: -1 }).populate("doctorId", "name").lean(),
    DocumentModel.find({ patientId }).select("-data").sort({ createdAt: -1 }).lean(),
  ]);
  return {
    consultations,
    prescriptions,
    labOrders: isStaff ? labOrders : labOrders.map((o) => (o.status === "completed" ? o : { ...o, results: [], remarks: undefined })),
    documents,
  };
}
