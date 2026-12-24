import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { z, ZodError } from "zod";
import { sendError } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

export const notFound: RequestHandler = (_req, res) => {
  sendError(res, 404, "Route not found");
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof AppError) return void sendError(res, err.statusCode, err.message, err.details);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return void sendError(res, 400, first?.message ?? "Invalid data", z.flattenError(err).fieldErrors);
  }
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) return void sendError(res, 400, "Invalid data");
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {})[0] ?? "value";
    return void sendError(res, 409, `This ${field} is already in use`);
  }
  // Errors from the body parsers: malformed or oversized body
  if (err?.expose === true && err.status >= 400 && err.status < 500) {
    return void sendError(res, err.status, err.status === 413 ? "The file is too large" : "Invalid request");
  }
  console.error(err);
  sendError(res, 500, "Something went wrong");
};
