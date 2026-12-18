import { z } from "zod";
import { getVerifiedVendorSession } from "../auth/browser-session";
import { VendorError, maxDocumentBytes, maxLogoBytes } from "./contracts";

export const uuidSchema = z.uuid();
export function validId(id: string) {
  if (!uuidSchema.safeParse(id).success) throw new VendorError("missing");
  return id;
}

export async function requireApplicant() {
  const session = await getVerifiedVendorSession();
  if (!session) throw new VendorError("unauthorized");
  return session;
}

export function checkVendorMutation(request: Request) {
  if (request.headers.get("origin") !== process.env.RISH_AUTH_ORIGIN) throw new VendorError("forbidden");
}

export function vendorJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

const statuses = { unauthorized: 401, forbidden: 403, missing: 404, invalid: 400, conflict: 409,
  document: 422, tooLarge: 413, unavailable: 503 };

export async function vendorEndpoint(fn: () => Promise<Response>) {
  try { return await fn(); }
  catch (error) {
    if (error instanceof VendorError) return vendorJson({ error: error.code, fields: error.fields }, statuses[error.code]);
    console.error("Vendor request failed.");
    return vendorJson({ error: "unavailable" }, 503);
  }
}

async function boundedBody(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new VendorError("tooLarge");
  const reader = request.body?.getReader();
  if (!reader) throw new VendorError("invalid");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new VendorError("tooLarge");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

export async function readVendorJson<T>(request: Request, schema: z.ZodType<T>) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) throw new VendorError("invalid");
  let data: unknown;
  const content = await boundedBody(request, 65536);
  try { data = JSON.parse(content.toString("utf8")); } catch { throw new VendorError("invalid"); }
  const result = schema.safeParse(data);
  if (!result.success) throw new VendorError("invalid", result.error.issues.map(issue => String(issue.path[0] ?? "")));
  return result.data;
}

export async function readUpload(request: Request, logo = false) {
  const content = await boundedBody(request, logo ? maxLogoBytes : maxDocumentBytes);
  const mime = request.headers.get("content-type");
  const name = (new URL(request.url).searchParams.get("name") ?? "").replace(/[\x00-\x1f\x7f/\\]/g, "_").trim();
  const png = content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpg = content.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  const pdf = content.subarray(0, 5).toString() === "%PDF-";
  if (!name || name.length > 180 || !((mime === "image/png" && png) || (mime === "image/jpeg" && jpg)
      || (!logo && mime === "application/pdf" && pdf))) throw new VendorError("document");
  return { name, mime, content };
}

export function privateFile(file: { name: string; mime: string; content: Buffer }, inline = false) {
  // Downloads use a neutral ASCII fallback plus RFC 5987 encoding for Bangla filenames.
  const name = encodeURIComponent(Buffer.from(file.name).toString("utf8")).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
  return new Response(new Uint8Array(file.content), { headers: {
    "Content-Type": file.mime, "Content-Length": String(file.content.length),
    "Content-Disposition": (inline ? "inline" : "attachment") + "; filename=\"document\"; filename*=UTF-8''" + name,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  } });
}
