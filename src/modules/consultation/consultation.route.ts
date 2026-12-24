import { Router } from "express";
import { authenticate, authorize, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { getConsultation, saveConsultation } from "./consultation.service.js";
import { consultationSchema } from "./consultation.validator.js";

const router = Router();
router.use(authenticate);

// :id is the appointment, because each visit has one consultation
router.get("/:id", authorize("record.view"), async (req, res) => {
  sendSuccess(res, await getConsultation(currentUser(req), idParam(req.params)));
});

router.put("/:id", authorize("consultation.write"), async (req, res) => {
  const input = consultationSchema.parse(req.body);
  const result = await saveConsultation(currentUser(req), idParam(req.params), input);
  await audit(req, input.complete ? "consultation.complete" : "consultation.save", `${input.complete ? "Finished" : "Saved"} the visit ${result.appointment.appointmentNo}`, { type: "appointment", id: result.appointment.id });
  sendSuccess(res, result, input.complete ? "Visit finished" : "Saved");
});

export default router;
