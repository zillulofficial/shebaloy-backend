import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { createUser, updateUser } from "../user/user.service.js";
import { StaffModel } from "./staff.model.js";
import type { staffListQuery, staffSchema } from "./staff.validator.js";

type Input = z.infer<typeof staffSchema>;

export function listStaff({ active, search, ...page }: z.infer<typeof staffListQuery>) {
  return paginate(StaffModel, { ...(active && { isActive: active === "true" }), ...searchFilter(search, ["name", "phone", "designation", "staffNo"]) }, { ...page, sort: { name: 1 }, populate: [{ path: "departmentId", select: "name" }] });
}

export async function getStaff(id: string) {
  const staff = await StaffModel.findById(id);
  if (!staff) throw new AppError(404, "Staff member not found");
  return staff;
}

export async function createStaff(input: Input) {
  const staff = await StaffModel.create({ ...input, staffNo: await nextNumber("S") });
  if (!input.loginRole) return { staff };
  try {
    const { user, temporaryPassword } = await createUser({ name: input.name, phone: input.phone, email: input.email, role: input.loginRole, staffId: staff._id });
    staff.userId = user._id;
    await staff.save();
    return { staff, phone: staff.phone, temporaryPassword };
  } catch (err) {
    await StaffModel.deleteOne({ _id: staff._id });
    throw err;
  }
}

export async function updateStaff(id: string, input: Input, actorId: string) {
  const staff = await getStaff(id);
  let access: { phone: string; temporaryPassword?: string } | undefined;
  if (staff.userId) {
    const isSelf = String(staff.userId) === actorId;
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

export async function setActive(id: string, isActive: boolean, actorId: string) {
  const staff = await getStaff(id);
  if (String(staff.userId) === actorId) throw new AppError(400, "You cannot remove yourself");
  staff.isActive = isActive;
  await staff.save();
  if (staff.userId) await updateUser(staff.userId, { isActive: isActive && Boolean(staff.loginRole) });
  return staff;
}
