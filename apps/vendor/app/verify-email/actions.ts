"use server";

import { redirect } from "next/navigation";
import { changeVerificationEmail, confirmEmailCode, sendEmailCode, type EmailFlowState } from "@rish/core/auth/email";

export async function sendVendorCode(_state: EmailFlowState, data: FormData) {
  return sendEmailCode("vendor", data);
}

export async function verifyVendorCode(_state: EmailFlowState, data: FormData) {
  const error = await confirmEmailCode("vendor", data);
  if (error) return error;
  redirect("/become-a-vendor");
}

export async function changeVendorEmail() {
  await changeVerificationEmail("vendor");
  redirect("/verify-email");
}
