import { Router, type Response } from "express";
import { z } from "zod";
import { contactRateLimiter } from "../../middlewares/rateLimit.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam, phone, required } from "../../utils/query.js";
import { getHospital, getLogo } from "../setting/setting.service.js";
import { DepartmentModel } from "../department/department.model.js";
import { DoctorModel, PUBLIC_DOCTOR_FIELDS } from "../doctor/doctor.model.js";
import { getPhoto } from "../doctor/doctor.service.js";
import { LabTestModel } from "../lab/lab.model.js";
import { MessageModel } from "../message/message.model.js";

const router = Router();

/** What a visitor may see without signing in: departments, and doctors without contact details. */
router.get("/directory", async (_req, res) => {
  const [departments, doctors] = await Promise.all([
    DepartmentModel.find({ isActive: true }).select("name code description icon services commonTests").sort({ name: 1 }).lean(),
    DoctorModel.find({ isActive: true }).select(PUBLIC_DOCTOR_FIELDS).sort({ name: 1 }).lean(),
  ]);
  sendSuccess(res, { departments, doctors });
});

router.get("/lab-tests", async (_req, res) => {
  sendSuccess(res, await LabTestModel.find({ isActive: true }).select("code name category price").sort({ category: 1, name: 1 }).lean());
});

/** The contact form. Staff read it under Website messages. */
const messageSchema = z.object({ name: required(80), phone, message: required(1000) });
router.post("/messages", contactRateLimiter, async (req, res) => {
  await MessageModel.create(messageSchema.parse(req.body));
  sendSuccess(res, null, "Message sent. The hospital will call you back.", 201);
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
