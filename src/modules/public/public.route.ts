import { Router, type Response } from "express";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { getHospital, getLogo } from "../setting/setting.service.js";
import { DepartmentModel } from "../department/department.model.js";
import { DoctorModel, PUBLIC_DOCTOR_FIELDS } from "../doctor/doctor.model.js";
import { getPhoto } from "../doctor/doctor.service.js";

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

/** The address carries the version of the picture, so browsers can keep it for long. */
function sendPicture(res: Response, picture: { data: Buffer; type: string } | null) {
  if (!picture) throw new AppError(404, "No picture");
  res.set({ "Content-Type": picture.type, "Cache-Control": "public, max-age=31536000, immutable" }).send(picture.data);
}
router.get("/hospital/logo", async (_req, res) => sendPicture(res, await getLogo()));
router.get("/doctors/:id/photo", async (req, res) => sendPicture(res, await getPhoto(idParam(req.params))));

export default router;
