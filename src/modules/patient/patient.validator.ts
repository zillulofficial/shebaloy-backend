import { z } from "zod";
import { localDate } from "../../utils/time.js";
import { dateString, email, listQuery, phone, required, text } from "../../utils/query.js";
import { BLOOD_GROUPS } from "./patient.model.js";

const optional = <T extends z.ZodType>(schema: T) => z.union([z.literal("").transform(() => undefined), schema]).optional();

/** What patients may change about themselves. */
export const profileSchema = z.object({
  name: required(80),
  gender: z.enum(["male", "female", "other"]),
  dateOfBirth: dateString.refine((d) => d <= localDate() && d >= "1900-01-01", "Check the date of birth"),
  bloodGroup: optional(z.enum(BLOOD_GROUPS)),
  email: optional(email),
  address: text(200).optional(),
  emergencyName: text(80).optional(),
  emergencyPhone: optional(phone),
  allergies: text(300).optional(),
  conditions: text(300).optional(),
});
export const patientSchema = profileSchema.extend({ phone, createLogin: z.boolean().default(false) });
export const patientUpdateSchema = profileSchema.extend({ phone });
export const patientListQuery = listQuery.extend({ archived: z.enum(["true", "false"]).default("false") });
