import { Router } from "express";
import { can } from "../../config/permissions.js";
import { authenticate, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam } from "../../utils/query.js";
import { assertPatientAccess } from "../patient/patient.service.js";
import { PrescriptionModel } from "./prescription.model.js";

const router = Router();

/** One prescription, ready to print. Written through the consultation. */
router.get("/:id", authenticate, async (req, res) => {
  const user = currentUser(req);
  const prescription = await PrescriptionModel.findById(idParam(req.params));
  if (!prescription) throw new AppError(404, "Prescription not found");
  if (user.role === "patient") {
    if (String(prescription.patientId) !== String(user.patientId)) throw new AppError(404, "Prescription not found");
  } else {
    if (!can(user.role, "record.view")) throw new AppError(403, "You don't have access to this");
    await assertPatientAccess(user, prescription.patientId);
  }
  await prescription.populate([{ path: "patientId", select: "name patientNo gender dateOfBirth phone" }, { path: "doctorId", select: "name specialization qualifications bmdcNo chamber" }]);
  sendSuccess(res, prescription);
});

export default router;
