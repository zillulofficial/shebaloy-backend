import { env } from "../../config/env.js";
import type { Outcome, StartInput } from "./payment.service.js";

type Session = { id: string; url: string | null; status: "open" | "complete" | "expired"; payment_status: "paid" | "unpaid" | "no_payment_required"; amount_total: number | null; currency: string | null; client_reference_id: string | null; payment_intent: string | null };

async function call(path: string, init: { method?: string; body?: URLSearchParams; headers?: Record<string, string> } = {}) {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Basic ${Buffer.from(`${env.STRIPE_SECRET_KEY}:`).toString("base64")}`, "Stripe-Version": "2026-12-16.endive" },
    signal: AbortSignal.timeout(20_000),
  });
  const reply = (await res.json()) as Session & { error?: { code?: string; message?: string } };
  if (!res.ok) throw new Error(reply.error?.message ?? `status ${res.status}`);
  return reply;
}

export async function start({ tranId, amount, invoiceNo, billUrl }: StartInput) {
  const session = await call("", {
    method: "POST",
    headers: { "Idempotency-Key": tranId },
    body: new URLSearchParams({
      mode: "payment",
      client_reference_id: tranId,
      success_url: billUrl,
      cancel_url: billUrl,
      // An hour. Stripe allows 30 minutes to 24 hours.
      expires_at: String(Math.floor(Date.now() / 1000) + 3600),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "bdt",
      "line_items[0][price_data][unit_amount]": String(amount),
      // Stripe learns nothing about the treatment
      "line_items[0][price_data][product_data][name]": `Bill ${invoiceNo}`,
    }),
  });
  if (!session.url) throw new Error("no payment page");
  return { url: session.url, sessionId: session.id };
}

export async function check({ tranId, sessionId }: { tranId: string; sessionId?: string | null }): Promise<Outcome> {
  if (!sessionId) return { status: "failed" };
  const s = await call(`/${encodeURIComponent(sessionId)}`);
  if (s.payment_status === "paid" && s.client_reference_id === tranId) return { status: "paid", amount: s.amount_total ?? 0, currency: (s.currency ?? "").toUpperCase(), reference: s.payment_intent ?? s.id };
  return { status: s.status === "expired" ? "failed" : "pending" };
}
