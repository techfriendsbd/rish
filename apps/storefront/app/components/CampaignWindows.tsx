"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { formatDate, formatNumber, type Locale } from "@rish/core/i18n";
import { storefrontCopy } from "@rish/core/storefront/copy";
import type { CampaignSchedule } from "@rish/core/storefront/campaigns";

function timeLeft(ms: number, locale: Locale) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const format = (n: number) => formatNumber(n, locale, { minimumIntegerDigits: 2, useGrouping: false });
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(format).join(":");
}

export function CampaignWindows({ locale, schedule, productSlots, compact = false }: {
  locale: Locale; schedule: CampaignSchedule; productSlots: Record<string, ReactNode>; compact?: boolean;
}) {
  const copy = storefrontCopy[locale];
  const router = useRouter();
  const [clock, setClock] = useState({ source: schedule.serverNow, now: schedule.serverNow, publicIds: schedule.campaigns.map(c => c.id) });
  const [needsRetry, setNeedsRetry] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const now = clock.source === schedule.serverNow ? clock.now : schedule.serverNow;
  const active = schedule.campaigns.filter(campaign => campaign.endsAt > now &&
    (clock.source !== schedule.serverNow || clock.publicIds.includes(campaign.id)));

  useEffect(() => {
    let serverNow = schedule.serverNow;
    let measured = performance.now();
    let nextChangeAt = schedule.nextChangeAt;
    let publicIds = schedule.campaigns.map(c => c.id);
    let request: AbortController | undefined;
    let failed = false;

    function tick() {
      const now = serverNow + performance.now() - measured;
      setClock({ source: schedule.serverNow, now, publicIds });
      if (!failed && nextChangeAt !== null && now >= nextChangeAt && !request) void synchronize();
    }

    let timer: number | undefined;
    function updateTimer() {
      window.clearInterval(timer);
      if (nextChangeAt !== null) timer = window.setInterval(tick, 250);
    }

    async function synchronize() {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      try {
        const res = await fetch("/api/campaigns", { signal: controller.signal });
        if (!res.ok) throw new Error("Campaign clock unavailable");
        const fresh: CampaignSchedule = await res.json();
        serverNow = fresh.serverNow;
        measured = performance.now();
        publicIds = fresh.campaigns.map(c => c.id);
        nextChangeAt = fresh.nextChangeAt;
        failed = false;
        setNeedsRetry(false);
        if (JSON.stringify(fresh.campaigns) !== JSON.stringify(schedule.campaigns)) router.refresh();
      } catch {
        if (controller.signal.aborted) return;
        failed = true;
        setNeedsRetry(true);
      } finally {
        request = undefined;
      }
      updateTimer();
      tick();
    }

    function onVisible() {
      if (!document.hidden) void synchronize();
    }

    void synchronize();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      window.clearInterval(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [attempt, router, schedule]);

  return <>
    {active.length === 0 && !needsRetry && <p className={compact ? "store-no-deals" : "store-state"}>{copy.noDeals}</p>}
    {active.map(campaign => <section className="store-campaign" data-kind={campaign.kind} key={campaign.id}>
      <div className="store-campaign-copy">
        {campaign.fixture && <p className="store-campaign-fixture">{copy.sampleCampaign}</p>}
        <h2>{campaign.kind === "flash" ? <>{copy.flash} <span aria-hidden>·</span> </> : null}{campaign.title[locale]}</h2>
        <p>{campaign.description[locale]}</p>
        <p className="store-countdown">
          <span className="visually-hidden">{copy.endsAt} {formatDate(campaign.endsAt, locale, { dateStyle: "medium", timeStyle: "short" })}</span>
          <span aria-hidden>{copy.endsIn} <b>{timeLeft(campaign.endsAt - now, locale)}</b></span>
        </p>
      </div>
      {productSlots[campaign.id]}
    </section>)}
    {needsRetry && <div className="store-inline-error"><p role="status">{copy.campaignError}</p>
      <button className="store-secondary" onClick={() => setAttempt(n => n + 1)}>{copy.retry}</button>
    </div>}
  </>;
}
