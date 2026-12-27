import { Router } from "express";
import { authenticate, authorize, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import * as service from "./accountRequest.service.js";
import { accountRequestListQuery, rejectSchema } from "./accountRequest.validator.js";

// People send theirs to /auth/register
const router = Router();
router.use(authenticate, authorize("account.approve"));

router.get("/", async (req, res) => {
  sendSuccess(res, await service.listRequests(accountRequestListQuery.parse(req.query)));
});

router.post("/:id/approve", async (req, res) => {
  const { request, problem } = await service.approveRequest(idParam(req.params), currentUser(req).name);
  await audit(req, "account.approve", `Approved the account request of ${request.name}`, { type: "account_request", id: request.id });
  sendSuccess(res, { request, codeSent: !problem }, problem ? `Approved, but the code was not sent. ${problem}` : `Approved. The code is on its way to ${request.name}.`);
});

router.post("/:id/reject", async (req, res) => {
  const request = await service.rejectRequest(idParam(req.params), currentUser(req).name, rejectSchema.parse(req.body).reason);
  await audit(req, "account.reject", `Rejected the account request of ${request.name}`, { type: "account_request", id: request.id });
  sendSuccess(res, request, "Request rejected");
});

router.post("/:id/code", async (req, res) => {
  const request = await service.resendCode(idParam(req.params));
  await audit(req, "account.code", `Sent a new code to ${request.name}`, { type: "account_request", id: request.id });
  sendSuccess(res, null, "A new code is on its way");
});

export default router;
