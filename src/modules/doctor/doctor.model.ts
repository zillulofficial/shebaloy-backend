import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";
import { DAYS } from "../../utils/time.js";

const shiftSchema = new Schema({ day: { type: String, enum: DAYS, required: true }, start: { type: String, required: true }, end: { type: String, required: true } }, { _id: false });

const doctorSchema = new Schema(
  {
    hospitalId: hospitalField,
    doctorNo: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true, index: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    specialization: { type: String, required: true },
    qualifications: { type: String, required: true },
    // Bangladesh Medical and Dental Council registration, printed on prescriptions
    bmdcNo: { type: String, required: true },
    experienceYears: { type: Number, default: 0 },
    consultationFee: { type: Number, required: true },
    chamber: String,
    bio: String,
    photo: { type: Buffer, select: false },
    photoType: String,
    // Changes with every new photo, so browsers can keep the old one until then
    photoVersion: Number,
    slotMinutes: { type: Number, default: 20 },
    weeklySchedule: { type: [shiftSchema], default: [] },
    leaveDates: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
doctorSchema.index({ hospitalId: 1, doctorNo: 1 }, { unique: true });

export const DoctorModel = mongoose.model("Doctor", doctorSchema);
/** Safe to show to anyone. */
export const PUBLIC_DOCTOR_FIELDS = "name departmentId specialization qualifications bmdcNo experienceYears consultationFee chamber bio photoVersion slotMinutes weeklySchedule";
