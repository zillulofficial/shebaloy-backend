import type { RequestHandler } from "express";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { DoctorModel } from "../doctor/doctor.model.js";
import { DepartmentModel } from "./department.model.js";
import { departmentSchema } from "./department.validator.js";

export const list: RequestHandler = async (_req, res) => {
  const [departments, counts] = await Promise.all([
    DepartmentModel.find().sort({ name: 1 }).lean(),
    DoctorModel.aggregate<{ _id: unknown; count: number }>([{ $match: { isActive: true } }, { $group: { _id: "$departmentId", count: { $sum: 1 } } }]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.count]));
  sendSuccess(res, departments.map((d) => ({ ...d, doctors: byId.get(String(d._id)) ?? 0 })));
};

export const create: RequestHandler = async (req, res) => {
  const department = await DepartmentModel.create(departmentSchema.parse(req.body));
  await audit(req, "department.create", `Created department ${department.name}`, { type: "department", id: department.id });
  sendSuccess(res, department, "Department created", 201);
};

export const update: RequestHandler = async (req, res) => {
  const id = idParam(req.params);
  const input = departmentSchema.parse(req.body);
  if (!input.isActive && (await DoctorModel.exists({ departmentId: id, isActive: true }))) throw new AppError(409, "Move this department's doctors first");
  const department = await DepartmentModel.findByIdAndUpdate(id, input, { returnDocument: "after" });
  if (!department) throw new AppError(404, "Department not found");
  await audit(req, "department.update", `Updated department ${department.name}`, { type: "department", id });
  sendSuccess(res, department, "Department updated");
};
