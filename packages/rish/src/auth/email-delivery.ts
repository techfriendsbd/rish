import nodemailer from "nodemailer";
import type { Locale } from "../i18n";
import type { EmailScope } from "./contracts";
import { verificationNotice } from "./email-copy";
import { signingKey } from "./tokens";

function smtpConfig() {
  const configured = process.env.RISH_AUTH_SMTP_URL;
  const from = process.env.RISH_AUTH_EMAIL_FROM;
  if (!configured || !from) return null;
  try {
    const url = new URL(configured);
    const secure = url.protocol === "smtps:";
    if (!url.hostname || (!secure && url.protocol !== "smtp:") || Boolean(url.username) !== Boolean(url.password)) return null;
    const auth = url.username ? {
      user: decodeURIComponent(url.username),
      pass: decodeURIComponent(url.password)
    } : undefined;
    const privateRelay = !secure && !auth && url.searchParams.get("privateRelay") === "true";
    return {
      from,
      options: {
        host: url.hostname,
        port: Number(url.port || (secure ? 465 : 587)),
        secure,
        requireTLS: !secure && !privateRelay,
        auth,
        connectionTimeout: 6_000,
        greetingTimeout: 6_000,
        socketTimeout: 8_000
      }
    };
  } catch {
    return null;
  }
}

export function emailDeliveryMode() {
  if (!signingKey("email-code")) return null;
  if (process.env.NODE_ENV === "development" && process.env.RISH_AUTH_EMAIL_MODE === "development") return "development";
  if (process.env.RISH_AUTH_EMAIL_MODE === "smtp" && smtpConfig()) return "smtp";
  return null;
}

export async function deliverEmailCode(
  mode: NonNullable<ReturnType<typeof emailDeliveryMode>>,
  locale: Locale,
  scope: EmailScope,
  email: string,
  code: string
) {
  return deliverEmailNotice(mode, email, verificationNotice(locale, scope, code));
}

export async function deliverEmailNotice(
  mode: NonNullable<ReturnType<typeof emailDeliveryMode>>, email: string, notice: { subject: string; text: string }
) {
  if (mode === "development") return true;
  const config = smtpConfig();
  if (!config) return false;
  try {
    const result = await nodemailer.createTransport(config.options).sendMail({
      from: config.from, to: email, ...notice
    });
    return result.accepted.length === 1;
  } catch {
    console.warn("Rish authentication email could not be accepted by the SMTP relay");
    return false;
  }
}
