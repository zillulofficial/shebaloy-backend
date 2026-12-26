import { z } from "zod";
import { listQuery, text } from "../../utils/query.js";
import { channel } from "../auth/auth.validator.js";
import { patientSchema } from "../patient/patient.validator.js";
import { REQUEST_STATUSES } from "./accountRequest.model.js";

export const accountRequestSchema = patientSchema
  .pick({ name: true, phone: true, email: true, gender: true, dateOfBirth: true })
  .extend({ channel })
  .refine((v) => v.channel !== "email" || v.email, { path: ["email"], message: "Enter your email, the code goes there" });
export const accountRequestListQuery = listQuery.extend({ status: z.enum(REQUEST_STATUSES).optional() });
export const rejectSchema = z.object({ reason: text(200).optional() });
