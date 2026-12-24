import type { RequestHandler } from "express";
import { AppError } from "../utils/appError.js";

export const CLIENT_HEADER = "x-shebaloy-client";
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** Blocks cross-site form posts: another site cannot add this header without passing CORS. */
export const requireClientHeader: RequestHandler = (req, _res, next) => {
  if (SAFE.has(req.method) || req.get(CLIENT_HEADER) === "web") return next();
  throw new AppError(403, "Request blocked");
};
