"use client";

import Link from "next/link";
import { useMemo } from "react";
import { n } from "@/lib/derive";
import type { Summary } from "@/lib/pulse";
import { ACCENT, sourceGroups, tint, type Accent, type SourceGroup, type SourceKey } from "@/lib/home";
import { PopBox } from "@/components/Pop";
import { Icon, Sk } from "@/components/ui";

const META: Record<SourceKey, { title: string; accent: Accent; icon: string; what: string }> = {
  chatgpt: { title: "ChatGPT", accent: ACCENT.emerald, icon: "sources", what: "People who clicked a link inside a ChatGPT answer. Searches inside ChatGPT itself cannot be seen." },
  google: { title: "Google search", accent: ACCENT.blue, icon: "search", what: "People who came from a Google search result." },
  bing: { title: "Bing", accent: ACCENT.sky, icon: "search", what: "People who came from a Bing search result." },
  ai: { title: "Other AI", accent: ACCENT.fuchsia, icon: "sources", what: "Gemini, Perplexity, Copilot, Claude and other AI assistants." },
  search: { title: "Other search", accent: ACCENT.indigo, icon: "search", what: "DuckDuckGo, Yahoo, Yandex, Brave and other search engines." },
  direct: { title: "Direct", accent: ACCENT.amber, icon: "live", what: "Typed the address, a bookmark, or an app that hides where the visitor came from." },
  social: { title: "Social", accent: ACCENT.pink, icon: "audience", what: "LinkedIn, X, Reddit, YouTube, WhatsApp, Discord and other social apps." },
  own: { title: "Your sites", accent: ACCENT.violet, icon: "overview", what: "A link on one of your other sites." },
  other: { title: "Other websites", accent: ACCENT.orange, icon: "pages", what: "Any other website, an email or an ad." },
};

function Sheet({ g, total, days }: { g: SourceGroup; total: number; days: number }) {
  const m = META[g.key];
  return (
    <div>
      <p className="m-0 text-[15px] leading-relaxed text-mute"><b className="text-[28px] text-ink">{n(g.n)}</b> {g.n === 1 ? "visit" : "visits"} by real people in the last {days} days{total ? `, ${Math.round((100 * g.n) / total)}% of all arrivals` : ""}. {m.what}</p>
      {g.hosts.length > 0 && (
        <ul className="m-0 mt-4 list-none p-0">
          {g.hosts.map((h) => (
            <li key={h.host} className="flex items-baseline justify-between gap-3 border-t border-white/[.06] py-2.5 first:border-t-0"><span className="min-w-0 truncate text-[14px]">{h.host}</span><b className="font-mono text-[13px]">{n(h.n)}</b></li>
          ))}
        </ul>
      )}
      <Link href="/sources/" className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-brand/10 text-[14px] font-semibold text-brand">See every source</Link>
    </div>
  );
}

/** One row of tappable source boxes for the chosen range and site, from our own tracker (real people only, bots left out). */
export function WatchSources({ sum, days }: { sum: Summary | null; days: number }) {
  const groups = useMemo(() => (sum ? sourceGroups(sum.kinds, sum.hosts) : null), [sum]);
  const total = groups ? groups.reduce((a, g) => a + g.n, 0) : 0;
  if (!groups) return <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">{Array.from({ length: 6 }, (_, i) => <Sk key={i} w="100%" h={84} />)}</div>;
  // the big four always show; the rest only when they have visits
  const shown = groups.filter((g) => ["chatgpt", "google", "bing", "direct"].includes(g.key) || g.n > 0);
  return (
    <section aria-label="Where visitors came from" className="space-y-2">
      <div className="flex items-baseline justify-between gap-3 px-1"><h2 className="m-0 text-[15px] font-semibold tracking-tight">Where real people came from</h2><span className="text-[12px] text-dim">{n(total)} arrivals</span></div>
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 xl:grid-cols-9">
        {shown.map((g) => {
          const m = META[g.key];
          return (
            <div key={g.key} style={tint(m.accent)} className="min-w-0">
              <PopBox id={`src-${g.key}`} title={m.title} radius={14} className="tint card w-full !p-3" label={`${m.title}: ${g.n} visits`} render={() => <Sheet g={g} total={total} days={days} />}>
                <span className="tint-ink flex items-center gap-1 text-[12px] font-semibold"><Icon name={m.icon} className="h-[13px] w-[13px] flex-none" /><span className="truncate">{m.title}</span></span>
                <span className="mt-1.5 block text-[22px] font-semibold leading-none tracking-tight">{n(g.n)}</span>
                <span className="mt-1.5 block truncate text-[11px] text-dim">{total ? `${Math.round((100 * g.n) / total)}%` : "–"}</span>
              </PopBox>
            </div>
          );
        })}
      </div>
    </section>
  );
}
