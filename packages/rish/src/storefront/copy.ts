import type { Locale } from "../i18n";

const en = {
  search: "Search", searchLabel: "Search products", placeholder: "Products, brands or vendors",
  home: "Home", categories: "Categories", deals: "Deals", cart: "Cart", account: "Account",
  navigation: "Shop navigation", notifications: "Notifications", noNotifications: "You have no notifications.",
  homeIntro: "Find products from local shops and compare offers in one place.",
  browse: "Browse products", browseCategories: "Shop by category", popular: "Popular products",
  recent: "Recently viewed", noProducts: "New products will appear here as vendor listings are approved.",
  verified: "Verified vendor", official: "Official store", verifiedOfficial: "Verified official store", soldOut: "Out of stock",
  protection: "Shopping on Rish", protectionText: "Rish reviews vendor applications and product listings. You can report incorrect product details from the listing.",
  noDeals: "There are no active deals right now.", flash: "Flash deals", sampleCampaign: "Sample campaign",
  endsIn: "Ends in", endsAt: "Ends", campaignError: "Campaigns couldn’t be loaded.",
  catalog: "Browse products", searchResults: "Search results", resultsFor: "Results for",
  productCount: (formatted: string, count: number) => count === 1 ? `${formatted} product` : `${formatted} products`, filters: "Filters", closeFilters: "Close filters", apply: "Apply filters",
  reset: "Clear filters", applied: "Applied filters", remove: (label: string) => `Remove ${label}`,
  category: "Category", brand: "Brand", allCategories: "All categories", allBrands: "All brands",
  price: "Price (৳)", min: "Minimum price", max: "Maximum price", minChip: "At least", maxChip: "Up to",
  rating: "Product rating", anyRating: "Any rating", starsUp: (n: string) => `${n} stars and up`,
  ratingValue: (rating: string, count: string) => `${rating} out of 5 · ${count} reviews`,
  delivery: "Delivery", area: "Deliver to", anyDelivery: "Any delivery option", standard: "Standard delivery",
  express: "Express available", free: "Free standard delivery", cod: "Cash on delivery",
  shipFrom: "Ships from", anyOrigin: "Any shipping origin",
  standardEstimate: (area: string, days: string) => `Standard to ${area} · ${days} business days`,
  deliveryFee: (price: string) => `Delivery ${price}`,
  noDelivery: (area: string) => `Delivery unavailable to ${area}`,
  otherOffers: (count: string, price: string) => `${count} other offers from ${price}`,
  oneOtherOffer: (price: string) => `1 other offer from ${price}`,
  sort: "Sort by", sorts: {
    relevance: "Relevance", "price-asc": "Price: low to high", "price-desc": "Price: high to low", rating: "Top rated", newest: "Newest"
  },
  page: (n: string) => `Page ${n}`, pagination: "Search pages", previous: "Previous page", next: "Next page",
  loadMore: "Load more products", loading: "Loading products…", retry: "Try again",
  noMatches: "No matching products", changeSearch: "Try a different search term or remove a filter.",
  searchError: "Products couldn’t be loaded", searchErrorHint: "Try again to reload this page.",
  suggestionError: "Suggestions are unavailable. You can still search.",
  categoryRoot: "All categories"
};

