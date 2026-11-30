"use client";

import { useMemo } from "react";
import { useGA } from "@/lib/data";
import { hasGA } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { daysFor, usePulse, type Goals, type Summary } from "@/lib/pulse";
import { Banner } from "@/components/ui";
import QuickBoxes from "./QuickBoxes";
import HomeKpis from "./HomeKpis";
import OwnerTiles from "./OwnerTiles";
import { IndexingSection, SiteIndexTable } from "./HomeIndex";
import { useGaMemo } from "./kit";

function GaBanner() {
  const f = useFilters();
  const ga = useGA(f.range).data;
  const stale = ga?.staleSince;
  const { v } = useGaMemo((ga) => !hasGA(ga));
  if (ga?.idle) return <Banner><b>No Google Analytics numbers are saved yet.</b> Tap Refresh under Google Analytics to load them. They are then kept, so opening the dashboard costs nothing.</Banner>;
  if (ga?.down) return <Banner><b>Google Analytics is not answering right now.</b> Visitor numbers will appear by themselves once it does. Search Console, Bing and Live still show.</Banner>;
  if (stale) return <Banner><b>Google Analytics is not answering right now.</b> These visitor numbers are from {new Date(stale).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. They update by themselves when Google answers again.</Banner>;
  return v ? <Banner><b>Google is still processing the new tags.</b> Visitor numbers appear about a day after a tag goes live. Live visitors and Search Console show meanwhile.</Banner> : null;
}

/**
 * Home, phone first: three live boxes, the four big numbers and the tracker card, Google indexing only, the owner's own numbers,
 * then pages in Google site by site. The tracker's summary and goals are asked for once here and shared by every block
 * (no polling; the tracker Worker only recalculates when new data arrived, inside its daily read allowance).
 */
export default function Overview() {
  const f = useFilters();
  const params = useMemo(() => ({ days: daysFor(f.range), site: f.site === "all" ? undefined : f.site }), [f.range, f.site]);
  const sum = usePulse<Summary>("/v/summary", params).data;
  const goals = usePulse<Goals>("/v/goals", params).data;
  return (
    <>
      <QuickBoxes sum={sum} />
      <GaBanner />
      <HomeKpis sum={sum} goals={goals} />
      <IndexingSection />
      <OwnerTiles sum={sum} goals={goals} />
      <SiteIndexTable />
    </>
  );
}
