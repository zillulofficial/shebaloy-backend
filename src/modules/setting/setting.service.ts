import type { z } from "zod";
import { DEFAULT_HOSPITAL_ID } from "../../config/hospital.js";
import { AppError } from "../../utils/appError.js";
import { imageType } from "../../utils/fileType.js";
import { HospitalModel, type HospitalDoc } from "./hospital.model.js";
import type { hospitalSchema } from "./setting.validator.js";

/** The saved settings, or the defaults until someone saves them. */
export const getHospital = async (): Promise<HospitalDoc> => (await HospitalModel.findById(DEFAULT_HOSPITAL_ID)) ?? new HospitalModel({ _id: DEFAULT_HOSPITAL_ID });

export async function updateHospital(input: z.infer<typeof hospitalSchema>) {
  const hospital = await getHospital();
  return hospital.set(input).save();
}

export async function setLogo(data: unknown) {
  const logoType = imageType(data);
  if (!logoType) throw new AppError(400, "Upload a PNG or JPG picture");
  const hospital = await getHospital();
  return hospital.set({ logo: data, logoType, logoVersion: Date.now() }).save();
}

export async function removeLogo() {
  const hospital = await getHospital();
  return hospital.set({ logo: undefined, logoType: undefined, logoVersion: undefined }).save();
}

export async function getLogo() {
  const hospital = await HospitalModel.findById(DEFAULT_HOSPITAL_ID).select("+logo");
  return hospital?.logo && hospital.logoType ? { data: hospital.logo, type: hospital.logoType } : null;
}
