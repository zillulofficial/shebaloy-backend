import type { Types } from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { dateString, timeString } from "../../utils/query.js";
import { addDays, dayOf, DAYS, localDate, localTime, toMinutes, toTime } from "../../utils/time.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { DoctorModel } from "../doctor/doctor.model.js";

export const BOOKING_DAYS_AHEAD = 60;

export const scheduleSchema = z.object({
  slotMinutes: z.number().int().min(5).max(120),
  weeklySchedule: z.array(z.object({ day: z.enum(DAYS), start: timeString, end: timeString })).max(21),
  leaveDates: z.array(dateString).max(120),
});

export async function updateSchedule(doctorId: string, input: z.infer<typeof scheduleSchema>) {
  for (const day of DAYS) {
    const shifts = input.weeklySchedule.filter((s) => s.day === day).sort((a, b) => a.start.localeCompare(b.start));
    shifts.forEach((shift, i) => {
      if (shift.start >= shift.end) throw new AppError(400, "Each shift must end after it starts");
      if (i > 0 && shift.start < shifts[i - 1]!.end) throw new AppError(400, "Two shifts on the same day overlap");
    });
  }
  const leaveDates = [...new Set(input.leaveDates)].filter((d) => d >= localDate()).sort();
  const doctor = await DoctorModel.findByIdAndUpdate(doctorId, { ...input, leaveDates }, { returnDocument: "after" });
  if (!doctor) throw new AppError(404, "Doctor not found");
  // Existing bookings are kept, so the desk must hear about any that now fall on a leave day
  const affected = await AppointmentModel.countDocuments({ doctorId, holdsSlot: true, date: { $in: leaveDates } });
  return { doctor, affected };
}

/** Free and taken times for one doctor on one day. */
export async function getSlots(doctorId: Types.ObjectId | string, date: string) {
  const doctor = await DoctorModel.findOne({ _id: doctorId, isActive: true }).lean();
  if (!doctor) throw new AppError(404, "Doctor not found");
  const today = localDate();
  if (date < today || date > addDays(today, BOOKING_DAYS_AHEAD)) return { onLeave: false, slots: [] };
  if (doctor.leaveDates.includes(date)) return { onLeave: true, slots: [] };

  const taken = new Set(await AppointmentModel.distinct("time", { doctorId, date, holdsSlot: true }));
  const now = localTime();
  const slots = doctor.weeklySchedule
    .filter((s) => s.day === dayOf(date))
    .flatMap((s) => {
      const times: string[] = [];
      for (let at = toMinutes(s.start); at + doctor.slotMinutes <= toMinutes(s.end); at += doctor.slotMinutes) times.push(toTime(at));
      return times;
    })
    .filter((time) => date > today || time > now)
    .sort()
    .map((time) => ({ time, available: !taken.has(time) }));
  return { onLeave: false, slots };
}
