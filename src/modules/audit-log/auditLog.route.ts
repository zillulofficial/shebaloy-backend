import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { listQuery, paginate, searchFilter } from "../../utils/query.js";
import { AuditLogModel } from "./auditLog.model.js";

const router = Router();
const query = listQuery.extend({ module: z.string().regex(/^[a-z]+$/).optional() });

router.get("/", authenticate, authorize("audit.view"), async (req, res) => {
  const { module, search, ...page } = query.parse(req.query);
  const filter = { ...searchFilter(search, ["actorName", "description"]), ...(module && { action: new RegExp(`^${module}\\.`) }) };
  sendSuccess(res, await paginate(AuditLogModel, filter, page));
});

export default router;
