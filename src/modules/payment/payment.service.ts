import { randomBytes } from "node:crypto";
import type { Types } from "mongoose";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/appError.js";
import { AuditLogModel } from "../audit-log/auditLog.model.js";
import { collectOnline, getInvoice } from "../billing/billing.service.js";
import { PatientModel } from "../patient/patient.model.js";
import { getHospital } from "../setting/setting.service.js";
import type { UserDoc } from "../user/user.model.js";
import { PaymentModel, type Gateway, type PaymentDoc } from "./payment.model.js";
import * as sslcommerz from "./sslcommerz.js";
import * as stripe from "./stripe.js";

type Id = Types.ObjectId | string;
export type StartInput = { tranId: string; amount: number; invoiceNo: string; payer: { name: string; email: string; phone: string; address: string }; apiUrl: string; billUrl: string };
export type Outcome = { status: "paid"; amount: number; currency: string; reference?: string } | { status: "pending" | "failed" };

export const GATEWAY_NAMES: Record<Gateway, string> = { sslcommerz: "SSLCommerz", stripe: "Stripe" };
/** SSLCommerz takes 10 to 500,000 taka at a time. */
const SSLCOMMERZ_LIMITS = { min: 1000, max: 50_000_000 };

/** A gateway without its key in .env is not offered. */
const gateways = (): Gateway[] => [...(env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD ? ["sslcommerz" as const] : []), ...(env.STRIPE_SECRET_KEY ? ["stripe" as const] : [])];

export const billPage = (payment: PaymentDoc) => `${env.CLIENT_URL}/patient-portal/billing/${payment.invoiceId}?payment=${payment._id}`;

/** What the patient's bill page needs: the ways to pay, and a payment that was started but never heard of again. */
export async function options(invoiceId: Id, patientId: Id) {
  const waiting = await PaymentModel.findOne({ invoiceId, patientId, status: "pending" }).sort({ createdAt: -1 }).select("_id");
  return { gateways: gateways(), waiting: waiting?._id };
}

export async function start(invoiceId: Id, gateway: Gateway, user: UserDoc) {
  const patientId = user.patientId!;
  if (!gateways().includes(gateway)) throw new AppError(400, "This way to pay is not set up");
  // Someone who paid and closed the page too early must not pay twice
  for (const earlier of await PaymentModel.find({ invoiceId, patientId, status: "pending" })) await settle(earlier).catch(() => undefined);
  const invoice = await getInvoice(invoiceId, patientId);
  if (!invoice.isActive || invoice.due <= 0) throw new AppError(409, "There is nothing left to pay on this bill");
  if (gateway === "sslcommerz" && (invoice.due < SSLCOMMERZ_LIMITS.min || invoice.due > SSLCOMMERZ_LIMITS.max)) throw new AppError(400, "SSLCommerz takes 10 to 500,000 taka at a time. Please pay this bill at the desk.");

  const [patient, hospital] = await Promise.all([PatientModel.findById(patientId), getHospital()]);
  const payment = await PaymentModel.create({ tranId: `SH${randomBytes(12).toString("hex")}`, gateway, invoiceId, patientId, userId: user._id, payerName: user.name, amount: invoice.due });
  try {
    const page = await { sslcommerz, stripe }[gateway].start({
      tranId: payment.tranId,
      amount: payment.amount,
      invoiceNo: invoice.invoiceNo,
      payer: { name: user.name, email: user.email || hospital.email || "none@example.com", phone: user.phone, address: patient?.address || "Bangladesh" },
      apiUrl: `${env.CLIENT_URL}/api/v1/payments`,
      billUrl: billPage(payment),
    });
    if ("sessionId" in page) await PaymentModel.updateOne({ _id: payment._id }, { sessionId: page.sessionId });
    return { url: page.url };
  } catch (err) {
    console.error(`${GATEWAY_NAMES[gateway]} could not start a payment:`, err instanceof Error ? err.message : err);
    await PaymentModel.updateOne({ _id: payment._id }, { status: "failed" });
    throw new AppError(502, `${GATEWAY_NAMES[gateway]} can't take this payment right now. Try again in a moment, or pay at the desk.`);
  }
}

/** Asks the gateway what became of a payment, and puts the money on the bill. Safe to call as often as you like. */
export async function settle(payment: PaymentDoc, valId?: string): Promise<PaymentDoc> {
  // A failed try can still turn out to be paid, so only these are final
  if (payment.status === "paid" || payment.status === "extra" || payment.status === "returned") return payment;
  let outcome: Outcome;
  try {
    outcome = payment.gateway === "stripe" ? await stripe.check(payment) : await sslcommerz.check(payment, valId);
  } catch (err) {
    console.error(`${GATEWAY_NAMES[payment.gateway]} did not answer:`, err instanceof Error ? err.message : err);
    throw new AppError(502, `${GATEWAY_NAMES[payment.gateway]} does not answer right now. Your payment is checked again when you open this bill.`);
  }
  if (outcome.status !== "paid") return save(payment, { status: outcome.status });
  if (outcome.amount !== payment.amount || outcome.currency !== "BDT") {
    console.error(`Payment ${payment.tranId}: ${GATEWAY_NAMES[payment.gateway]} reports ${outcome.amount} ${outcome.currency}, expected ${payment.amount} BDT`);
    throw new AppError(409, "The amount paid does not match this bill. Please ask at the desk.");
  }

  const gateway = GATEWAY_NAMES[payment.gateway];
  const result = await collectOnline(payment.invoiceId, { onlineId: payment._id, amount: payment.amount, reference: outcome.reference, receivedBy: gateway });
  const saved = await save(payment, { status: result === "refused" ? "extra" : "paid", reference: outcome.reference });
  if (result === "already") return saved;
  const { invoiceNo } = await getInvoice(payment.invoiceId);
  const taka = `${(payment.amount / 100).toFixed(2)} BDT`;
  await AuditLogModel.create({ actorId: payment.userId, actorName: payment.payerName, actorRole: "patient", action: "billing.payment", description: result === "added" ? `Paid ${taka} online with ${gateway} for ${invoiceNo}` : `Paid ${taka} online with ${gateway} for ${invoiceNo}, which was already settled. Give it back.`, targetType: "invoice", targetId: String(payment.invoiceId) });
  return saved;
}

/** Never moves a payment away from a final state, whatever arrives late. */
async function save(payment: PaymentDoc, change: { status: string; reference?: string }) {
  return (await PaymentModel.findOneAndUpdate({ _id: payment._id, status: { $in: ["pending", "failed"] } }, change, { returnDocument: "after" })) ?? (await PaymentModel.findById(payment._id))!;
}

export async function checkMine(id: Id, patientId: Id) {
  const payment = await PaymentModel.findOne({ _id: id, patientId });
  if (!payment) throw new AppError(404, "Payment not found");
  const { status, gateway, amount } = await settle(payment);
  return { status, gateway, amount };
}

export const findByTranId = (tranId: string) => PaymentModel.findOne({ tranId });

/** Money the desk still has to give back, because the bill was already settled when it arrived. */
export const extras = (invoiceId: Id) => PaymentModel.find({ invoiceId, status: "extra" }).select("gateway amount reference updatedAt");

export async function markReturned(id: Id) {
  const payment = await PaymentModel.findOneAndUpdate({ _id: id, status: "extra" }, { status: "returned" }, { returnDocument: "after" });
  if (!payment) throw new AppError(409, "This was already given back");
  return { payment, invoice: await getInvoice(payment.invoiceId) };
}
