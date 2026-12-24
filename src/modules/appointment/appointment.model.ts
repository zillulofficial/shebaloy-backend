import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

export const APPOINTMENT_STATUSES = ["requested", "confirmed", "checked_in", "in_consultation", "completed", "cancelled", "no_show"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

const appointmentSchema = new Schema(
  {
    hospitalId: hospitalField,
    appointmentNo: { type: String, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    date: { type: String, required: true },
    time: { type: String, required: true },
    status: { type: String, enum: APPOINTMENT_STATUSES, required: true },
    // True while the appointment is open. The unique index below uses it to stop double booking.
    holdsSlot: { type: Boolean, default: true },
    // Queue number, given at check-in
    token: Number,
    reason: String,
    // The fee when booked, so a later price change does not alter this bill
    fee: { type: Number, required: true },
    bookedBy: { type: String, enum: ["patient", "desk"], required: true },
    cancelReason: String,
    history: [{ _id: false, status: String, by: String, note: String, at: { type: Date, default: Date.now } }],
  },
  { timestamps: true },
);
appointmentSchema.index({ hospitalId: 1, appointmentNo: 1 }, { unique: true });
appointmentSchema.index({ doctorId: 1, date: 1, time: 1 }, { unique: true, partialFilterExpression: { holdsSlot: true } });
appointmentSchema.index({ patientId: 1, date: 1, time: 1 }, { unique: true, partialFilterExpression: { holdsSlot: true } });
appointmentSchema.index({ date: 1, status: 1 });
appointmentSchema.index({ patientId: 1, date: -1 });

export const AppointmentModel = mongoose.model("Appointment", appointmentSchema);
