import mongoose, { Schema } from "mongoose";

const medicineSchema = new Schema({ name: { type: String, required: true }, dose: String, frequency: String, duration: String, instructions: String }, { _id: false });

const prescriptionSchema = new Schema(
  {
    prescriptionNo: { type: String, required: true, unique: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    diagnosis: String,
    medicines: { type: [medicineSchema], required: true },
    advice: String,
    followUpDate: String,
  },
  { timestamps: true },
);

export const PrescriptionModel = mongoose.model("Prescription", prescriptionSchema);
