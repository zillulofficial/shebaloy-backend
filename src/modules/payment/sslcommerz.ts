import { env } from "../../config/env.js";
import type { Outcome, StartInput } from "./payment.service.js";

// The test environment. Going live needs a live store and https://securepay.sslcommerz.com
const HOST = "https://sandbox.sslcommerz.com";
const store = () => ({ store_id: env.SSLCOMMERZ_STORE_ID!, store_passwd: env.SSLCOMMERZ_STORE_PASSWORD! });

export async function start({ tranId, amount, invoiceNo, payer, apiUrl }: StartInput) {
  const res = await fetch(`${HOST}/gwprocess/v4/api.php`, {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({
      ...store(),
      tran_id: tranId,
      total_amount: (amount / 100).toFixed(2),
      currency: "BDT",
      success_url: `${apiUrl}/sslcommerz/return`,
      fail_url: `${apiUrl}/sslcommerz/return`,
      cancel_url: `${apiUrl}/sslcommerz/return`,
      ipn_url: `${apiUrl}/sslcommerz/ipn`,
      cus_name: payer.name.slice(0, 50),
      cus_email: payer.email.slice(0, 50),
      cus_phone: payer.phone,
      cus_add1: payer.address.slice(0, 50),
      cus_city: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      shipping_method: "NO",
      num_of_item: "1",
      // The gateway learns nothing about the treatment
      product_name: `Bill ${invoiceNo}`,
      product_category: "Service",
      product_profile: "general",
    }),
  });
  const reply = (await res.json()) as { status?: string; failedreason?: string; GatewayPageURL?: string };
  if (reply.status !== "SUCCESS" || !reply.GatewayPageURL) throw new Error(reply.failedreason || `status ${reply.status ?? res.status}`);
  return { url: reply.GatewayPageURL };
}

type Transaction = { status?: string; tran_id?: string; amount?: string; currency_type?: string; bank_tran_id?: string };

async function ask<T>(path: string, params: Record<string, string>) {
  const res = await fetch(`${HOST}/validator/api/${path}?${new URLSearchParams({ ...params, ...store(), v: "1", format: "json" })}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return (await res.json()) as T;
}

/** With SSLCommerz's own number for the payment when it sent one, else with ours. */
export async function check({ tranId }: { tranId: string }, valId?: string): Promise<Outcome> {
  const found = valId ? [await ask<Transaction>("validationserverAPI.php", { val_id: valId })] : ((await ask<{ element?: Transaction[] }>("merchantTransIDvalidationAPI.php", { tran_id: tranId })).element ?? []);
  const mine = found.filter((t) => t.tran_id === tranId);
  const paid = mine.find((t) => t.status === "VALID" || t.status === "VALIDATED");
  if (paid) return { status: "paid", amount: Math.round(Number(paid.amount) * 100), currency: paid.currency_type ?? "", reference: paid.bank_tran_id };
  return { status: mine.length && mine.every((t) => t.status === "FAILED" || t.status === "CANCELLED") ? "failed" : "pending" };
}
