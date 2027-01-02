import type { Types } from "mongoose";
import type { z } from "zod";
import { AppError } from "../../utils/appError.js";
import { nextNumber } from "../../utils/counter.js";
import { imageType } from "../../utils/fileType.js";
import { paginate, searchFilter } from "../../utils/query.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { DepartmentModel } from "../department/department.model.js";
import { createUser, resetPassword, updateUser, type LoginStart } from "../user/user.service.js";
import { DoctorModel } from "./doctor.model.js";
import type { doctorListQuery, doctorProfileSchema, doctorSchema } from "./doctor.validator.js";

type Id = Types.ObjectId | string;
const department = { path: "departmentId", select: "name icon" };

export async function getDoctor(id: Id) {
  const doctor = await DoctorModel.findById(id).populate(department);
  if (!doctor) throw new AppError(404, "Doctor not found");
  return doctor;
}

export function listDoctors({ departmentId, active, search, ...page }: z.infer<typeof doctorListQuery>, select?: string) {
  const filter = { ...(departmentId && { departmentId }), ...(active && { isActive: active === "true" }), ...searchFilter(search, ["name", "specialization", "doctorNo"]) };
  return paginate(DoctorModel, filter, { ...page, sort: { name: 1 }, populate: [department], select });
}

async function checkDepartment(id: string) {
  if (!(await DepartmentModel.exists({ _id: id, isActive: true }))) throw new AppError(400, "Choose an active department");
}

export async function createDoctor(input: z.infer<typeof doctorSchema>, start?: LoginStart) {
  await checkDepartment(input.departmentId);
  const doctor = await DoctorModel.create({ ...input, doctorNo: await nextNumber("D") });
  try {
    const { user, temporaryPassword } = await createUser({ ...start, name: input.name, phone: input.phone, email: input.email, role: "doctor", doctorId: doctor._id });
    doctor.userId = user._id;
    await doctor.save();
    return { doctor, temporaryPassword };
  } catch (err) {
    await DoctorModel.deleteOne({ _id: doctor._id });
    throw err;
  }
}

export async function updateDoctor(id: Id, input: z.infer<typeof doctorSchema> | z.infer<typeof doctorProfileSchema>) {
  const doctor = await getDoctor(id);
  if ("departmentId" in input) await checkDepartment(input.departmentId);
  if (doctor.userId) await updateUser(doctor.userId, { email: input.email ?? "", ...("name" in input && { name: input.name, phone: input.phone }) });
  doctor.set({ ...input, email: input.email });
  await doctor.save();
  return getDoctor(id);
}

/** A new temporary password. A doctor whose login was deleted gets a new login. */
export async function giveLogin(id: Id) {
  const doctor = await getDoctor(id);
  if (doctor.userId) return { doctor, temporaryPassword: await resetPassword(doctor.userId) };
  const { user, temporaryPassword } = await createUser({ name: doctor.name, phone: doctor.phone, email: doctor.email ?? undefined, role: "doctor", doctorId: doctor._id });
  await DoctorModel.updateOne({ _id: doctor._id }, { userId: user._id });
  return { doctor, temporaryPassword };
}

/** Without a picture, the photo is removed. */
export async function setPhoto(id: Id, photo?: unknown) {
  const photoType = photo === undefined ? null : imageType(photo);
  if (photo !== undefined && !photoType) throw new AppError(400, "Upload a PNG or JPG picture");
  const change = photoType ? { $set: { photo, photoType, photoVersion: Date.now() } } : { $unset: { photo: 1, photoType: 1, photoVersion: 1 } };
  await DoctorModel.updateOne({ _id: id }, change);
  return getDoctor(id);
}

/** For anyone, so only while the doctor works here. */
export async function getPhoto(id: Id) {
  const doctor = await DoctorModel.findOne({ _id: id, isActive: true }).select("photo photoType");
  return doctor?.photo && doctor.photoType ? { data: doctor.photo, type: doctor.photoType } : null;
}

/** Past prescriptions still need the doctor, so removing one closes the account and hides the profile. */
export async function setActive(id: Id, isActive: boolean) {
  const doctor = await getDoctor(id);
  if (!isActive && (await AppointmentModel.exists({ doctorId: id, holdsSlot: true }))) throw new AppError(409, "This doctor still has open appointments. Cancel or finish them first.");
  doctor.isActive = isActive;
  await doctor.save();
  if (doctor.userId) await updateUser(doctor.userId, { isActive });
  return doctor;
}
