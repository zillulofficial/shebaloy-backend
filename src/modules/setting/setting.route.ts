import express, { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { audit } from "../audit-log/auditLog.service.js";
import { removeLogo, setLogo, updateHospital } from "./setting.service.js";
import { hospitalSchema } from "./setting.validator.js";

// Reading is public: see /public/hospital
const router = Router();
router.use(authenticate, authorize("settings.manage"));

router.put("/", async (req, res) => {
  const hospital = await updateHospital(hospitalSchema.parse(req.body));
  await audit(req, "settings.update", "Changed the hospital settings", { type: "hospital", id: hospital.id });
  sendSuccess(res, hospital, "Settings saved");
});

router.put("/logo", express.raw({ type: "application/octet-stream", limit: "1mb" }), async (req, res) => {
  const hospital = await setLogo(req.body);
  await audit(req, "settings.logo", "Changed the hospital logo", { type: "hospital", id: hospital.id });
  sendSuccess(res, { logoVersion: hospital.logoVersion }, "Logo saved");
});

router.delete("/logo", async (req, res) => {
  const hospital = await removeLogo();
  await audit(req, "settings.logo", "Removed the hospital logo", { type: "hospital", id: hospital.id });
  sendSuccess(res, null, "Logo removed");
});

export default router;
