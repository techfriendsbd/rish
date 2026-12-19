import Link from "next/link";
import { DeleteAccount } from "./DeleteAccount";
import { deletionCopy } from "./deletion-copy";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { getCart } from "@rish/core/cart/service";
import { cartCopy } from "@rish/core/cart/copy";
import { getAppSession } from "@rish/core/auth";
import { emailDeliveryMode, pendingEmail } from "@rish/core/auth/email";
import { googleEnabled } from "@rish/core/auth/google";
import { AccountScreen, VerificationScreen } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { changeCustomerEmail, continueAsGuest, sendCustomerCode, signOutCustomer, startGoogle, verifyCustomerCode } from "./actions";

const notices = ["googleFailure", "googleCancelled", "googleUnavailable", "guestUnavailable"] as const;

export default async function SignIn({ searchParams }: { searchParams: Promise<{ notice?: string | string[]; deleted?: string }> }) {
  const [{ locale }, session, query] = await Promise.all([getPreferences(), getAppSession("customer"), searchParams]);
  if (session) {
    const { mergeNotice } = await getCart({ accountId: session.accountId });
    return <AccountScreen locale={locale} email={session.email} signOut={signOutCustomer}>
      <Link className="auth-link" href="/orders">{fulfillmentCopy[locale].orders}</Link>
      {mergeNotice.length > 0 && <Link className="auth-link" href="/cart">{cartCopy[locale].reviewMerge}</Link>}
      <DeleteAccount locale={locale} />
    </AccountScreen>;
  }

  return (
    <div>{query.deleted === "1" && <p role="status" className="auth-message">{deletionCopy[locale].deleted}</p>}<VerificationScreen locale={locale} send={sendCustomerCode} verify={verifyCustomerCode}
      change={changeCustomerEmail} pending={await pendingEmail("customer")} delivery={emailDeliveryMode()}
      google={googleEnabled() ? startGoogle : undefined} guest={continueAsGuest}
      notice={notices.find(notice => notice === query.notice)} />
      <p className="fulfillment-recovery"><Link href="/orders">{fulfillmentCopy[locale].orders} · {fulfillmentCopy[locale].recover}</Link></p></div>
  );
}
