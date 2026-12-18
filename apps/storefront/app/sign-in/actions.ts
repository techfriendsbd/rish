"use server";

import { redirect } from "next/navigation";
import { clearAuthCookie, ensureGuestSession, getGuestSession, signOutApp } from "@rish/core/auth";
import { identityCookies } from "@rish/core/auth/contracts";
import { mergeGuestCart } from "@rish/core/cart/service";
import { beginGoogleSignIn } from "@rish/core/auth/google";
import { changeVerificationEmail, confirmEmailCode, sendEmailCode, type EmailFlowState } from "@rish/core/auth/email";

export async function sendCustomerCode(_state: EmailFlowState, data: FormData) {
  return sendEmailCode("customer", data);
}

export async function verifyCustomerCode(_state: EmailFlowState, data: FormData) {
  const guest = await getGuestSession();
  const error = await confirmEmailCode("customer", data, guest ? (tx, accountId) => mergeGuestCart(tx, accountId, guest) : undefined);
  if (error) return error;
  if (guest) await clearAuthCookie(identityCookies.guest);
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
