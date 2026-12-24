import mongoose, { Schema } from "mongoose";

export const ROOM_TYPES = ["ward", "cabin", "icu"] as const;

const roomSchema = new Schema(
  {
    roomNo: { type: String, required: true, unique: true },
    type: { type: String, enum: ROOM_TYPES, required: true },
    floor: { type: String, required: true },
    beds: { type: Number, required: true },
    dailyRate: { type: Number, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const RoomModel = mongoose.model("Room", roomSchema);

/** One patient in one bed, from admission to discharge. */
const admissionSchema = new Schema(
  {
    admissionNo: { type: String, required: true, unique: true },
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
// One patient per bed, and one bed per patient
admissionSchema.index({ roomId: 1, bed: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
admissionSchema.index({ patientId: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
export const AdmissionModel = mongoose.model("Admission", admissionSchema);
