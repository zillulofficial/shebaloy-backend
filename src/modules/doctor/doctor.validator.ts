import { z } from "zod";
import { email, listQuery, objectId, paisa, phone, required, text } from "../../utils/query.js";

export const doctorSchema = z.object({
  name: required(80),
  phone,
  email: z.union([z.literal("").transform(() => undefined), email]).optional(),
  departmentId: objectId,
  specialization: required(80),
  qualifications: required(160),
  bmdcNo: required(30),
  experienceYears: z.number().int().min(0).max(70).default(0),
  consultationFee: paisa,
  chamber: text(60).optional(),
  bio: text(600).optional(),
});
/** What doctors may change about themselves. The rest needs an admin. */
export const doctorProfileSchema = doctorSchema.pick({ email: true, qualifications: true, experienceYears: true, bio: true });
export const doctorListQuery = listQuery.extend({ departmentId: objectId.optional(), active: z.enum(["true", "false"]).optional() });
