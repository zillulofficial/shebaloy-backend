import mongoose, { Schema } from "mongoose";

const consultationSchema = new Schema(
  {
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    date: { type: String, required: true },
    vitals: { bloodPressure: String, pulse: String, temperature: String, weight: String, oxygen: String },
    symptoms: String,
    diagnosis: { type: String, required: true },
    // For staff only, never sent to the patient portal
    notes: String,
    followUpDate: String,
  },
  { timestamps: true },
);

export const ConsultationModel = mongoose.model("Consultation", consultationSchema);
