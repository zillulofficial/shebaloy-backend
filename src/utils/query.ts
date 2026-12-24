import type { Model, PopulateOptions, QueryFilter, SortOrder } from "mongoose";
import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const dateString = z.iso.date("Use a valid date");
export const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");
/** Money is stored in paisa (integers), never in decimals. */
export const paisa = z.number().int().min(0).max(1_000_000_000);
/** Accepts 01XXXXXXXXX, 8801... and +8801..., stores 01XXXXXXXXX. */
export const phone = z.string().transform((v) => v.replace(/[\s-]/g, "").replace(/^\+?88(?=01)/, "")).pipe(z.string().regex(/^01[3-9]\d{8}$/, "Use a valid mobile number, like 01712345678"));
export const email = z.string().trim().toLowerCase().pipe(z.email("Use a valid email"));
export const text = (max: number) => z.string().trim().max(max);
export const required = (max: number) => z.string().trim().min(1, "This is required").max(max);

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
});

export const idParam = (params: unknown) => z.object({ id: objectId }).parse(params).id;

/** Case-insensitive "contains", with the user's text escaped. */
export const searchPattern = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
/** Matches the text in any of these fields. */
export function searchFilter(search: string | undefined, fields: string[]) {
  if (!search) return {};
  const pattern = searchPattern(search);
  return { $or: fields.map((field) => ({ [field]: pattern })) };
}

// Mongoose types each model differently, and this only passes documents through
/* eslint-disable @typescript-eslint/no-explicit-any */
export async function paginate(model: Model<any>, filter: QueryFilter<any>, options: { page: number; limit: number; sort?: Record<string, SortOrder>; populate?: PopulateOptions[]; select?: string }) {
  const { page, limit, sort = { createdAt: -1 }, populate = [], select } = options;
  const query = model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate(populate);
  if (select) query.select(select);
  const [items, total] = await Promise.all([query.lean(), model.countDocuments(filter)]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}
