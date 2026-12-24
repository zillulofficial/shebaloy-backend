import type { RequestHandler } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { LabTestModel } from "./lab.model.js";
import * as service from "./lab.service.js";
import { labListQuery, labOrderSchema, labResultSchema, labTestSchema } from "./lab.validator.js";

export const listTests: RequestHandler = async (_req, res) => {
  sendSuccess(res, await LabTestModel.find().sort({ category: 1, name: 1 }).lean());
};

export const createTest: RequestHandler = async (req, res) => {
  const test = await LabTestModel.create(labTestSchema.parse(req.body));
  await audit(req, "lab.catalog", `Added lab test ${test.name}`, { type: "labTest", id: test.id });
  sendSuccess(res, test, "Test added", 201);
};

export const updateTest: RequestHandler = async (req, res) => {
  const test = await LabTestModel.findByIdAndUpdate(idParam(req.params), labTestSchema.parse(req.body), { returnDocument: "after" });
  if (!test) throw new AppError(404, "Test not found");
  await audit(req, "lab.catalog", `Updated lab test ${test.name}`, { type: "labTest", id: test.id });
  sendSuccess(res, test, "Test updated");
};

export const listOrders: RequestHandler = async (req, res) => {
  sendSuccess(res, await service.listOrders(currentUser(req), labListQuery.parse(req.query)));
};

export const createOrder: RequestHandler = async (req, res) => {
  const order = await service.createOrder(currentUser(req), labOrderSchema.parse(req.body));
  await audit(req, "lab.order", `Requested lab work ${order.orderNo}`, { type: "labOrder", id: order.id });
  sendSuccess(res, order, "Lab request sent", 201);
};

export const collect: RequestHandler = async (req, res) => {
  const order = await service.collectSample(idParam(req.params));
  await audit(req, "lab.collect", `Collected the sample for ${order.orderNo}`, { type: "labOrder", id: order.id });
  sendSuccess(res, order, "Sample collected");
};

export const results: RequestHandler = async (req, res) => {
  const order = await service.saveResults(currentUser(req), idParam(req.params), labResultSchema.parse(req.body));
  await audit(req, "lab.result", `Entered results for ${order.orderNo}`, { type: "labOrder", id: order.id });
  sendSuccess(res, order, "Results sent to the doctor and the patient");
};

export const cancel: RequestHandler = async (req, res) => {
  const order = await service.cancelOrder(currentUser(req), idParam(req.params));
  await audit(req, "lab.cancel", `Cancelled lab request ${order.orderNo}`, { type: "labOrder", id: order.id });
  sendSuccess(res, order, "Request cancelled");
};
