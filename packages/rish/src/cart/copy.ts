import type { CartError } from "./contracts";
import { formatNumber, formatTaka, type Locale } from "../i18n";

const errors: Record<Locale, Record<CartError, string>> = {
  en: {
    invalid: "Check the details and try again.", unavailable: "The cart couldn’t be updated. Reload and try again.",
    stock: "That quantity is no longer in stock. Choose a smaller quantity.",
    price: "The price changed again. Review the current price and retry.",
    missing: "This offer is no longer available. Remove it or choose another offer.",
    limit: "Your cart has reached its item limit.",
    unknownVoucher: "That voucher code wasn’t found.", voucherScope: "This voucher doesn’t apply to any shop in your cart.",
    voucherMinimum: "Eligible items don’t meet this voucher’s minimum spend.", voucherDuplicate: "Remove the current voucher of this type before applying another."
  },
  bn: {
    invalid: "তথ্য দেখে আবার চেষ্টা করুন।", unavailable: "কার্ট আপডেট করা যায়নি। পেজটি রিলোড করে আবার চেষ্টা করুন।",
    stock: "এই পরিমাণ পণ্য মজুত নেই। কম পরিমাণ বেছে নিন।",
    price: "দাম আবার বদলেছে। বর্তমান দাম দেখে আবার চেষ্টা করুন।",
    missing: "এই অফারটি আর পাওয়া যাচ্ছে না। এটি সরান বা অন্য অফার বেছে নিন।",
    limit: "কার্টে পণ্যের সর্বোচ্চ সীমা পূর্ণ হয়েছে।",
    unknownVoucher: "এই ভাউচার কোডটি পাওয়া যায়নি।", voucherScope: "এই ভাউচারটি আপনার কার্টের কোনো দোকানে প্রযোজ্য নয়।",
    voucherMinimum: "ভাউচার ব্যবহারের জন্য প্রযোজ্য পণ্যের দাম যথেষ্ট নয়।", voucherDuplicate: "নতুন ভাউচার ব্যবহারের আগে একই ধরনের বর্তমান ভাউচারটি সরান।"
  }
};

