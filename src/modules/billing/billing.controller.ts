import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import * as service from "./billing.service.js";
import { invoiceListQuery, invoiceSchema, paymentSchema, refundSchema, voidSchema } from "./billing.validator.js";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listInvoices(invoiceListQuery.parse(req.query)));
};

export const charges: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.unbilledCharges(idParam(req.params)));
};

export const get: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.getInvoice(idParam(req.params)));
};

export const create: RequestHandler = async (req, res) => {
  const invoice = await service.createInvoice(invoiceSchema.parse(req.body), currentUser(req).name);
  await audit(req, "billing.create", `Created bill ${invoice.invoiceNo}`, { type: "invoice", id: invoice.id });
  sendSuccess(res, invoice, "Bill created", 201);
};

export const pay: RequestHandler = async (req, res) => {
  const input = paymentSchema.parse(req.body);
  const invoice = await service.collectPayment(idParam(req.params), input, currentUser(req).name);
  await audit(req, "billing.payment", `Received ${(input.amount / 100).toFixed(2)} BDT by ${input.method} for ${invoice.invoiceNo}`, { type: "invoice", id: invoice.id });
  sendSuccess(res, invoice, "Payment received");
};

export const refund: RequestHandler = async (req, res) => {
  const input = refundSchema.parse(req.body);
  const invoice = await service.refundPayment(idParam(req.params), input, currentUser(req).name);
  await audit(req, "billing.refund", `Refunded ${(input.amount / 100).toFixed(2)} BDT by ${input.method} for ${invoice.invoiceNo}`, { type: "invoice", id: invoice.id });
  sendSuccess(res, invoice, "Refund recorded");
};

export const cancel: RequestHandler = async (req, res) => {
  const invoice = await service.voidInvoice(idParam(req.params), voidSchema.parse(req.body).reason);
  await audit(req, "billing.void", `Voided bill ${invoice.invoiceNo}`, { type: "invoice", id: invoice.id });
  sendSuccess(res, invoice, "Bill voided");
};

export const mine: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listInvoices({ page: 1, limit: 100, patientId: String(currentUser(req).patientId) }));
};

export const getMine: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.getInvoice(idParam(req.params), currentUser(req).patientId!));
};
