import mongoose, { Schema } from "mongoose";

const counterSchema = new Schema({ _id: String, value: { type: Number, default: 0 } });
export const CounterModel = mongoose.model("Counter", counterSchema);

export async function nextCount(key: string) {
  const counter = await CounterModel.findOneAndUpdate({ _id: key }, { $inc: { value: 1 } }, { upsert: true, returnDocument: "after" });
  return counter!.value;
}

/** P-26-00042: prefix, year, running number. */
export async function nextNumber(prefix: string) {
  const year = new Date().getFullYear() % 100;
  return `${prefix}-${year}-${String(await nextCount(`${prefix}-${year}`)).padStart(5, "0")}`;
}
