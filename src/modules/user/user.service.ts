import type { Types } from "mongoose";
import type { Role } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { hashPassword, temporaryPassword } from "../../utils/crypto.js";
import { SessionModel } from "../auth/session.model.js";
import { UserModel } from "./user.model.js";

type Id = Types.ObjectId | string;
type NewUser = { name: string; phone: string; email?: string; username?: string; role: Role; password?: string; patientId?: Id; doctorId?: Id; staffId?: Id };

export async function assertUsernameFree(username: string) {
  if (await UserModel.exists({ username })) throw new AppError(409, "This username is taken. Try another one.", { username: ["This username is taken"] });
}

/** Without a password it makes a temporary one, returned once, that must be changed at first sign-in. */
export async function createUser({ password, ...data }: NewUser) {
  if (await UserModel.exists({ phone: data.phone })) throw new AppError(409, "This mobile number already has an account");
  if (data.email && (await UserModel.exists({ email: data.email }))) throw new AppError(409, "This email already has an account");
  if (data.username) await assertUsernameFree(data.username);
  const secret = password ?? temporaryPassword();
  const user = await UserModel.create({ ...data, passwordHash: await hashPassword(secret), mustChangePassword: !password });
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
  const user = await UserModel.findByIdAndUpdate(id, { $set: { passwordHash: await hashPassword(secret), mustChangePassword: true, failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  if (!user) throw new AppError(404, "Account not found");
  await SessionModel.deleteMany({ userId: user._id });
  return secret;
}
