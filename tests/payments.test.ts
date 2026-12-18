import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createSslcommerzAdapter, gatewayReference, parsePoisha, storedReference } from "../packages/rish/src/payments/sslcommerz";
import { testAddress } from "./checkout-fixtures";

const config = { storeId: "fixture-store", password: "fixture-secret", origin: "https://example.invalid" };
const sessionInput = { reference: randomUUID(), callbackToken: randomUUID(), amountPoisha: 123_456, currency: "BDT", method: "online", address: testAddress };

describe("SSLCommerz Sandbox adapter", () => {
  it("encodes the unique checkout reference within the provider limit and compares integer amounts", () => {
    for (let i = 0; i < 20; i++) {
      const id = randomUUID(), reference = gatewayReference(id);
      expect(reference).toMatch(/^[a-z0-9]{25}$/);
      expect(storedReference(reference)).toBe(id);
    }
    expect(storedReference("z".repeat(25))).toBeNull();
    expect(parsePoisha("1234.56")).toBe(123_456);
    expect(parsePoisha("10.1")).toBe(1010);
    for (const bad of ["1234.567", "1e3", "-1", "100.00 BDT"]) expect(parsePoisha(bad)).toBeNull();
  });
  it("creates a session using the stored total, sandbox endpoints and server configuration", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: "SUCCESS", sessionkey: "fixture-key", GatewayPageURL: "https://sandbox.sslcommerz.com/checkout/fixture" }));
    const adapter = createSslcommerzAdapter(config, fetcher);
    expect(await adapter.createSession(sessionInput)).toEqual({ url: "https://sandbox.sslcommerz.com/checkout/fixture", sessionKey: "fixture-key" });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe("https://sandbox.sslcommerz.com/gwprocess/v4/api.php");
    const body = init?.body as URLSearchParams;
    expect(body.get("total_amount")).toBe("1234.56");
    expect(body.get("currency")).toBe("BDT");
    expect(body.get("tran_id")).toBe(gatewayReference(sessionInput.reference));
    expect(body.get("store_passwd")).toBe(config.password);
    expect(body.get("success_url")).toBe(`${config.origin}/api/payments/sslcommerz/success/${sessionInput.callbackToken}`);
    expect(body.get("ipn_url")).toBe(`${config.origin}/api/payments/sslcommerz/ipn`);
    expect(body.get("multi_card_name")).toBeNull();
  });
  it("supports a dedicated callback base on the shared sandbox domain", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: "SUCCESS", sessionkey: "fixture-key", GatewayPageURL: "https://sandbox.sslcommerz.com/checkout/fixture" }));
    await createSslcommerzAdapter({ ...config, callbackBase: "https://banglacraft.org/rish/api/payments/sslcommerz" }, transport).createSession(sessionInput);
    const body = transport.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get("ipn_url")).toBe("https://banglacraft.org/rish/api/payments/sslcommerz/ipn");
    expect(body.get("cancel_url")).toBe(`https://banglacraft.org/rish/api/payments/sslcommerz/cancel/${sessionInput.callbackToken}`);
  });
  it("rejects a response that redirects outside the sandbox", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: "SUCCESS", sessionkey: "fixture-key", GatewayPageURL: "https://sandbox.sslcommerz.com.example.invalid/" }));
    await expect(createSslcommerzAdapter(config, fetcher).createSession(sessionInput)).rejects.toThrow("Invalid sandbox checkout URL");
  });
  it("uses the server validation API and preserves the provider validation data", async () => {
    const response = { status: "VALIDATED", tran_id: gatewayReference(sessionInput.reference), val_id: "fixture", amount: "1234.56", currency: "BDT", risk_level: "0", bank_tran_id: "bank-fixture" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(response));
    expect(await createSslcommerzAdapter(config, fetcher).validate("fixture")).toMatchObject(response);
    const url = new URL(String(fetcher.mock.calls[0][0]));
    expect(url.origin).toBe("https://sandbox.sslcommerz.com");
    expect(url.pathname).toBe("/validator/api/validationserverAPI.php");
    expect(url.searchParams.get("val_id")).toBe("fixture");
    expect(url.searchParams.get("store_id")).toBe(config.storeId);
  });
});
