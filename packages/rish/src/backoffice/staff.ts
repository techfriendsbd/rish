import { deliverEmailNotice, emailDeliveryMode } from "../auth/email-delivery";
import type { Locale } from "../i18n";
import { activationLink, backofficeOrigin } from "./config";
import { staffView, markInvitationSent, createStaff, changeStaff } from "./staff-store";

export { listStaff, listStaffAudit, auditPageSize } from "./staff-store";

export async function invitationResult(result: Awaited<ReturnType<typeof createStaff | typeof changeStaff>>, locale: Locale) {
  const staff = staffView(result.row);
  if (!result.token) return { staff };
  const origin = backofficeOrigin();
  const mode = emailDeliveryMode();
  if (!mode || !origin) return { staff, delivery: "failed" as const };
  const link = activationLink(origin, result.token);
  if (mode === "development") return { staff, delivery: "development" as const, developmentLink: link };
  const notice = locale === "bn" ? {
    subject: "রিশ ব্যাকঅফিসে আমন্ত্রণ",
    text: `আপনার ব্যাকঅফিস অ্যাকাউন্ট চালু করতে লিংকটি খুলে একটি পাসওয়ার্ড তৈরি করুন। লিংকটির মেয়াদ ২৪ ঘণ্টা এবং এটি একবার ব্যবহার করা যাবে।\n\n${link}\n\nআমন্ত্রণটি কারও সঙ্গে শেয়ার করবেন না।`
  } : {
    subject: "Your Rish BackOffice invitation",
    text: `Open this link to activate your BackOffice account and create your password. The link expires in 24 hours and can be used once.\n\n${link}\n\nKeep the invitation private.`
  };
  if (!await deliverEmailNotice(mode, staff.email, notice)) return { staff, delivery: "failed" as const };
  await markInvitationSent(staff.accountId, result.token);
  return { staff: { ...staff, invitationSentAt: new Date() }, delivery: "sent" as const };
}

export { createStaff, changeStaff };
