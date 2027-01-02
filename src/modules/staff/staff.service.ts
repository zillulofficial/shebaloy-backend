import type { z } from "zod";
import type { Permission, Role } from "../../config/permissions.js";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { assertCanAssign } from "../role/role.service.js";
import { createUser, resetPassword, updateUser, type LoginStart } from "../user/user.service.js";
import { StaffModel } from "./staff.model.js";
import type { staffListQuery, staffSchema } from "./staff.validator.js";

type Actor = { id: string; role: Role; permissions: readonly Permission[] };
type Input = z.infer<typeof staffSchema>;

/** Administrators are left to the super admin: they can't add, change, remove or reset each other. */
async function assertMayManage(actor: Actor, ...roles: (Role | null | undefined)[]) {
  if (actor.role !== "super_admin" && roles.some((role) => role === "admin" || role === "super_admin")) throw new AppError(403, "Only a super admin can do this for an administrator");
  await assertCanAssign(actor.permissions, ...roles);
}

export function listStaff({ active, search, ...page }: z.infer<typeof staffListQuery>) {
  return paginate(StaffModel, { ...(active && { isActive: active === "true" }), ...searchFilter(search, ["name", "phone", "designation", "staffNo"]) }, { ...page, sort: { name: 1 }, populate: [{ path: "departmentId", select: "name" }] });
}

export async function getStaff(id: string) {
  const staff = await StaffModel.findById(id);
  if (!staff) throw new AppError(404, "Staff member not found");
  return staff;
}

/** No actor means the command line, which sets up the first super admin. */
export async function createStaff(input: Input, actor?: Actor, start?: LoginStart) {
  if (actor) await assertMayManage(actor, input.loginRole);
  const staff = await StaffModel.create({ ...input, staffNo: await nextNumber("S") });
  if (!input.loginRole) return { staff };
  try {
    const { user, temporaryPassword } = await createUser({ ...start, name: input.name, phone: input.phone, email: input.email, role: input.loginRole, staffId: staff._id });
    staff.userId = user._id;
    await staff.save();
    return { staff, phone: staff.phone, temporaryPassword };
  } catch (err) {
    await StaffModel.deleteOne({ _id: staff._id });
    throw err;
  }
}

export async function updateStaff(id: string, input: Input, actor: Actor) {
  const staff = await getStaff(id);
  await assertMayManage(actor, staff.loginRole, input.loginRole);
  let access: { phone: string; temporaryPassword?: string } | undefined;
  if (staff.userId) {
    const isSelf = String(staff.userId) === actor.id;
    if (isSelf && input.loginRole !== staff.loginRole) throw new AppError(400, "You cannot change your own access");
    const roleChanged = input.loginRole && input.loginRole !== staff.loginRole;
    await updateUser(staff.userId, { name: input.name, phone: input.phone, email: input.email ?? "", ...(roleChanged && { role: input.loginRole }), ...(!isSelf && { isActive: staff.isActive && Boolean(input.loginRole) }) });
  } else if (input.loginRole) {
    const { user, temporaryPassword } = await createUser({ name: input.name, phone: input.phone, email: input.email, role: input.loginRole, staffId: staff._id });
    staff.userId = user._id;
    access = { phone: user.phone, temporaryPassword };
  }
  staff.set({ ...input, email: input.email, departmentId: input.departmentId, joinedOn: input.joinedOn, loginRole: input.loginRole });
  await staff.save();
  return { staff, ...access };
}

/** A new temporary password. */
export async function giveLogin(id: string, actor: Actor) {
  const staff = await getStaff(id);
  if (!staff.userId || !staff.loginRole) throw new AppError(400, "Give this person a login role first");
  await assertMayManage(actor, staff.loginRole);
  return { staff, temporaryPassword: await resetPassword(staff.userId) };
}

export async function setActive(id: string, isActive: boolean, actor: Actor) {
  const staff = await getStaff(id);
  await assertMayManage(actor, staff.loginRole);
  if (String(staff.userId) === actor.id) throw new AppError(400, "You cannot remove yourself");
  staff.isActive = isActive;
  await staff.save();
  if (staff.userId) await updateUser(staff.userId, { isActive: isActive && Boolean(staff.loginRole) });
  return staff;
}
