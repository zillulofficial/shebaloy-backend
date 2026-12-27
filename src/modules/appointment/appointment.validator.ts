import { z } from "zod";
import { dateString, listQuery, objectId, text, timeString } from "../../utils/query.js";
import { APPOINTMENT_STATUSES } from "./appointment.model.js";

export const bookSchema = z.object({ doctorId: objectId, date: dateString, time: timeString, reason: text(300).optional() });
export const deskBookSchema = bookSchema.extend({ patientId: objectId });
export const moveSchema = bookSchema.omit({ reason: true });
/** "completed" is missing on purpose: finishing the consultation sets it. */
export const statusSchema = z.object({ status: z.enum(["confirmed", "checked_in", "in_consultation", "cancelled", "no_show"]), reason: text(200).optional() });
export const appointmentListQuery = listQuery.extend({
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  doctorId: objectId.optional(),
  patientId: objectId.optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});
