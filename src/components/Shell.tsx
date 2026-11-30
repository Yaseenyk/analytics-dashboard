"use client";

import { LazyMotion, MotionConfig, m } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_RANGES, GROUPS, ORBS, SITES, TABS, type Orb } from "@/lib/config";
import { useMeta } from "@/lib/data";
import { FiltersProvider, useFilters } from "@/lib/filters";
import { GA_NEEDS, GSC_TABS } from "@/lib/sections";
import SavedChips, { useRefresh } from "@/components/SavedChips";
import { usePulse, type Live } from "@/lib/pulse";
import { splitPeople } from "@/lib/home";
import { NotificationBell } from "@/views/Alerts";
import { Icon } from "./ui";
import { HelpDot } from "./Term";
import { PopBox, PopProvider } from "./Pop";

const loadMotion = () => import("./motionFeatures").then((r) => r.default);

export function Logo({ className = "h-9 w-9" }: { className?: string }) {
  const id = "lg" + useId().replace(/:/g, "");
  return (
    <svg className={`${className} flex-none`} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-l`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4ADE80" />
          <stop offset="1" stopColor="#4ADE80" />
        </linearGradient>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4ADE80" stopOpacity=".28" />
          <stop offset="1" stopColor="#4ADE80" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="#161438" />
      <rect x=".5" y=".5" width="31" height="31" rx="8.5" fill="none" stroke="#fff" strokeOpacity=".08" />
      <polygon className="logo-area" fill={`url(#${id}-a)`} points="6,21.5 11.5,15.5 15,19 20,9.5 23.5,13 26,10 26,25.5 6,25.5" />
      <polyline className="logo-line" pathLength={1} fill="none" stroke={`url(#${id}-l)`} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" points="6,21.5 11.5,15.5 15,19 20,9.5 23.5,13 26,10" />
      <circle className="logo-glow" cx="26" cy="10" r="4.4" fill="#4ADE80" fillOpacity="0" />
      <circle className="logo-dot" cx="26" cy="10" r="2.2" fill="#4ADE80" />
    </svg>
  );
}

function useTab() {
  const path = usePathname() || "/";
  return TABS.find((t) => t.href === path || (t.href !== "/" && path.startsWith(t.href))) ?? TABS[0];
}

const CHIP = "inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-card pl-3.5 pr-2.5 text-[13px] font-semibold text-ink shadow-[var(--shadow)] hover:border-line2";
/** A list of choices shown in an animated popup. Picking one closes it. */
function Choices({ value, options, onPick }: { value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return (
    <ul className="m-0 list-none space-y-2 p-0">
      {options.map(([v, l]) => (
        <li key={v}>
          <button type="button" onClick={() => onPick(v)} className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4 text-left text-[15px] ${value === v ? "bg-brand/10 font-semibold text-brand" : "bg-fg/[.04] text-ink active:bg-fg/[.08]"}`}>
            {l}
            {value === v && <Icon name="check" className="h-5 w-5" />}
          </button>
        </li>
      ))}
    </ul>
  );
}


/* ------------------------------------------------------------------------------------------------------------------------
 * The "night sky" shell (owner's brief, 30 Nov 2026: like the SpotAI app, made our own).
 *   Sky      a dark teal-to-violet band at the top of every page, in both modes: the date and time (India), a greeting, the page
 *            title, round buttons (light/dark, alerts, all pages), and a heartbeat line that beats once per real person online.
 *   Orbs     round buttons on the sky's curved edge: the parts of this page (Home, Visitors, Google) or the Inbox's three lists.
 *   Filters  site, range and compare, sticky at the top once the sky scrolls away.
 *   Dock     on a phone, a floating bar (Home, Visitors, Google, Inbox) with Refresh as the raised middle button. On a computer
 *            the same links sit in the sky's top row with a Refresh button.
 * ---------------------------------------------------------------------------------------------------------------------- */

/** Light or dark. The class on <html> is set before first paint by the script in layout.tsx; this only flips and saves it. */
function useTheme(): [boolean, () => void] {
  const [light, setLight] = useState(false);
  useEffect(() => { setLight(document.documentElement.classList.contains("light")); }, []);
  const flip = () => {
    const v = !document.documentElement.classList.contains("light");
    document.documentElement.classList.toggle("light", v);
    try { localStorage.setItem("theme", v ? "light" : "dark"); } catch { /* not saved; still switched for this visit */ }
    setLight(v);
  };
  return [light, flip];
}

/** The date and time in India, refreshed every 30 seconds. Empty until mounted, so the static HTML never disagrees with it. */
function useClock() {
  const [t, setT] = useState<{ stamp: string; hello: string } | null>(null);
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", ...o });
      const stamp = `${part({ weekday: "short" })}, ${part({ day: "numeric", month: "short" })} · ${part({ hour: "numeric", minute: "2-digit", hour12: true })}`;
      const h = +part({ hour: "numeric", hour12: false });
      setT({ stamp, hello: h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening" });
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);
  return t;
}

/** Real people on the sites this minute, from our tracker. Asked every 20 seconds (only while the tab is visible). */
function useOnline(): number | null {
  const f = useFilters();
  const params = useMemo(() => ({ site: f.site === "all" ? undefined : f.site }), [f.site]);
  const live = usePulse<Live>("/v/live", params, { poll: 20000 }).data;
  return live ? splitPeople(live.status).people : null;
}

/**
 * The heartbeat: a flat line with one beat per real person online (up to 9), drawn across the bottom of the sky. Flat and quiet
 * when nobody is on. It is the logo's chart line turned into a pulse.
 */
function Heartbeat({ people }: { people: number | null }) {
  const beats = Math.min(9, people ?? 0);
  const W = 600, mid = 30;
  let d = `M0 ${mid}`;
  for (let i = 0; i < beats; i++) {
    const x = ((i + 1) * W) / (beats + 1);
    d += ` L${x - 16} ${mid} L${x - 9} ${mid - 6} L${x - 4} ${mid + 5} L${x} ${mid - 22} L${x + 5} ${mid + 12} L${x + 10} ${mid}`;
  }
  d += ` L${W} ${mid}`;
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-[34px] h-[60px] w-full" viewBox={`0 0 ${W} 60`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="rgba(74,222,128,.2)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
      {beats > 0 && <path key={beats} className="beat-run" d={d} pathLength={1} fill="none" stroke="#4ade80" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

const SKY_BTN = "relative grid h-10 w-10 flex-none place-items-center rounded-full border border-white/[.14] bg-white/[.08] text-[#e8edf3] transition-colors hover:bg-white/[.14]";

/** The sheet with every page, grouped, each with its one-line "what". */
function AllPages({ close }: { close: () => void }) {
  const tab = useTab();
  const block = (title: string, ids: string[]) => (
    <div>
      <p className="m-0 px-1 pb-1.5 pt-3 text-[11.5px] font-semibold uppercase tracking-[.14em] text-brand">{title}</p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {ids.map((id) => {
          const t = TABS.find((x) => x.id === id);
          if (!t) return null;
          const on = tab.id === id;
          return (
            <Link key={id} href={t.href} onClick={close} aria-current={on ? "page" : undefined} className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 transition-colors ${on ? "border-brand/40 bg-brand/10" : "border-line bg-card2 hover:border-line2"}`}>
              <span className={`mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-full ${on ? "bg-brand/20 text-brand" : "bg-fg/[.06] text-mute"}`}><Icon name={t.icon} className="h-[17px] w-[17px]" /></span>
              <span className="min-w-0"><b className="block text-[14.5px] font-semibold text-ink">{t.short}</b><span className="mt-0.5 block text-[12.5px] leading-snug text-dim">{t.what}</span></span>
            </Link>
          );
        })}
      </div>
    </div>
  );
  return (
    <div className="space-y-1">
      {block("Every day", ["home", "watch", "search", "forms", "feedback", "leads"])}
      {block("Your pages", ["fix", "pages", "changes"])}
      {block("Tools", ["jobs", "tools", "help"])}
    </div>
  );
}

