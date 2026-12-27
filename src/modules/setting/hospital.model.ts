import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { DAYS } from "../../utils/time.js";

export const FACILITIES = ["emergency", "icu", "laboratory", "pharmacy", "imaging", "ambulance", "rooms"] as const;
export const PAPER_SIZES = ["A4", "A5"] as const;

/** The hospital itself: what the public site, bills and prescriptions print. */
const hospitalSchema = new Schema(
  {
    name: { type: String, required: true, default: "Shebaloy" },
    tagline: String,
    phone: String,
    emergencyPhone: String,
    email: String,
    address: String,
    visitingHours: String,
    // Days without an entry are closed
    workingHours: { type: [{ _id: false, day: { type: String, enum: DAYS, required: true }, start: { type: String, required: true }, end: { type: String, required: true } }], default: [] },
    facilities: { type: [{ type: String, enum: FACILITIES }], default: [] },
    about: String,
    mission: String,
    accreditations: String,
    invoicePrefix: { type: String, required: true, default: "INV" },
    invoiceNote: String,
    paperSize: { type: String, enum: PAPER_SIZES, required: true, default: "A4" },
    logo: { type: Buffer, select: false },
    logoType: String,
    // Changes with every new logo, so browsers can keep the old one until then
    logoVersion: Number,
  },
  { timestamps: true },
);

export type HospitalDoc = HydratedDocument<InferSchemaType<typeof hospitalSchema>>;
export const HospitalModel = mongoose.model("Hospital", hospitalSchema);
