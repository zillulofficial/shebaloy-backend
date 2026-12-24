import { z } from "zod";
import { required, text } from "../../utils/query.js";

export const departmentSchema = z.object({
  name: required(60),
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, "Use 2 to 6 letters"),
  description: text(300).optional(),
  services: text(1500).optional(),
  commonTests: text(600).optional(),
  icon: z.string().regex(/^[a-z-]{1,30}$/).default("stethoscope"),
  isActive: z.boolean().default(true),
});
