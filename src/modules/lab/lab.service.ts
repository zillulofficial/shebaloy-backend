import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { getAppointment } from "../appointment/appointment.service.js";
import { InvoiceModel } from "../billing/invoice.model.js";
import { PatientModel } from "../patient/patient.model.js";
import type { UserDoc } from "../user/user.model.js";
import { LabOrderModel, LabTestModel } from "./lab.model.js";
import type { labListQuery, labOrderSchema, labResultSchema } from "./lab.validator.js";

const people = [{ path: "patientId", select: "name patientNo gender dateOfBirth phone" }, { path: "doctorId", select: "name" }];

export async function createOrder(user: UserDoc, { appointmentId, testIds, instructions }: z.infer<typeof labOrderSchema>) {
  const appointment = await getAppointment(user, appointmentId);
  if (!["in_consultation", "completed"].includes(appointment.status)) throw new AppError(409, "Start the consultation first");
  const ids = [...new Set(testIds)];
  const tests = await LabTestModel.find({ _id: { $in: ids }, isActive: true }).lean();
  if (tests.length !== ids.length) throw new AppError(400, "One of these tests is no longer offered");
  return LabOrderModel.create({
    orderNo: await nextNumber("L"),
    appointmentId,
    patientId: appointment.patientId._id,
    doctorId: appointment.doctorId._id,
    instructions,
    tests: tests.map((t) => ({ testId: t._id, name: t.name, price: t.price, unit: t.unit, referenceRange: t.referenceRange })),
  });
}

/** Doctors see their own requests, the lab sees them all. */
export async function listOrders(user: UserDoc, { status, search, ...page }: z.infer<typeof labListQuery>) {
  const patients = search ? await PatientModel.distinct("_id", searchFilter(search, ["name", "phone", "patientNo"])) : [];
  const filter = {
    ...(status && { status }),
    ...(user.role === "doctor" && { doctorId: user.doctorId }),
    ...(search && { $or: [{ patientId: { $in: patients } }, searchFilter(search, ["orderNo"])] }),
  };
  return paginate(LabOrderModel, filter, { ...page, populate: people });
}

export async function collectSample(id: string) {
  const order = await LabOrderModel.findOneAndUpdate({ _id: id, status: "requested" }, { status: "sample_collected" }, { returnDocument: "after" });
  if (!order) throw new AppError(409, "This sample was already collected or the request was cancelled");
  return order;
}

export async function saveResults(user: UserDoc, id: string, { results, remarks }: z.infer<typeof labResultSchema>) {
  const order = await LabOrderModel.findById(id);
  if (!order) throw new AppError(404, "Lab request not found");
  const given = new Set(results.map((r) => r.testId));
  if (given.size !== order.tests.length || !order.tests.every((t) => given.has(String(t.testId)))) throw new AppError(400, "Enter a result for every test");
  const updated = await LabOrderModel.findOneAndUpdate({ _id: id, status: "sample_collected" }, { results, remarks, status: "completed", completedBy: user.name, completedAt: new Date() }, { returnDocument: "after", runValidators: true });
  if (!updated) throw new AppError(409, "Results can only be entered once, after the sample is collected");
  return updated;
}

export async function cancelOrder(user: UserDoc, id: string) {
  if (await InvoiceModel.exists({ sourceKeys: `lab:${id}`, isActive: true })) throw new AppError(409, "This request is already on a bill. Void the bill first.");
  const order = await LabOrderModel.findOneAndUpdate({ _id: id, status: "requested", ...(user.role === "doctor" && { doctorId: user.doctorId }) }, { status: "cancelled" }, { returnDocument: "after" });
  if (!order) throw new AppError(409, "Only a new request can be cancelled");
  return order;
}
