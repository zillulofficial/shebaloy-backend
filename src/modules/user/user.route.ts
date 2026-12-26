import { Router } from "express";
import { authenticate, authorize, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import * as service from "./user.service.js";
import { accountExportQuery, accountListQuery } from "./user.validator.js";

/** Every login of the hospital. A password can be replaced here, but never read. */
const router = Router();
router.use(authenticate, authorize("account.manage"));

router.get("/", async (req, res) => {
  sendSuccess(res, await service.listAccounts(accountListQuery.parse(req.query)));
});

/** The whole list in one go, for printing and the PDF. */
router.get("/export", async (req, res) => {
  const accounts = await service.exportAccounts(accountExportQuery.parse(req.query));
  await audit(req, "account.export", `Exported the account list (${accounts.length} accounts)`);
  sendSuccess(res, accounts);
});

router.post("/:id/password", async (req, res) => {
  const { user, temporaryPassword } = await service.giveNewPassword(idParam(req.params), currentUser(req), req.permissions ?? []);
  await audit(req, "account.password", `Gave ${user.name} a temporary password`, { type: "user", id: user.id });
  sendSuccess(res, { name: user.name, username: user.username, phone: user.phone, temporaryPassword }, "Temporary password ready");
});

export default router;
