import { z } from "zod";
import { LOGIN_ROLES } from "../../config/permissions.js";
import { dateString, email, listQuery, objectId, phone, required } from "../../utils/query.js";

const blank = z.literal("").transform(() => undefined);

export const staffSchema = z.object({
  name: required(80),
  phone,
  email: z.union([blank, email]).optional(),
  designation: required(60),
  departmentId: z.union([blank, objectId]).optional(),
  shift: z.enum(["morning", "evening", "night"]).default("morning"),
  joinedOn: z.union([blank, dateString]).optional(),
  loginRole: z.union([blank, z.enum(LOGIN_ROLES)]).optional(),
});
export const staffListQuery = listQuery.extend({ active: z.enum(["true", "false"]).optional() });
