import { Schema, Types } from "mongoose";

/** One installation serves one hospital today. A second hospital gets its own ID, and no record has to change shape. */
export const DEFAULT_HOSPITAL_ID = new Types.ObjectId("5eba10000000000000000001");

/** On every record, so the data of several hospitals can share one database later. */
export const hospitalField = { type: Schema.Types.ObjectId, ref: "Hospital", required: true, immutable: true, default: () => DEFAULT_HOSPITAL_ID } as const;
