import { z } from "zod";

export const localeSchema = z.enum(["en", "bn"]);
export type Locale = z.infer<typeof localeSchema>;
export type AppId = keyof typeof english.apps;

const english = {
  skip: "Skip to content",
  switchLanguage: "Switch to Bangla",
  switchTheme: { day: "Use Day theme", night: "Use Night theme" },
  saving: "Saving preference…",
  saveError: "Couldn’t save your preference. Try again.",
  siteNavigation: "Rish websites",
  notFound: {
    title: "Page not found",
    description: "Check the address or return to the app home page.",
    home: "Go to home"
  },
  apps: {
    storefront: {
      name: "Customer Storefront",
      heading: "Shop across Bangladesh",
      description: "Browse products from local vendors when the marketplace opens.",
      link: "Visit the Vendor Portal"
    },
    vendor: {
      name: "Vendor Portal",
      heading: "Sell on Rish",
      description: "Vendor applications will open here. Once approved, you’ll be able to manage listings and orders.",
      link: "Visit the Customer Storefront"
    },
    backoffice: {
      name: "BackOffice",
      heading: "BackOffice",
      description: "Staff tools for vendor review and marketplace operations will be available here.",
      link: "Visit the Customer Storefront"
    }
  }
};

const bangla: typeof english = {
  skip: "মূল বিষয়বস্তুতে যান",
  switchLanguage: "ইংরেজিতে বদলান",
  switchTheme: { day: "দিনের থিম চালু করুন", night: "রাতের থিম চালু করুন" },
  saving: "পছন্দ সংরক্ষণ হচ্ছে…",
  saveError: "পছন্দ সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
  siteNavigation: "রিশের ওয়েবসাইট",
  notFound: {
    title: "পৃষ্ঠাটি পাওয়া যায়নি",
    description: "ঠিকানাটি যাচাই করুন অথবা মূল পৃষ্ঠায় ফিরে যান।",
    home: "মূল পৃষ্ঠায় যান"
  },
  apps: {
    storefront: {
      name: "ক্রেতাদের মার্কেটপ্লেস",
      heading: "সারা বাংলাদেশ থেকে কেনাকাটা",
      description: "মার্কেটপ্লেস চালু হলে স্থানীয় বিক্রেতাদের পণ্য দেখতে পারবেন।",
      link: "ভেন্ডর পোর্টালে যান"
    },
    vendor: {
      name: "ভেন্ডর পোর্টাল",
      heading: "রিশে বিক্রি করুন",
      description: "ভেন্ডর হিসেবে এখানে আবেদন করা যাবে। অনুমোদন পেলে পণ্যের তালিকা ও অর্ডার পরিচালনা করতে পারবেন।",
      link: "মার্কেটপ্লেসে যান"
    },
    backoffice: {
      name: "ব্যাকঅফিস",
      heading: "ব্যাকঅফিস",
      description: "ভেন্ডর আবেদন যাচাই ও মার্কেটপ্লেস পরিচালনার সরঞ্জাম কর্মীরা এখানে পাবেন।",
      link: "মার্কেটপ্লেসে যান"
    }
  }
};

export const catalogs = { en: english, bn: bangla };
export const languageNames = { en: "English", bn: "বাংলা" } satisfies Record<Locale, string>;

const formatLocale = { en: "en-IN", bn: "bn-BD" };

export function formatNumber(value: number | bigint, locale: Locale, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(formatLocale[locale], options).format(value);
}

export function formatDate(value: Date | number, locale: Locale, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(formatLocale[locale], {
    timeZone: "Asia/Dhaka",
    ...(options ?? { dateStyle: "medium" })
  }).format(value);
}

export function formatTaka(poisha: number, locale: Locale) {
  if (!Number.isSafeInteger(poisha)) throw new RangeError("Expected an integer amount in poisha.");

  const amount = BigInt(poisha);
  const whole = amount / 100n;
  const remainder = Math.abs(Number(amount % 100n));
  const currency = new Intl.NumberFormat(formatLocale[locale], {
    style: "currency",
    currency: "BDT",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: remainder ? 2 : 0,
    maximumFractionDigits: 2
  });
  const fraction = formatNumber(remainder, locale, { minimumIntegerDigits: 2 });
  return currency.formatToParts(whole === 0n && amount < 0n ? -0 : whole)
    .map(({ type, value }) => type === "fraction" ? fraction : value).join("");
}
