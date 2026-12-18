import { z } from "zod";
import type { DeliveryAddress } from "@rish/db/order-schema";

const sandbox = "https://sandbox.sslcommerz.com";
const callbackOrigin = () => process.env.RISH_AUTH_ORIGIN;

export function onlineAmountAllowed(poisha: number) {
  return Number.isSafeInteger(poisha) && poisha >= 1000 && poisha <= 50_000_000;
}

export function paymentGatewayAvailable() {
  return Boolean(process.env.RISH_SSLCOMMERZ_STORE_ID && process.env.RISH_SSLCOMMERZ_STORE_PASSWORD && callbackOrigin());
}

// SSLCommerz limits tran_id to 30 characters. Encode the existing UUID losslessly.
export function gatewayReference(reference: string) {
  return BigInt("0x" + reference.replaceAll("-", "")).toString(36).padStart(25, "0");
}
export function storedReference(reference: string) {
  if (!/^[a-z0-9]{25}$/.test(reference)) return null;
  let value = 0n;
  for (const digit of reference) value = value * 36n + BigInt(parseInt(digit, 36));
  const hex = value.toString(16).padStart(32, "0");
  if (hex.length !== 32) return null;
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return gatewayReference(uuid) === reference && z.uuid().safeParse(uuid).success ? uuid : null;
}

export function parsePoisha(value: string | number) {
  const decimal = String(value);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(decimal)) return null;
  const [whole, fraction = ""] = decimal.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export const validationSchema = z.object({
  status: z.string(), tran_id: z.string().max(30).optional(), val_id: z.string().max(50).optional(),
  amount: z.union([z.string(), z.number()]).optional(), currency: z.string().max(3).optional(),
  currency_type: z.string().max(3).optional(), currency_amount: z.union([z.string(), z.number()]).optional(),
  bank_tran_id: z.string().max(80).optional(), card_type: z.string().max(50).optional(),
  risk_level: z.union([z.string(), z.number()]).optional()
});
export type Validation = z.infer<typeof validationSchema>;
export const successful = (status: string) => status === "VALID" || status === "VALIDATED";

const gatewayGroups: Record<string, string> = {
  bkash: "bkash", nagad: "nagad", rocket: "dbblmobilebanking", card: "visacard,mastercard,amexcard"
};
export type SessionInput = {
  reference: string; callbackToken: string; amountPoisha: number; currency: string;
  method: string; address: DeliveryAddress;
};

export function createSslcommerzAdapter(config: { storeId: string; password: string; origin: string; callbackBase?: string }, transport: typeof fetch = fetch) {
  async function json(url: URL, init?: RequestInit) {
    const response = await transport(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error("SSLCommerz request failed");
    return response.json();
  }
  function authenticatedUrl(path: string, params: Record<string, string>) {
    const url = new URL(path, sandbox);
    url.search = new URLSearchParams({ store_id: config.storeId, store_passwd: config.password, format: "json", v: "1", ...params }).toString();
    return url;
  }
  return {
    async createSession(input: SessionInput) {
      if (!onlineAmountAllowed(input.amountPoisha) || input.currency !== "BDT") throw new Error("Unsupported sandbox total");
      const address = input.address;
      const callbackBase = new URL(config.callbackBase ?? "/api/payments/sslcommerz/", config.origin);
      callbackBase.pathname = callbackBase.pathname.replace(/\/?$/, "/");
      const callback = (result: string) => new URL(`${result}/${input.callbackToken}`, callbackBase).href;
      const body = new URLSearchParams({
        store_id: config.storeId, store_passwd: config.password,
        total_amount: (input.amountPoisha / 100).toFixed(2), currency: input.currency,
        tran_id: gatewayReference(input.reference), success_url: callback("success"), fail_url: callback("fail"),
        cancel_url: callback("cancel"), ipn_url: new URL("ipn", callbackBase).href,
        cus_name: address.name, cus_email: address.email, cus_add1: address.addressLine,
        cus_city: address.district, cus_state: address.division, cus_postcode: "0000", cus_country: "Bangladesh", cus_phone: address.phone,
        shipping_method: "Courier", ship_name: address.name, ship_add1: address.addressLine,
        ship_city: address.district, ship_state: address.division, ship_area: address.area, ship_sub_city: address.area, ship_postcode: "0000", ship_country: "Bangladesh",
        product_name: "Rish marketplace order", product_category: "Marketplace", product_profile: "general",
        num_of_item: "1"
      });
      if (gatewayGroups[input.method]) body.set("multi_card_name", gatewayGroups[input.method]);
      const result = z.object({ status: z.literal("SUCCESS"), sessionkey: z.string().min(1).max(255), GatewayPageURL: z.url() })
        .parse(await json(new URL("/gwprocess/v4/api.php", sandbox), { method: "POST", body }));
      const hosted = new URL(result.GatewayPageURL);
      if (hosted.protocol !== "https:" || !["sandbox.sslcommerz.com", "sandbox-gw.sslcommerz.com"].includes(hosted.hostname) || hosted.port || hosted.username || hosted.password)
        throw new Error("Invalid sandbox checkout URL");
      return { url: hosted.href, sessionKey: result.sessionkey };
    },
    async validate(validationId: string) {
      return validationSchema.parse(await json(authenticatedUrl("/validator/api/validationserverAPI.php", { val_id: validationId })));
    },
    async lookup(reference: string) {
      const result = z.object({ APIConnect: z.literal("DONE"), element: z.array(validationSchema).nullish() })
        .parse(await json(authenticatedUrl("/validator/api/merchantTransIDvalidationAPI.php", { tran_id: gatewayReference(reference) })));
      return result.element ?? [];
    }
  };
}
export type PaymentGateway = ReturnType<typeof createSslcommerzAdapter>;

export function sandboxGateway() {
  if (!paymentGatewayAvailable()) throw new Error("SSLCommerz Sandbox is not configured");
  // A loopback HTTP fixture is supported only by the local development server.
  const fixture = process.env.NODE_ENV === "development" && process.env.RISH_SSLCOMMERZ_FIXTURE_ORIGIN;
  const transport: typeof fetch = fixture ? (input, init) => {
    const origin = new URL(fixture);
    if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1") throw new Error("Invalid payment fixture origin");
    const url = new URL(String(input));
    return fetch(new URL(url.pathname + url.search, origin), init);
  } : fetch;
  return createSslcommerzAdapter({ storeId: process.env.RISH_SSLCOMMERZ_STORE_ID!, password: process.env.RISH_SSLCOMMERZ_STORE_PASSWORD!, origin: callbackOrigin()!, callbackBase: process.env.RISH_SSLCOMMERZ_CALLBACK_BASE_URL || undefined }, transport);
}
