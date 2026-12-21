import { redirect } from "next/navigation";
import { getBackofficeSession } from "@rish/core/backoffice";
import { getPreferences } from "@rish/core/server-preferences";
import { AuthScreen } from "@rish/core/auth/ui";
import { PasswordForm } from "../components/PasswordForm";
import { staffCopy } from "../components/copy";

export default async function SignIn() {
  const [{ locale }, principal] = await Promise.all([getPreferences(), getBackofficeSession()]);
  if (principal) redirect("/");
  const copy = staffCopy[locale];
  return <AuthScreen title={copy.title} intro={copy.signInIntro}><PasswordForm locale={locale} /></AuthScreen>;
}
