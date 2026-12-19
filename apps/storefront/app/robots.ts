import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/cart", "/checkout", "/sign-in", "/orders", "/notifications", "/vendor", "/backoffice", "/search"] }, sitemap: "https://rish.bd/sitemap.xml" };
}
