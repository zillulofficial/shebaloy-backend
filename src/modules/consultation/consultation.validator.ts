import { z } from "zod";
import { dateString, required, text } from "../../utils/query.js";

const short = text(20).optional();

export const consultationSchema = z.object({
  vitals: z.object({ bloodPressure: short, pulse: short, temperature: short, weight: short, oxygen: short }).default({}),
  symptoms: text(1000).optional(),
  diagnosis: required(500),
  notes: text(2000).optional(),
  medicines: z.array(z.object({ name: required(100), dose: text(60).optional(), frequency: text(60).optional(), duration: text(60).optional(), instructions: text(120).optional() })).max(30).default([]),
  advice: text(1000).optional(),
  followUpDate: z.union([z.literal("").transform(() => undefined), dateString]).optional(),
  /** Finishes the visit. Without it the doctor saves and carries on. */
  complete: z.boolean().default(false),
});
