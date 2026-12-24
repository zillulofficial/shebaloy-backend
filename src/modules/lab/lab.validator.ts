import { z } from "zod";
import { listQuery, objectId, paisa, required, text } from "../../utils/query.js";
import { LAB_STATUSES } from "./lab.model.js";

export const labTestSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/, "Use 2 to 12 letters or numbers"),
  name: required(80),
  category: required(40),
  price: paisa,
  unit: text(20).optional(),
  referenceRange: text(60).optional(),
  isActive: z.boolean().default(true),
});
export const labOrderSchema = z.object({ appointmentId: objectId, testIds: z.array(objectId).min(1, "Choose at least one test").max(30), instructions: text(300).optional() });
export const labResultSchema = z.object({
  results: z.array(z.object({ testId: objectId, value: required(120), flag: z.enum(["normal", "low", "high", "abnormal"]).default("normal") })).min(1),
  remarks: text(500).optional(),
});
export const labListQuery = listQuery.extend({ status: z.enum(LAB_STATUSES).optional() });
