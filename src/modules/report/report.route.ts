import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { dateString } from "../../utils/query.js";
import { addDays } from "../../utils/time.js";
import { buildReport } from "./report.service.js";

const router = Router();
const range = z.object({ from: dateString, to: dateString }).refine((r) => r.from <= r.to && r.to <= addDays(r.from, 366), "Choose a range of up to one year");

router.get("/", authenticate, authorize("report.view"), async (req, res) => {
  const { from, to } = range.parse(req.query);
  sendSuccess(res, await buildReport(from, to));
});

export default router;
