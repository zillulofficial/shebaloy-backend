import { z } from "zod";
import { ROLES } from "../../config/permissions.js";
import { listQuery } from "../../utils/query.js";

export const accountListQuery = listQuery.extend({ role: z.enum(ROLES).optional(), active: z.enum(["true", "false"]).optional() });
export const accountExportQuery = accountListQuery.omit({ page: true, limit: true });
