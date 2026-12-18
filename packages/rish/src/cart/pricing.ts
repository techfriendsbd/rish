import type { QuoteInput } from "./contracts";
import type { PricingSettings } from "./settings";

export type PricingLine = { offerId: string; shopId: string; quantity: number; unitPoisha: number };
export type VoucherResult = { code: string; reason?: "unknownVoucher" | "voucherScope" | "voucherMinimum" | "voucherDuplicate" };

type Discount = PricingSettings["vouchers"][string]["discount"];
function discountFor(discount: Discount, base: number, cap = base) {
  if (discount.type === "fixed") return Math.min(base, discount.poisha, cap);
  const rounded = Number(BigInt(base) * BigInt(discount.basisPoints) / 1_000_000n) * 100;
  return Math.min(rounded, Math.floor(Math.min(cap, discount.capPoisha ?? cap) / 100) * 100);
}

// Assign remainder poisha to the largest fractional shares, using shop IDs for stable ties.
function allocate(amount: number, weights: { shopId: string; weight: number }[]) {
  const base = weights.reduce((sum, row) => sum + BigInt(row.weight), 0n);
  if (!amount || !base) return new Map<string, number>();
  const shares = weights.filter(row => row.weight > 0).map(({ shopId, weight }) => {
    const numerator = BigInt(amount) * BigInt(weight);
    return { shopId, poisha: Number(numerator / base), remainder: numerator % base };
  }).sort((a, b) => a.remainder === b.remainder ? a.shopId.localeCompare(b.shopId) : a.remainder > b.remainder ? -1 : 1);
  const spare = amount - shares.reduce((sum, row) => sum + row.poisha, 0);
  return new Map(shares.map((row, index) => [row.shopId, row.poisha + Number(index < spare)]));
}

