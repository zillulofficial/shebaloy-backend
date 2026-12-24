import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { dateString, idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { getSlots, scheduleSchema, updateSchedule } from "./schedule.service.js";

const router = Router();

// Open to visitors, so the public site can show free times. It never says who booked.
router.get("/:id/slots", async (req, res) => {
  const { date } = z.object({ date: dateString }).parse(req.query);
  sendSuccess(res, await getSlots(idParam(req.params), date));
});

router.put("/:id", authenticate, authorize("schedule.manage"), async (req, res) => {
  const { doctor, affected } = await updateSchedule(idParam(req.params), scheduleSchema.parse(req.body));
  await audit(req, "schedule.update", `Updated the schedule of ${doctor.name}`, { type: "doctor", id: doctor.id });
  sendSuccess(res, { doctor, affected }, affected ? `Saved. ${affected} booked appointment(s) fall on a leave day.` : "Schedule saved");
});

export default router;
