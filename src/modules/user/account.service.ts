import type { Model, Types } from "mongoose";
import type { z } from "zod";
import { env } from "../../config/env.js";
import type { Permission } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { randomToken } from "../../utils/crypto.js";
import { notify } from "../../utils/notify.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { OtpModel } from "../auth/otp.model.js";
import { sendCode } from "../auth/otp.service.js";
import { SessionModel } from "../auth/session.model.js";
import { InvoiceModel } from "../billing/invoice.model.js";
import { ConsultationModel } from "../consultation/consultation.model.js";
import { DoctorModel } from "../doctor/doctor.model.js";
import { createDoctor } from "../doctor/doctor.service.js";
import { doctorSchema } from "../doctor/doctor.validator.js";
import { DocumentModel } from "../document/document.model.js";
import { LabOrderModel } from "../lab/lab.model.js";
import { PatientModel } from "../patient/patient.model.js";
import { registerAtDesk } from "../patient/patient.service.js";
import { patientSchema } from "../patient/patient.validator.js";
import { PaymentModel } from "../payment/payment.model.js";
import { PrescriptionModel } from "../prescription/prescription.model.js";
import { AdmissionModel } from "../room/room.model.js";
import { getHospital } from "../setting/setting.service.js";
import { StaffModel } from "../staff/staff.model.js";
import { createStaff } from "../staff/staff.service.js";
import { staffSchema } from "../staff/staff.validator.js";
import { UserModel, type UserDoc } from "./user.model.js";
import type { LoginStart } from "./user.service.js";
import type { newAccountSchema } from "./user.validator.js";

type Input = z.infer<typeof newAccountSchema>;

/** Makes the profile that belongs to the role, together with its login. Each schema keeps only the profile's own fields. */
async function createPerson(input: Input, start: LoginStart, actor: UserDoc, permissions: readonly Permission[]) {
  const need = (permission: Permission) => {
    if (!permissions.includes(permission)) throw new AppError(403, "You can't create an account with this role");
  };
  if (input.role === "doctor") {
    need("doctor.manage");
    await createDoctor(doctorSchema.parse(input), start);
  } else if (input.role === "patient") {
    need("patient.create");
    await registerAtDesk(patientSchema.parse({ ...input, createLogin: true }), start);
  } else {
    need("staff.manage");
    await createStaff(staffSchema.parse({ ...input, loginRole: input.role }), { id: actor.id, role: actor.role, permissions }, start);
  }
}

async function sendPassword(user: UserDoc, password: string) {
  const { name } = await getHospital();
  await notify("email", user.email!, {
    subject: `Your ${name} account`,
    text: `Hello ${user.name},\n\n${name} has created an account for you.\n\nSign in at: ${env.CLIENT_URL}/login\nMobile number: ${user.phone}\nPassword: ${password}\n\nYou choose your own password the first time you sign in, and this one stops working. If you did not expect this email, please contact the hospital.`,
  });
}

export async function sendInvitation(user: UserDoc) {
  if (!user.isInvited || !user.email) throw new AppError(409, "This account is not waiting for a code");
  if (!(await sendCode({ purpose: "setup", targetId: user._id, channel: "email", to: user.email }))) throw new AppError(429, "A code was just sent, or too many were sent today. Wait a minute and try again.");
}

/** An administrator makes an account, without a request. `problem` says why the email did not go out. */
export async function createAccount(input: Input, actor: UserDoc, permissions: readonly Permission[]) {
  // Nobody knows the password of an invited account, so only the code opens it
  const start: LoginStart = input.mode === "direct" ? { password: input.password, mustChangePassword: true } : { password: randomToken(), mustChangePassword: false, isInvited: true };
  await createPerson(input, start, actor, permissions);
  const user = await UserModel.findOne({ phone: input.phone }).orFail();
  try {
    await (input.mode === "direct" ? sendPassword(user, input.password) : sendInvitation(user));
    return { user, problem: undefined };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    return { user, problem: err.message };
  }
}

const DOCTOR_HISTORY = [AppointmentModel, ConsultationModel, LabOrderModel, PrescriptionModel] as unknown as Model<unknown>[];
const PATIENT_HISTORY = [...DOCTOR_HISTORY, AdmissionModel, DocumentModel, InvoiceModel, PaymentModel] as unknown as Model<unknown>[];
const anyExists = async (history: Model<unknown>[], filter: Record<string, Types.ObjectId>) => (await Promise.all(history.map((model) => model.exists(filter)))).some(Boolean);

/** Takes the profile away with the login, unless the medical history or a bill needs it. Answers whether it stays. */
async function removeProfile({ staffId, doctorId, patientId }: UserDoc) {
  if (staffId) await StaffModel.deleteOne({ _id: staffId });
  if (doctorId) {
    if (await anyExists(DOCTOR_HISTORY, { doctorId })) {
      // Nobody can book a doctor who can't sign in
      await DoctorModel.updateOne({ _id: doctorId }, { $set: { isActive: false }, $unset: { userId: 1 } });
      return true;
    }
    await DoctorModel.deleteOne({ _id: doctorId });
  }
  if (patientId) {
    if (await anyExists(PATIENT_HISTORY, { patientId })) {
      await PatientModel.updateOne({ _id: patientId }, { $unset: { userId: 1 } });
      return true;
    }
    await PatientModel.deleteOne({ _id: patientId });
  }
  return false;
}

/** For good, and only for the super admin. The login goes last, so a delete that broke off can simply be repeated. */
export async function deleteAccount(id: string, actor: UserDoc) {
  if (actor.role !== "super_admin") throw new AppError(403, "Only a super admin can delete an account");
  if (id === actor.id) throw new AppError(400, "You cannot delete your own account");
  const user = await UserModel.findById(id);
  if (!user) throw new AppError(404, "Account not found");
  const openAppointments = user.doctorId ? await AppointmentModel.countDocuments({ doctorId: user.doctorId, holdsSlot: true }) : 0;
  const profileKept = await removeProfile(user);
  await Promise.all([SessionModel.deleteMany({ userId: user._id }), OtpModel.deleteMany({ targetId: user._id })]);
  await UserModel.deleteOne({ _id: user._id });
  return { user, profileKept, openAppointments };
}
