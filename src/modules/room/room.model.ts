import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

export const ROOM_TYPES = ["ward", "cabin", "icu"] as const;

const roomSchema = new Schema(
  {
    hospitalId: hospitalField,
    roomNo: { type: String, required: true },
    type: { type: String, enum: ROOM_TYPES, required: true },
    floor: { type: String, required: true },
    beds: { type: Number, required: true },
    dailyRate: { type: Number, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
roomSchema.index({ hospitalId: 1, roomNo: 1 }, { unique: true });
export const RoomModel = mongoose.model("Room", roomSchema);

/** One patient in one bed, from admission to discharge. */
const admissionSchema = new Schema(
  {
    hospitalId: hospitalField,
    admissionNo: { type: String, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    roomId: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    bed: { type: Number, required: true },
    dailyRate: { type: Number, required: true },
    isActive: { type: Boolean, default: true },
    note: String,
    admittedAt: { type: Date, default: Date.now },
    dischargedAt: Date,
  },
  { timestamps: true },
);
admissionSchema.index({ hospitalId: 1, admissionNo: 1 }, { unique: true });
// One patient per bed, and one bed per patient
admissionSchema.index({ roomId: 1, bed: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
admissionSchema.index({ patientId: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
export const AdmissionModel = mongoose.model("Admission", admissionSchema);