const bn: typeof en = {
  search: "খুঁজুন", searchLabel: "পণ্য খুঁজুন", placeholder: "পণ্য, ব্র্যান্ড বা ভেন্ডর",
  home: "হোম", categories: "বিভাগ", deals: "অফার", cart: "কার্ট", account: "অ্যাকাউন্ট",
  navigation: "কেনাকাটার মেনু", notifications: "নোটিফিকেশন", noNotifications: "আপনার কোনো নোটিফিকেশন নেই।",
  homeIntro: "স্থানীয় দোকানের পণ্য খুঁজুন ও এক জায়গায় বিভিন্ন অফার তুলনা করুন।",
  browse: "সব পণ্য দেখুন", browseCategories: "বিভাগ অনুযায়ী পণ্য দেখুন", popular: "জনপ্রিয় পণ্য",
  recent: "সম্প্রতি দেখা পণ্য", noProducts: "ভেন্ডরের পণ্য অনুমোদিত হলে এখানে দেখা যাবে।",
  verified: "যাচাইকৃত ভেন্ডর", official: "অফিশিয়াল স্টোর", verifiedOfficial: "যাচাইকৃত অফিশিয়াল স্টোর", soldOut: "স্টকে নেই",
  protection: "রিশে কেনাকাটা", protectionText: "রিশ ভেন্ডরের আবেদন ও পণ্যের তালিকা পর্যালোচনা করে। পণ্যের পাতায় ভুল তথ্য জানাতে পারবেন।",
  noDeals: "এখন কোনো অফার চালু নেই।", flash: "ফ্ল্যাশ অফার", sampleCampaign: "নমুনা ক্যাম্পেইন",
  endsIn: "শেষ হতে বাকি", endsAt: "শেষ হবে", campaignError: "ক্যাম্পেইনগুলো দেখানো যাচ্ছে না।",
  catalog: "পণ্য দেখুন", searchResults: "অনুসন্ধানের ফলাফল", resultsFor: "যার জন্য খুঁজেছেন",
  productCount: n => `${n}টি পণ্য`, filters: "ফিল্টার", closeFilters: "ফিল্টার বন্ধ করুন", apply: "ফিল্টার প্রয়োগ করুন",
  reset: "ফিল্টার মুছুন", applied: "প্রয়োগ করা ফিল্টার", remove: label => `${label} সরান`,
  category: "বিভাগ", brand: "ব্র্যান্ড", allCategories: "সব বিভাগ", allBrands: "সব ব্র্যান্ড",
  price: "দাম (৳)", min: "সর্বনিম্ন দাম", max: "সর্বোচ্চ দাম", minChip: "কমপক্ষে", maxChip: "সর্বোচ্চ",
  rating: "পণ্যের রেটিং", anyRating: "সব রেটিং", starsUp: n => `${n} স্টার বা বেশি`,
  ratingValue: (rating, count) => `৫-এর মধ্যে ${rating} · ${count}টি রিভিউ`,
  delivery: "ডেলিভারি", area: "ডেলিভারির এলাকা", anyDelivery: "সব ডেলিভারি পদ্ধতি", standard: "স্ট্যান্ডার্ড ডেলিভারি",
  express: "এক্সপ্রেস ডেলিভারি আছে", free: "বিনামূল্যে স্ট্যান্ডার্ড ডেলিভারি", cod: "ক্যাশ অন ডেলিভারি",
  shipFrom: "যেখান থেকে পাঠানো হয়", anyOrigin: "সব প্রেরণের এলাকা",
  standardEstimate: (area, days) => `${area} অঞ্চলে স্ট্যান্ডার্ড ডেলিভারি · ${days} কর্মদিবস`,
  deliveryFee: price => `ডেলিভারি ${price}`,
  noDelivery: area => `${area} অঞ্চলে ডেলিভারি নেই`,
  otherOffers: (count, price) => `আরও ${count}টি অফার, শুরু ${price} থেকে`,
  oneOtherOffer: price => `আরও ১টি অফার, ${price}`,
  sort: "সাজানোর ধরন", sorts: {
    relevance: "প্রাসঙ্গিকতা", "price-asc": "দাম: কম থেকে বেশি", "price-desc": "দাম: বেশি থেকে কম", rating: "সেরা রেটিং", newest: "নতুন পণ্য"
  },
  page: n => `${n} নম্বর পৃষ্ঠা`, pagination: "ফলাফলের পৃষ্ঠা", previous: "আগের পৃষ্ঠা", next: "পরের পৃষ্ঠা",
  loadMore: "আরও পণ্য দেখুন", loading: "পণ্য লোড হচ্ছে…", retry: "আবার চেষ্টা করুন",
  noMatches: "মিলে যাওয়া পণ্য নেই", changeSearch: "অন্য শব্দ দিয়ে খুঁজুন বা একটি ফিল্টার সরান।",
  searchError: "পণ্যগুলো দেখানো যাচ্ছে না", searchErrorHint: "এই পৃষ্ঠাটি আবার লোড করার চেষ্টা করুন।",
  suggestionError: "সাজেশন পাওয়া যাচ্ছে না। সরাসরি খুঁজতে পারবেন।",
  categoryRoot: "সব বিভাগ"
};

export const storefrontCopy = { en, bn } satisfies Record<Locale, typeof en>;