export function priceCart(lines: PricingLine[], input: QuoteInput, settings: PricingSettings) {
  const subtotals = new Map<string, number>();
  for (const line of lines) subtotals.set(line.shopId, (subtotals.get(line.shopId) ?? 0) + line.quantity * line.unitPoisha);
  const area = Object.hasOwn(settings.areas, input.area) ? settings.areas[input.area] : undefined;
  const groups = [...subtotals].map(([shopId, subtotalPoisha]) => {
    const coverage = settings.shopCoverage[shopId];
    const standard = area?.standardDays && (!coverage || coverage.standard.includes(input.area)) ? area.standardDays : null;
    const express = standard && area?.expressDays && (!coverage || coverage.express.includes(input.area)) ? area.expressDays : null;
    const freeStandardRemainingPoisha = Math.max(0, settings.freeStandardFromPoisha - subtotalPoisha);
    return { shopId, subtotalPoisha, standardDays: standard, expressDays: express, freeStandardRemainingPoisha,
      standardFeePoisha: standard ? (freeStandardRemainingPoisha ? settings.standardFeePoisha : 0) : null,
      shopDiscountPoisha: 0, platformDiscountPoisha: 0 };
  });
  const voucherResults: VoucherResult[] = input.vouchers.map(code => ({ code }));
  const vouchers = input.vouchers.map(code => Object.hasOwn(settings.vouchers, code) ? settings.vouchers[code] : undefined);
  const claimedShops = new Set<string>();
  let claimedPlatform = false;
  // Shop discounts always run first. Platform weights use eligible merchandise after shop discounts.
  for (const scope of ["shop", "platform"] as const) {
    vouchers.forEach((voucher, index) => {
      if (!voucher) { voucherResults[index].reason = "unknownVoucher"; return; }
      if (voucher.scope !== scope) return;
      const eligible = groups.filter(group => !voucher.shopIds || voucher.shopIds.includes(group.shopId));
      const weights = eligible.map(group => ({ shopId: group.shopId, weight: group.subtotalPoisha - group.shopDiscountPoisha }));
      const base = weights.reduce((sum, row) => sum + row.weight, 0);
      const shopId = eligible[0]?.shopId;
      if (!eligible.length) voucherResults[index].reason = "voucherScope";
      else if (scope === "shop" ? claimedShops.has(shopId) : claimedPlatform) voucherResults[index].reason = "voucherDuplicate";
      else if (base < voucher.minimumPoisha || !base) voucherResults[index].reason = "voucherMinimum";
      else if (scope === "shop") {
        claimedShops.add(shopId);
        eligible[0].shopDiscountPoisha = discountFor(voucher.discount, base);
      } else {
        claimedPlatform = true;
        const shares = allocate(discountFor(voucher.discount, base), weights);
        eligible.forEach(group => { group.platformDiscountPoisha = shares.get(group.shopId) ?? 0; });
      }
    });
  }

  const sum = (key: "subtotalPoisha" | "standardFeePoisha" | "shopDiscountPoisha" | "platformDiscountPoisha") =>
    groups.reduce((total, group) => total + (group[key] ?? 0), 0);
  const standardReason = !area ? "area" : groups.some(group => !group.standardDays) ? "coverage" : null;
  const expressReason = standardReason ?? (!area?.expressDays || groups.some(group => !group.expressDays) ? "coverage" : null);
  const subtotalPoisha = sum("subtotalPoisha");
  const shopDiscountPoisha = sum("shopDiscountPoisha");
  const platformDiscountPoisha = sum("platformDiscountPoisha");
  const merchandise = subtotalPoisha - shopDiscountPoisha - platformDiscountPoisha;
  const standardFeePoisha = standardReason ? null : sum("standardFeePoisha");
  const deliveryReason = input.speed === "express" ? expressReason : standardReason;
  const expressPoisha = groups.length && input.speed === "express" && !deliveryReason ? settings.expressSurchargePoisha : 0;
  const beforePayment = merchandise + (standardFeePoisha ?? 0) + expressPoisha;
  const codReason = !settings.enabledPayments.includes("cod") ? "disabled" : !area?.cod ? "coverage" :
    (deliveryReason ? "delivery" : beforePayment < settings.codMinPoisha || beforePayment > settings.codMaxPoisha ? "orderLimit" : null);
  const paymentReason = input.payment === "cod" ? codReason : settings.enabledPayments.includes(input.payment) ? null : "disabled";
  const codPoisha = groups.length && input.payment === "cod" && !codReason ? settings.codFeePoisha : 0;
  const promotion = settings.promotions[input.payment];
  const promotionPoisha = !paymentReason && !deliveryReason && promotion ?
    discountFor(promotion.discount, merchandise, promotion.capPoisha) : 0;
  const grossWeights = groups.map(group => ({ shopId: group.shopId, weight: group.subtotalPoisha }));
  const netWeights = groups.map(group => ({ shopId: group.shopId, weight: group.subtotalPoisha - group.shopDiscountPoisha - group.platformDiscountPoisha }));
  const expressShares = allocate(expressPoisha, grossWeights);
  const codShares = allocate(codPoisha, grossWeights);
  const promotionShares = allocate(promotionPoisha, netWeights);
  const totalPoisha = deliveryReason || paymentReason ? null : beforePayment + codPoisha - promotionPoisha;

  return {
    input, voucherResults, standardReason, expressReason, codReason, deliveryReason, paymentReason,
    subtotalPoisha, standardFeePoisha, expressPoisha, codPoisha, shopDiscountPoisha,
    platformDiscountPoisha, promotionPoisha, totalPoisha,
    groups: groups.map(group => {
      const expressPoisha = expressShares.get(group.shopId) ?? 0;
      const codPoisha = codShares.get(group.shopId) ?? 0;
      const promotionPoisha = promotionShares.get(group.shopId) ?? 0;
      return { ...group, expressPoisha, codPoisha, promotionPoisha,
        estimatedBusinessDays: input.speed === "express" ? (expressReason ? null : group.expressDays) : group.standardDays,
        totalPoisha: totalPoisha === null ? null : group.subtotalPoisha + (group.standardFeePoisha ?? 0) + expressPoisha + codPoisha -
          group.shopDiscountPoisha - group.platformDiscountPoisha - promotionPoisha };
    })
  };
}
