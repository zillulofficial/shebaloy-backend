import { DEFAULT_PERMISSIONS, grantable, isLocked, PERMISSIONS, PRIVILEGED, ROLES, type Permission, type Role } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { UserModel } from "../user/user.model.js";
import { RoleModel } from "./role.model.js";

const resolve = (role: Role, saved?: readonly string[] | null): readonly Permission[] =>
  isLocked(role) || !saved ? DEFAULT_PERMISSIONS[role] : grantable(role).filter((p) => saved.includes(p));

export async function permissionsOf(role: Role) {
  if (isLocked(role)) return DEFAULT_PERMISSIONS[role];
  const saved = await RoleModel.findOne({ key: role }).select("permissions").lean();
  return resolve(role, saved?.permissions);
}

export async function listRoles() {
  const [saved, people] = await Promise.all([RoleModel.find().lean(), UserModel.aggregate<{ _id: Role; count: number }>([{ $match: { isActive: true } }, { $group: { _id: "$role", count: { $sum: 1 } } }])]);
  return ROLES.filter((role) => role !== "patient").map((key) => ({
    key,
    locked: isLocked(key),
    people: people.find((p) => p._id === key)?.count ?? 0,
    permissions: resolve(key, saved.find((r) => r.key === key)?.permissions),
    defaults: DEFAULT_PERMISSIONS[key],
    grantable: grantable(key),
  }));
}

export async function updateRole(key: Role, wanted: readonly Permission[]) {
  if (isLocked(key)) throw new AppError(400, "The access of this role can't be changed");
  if (wanted.some((p) => !grantable(key).includes(p))) throw new AppError(400, "This role can't have one of these permissions");
  // Doing something with bills, for example, is useless without seeing them
  const views = wanted.map((p) => `${p.split(".")[0]}.view`);
  const permissions = PERMISSIONS.filter((p) => wanted.includes(p) || views.includes(p));
  const before = await permissionsOf(key);
  await RoleModel.findOneAndUpdate({ key }, { $set: { permissions } }, { upsert: true, runValidators: true });
  return { added: permissions.filter((p) => !before.includes(p)), removed: before.filter((p) => !permissions.includes(p)) };
}

/** Stops people from handing out, or taking over, an account with more power than their own. */
export async function assertCanAssign(actor: readonly Permission[], ...roles: (Role | null | undefined)[]) {
  for (const role of roles) {
    if (!role) continue;
    const powers = await permissionsOf(role);
    if (PRIVILEGED.some((p) => powers.includes(p) && !actor.includes(p))) throw new AppError(403, "Only a super admin can manage people with this access");
  }
}
