import { z } from "zod";
import { LOGIN_ROLES, ROLES } from "../../config/permissions.js";
import { email, listQuery } from "../../utils/query.js";
import { password } from "../auth/auth.validator.js";
import { doctorSchema } from "../doctor/doctor.validator.js";
import { patientSchema } from "../patient/patient.validator.js";
import { staffSchema } from "../staff/staff.validator.js";

export const accountListQuery = listQuery.extend({ role: z.enum(ROLES).optional(), active: z.enum(["true", "false"]).optional() });
export const accountExportQuery = accountListQuery.omit({ page: true, limit: true });

// The password or the code goes to the email, so here it is always needed
const person = z.discriminatedUnion("role", [
  staffSchema.omit({ loginRole: true }).extend({ role: z.enum(LOGIN_ROLES), email }),
  doctorSchema.extend({ role: z.literal("doctor"), email }),
  patientSchema.omit({ createLogin: true }).extend({ role: z.literal("patient"), email }),
]);
/** "direct" starts with the administrator's password, "verify" with a code that is emailed to the person. */
const start = z.discriminatedUnion("mode", [z.object({ mode: z.literal("direct"), password }), z.object({ mode: z.literal("verify") })]);
export const newAccountSchema = z.intersection(person, start);
