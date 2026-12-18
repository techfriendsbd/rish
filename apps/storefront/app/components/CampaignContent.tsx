import { ProductCards } from "./ProductCards";
import { CampaignWindows } from "./CampaignWindows";
import type { CampaignSchedule } from "@rish/core/storefront/campaigns";
import type { ProductCardData } from "@rish/core/storefront/search";
import type { Locale } from "@rish/core/i18n";

export function CampaignContent({ schedule, featured, locale, area, compact = false }: {
  schedule: CampaignSchedule; featured: ProductCardData[]; locale: Locale; area: string; compact?: boolean;
}) {
  const byId = new Map(featured.map(card => [card.id, card]));
  const productSlots = Object.fromEntries(schedule.campaigns.map(campaign => {
    const cards = campaign.productIds.flatMap(id => { const card = byId.get(id); return card ? [card] : []; });
    return [campaign.id, cards.length ? <ProductCards cards={cards} locale={locale} area={area} /> : null];
  }));
  return <CampaignWindows locale={locale} schedule={schedule} productSlots={productSlots} compact={compact} />;
}
