import { Router } from "express";
import { authenticate, authorize, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { createAccount, deleteAccount, sendInvitation } from "./account.service.js";
import * as service from "./user.service.js";
import { accountExportQuery, accountListQuery, newAccountSchema } from "./user.validator.js";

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

/** The account stands even when the email fails: the answer says so, and the administrator hands over the details. */
router.post("/", async (req, res) => {
  const { user, problem } = await createAccount(newAccountSchema.parse(req.body), currentUser(req), req.permissions ?? []);
  await audit(req, "account.create", `Created an account for ${user.name} (${user.role})${user.isInvited ? ", to be verified by email" : ""}`, { type: "user", id: user.id });
  sendSuccess(res, { name: user.name, phone: user.phone, email: user.email, isInvited: user.isInvited, problem }, "Account created", 201);
});

router.delete("/:id", async (req, res) => {
  const { user, profileKept, openAppointments } = await deleteAccount(idParam(req.params), currentUser(req));
  await audit(req, "account.delete", `Deleted the account of ${user.name} (${user.role})${profileKept ? ", and kept the records" : ""}`, { type: "user", id: user.id });
  const waiting = openAppointments ? ` Open appointments to move to another doctor: ${openAppointments}.` : "";
  sendSuccess(res, { profileKept, openAppointments }, `Account deleted.${profileKept ? " The records stay." : ""}${waiting}`);
});

router.post("/:id/invitation", async (req, res) => {
  const user = await service.getManageable(idParam(req.params), currentUser(req), req.permissions ?? []);
  await sendInvitation(user);
  await audit(req, "account.invite", `Sent ${user.name} a new setup code`, { type: "user", id: user.id });
  sendSuccess(res, null, "Code sent");
});

router.post("/:id/password", async (req, res) => {
  const { user, temporaryPassword } = await service.giveNewPassword(idParam(req.params), currentUser(req), req.permissions ?? []);
  await audit(req, "account.password", `Gave ${user.name} a temporary password`, { type: "user", id: user.id });
  sendSuccess(res, { name: user.name, username: user.username, phone: user.phone, temporaryPassword }, "Temporary password ready");
});

export default router;