export const cartCopy = {
  en: {
    title: "Cart", empty: "Your cart is empty.", browse: "Browse products", add: "Add to cart", added: "Added to your cart.",
    pending: "Saving…", quantity: "Quantity", update: "Update", remove: "Remove", accept: "Accept new price",
    unavailable: "This offer is unavailable.", outOfStock: "Out of stock.", estimate: "Order estimate", subtotal: "Items", standardFee: "Standard delivery",
    free: "Free", expressFee: "Express surcharge", codFee: "Cash on delivery fee", shopVoucher: "Shop vouchers",
    platformVoucher: "Platform voucher", promo: "Payment discount", total: "Estimated total", draft: "Delivery estimates use draft rates and coverage.",
    area: "Delivery area", speed: "Delivery speed", payment: "Payment method", standard: "Standard", express: "Express",
    payments: { online: "Online", cod: "Cash on delivery", bkash: "bKash", nagad: "Nagad", rocket: "Rocket", card: "Card" },
    voucher: "Voucher code", apply: "Apply", quote: "Update estimate", merge: "Guest cart merged", reviewMerge: "Review your merged cart",
    dismiss: "Dismiss", noAddition: "Already in your cart", mergeUnavailable: "Unavailable at sign-in",
    mergeFull: "Cart limit reached", checkoutWarning: "Resolve the cart changes before checkout.",
    standardUnavailable: "Standard delivery is unavailable for one or more shops in this area.",
    expressUnavailable: "Express delivery is unavailable for one or more shops in this area.",
    codUnavailable: "Cash on delivery is unavailable in this area or with this delivery option.",
    codLimit: "The order total is outside the cash on delivery limits.", paymentUnavailable: "This payment method is unavailable.",
    areaUnavailable: "Choose a supported delivery area.", parcelUnavailable: "Delivery unavailable for this parcel.",
    errors: errors.en
  },
  bn: {
    title: "কার্ট", empty: "আপনার কার্ট খালি।", browse: "পণ্য দেখুন", add: "কার্টে যোগ করুন", added: "কার্টে যোগ হয়েছে।",
    pending: "সংরক্ষণ হচ্ছে…", quantity: "পরিমাণ", update: "আপডেট করুন", remove: "সরান", accept: "নতুন দাম গ্রহণ করুন",
    unavailable: "এই অফারটি পাওয়া যাচ্ছে না।", outOfStock: "মজুত শেষ।", estimate: "অর্ডারের হিসাব", subtotal: "পণ্য", standardFee: "স্ট্যান্ডার্ড ডেলিভারি",
    free: "বিনামূল্যে", expressFee: "এক্সপ্রেস ডেলিভারি ফি", codFee: "ক্যাশ অন ডেলিভারি ফি", shopVoucher: "দোকানের ভাউচার",
    platformVoucher: "প্ল্যাটফর্ম ভাউচার", promo: "পেমেন্ট ছাড়", total: "আনুমানিক মোট", draft: "এই হিসাবের ডেলিভারি ফি ও এলাকা সাময়িক।",
    area: "ডেলিভারি এলাকা", speed: "ডেলিভারির ধরন", payment: "পেমেন্ট পদ্ধতি", standard: "স্ট্যান্ডার্ড", express: "এক্সপ্রেস",
    payments: { online: "অনলাইন", cod: "ক্যাশ অন ডেলিভারি", bkash: "বিকাশ", nagad: "নগদ", rocket: "রকেট", card: "কার্ড" },
    voucher: "ভাউচার কোড", apply: "প্রয়োগ করুন", quote: "হিসাব আপডেট করুন", merge: "গেস্ট কার্ট যুক্ত হয়েছে", reviewMerge: "যুক্ত হওয়া কার্ট দেখুন",
    dismiss: "বন্ধ করুন", noAddition: "আগেই কার্টে আছে", mergeUnavailable: "সাইন-ইনের সময় পাওয়া যায়নি",
    mergeFull: "কার্টের সীমা পূর্ণ", checkoutWarning: "চেকআউটের আগে কার্টের পরিবর্তনগুলো ঠিক করুন।",
    standardUnavailable: "এই এলাকায় এক বা একাধিক দোকানের স্ট্যান্ডার্ড ডেলিভারি নেই।",
    expressUnavailable: "এই এলাকায় এক বা একাধিক দোকানের এক্সপ্রেস ডেলিভারি নেই।",
    codUnavailable: "এই এলাকা বা ডেলিভারি পদ্ধতিতে ক্যাশ অন ডেলিভারি নেই।",
    codLimit: "অর্ডারের মোট দাম ক্যাশ অন ডেলিভারির সীমার বাইরে।", paymentUnavailable: "এই পেমেন্ট পদ্ধতি পাওয়া যাচ্ছে না।",
    areaUnavailable: "ডেলিভারি সম্ভব এমন এলাকা বেছে নিন।", parcelUnavailable: "এই পার্সেলটি ডেলিভারি করা যাবে না।",
    errors: errors.bn
  }
} as const;

export function cartLabels(locale: Locale) {
  const taka = (amount: number) => formatTaka(amount, locale);
  const number = (value: number) => formatNumber(value, locale);
  const bn = locale === "bn";
  return {
    taka, number,
    cartCount: (count: number) => bn ? `কার্ট ${number(count)} পণ্য` : `Cart ${number(count)} ${count === 1 ? "item" : "items"}`,
    priceChange: (from: number, to: number) => bn ? `দাম ${taka(from)} থেকে ${taka(to)} হয়েছে।` : `Price changed from ${taka(from)} to ${taka(to)}.`,
    onlyStock: (stock: number) => bn ? `মজুত আছে মাত্র ${number(stock)}টি।` : `Only ${number(stock)} left in stock.`,
    mergedQuantity: (qty: number) => bn ? `${number(qty)}টি যোগ হয়েছে` : `${number(qty)} added`,
    days: ([min, max]: [number, number]) => {
      const range = min === max ? number(min) : `${number(min)}–${number(max)}`;
      return bn ? `${range} কর্মদিবস` : `${range} business ${max === 1 ? "day" : "days"}`;
    },
    remaining: (amount: number) => bn ? `আর ${taka(amount)} কিনলে স্ট্যান্ডার্ড ডেলিভারি বিনামূল্যে` :
      `${taka(amount)} more for free standard delivery`,
    qualifies: bn ? "স্ট্যান্ডার্ড ডেলিভারি বিনামূল্যে" : "Qualifies for free standard delivery"
  };
}
