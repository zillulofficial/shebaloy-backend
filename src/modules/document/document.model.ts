import mongoose, { Schema } from "mongoose";

/** Medical reports. The file sits in MongoDB, so it is behind the same login and access checks as the record. */
const documentSchema = new Schema(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    title: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
    uploadedBy: { type: String, required: true },
  },
  { timestamps: true },
);

export const DocumentModel = mongoose.model("Document", documentSchema);
