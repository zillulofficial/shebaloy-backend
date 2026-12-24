import mongoose from "mongoose";
import { env, isProd } from "./env.js";

let connecting: Promise<typeof mongoose> | null = null;

/** Safe to call on every request: connects once and reuses it (needed on serverless hosts). */
export async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  connecting ??= mongoose.connect(env.MONGODB_URI, { autoIndex: !isProd, serverSelectionTimeoutMS: 8000, maxPoolSize: 10 });
  try {
    await connecting;
  } finally {
    connecting = null;
  }
}

export const disconnectDB = () => mongoose.disconnect();
