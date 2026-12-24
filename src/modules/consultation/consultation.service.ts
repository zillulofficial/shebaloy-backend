import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { getAppointment, setStatus } from "../appointment/appointment.service.js";
import { LabOrderModel } from "../lab/lab.model.js";
import { PrescriptionModel } from "../prescription/prescription.model.js";
import type { UserDoc } from "../user/user.model.js";
import { ConsultationModel } from "./consultation.model.js";
import type { consultationSchema } from "./consultation.validator.js";

export async function getConsultation(user: UserDoc, appointmentId: string) {
  const appointment = await getAppointment(user, appointmentId);
  const [consultation, prescription, labOrders] = await Promise.all([
    ConsultationModel.findOne({ appointmentId }).lean(),
    PrescriptionModel.findOne({ appointmentId }).lean(),
    LabOrderModel.find({ appointmentId }).sort({ createdAt: -1 }).populate("doctorId", "name").lean(),
  ]);
  return { appointment, consultation, prescription, labOrders };
}

/** Saves the diagnosis and the prescription of one visit. */
export async function saveConsultation(user: UserDoc, appointmentId: string, { complete, medicines, advice, ...input }: z.infer<typeof consultationSchema>) {
  const appointment = await getAppointment(user, appointmentId);
  if (appointment.status !== "in_consultation") throw new AppError(409, "Start the consultation first. A finished visit can't be edited.");
  const patientId = appointment.patientId._id;
  const doctorId = appointment.doctorId._id;

  await ConsultationModel.findOneAndUpdate({ appointmentId }, { $set: { ...input, patientId, doctorId, date: appointment.date }, ...(!input.followUpDate && { $unset: { followUpDate: 1 } }) }, { upsert: true, runValidators: true });

  if (medicines.length || advice) {
    const existing = await PrescriptionModel.exists({ appointmentId });
    await PrescriptionModel.findOneAndUpdate(
      { appointmentId },
      { $set: { patientId, doctorId, medicines, advice, diagnosis: input.diagnosis, followUpDate: input.followUpDate }, ...(!existing && { $setOnInsert: { prescriptionNo: await nextNumber("RX") } }) },
      { upsert: true, runValidators: true },
    );
  } else {
    await PrescriptionModel.deleteOne({ appointmentId });
  }

  if (complete) await setStatus(user, appointmentId, { status: "completed" });
  return getConsultation(user, appointmentId);
}
