import type { z } from "zod";
import { env } from "../../config/env.js";
import type { Permission } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { randomToken } from "../../utils/crypto.js";
import { notify } from "../../utils/notify.js";
import { sendCode } from "../auth/otp.service.js";
import { createDoctor } from "../doctor/doctor.service.js";
import { doctorSchema } from "../doctor/doctor.validator.js";
import { registerAtDesk } from "../patient/patient.service.js";
import { patientSchema } from "../patient/patient.validator.js";
import { getHospital } from "../setting/setting.service.js";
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
