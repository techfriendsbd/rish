import { expect, test } from "vitest";
import { buildMatcher } from "../packages/rish/src/storefront/match";
import { poisha, readQuery, searchHref } from "../packages/rish/src/storefront/query";

test("search accepts Bangla prices and preserves independent URL controls", () => {
  const query = readQuery(new URLSearchParams("q=ফোন&min=২৪৯০.২৫&brand=example&cod=1&sort=price-desc&page=2"));
  expect(poisha(query.min)).toBe(249025);
  expect(readQuery(new URL(searchHref("/search", { ...query, brand: undefined }), "https://rish.bd").searchParams))
    .toEqual({ q: "ফোন", min: "2490.25", cod: "1", sort: "price-desc", page: "2" });
  expect(readQuery({ sort: "unknown", page: "-6", category: ["two", "values"], area: "constructor", cod: "false" }))
    .toEqual({ area: "constructor" });
});

test("relevance ranks exact names above typos and expands bilingual synonyms in a longer query", () => {
  const name = "Photon Smartphone";
  expect(buildMatcher("Photon Smartphone")(name, [])).toBeGreaterThan(buildMatcher("Photon Smartphnoe")(name, []));
  expect(buildMatcher("Photon Smartphnoe")(name, [])).toBeGreaterThan(0);
  expect(buildMatcher("Photon মোবাইল")(name, [])).toBeGreaterThan(0);
  expect(buildMatcher("ph sma", true)(name, [])).toBe(0);
  expect(buildMatcher("photon sma", true)(name, [])).toBeGreaterThan(0);
  expect(buildMatcher("television")(name, [])).toBe(0);
});
