import type { Types } from "mongoose";
import type { z } from "zod";
import type { Permission, Role } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { hashPassword, temporaryPassword } from "../../utils/crypto.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { SessionModel } from "../auth/session.model.js";
import { assertCanAssign } from "../role/role.service.js";
import { UserModel, type UserDoc } from "./user.model.js";
import type { accountExportQuery, accountListQuery } from "./user.validator.js";

type Id = Types.ObjectId | string;
/** How a new login starts: with a password (temporary or not), or with a code that is emailed to the person. */
export type LoginStart = { password?: string; mustChangePassword?: boolean; isInvited?: boolean };
type NewUser = LoginStart & { name: string; phone: string; email?: string; username?: string; role: Role; patientId?: Id; doctorId?: Id; staffId?: Id };

export async function assertUsernameFree(username: string) {
  if (await UserModel.exists({ username })) throw new AppError(409, "This username is taken. Try another one.", { username: ["This username is taken"] });
}

/** Without a password it makes a temporary one, returned once, that must be changed at first sign-in. */
export async function createUser({ password, mustChangePassword = !password, ...data }: NewUser) {
  if (await UserModel.exists({ phone: data.phone })) throw new AppError(409, "This mobile number already has an account");
  if (data.email && (await UserModel.exists({ email: data.email }))) throw new AppError(409, "This email already has an account");
  if (data.username) await assertUsernameFree(data.username);
  const secret = password ?? temporaryPassword();
  const user = await UserModel.create({ ...data, passwordHash: await hashPassword(secret), mustChangePassword });
  return { user, temporaryPassword: password ? undefined : secret };
}

export async function updateUser(id: Id, changes: { name?: string; phone?: string; email?: string; role?: Role; isActive?: boolean }) {
  const { email, ...rest } = changes;
  const user = await UserModel.findByIdAndUpdate(id, { $set: { ...rest, ...(email && { email }) }, ...(email === "" && { $unset: { email: 1 } }) }, { returnDocument: "after", runValidators: true });
  if (!user) throw new AppError(404, "Account not found");
  // Closing an account or changing its role signs it out everywhere
  if (changes.isActive === false || changes.role) await SessionModel.deleteMany({ userId: user._id });
  return user;
}

export async function resetPassword(id: Id) {
  const secret = temporaryPassword();
  const user = await UserModel.findByIdAndUpdate(id, { $set: { passwordHash: await hashPassword(secret), mustChangePassword: true, isInvited: false, failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  if (!user) throw new AppError(404, "Account not found");
  await SessionModel.deleteMany({ userId: user._id });
  return secret;
}

const ACCOUNT_FIELDS = "name username phone email role isActive mustChangePassword isInvited lastLoginAt createdAt";
/** More than any one hospital needs, and still a file a browser can make. */
const EXPORT_LIMIT = 5000;
const accountFilter = ({ role, active, search }: z.infer<typeof accountExportQuery>) => ({ ...(role && { role }), ...(active && { isActive: active === "true" }), ...searchFilter(search, ["name", "username", "phone", "email"]) });

export function listAccounts({ page, limit, ...filters }: z.infer<typeof accountListQuery>) {
  return paginate(UserModel, accountFilter(filters), { page, limit, sort: { name: 1, _id: 1 }, select: ACCOUNT_FIELDS });
}

export function exportAccounts(filters: z.infer<typeof accountExportQuery>) {
  return UserModel.find(accountFilter(filters)).select(ACCOUNT_FIELDS).sort({ role: 1, name: 1 }).limit(EXPORT_LIMIT).lean();
}

/** An open account this person may manage. Administrators are left to the super admin. */
export async function getManageable(id: Id, actor: UserDoc, permissions: readonly Permission[]) {
  const user = await UserModel.findById(id);
  if (!user) throw new AppError(404, "Account not found");
  if (user.id === actor.id) throw new AppError(400, "Change your own password on your profile page");
  if (!user.isActive) throw new AppError(409, "This account is closed. Restore the person first.");
  if ((user.role === "admin" || user.role === "super_admin") && actor.role !== "super_admin") throw new AppError(403, "Only a super admin can do this for an administrator");
  await assertCanAssign(permissions, user.role);
  return user;
}

/** For someone who can't get in any more. */
export async function giveNewPassword(id: Id, actor: UserDoc, permissions: readonly Permission[]) {
  const user = await getManageable(id, actor, permissions);
  return { user, temporaryPassword: await resetPassword(user._id) };
}
