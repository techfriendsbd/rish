"use server";

import { redirect } from "next/navigation";
import { ensureGuestSession, signOutApp } from "@rish/core/auth";
import { beginGoogleSignIn } from "@rish/core/auth/google";
import { changeVerificationEmail, confirmEmailCode, sendEmailCode, type EmailFlowState } from "@rish/core/auth/email";

export async function sendCustomerCode(_state: EmailFlowState, data: FormData) {
  return sendEmailCode("customer", data);
}

export async function verifyCustomerCode(_state: EmailFlowState, data: FormData) {
  const error = await confirmEmailCode("customer", data);
  if (error) return error;
  redirect("/sign-in");
}

export async function changeCustomerEmail() {
  await changeVerificationEmail("customer");
  redirect("/sign-in");
}

export async function startGoogle() {
  redirect(await beginGoogleSignIn() ?? "/sign-in?notice=googleUnavailable");
}

export async function continueAsGuest() {
  const guest = await ensureGuestSession();
  redirect(guest ? "/" : "/sign-in?notice=guestUnavailable");
}

export async function signOutCustomer() {
  await signOutApp("customer");
  redirect("/sign-in");
}
