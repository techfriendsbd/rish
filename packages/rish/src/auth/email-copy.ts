import type { Locale } from "../i18n";
import type { EmailScope } from "./contracts";

export function verificationNotice(locale: Locale, scope: EmailScope, code: string) {
  if (locale === "bn") {
    return {
      subject: scope === "vendor" ? "রিশ ভেন্ডর পোর্টালের যাচাই কোড" : "রিশে প্রবেশের কোড",
      text: `আপনার কোড: ${code}\n\nকোডটি ১০ মিনিটের মধ্যে একবার ব্যবহার করা যাবে। কোডটি কারও সঙ্গে শেয়ার করবেন না। আপনি কোড না চাইলে এই ইমেইলটি উপেক্ষা করুন।`
    };
  }
  return {
    subject: scope === "vendor" ? "Your Rish Vendor Portal verification code" : "Your Rish sign-in code",
    text: `Your code is ${code}.\n\nIt expires in 10 minutes and can be used once. Keep this code to yourself. If you didn’t request a code, you can ignore this email.`
  };
}
