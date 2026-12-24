import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

const consultationSchema = new Schema(
  {
    hospitalId: hospitalField,
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    date: { type: String, required: true },
    vitals: { bloodPressure: String, pulse: String, temperature: String, weight: String, oxygen: String },
    symptoms: String,
    diagnosis: { type: String, required: true },
    // ICD-10, for reports and for sharing with other systems
    codes: [{ _id: false, code: { type: String, required: true }, title: { type: String, required: true } }],
    // For staff only, never sent to the patient portal
    notes: String,
    followUpDate: String,
  },
  { timestamps: true },
);

consultationSchema.index({ "codes.code": 1, date: 1 });

export const ConsultationModel = mongoose.model("Consultation", consultationSchema);
