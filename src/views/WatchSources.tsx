"use client";

import { n } from "@/lib/derive";
import type { Summary } from "@/lib/pulse";
import { sources } from "@/lib/numbers";
import { Sk } from "@/components/ui";
import { Grid, Section, Tile, Why } from "./homekit";

/**
 * Where real people came from, from our own tracker (bots left out), two boxes across on a phone. ChatGPT, Google, Bing, other
 * AI, direct and social always show; the smaller groups are one line underneath. The boxes and that line add up to every arrival.
 */
export function WatchSources({ sum, days }: { sum: Summary | null; days: number }) {
  const s = sources(sum);
  const tr = `Our tracker · ${days} days`;
  if (!s) return <Section title="Where real people came from"><Grid cols={3}>{Array.from({ length: 6 }, (_, i) => <Sk key={i} w="100%" h={120} />)}</Grid></Section>;
  const pc = (x: number) => (s.total ? `${Math.round((100 * x) / s.total)}% of arrivals` : "");
  const rest = [["other search engines", s.otherSearch], ["your other sites", s.own], ["other websites and email", s.other]] as const;
  return (
    <Section title="Where real people came from" note={`${n(s.total)} arrivals`} id="w-src">
      <Grid cols={3}>
        <Tile icon="sources" title="ChatGPT" value={n(s.chatgpt)} sub={`Links in ChatGPT answers · ${pc(s.chatgpt)}`} src={tr} />
        <Tile icon="search" title="Google search" value={n(s.google)} sub={`Google results · ${pc(s.google)}`} src={tr} />
        <Tile icon="search" title="Bing" value={n(s.bing)} sub={`Bing results · ${pc(s.bing)}`} src={tr} />
        <Tile icon="sources" title="Other AI" value={n(s.otherAi)} sub={`Gemini, Perplexity, Copilot, Claude · ${pc(s.otherAi)}`} src={tr} />
        <Tile icon="live" title="Direct" value={n(s.direct)} sub={`Typed, bookmarked, or an app that hides it · ${pc(s.direct)}`} src={tr} />
        <Tile icon="audience" title="Social" value={n(s.social)} sub={`LinkedIn, X, Reddit, YouTube, WhatsApp · ${pc(s.social)}`} src={tr} />
      </Grid>
      <Why>
        Also {rest.map(([l, v]) => `${l} ${n(v)}`).join(", ")}. An arrival is a page opened from outside the site. Google here counts real people who arrived; Search Console counts clicks (repeat clicks included) and runs 2 to 3 days behind, so the two differ a little.
      </Why>
    </Section>
  );
}
