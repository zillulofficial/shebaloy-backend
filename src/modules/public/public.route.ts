import { Router } from "express";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { getHospital, getLogo } from "../setting/setting.service.js";
import { DepartmentModel } from "../department/department.model.js";
import { DoctorModel, PUBLIC_DOCTOR_FIELDS } from "../doctor/doctor.model.js";

const router = Router();

/** What a visitor may see without signing in: departments, and doctors without contact details. */
router.get("/directory", async (_req, res) => {
  const [departments, doctors] = await Promise.all([
    DepartmentModel.find({ isActive: true }).select("name description icon").sort({ name: 1 }).lean(),
    DoctorModel.find({ isActive: true }).select(PUBLIC_DOCTOR_FIELDS).sort({ name: 1 }).lean(),
  ]);
  sendSuccess(res, { departments, doctors });
});

/** The hospital's own name, contact details and print settings. */
router.get("/hospital", async (_req, res) => {
  sendSuccess(res, await getHospital());
});

router.get("/hospital/logo", async (_req, res) => {
  const logo = await getLogo();
  if (!logo) throw new AppError(404, "No logo");
  // The address carries the logo version, so it can be kept for long
  res.set({ "Content-Type": logo.type, "Cache-Control": "public, max-age=31536000, immutable" }).send(logo.data);
});

export default router;
