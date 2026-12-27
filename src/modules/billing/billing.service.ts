import type { Types } from "mongoose";
import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { LabOrderModel } from "../lab/lab.model.js";
import { PatientModel } from "../patient/patient.model.js";
import { AdmissionModel } from "../room/room.model.js";
import { stayDays } from "../room/room.service.js";
import { getHospital } from "../setting/setting.service.js";
import type { invoiceListQuery, invoiceSchema, paymentSchema, refundSchema } from "./billing.validator.js";
import { InvoiceModel } from "./invoice.model.js";

type Id = Types.ObjectId | string;
type Charge = { key: string; description: string; quantity: number; unitPrice: number };
const patient = { path: "patientId", select: "name patientNo phone address" };

/** What the hospital still holds for a bill. Bills from before refunds existed have no "refunded". */
const kept = { $subtract: ["$paid", { $ifNull: ["$refunded", 0] }] };

/** Everything this patient has used that is not on a live bill yet. */
export async function unbilledCharges(patientId: Id): Promise<Charge[]> {
  const [visits, labOrders, stays, billedKeys] = await Promise.all([
    AppointmentModel.find({ patientId, status: { $in: ["checked_in", "in_consultation", "completed"] } }).populate<{ doctorId: { name: string } }>("doctorId", "name").lean(),
    LabOrderModel.find({ patientId, status: { $ne: "cancelled" } }).lean(),
    AdmissionModel.find({ patientId, isActive: false }).populate<{ roomId: { roomNo: string } }>("roomId", "roomNo").lean(),
    InvoiceModel.distinct("sourceKeys", { patientId, isActive: true }),
  ]);
  const billed = new Set<unknown>(billedKeys);
  return [
    ...visits.map((v) => ({ key: `appointment:${v._id}`, description: `Consultation, ${v.doctorId.name} (${v.date})`, quantity: 1, unitPrice: v.fee })),
    ...labOrders.map((o) => ({ key: `lab:${o._id}`, description: `Lab ${o.orderNo}: ${o.tests.map((t) => t.name).join(", ")}`, quantity: 1, unitPrice: o.tests.reduce((sum, t) => sum + (t.price ?? 0), 0) })),
    ...stays.map((s) => ({ key: `admission:${s._id}`, description: `Room ${s.roomId.roomNo}, bed ${s.bed} (days)`, quantity: stayDays(s.admittedAt, s.dischargedAt!), unitPrice: s.dailyRate })),
  ].filter((charge) => !billed.has(charge.key));
}

/** Prices for visits, tests and stays always come from our own records, never from the request. */
export async function createInvoice({ patientId, sources, extras, discount }: z.infer<typeof invoiceSchema>, createdByName: string) {
  if (!(await PatientModel.exists({ _id: patientId }))) throw new AppError(404, "Patient not found");
  const wanted = new Set(sources);
  const charges = (await unbilledCharges(patientId)).filter((c) => wanted.has(c.key));
  if (charges.length !== wanted.size) throw new AppError(409, "One of these charges is already on a bill. Refresh and try again.");

  const items = [...charges, ...extras].map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice, amount: quantity * unitPrice }));
  if (!items.length) throw new AppError(400, "Add at least one item");
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  if (discount > subtotal) throw new AppError(400, "The discount is more than the bill");
  const total = subtotal - discount;
  const { invoicePrefix } = await getHospital();
  try {
    return await InvoiceModel.create({ invoiceNo: await nextNumber(invoicePrefix), patientId, items, sourceKeys: charges.length ? charges.map((c) => c.key) : undefined, subtotal, discount, total, due: total, status: total === 0 ? "paid" : "unpaid", createdByName });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new AppError(409, "One of these charges was just billed. Refresh and try again.");
    throw err;
  }
}

export async function listInvoices({ status, patientId, search, ...page }: z.infer<typeof invoiceListQuery>) {
  const patients = search ? await PatientModel.distinct("_id", searchFilter(search, ["name", "phone", "patientNo"])) : [];
  return paginate(InvoiceModel, { ...(status && { status }), ...(patientId && { patientId }), ...(search && { $or: [{ patientId: { $in: patients } }, searchFilter(search, ["invoiceNo"])] }) }, { ...page, populate: [patient] });
}

export async function getInvoice(id: Id, onlyForPatient?: Id) {
  const invoice = await InvoiceModel.findOne({ _id: id, ...(onlyForPatient && { patientId: onlyForPatient }) }).populate(patient);
  if (!invoice) throw new AppError(404, "Bill not found");
  return invoice;
}

/** The "due" condition and the update are one step, so two desks can never collect too much. */
export async function collectPayment(id: Id, { amount, method, reference }: z.infer<typeof paymentSchema>, receivedBy: string) {
  const invoice = await InvoiceModel.findOneAndUpdate(
    { _id: id, isActive: true, due: { $gte: amount } },
    { $inc: { paid: amount, due: -amount }, $set: { status: "partial" }, $push: { payments: { amount, method, reference, receivedBy } } },
    { returnDocument: "after", runValidators: true },
  );
  if (!invoice) {
    const current = await getInvoice(id);
    throw new AppError(409, current.isActive ? "That is more than what is still due" : "This bill was voided");
  }
  if (invoice.due === 0) await InvoiceModel.updateOne({ _id: id, due: 0, isActive: true }, { status: "paid" });
  return getInvoice(id);
}

type OnlineMoney = { onlineId: Types.ObjectId; amount: number; reference?: string; receivedBy: string };
/** Money a gateway confirmed. In the same step it is added only if this payment is not on the bill yet, so it can never count twice. */
export async function collectOnline(id: Id, money: OnlineMoney): Promise<"added" | "already" | "refused"> {
  const { amount, onlineId } = money;
  const invoice = await InvoiceModel.findOneAndUpdate(
    { _id: id, isActive: true, due: { $gte: amount }, "payments.onlineId": { $ne: onlineId } },
    { $inc: { paid: amount, due: -amount }, $set: { status: "partial" }, $push: { payments: { ...money, method: "online" } } },
    { returnDocument: "after", runValidators: true },
  );
  if (!invoice) return (await InvoiceModel.exists({ _id: id, "payments.onlineId": onlineId })) ? "already" : "refused";
  if (invoice.due === 0) await InvoiceModel.updateOne({ _id: id, due: 0, isActive: true }, { status: "paid" });
  return "added";
}

/** Gives money back and leaves the amount due alone. One step, so two people can never refund more than was paid. */
export async function refundPayment(id: Id, { amount, method, reason }: z.infer<typeof refundSchema>, refundedBy: string) {
  const invoice = await InvoiceModel.findOneAndUpdate(
    { _id: id, isActive: true, $expr: { $gte: [kept, amount] } },
    { $inc: { refunded: amount }, $push: { refunds: { amount, method, reason, refundedBy } } },
    { returnDocument: "after", runValidators: true },
  );
  if (!invoice) {
    const current = await getInvoice(id);
    throw new AppError(409, current.isActive ? "That is more than what was paid" : "This bill was voided");
  }
  await InvoiceModel.updateOne({ _id: id, isActive: true, due: 0, $expr: { $eq: [kept, 0] } }, { status: "refunded" });
  return getInvoice(id);
}

export async function voidInvoice(id: Id, voidReason: string) {
  const invoice = await InvoiceModel.findOneAndUpdate({ _id: id, isActive: true, $expr: { $eq: [kept, 0] } }, { isActive: false, status: "void", voidReason }, { returnDocument: "after" });
  if (!invoice) throw new AppError(409, "Refund the payments first, then void the bill");
  return invoice;
}
