import { getPreferences } from "@rish/core/server-preferences";
import { AuthScreen } from "@rish/core/auth/ui";
import { PasswordForm } from "../components/PasswordForm";
import { staffCopy } from "../components/copy";

export default async function Activation() {
  const { locale } = await getPreferences();
  const copy = staffCopy[locale];
  return <AuthScreen title={copy.activate} intro={copy.activateIntro}><PasswordForm locale={locale} activate /></AuthScreen>;
}
