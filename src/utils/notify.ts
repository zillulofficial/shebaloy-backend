import { createTransport, type Transporter } from "nodemailer";
import { env, isProd } from "../config/env.js";
import { AppError } from "./appError.js";

export const CHANNELS = ["sms", "email"] as const;
export type Channel = (typeof CHANNELS)[number];
type Message = { subject: string; text: string };

const configured: Record<Channel, boolean> = { sms: Boolean(env.SMS_API_KEY), email: Boolean(env.EMAIL_USER && env.EMAIL_APP_PASSWORD) };
/**
 * What people may choose. SMS is planned: it switches on by itself once SMS_API_KEY is in .env.
 * Without a Gmail key, an email is printed in the terminal, but never on a live site.
 */
export const channels: Record<Channel, boolean> = { sms: configured.sms, email: configured.email || !isProd };

let mailer: Transporter | undefined;
async function sendEmail(to: string, { subject, text }: Message) {
  mailer ??= createTransport({ service: "gmail", auth: { user: env.EMAIL_USER, pass: env.EMAIL_APP_PASSWORD }, connectionTimeout: 10_000, socketTimeout: 15_000 });
  await mailer.sendMail({ from: env.EMAIL_USER, to, subject, text });
}

async function sendSms(to: string, { text }: Message) {
  const res = await fetch("https://api.sms.net.bd/sendsms", { method: "POST", body: new URLSearchParams({ api_key: env.SMS_API_KEY!, to: `88${to}`, msg: text }), signal: AbortSignal.timeout(15_000) });
  // The gateway answers 200 for its own errors too
  const reply = (await res.json()) as { error: number; msg?: string };
  if (!res.ok || reply.error !== 0) throw new Error(`SMS gateway: ${reply.msg ?? res.status}`);
}

export async function notify(channel: Channel, to: string, message: Message) {
  if (!configured[channel]) {
    if (channel === "sms") throw new AppError(503, "SMS is not set up yet");
    if (isProd) throw new AppError(503, "Email is not set up yet");
    console.log(`\n[${channel} to ${to}] ${message.text}\n`);
    return;
  }
  try {
    await (channel === "sms" ? sendSms : sendEmail)(to, message);
  } catch (err) {
    console.error(`Could not send ${channel}:`, err instanceof Error ? err.message : err);
    throw new AppError(502, channel === "sms" ? "The SMS could not be sent. Try again in a moment, or choose email." : "The email could not be sent. Try again in a moment.");
  }
}
