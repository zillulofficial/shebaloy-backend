import { z } from "zod";
import { CHANNELS } from "../../utils/notify.js";
import { listQuery, text } from "../../utils/query.js";
import { patientSchema } from "../patient/patient.validator.js";
import { REQUEST_STATUSES } from "./accountRequest.model.js";

export const accountRequestSchema = patientSchema
  .pick({ name: true, phone: true, email: true, gender: true, dateOfBirth: true })
  .extend({ channel: z.enum(CHANNELS) })
  .refine((v) => v.channel !== "email" || v.email, { path: ["email"], message: "Enter your email, or choose SMS for the code" });
export const accountRequestListQuery = listQuery.extend({ status: z.enum(REQUEST_STATUSES).optional() });
export const rejectSchema = z.object({ reason: text(200).optional() });