/** Refresh for this screen: Google's saved copies when the screen shows them, otherwise a fresh read of our tracker. */
function useRefreshAll() {
  const tab = useTab();
  const r = useRefresh(tab.id);
  const [spin, setSpin] = useState(false);
  const run = async () => {
    setSpin(true);
    if (r.sources.length) await r.refreshAll();
    else window.location.reload();
    setSpin(false);
  };
  return { run, busy: spin || !!r.busy };
}

function Sky() {
  const tab = useTab();
  const clock = useClock();
  const online = useOnline();
  const [light, flip] = useTheme();
  const { run, busy } = useRefreshAll();
  const home = tab.id === "home";
  const orbs = ORBS[tab.group];
  return (
    <header className={`sky relative z-10 -mx-5 px-5 pt-[calc(14px+env(safe-area-inset-top,0px))] sm:-mx-7 sm:px-7 ${orbs ? "pb-[70px]" : "pb-10"}`}>
      <Heartbeat people={online} />
      <div className="relative mx-auto max-w-[1100px]">
        <div className="flex items-center gap-3">
          <Link href="/" className="logo-wrap flex min-w-0 items-center gap-2.5 text-white" aria-label="Analytics home">
            <Logo className="h-[30px] w-[30px]" />
            <span className="truncate text-[16px] font-bold tracking-tight max-[379px]:hidden">Analytics</span>
          </Link>
          <nav aria-label="Main" className="ml-6 hidden items-center gap-1 lg:flex">
            {GROUPS.map((g) => {
              const on = tab.group === g.id;
              return (
                <Link key={g.id} href={g.home} aria-current={on ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-[14px] font-semibold transition-colors ${on ? "bg-white text-[#0c0a24]" : "text-[#c9c7ec] hover:bg-white/[.08] hover:text-white"}`}>{g.label}</Link>
              );
            })}
            <Link href="/jobs/" aria-current={tab.id === "jobs" ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-[14px] font-semibold transition-colors ${tab.id === "jobs" ? "bg-white text-[#0c0a24]" : "text-[#c9c7ec] hover:bg-white/[.08] hover:text-white"}`}>Jobs</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={run} disabled={busy} className="hidden h-10 items-center gap-2 rounded-full bg-[image:var(--grad)] px-4 text-[13.5px] font-bold text-[#0c0a24] disabled:opacity-70 lg:inline-flex">
              <Icon name="refresh" className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />{busy ? "Refreshing" : "Refresh"}
            </button>
            <button type="button" onClick={flip} className={SKY_BTN} aria-label={light ? "Switch to dark" : "Switch to light"} title={light ? "Dark mode" : "Light mode"}>
              <Icon name={light ? "moon" : "sun"} className="h-[18px] w-[18px]" />
            </button>
            <Link href="/jobs/" className={`${SKY_BTN} ${tab.id === "jobs" ? "!border-[#4ade80]/60 !bg-[#4ade80]/20 !text-[#4ade80]" : ""}`} aria-label="Automatic jobs" title="Automatic jobs" aria-current={tab.id === "jobs" ? "page" : undefined}>
              <Icon name="jobs" className="h-[18px] w-[18px]" />
            </Link>
            <NotificationBell className={SKY_BTN} radius={999} />
            <PopBox id="all-pages" title="All pages" radius={999} className={SKY_BTN} label="All pages" render={(close) => <AllPages close={close} />}>
              <Icon name="grid" className="h-[17px] w-[17px]" />
            </PopBox>
          </div>
        </div>

        <div className="mt-5">
          <p className="m-0 h-4 text-[11.5px] font-semibold uppercase tracking-[.16em] text-[#a9a7d6]">{clock?.stamp ?? ""}</p>
          {home ? (
            <>
              <p className="m-0 mt-1.5 h-[23px] text-[17px] font-medium text-[#dcdbf5]">{clock ? `${clock.hello}, Yaseen` : ""}</p>
              <h1 className="m-0 mt-0.5 text-[30px] font-black leading-[1.05] tracking-[-.02em] text-white sm:text-[36px]">{tab.title}</h1>
            </>
          ) : (
            <>
              <h1 key={tab.id} className="m-0 mt-1.5 text-[30px] font-black leading-[1.05] tracking-[-.02em] text-white sm:text-[36px]">{tab.title}</h1>
              <p className="m-0 mt-1.5 max-w-[60ch] text-[13.5px] leading-snug text-[#c2c0e6]">{tab.what}</p>
            </>
          )}
          <p className="m-0 mt-3 inline-flex items-center gap-2 rounded-full bg-white/[.07] py-1 pl-2.5 pr-3 text-[12.5px] font-semibold text-[#dcdbf5]">
            <span className={online ? "live-dot" : "inline-block h-[7px] w-[7px] rounded-full bg-white/30"} />
            {online === null ? "Checking who is online" : online === 0 ? "Nobody on your sites right now" : `${online} ${online === 1 ? "person" : "people"} on your sites right now`}
          </p>
        </div>
      </div>
    </header>
  );
}

/** The round buttons on the curve. Anchors light up as their part of the page scrolls by; paths light up on their page. */
function Orbs({ list }: { list: Orb[] }) {
  const route = usePathname() || "/";
  const [active, setActive] = useState(list[0]?.to ?? "");
  useEffect(() => {
    const anchors = list.filter((o) => o.to.startsWith("#"));
    if (!anchors.length) return;
    setActive(anchors[0].to);
    const els = anchors.map((o) => document.getElementById(o.to.slice(1))).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(`#${vis.target.id}`);
    }, { rootMargin: "-90px 0px -55% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [list, route]);
  const mid = (list.length - 1) / 2;
  return (
    <nav aria-label="Parts of this page" className="relative z-20 -mt-[56px] mb-2">
      <svg className={`pointer-events-none absolute inset-x-0 top-[20px] mx-auto h-[36px] w-full ${list.length <= 3 ? "max-w-[300px]" : "max-w-[560px]"}`} viewBox="0 0 360 36" preserveAspectRatio="none" aria-hidden="true">
        <path d="M18 4 Q180 50 342 4" fill="none" stroke="rgba(74,222,128,.45)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className={`relative mx-auto flex justify-between ${list.length <= 3 ? "max-w-[300px]" : "max-w-[560px]"}`}>
        {list.map((o, i) => {
          const isPath = !o.to.startsWith("#");
          const on = isPath ? route.startsWith(o.to) : active === o.to;
          const dist = mid ? Math.abs(i - mid) / mid : 0;
          const drop = Math.round((1 - dist * dist) * 22);
          const inner = (
            <>
              <span className={`orb grid place-items-center rounded-full transition-all duration-300 ${on ? "orb-on h-[58px] w-[58px]" : "h-[50px] w-[50px]"}`}>
                <Icon name={o.icon} className="h-[21px] w-[21px]" />
              </span>
              <span className={`text-center text-[12px] font-semibold leading-tight ${on ? "text-ink" : "text-mute"}`}>{o.label}</span>
              <span aria-hidden="true" className={`h-[3px] w-6 rounded-full bg-brand transition-opacity ${on ? "opacity-100" : "opacity-0"}`} />
            </>
          );
          const cls = "flex w-[68px] flex-col items-center gap-1.5";
          const style = { transform: `translateY(${drop}px)` };
          return isPath ? (
            <Link key={o.to} href={o.to} aria-current={on ? "page" : undefined} className={cls} style={style}>{inner}</Link>
          ) : (
            <a key={o.to} href={o.to} aria-current={on ? "true" : undefined} className={cls} style={style}
              onClick={(e) => { e.preventDefault(); setActive(o.to); document.getElementById(o.to.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{inner}</a>
          );
        })}
      </div>
    </nav>
  );
}

/** Site, range and compare, plus where the numbers come from. Sticks to the top once the sky has scrolled away. */
function Filters() {
  const tab = useTab();
  const f = useFilters();
  const meta = useMeta();
  const ranges = meta.data?.ranges ?? DEFAULT_RANGES;
  const r = ranges.find((x) => x.id === f.range) ?? ranges[1];
  const chips = !!(GA_NEEDS[tab.id] || GSC_TABS.has(tab.id));
  const [stuck, setStuck] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = () => setStuck(!!ref.current && ref.current.getBoundingClientRect().top <= 1);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  if (tab.filters === "none" && !chips) return null;
  return (
    <div ref={ref} className={`filters sticky top-0 z-30 -mx-5 px-5 pb-2.5 pt-[calc(10px+env(safe-area-inset-top,0px))] sm:-mx-7 sm:px-7 ${stuck ? "is-stuck" : ""}`}>
      <div className="mx-auto max-w-[1100px]">
        {tab.filters !== "none" && (
          <div className="flex flex-wrap items-center gap-2">
            {stuck && <span className="mr-1 hidden text-[14px] font-bold text-ink sm:inline">{tab.short}</span>}
            <PopBox id="pick-site" title="Which site?" radius={999} className={CHIP} label="Choose a site" render={(close) => (
              <Choices value={f.site} options={[["all", "All sites"], ...Object.entries(SITES)]} onPick={(v) => { f.setSite(v); close(); }} />
            )}>
              {f.site === "all" ? "All sites" : SITES[f.site]}
              <Icon name="chevron" className="h-4 w-4 text-dim" />
            </PopBox>
            {tab.filters === "all" && (
              <>
                <PopBox id="pick-range" title="How far back?" radius={999} className={CHIP} label="Choose how far back" render={(close) => (
                  <Choices value={f.range} options={ranges.map((x) => [x.id, x.label] as [string, string])} onPick={(v) => { f.setRange(v); close(); }} />
                )}>
                  {r.label.replace("Last ", "")}
                  <Icon name="chevron" className="h-4 w-4 text-dim" />
                </PopBox>
                <span className="inline-flex items-center gap-1.5">
                  <button type="button" role="switch" aria-checked={f.cmp} onClick={() => f.setCmp(!f.cmp)} className={`inline-flex h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold transition-colors ${f.cmp ? "border-brand/40 bg-brand/10 text-ink" : "border-line bg-card text-mute hover:border-line2"}`}>
                    <span className={`relative h-[16px] w-[28px] rounded-full transition-colors ${f.cmp ? "bg-brand" : "bg-fg/20"}`}><i className={`absolute top-[2px] h-[12px] w-[12px] rounded-full bg-card transition-all ${f.cmp ? "left-[14px]" : "left-[2px]"}`} /></span>
                    Compare
                  </button>
                  <span className="hidden sm:inline-flex"><HelpDot k="compare" /></span>
                </span>
              </>
            )}
          </div>
        )}
        {chips && <SavedChips tab={tab.id} />}
      </div>
    </div>
  );
}

/** The floating bar on a phone: four places and Refresh raised in the middle. */
function Dock() {
  const tab = useTab();
  const { run, busy } = useRefreshAll();
  const [a, b, c, d] = GROUPS;
  const item = (g: (typeof GROUPS)[number]) => {
    const on = tab.group === g.id;
    return (
      <Link key={g.id} href={g.home} aria-current={on ? "page" : undefined} className={`dock-item flex flex-col items-center gap-1 ${on ? "is-on" : ""}`}>
        <m.span className="dock-ic grid h-8 w-12 place-items-center rounded-full" whileTap={{ scale: 0.82 }} transition={{ type: "spring", stiffness: 500, damping: 16 }}><Icon name={g.icon} className="h-[21px] w-[21px]" /></m.span>
        <span className="dock-lb">{g.label}</span>
      </Link>
    );
  };
  return (
    <div className="fixed inset-x-3 z-40 lg:hidden" style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}>
      <nav aria-label="Main" className="dock-pill grid h-[70px] grid-cols-[1fr_1fr_78px_1fr_1fr] items-center pt-1">
        {item(a)}{item(b)}<span />{item(c)}{item(d)}
      </nav>
      <button type="button" onClick={run} disabled={busy} aria-label={busy ? "Refreshing" : "Refresh this screen"} className="absolute left-1/2 top-[-26px] grid h-[60px] w-[60px] -translate-x-1/2 place-items-center rounded-full bg-[image:var(--grad)] text-[#0c0a24] shadow-[0_10px_26px_-6px_rgba(99,102,241,.65)]">
        <Icon name="refresh" className={`h-6 w-6 ${busy ? "animate-spin" : ""}`} />
      </button>
    </div>
  );
}

function Page({ children }: { children: ReactNode }) {
  const path = usePathname();
  return <div key={path} className="stagger mt-4 space-y-6">{children}</div>;
}

export function Shell({ children }: { children: ReactNode }) {
  const route = usePathname();
  const tab = useTab();
  const orbs = ORBS[tab.group];
  useEffect(() => { if (!location.hash) window.scrollTo({ top: 0 }); }, [route]);
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadMotion} strict>
        <FiltersProvider>
          <PopProvider>
            <main className="min-w-0 px-5 pb-[calc(120px+env(safe-area-inset-bottom,0px))] sm:px-7 lg:pb-16">
              <Sky />
              {orbs && <Orbs list={orbs} />}
              <Filters />
              <div className="mx-auto max-w-[1100px]">
                <Page>{children}</Page>
              </div>
            </main>
            <Dock />
          </PopProvider>
        </FiltersProvider>
      </LazyMotion>
    </MotionConfig>
  );
}
