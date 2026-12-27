import { z } from "zod";
import { email, phone, required, text, timeString } from "../../utils/query.js";
import { DAYS } from "../../utils/time.js";
import { FACILITIES, PAPER_SIZES } from "./hospital.model.js";

const blank = z.literal("").transform(() => undefined);
/** Hospitals also use land lines and short codes, like 02-55012345 or 10666. */
const line = z.string().trim().regex(/^[+\d][\d\s-]{2,19}$/, "Use a valid phone number");
const optional = (max: number) => z.union([blank, text(max)]).optional();

/** An empty field clears what was saved, so the keys are always present. */
export const hospitalSchema = z
  .object({
    name: required(80),
    tagline: optional(120),
    phone: z.union([blank, phone, line]).optional(),
    emergencyPhone: z.union([blank, phone, line]).optional(),
    email: z.union([blank, email]).optional(),
    address: optional(200),
    visitingHours: optional(120),
    workingHours: z
      .array(z.object({ day: z.enum(DAYS), start: timeString, end: timeString }).refine((h) => h.start < h.end, "Closing time must be after opening time"))
      .max(7)
      .refine((list) => new Set(list.map((h) => h.day)).size === list.length, "Use each day once"),
    facilities: z.array(z.enum(FACILITIES)).max(FACILITIES.length),
    about: optional(3000),
    mission: optional(1000),
    accreditations: optional(1000),
    invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z]{1,6}$/, "Use 1 to 6 letters"),
    invoiceNote: optional(300),
    paperSize: z.enum(PAPER_SIZES),
  });
