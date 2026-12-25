// yaseen-mcp: one MCP server (Streamable HTTP, stateless) for the owner's analytics and portfolio, so Claude, Gemini,
// ChatGPT, Cursor or any MCP client can ask about the sites in plain words.
//
// It only reads data that already exists:
//   - Google Search Console, Google Analytics, Bing and the nightly Google index check: the saved copies the analytics
//     dashboard publishes at analytics-api (/data/*.json). No call to Google is made here.
//   - Our own visit tracker (Pulse): /v/summary, /v/live, /v/goals, /v/insights are open; /v/leads (form submissions)
//     and /v/feed (one visit at a time) need the owner's dashboard key, which the client sends and this server passes on.
//   - The change log the dashboard shows under "What worked".
//   - The portfolio: forwarded to the portfolio concierge's own MCP server, so its answers stay grounded in that corpus.
//
// The key: send it as `Authorization: Bearer <key>` or put `?key=<key>` on the URL (for apps that cannot set headers).
// Without a key every tool works except form_submissions and recent_visits. The key is never stored or logged here.

const API = "https://analytics-api.yaseenyk.workers.dev/data";
const PULSE = "https://pulse.yaseenyk.workers.dev";
const DASH = "https://analytics.streamerosai.com";
const PORTFOLIO_MCP = "https://yaseen-concierge.yaseenyk.workers.dev/mcp";

const SITES = {
  "streamerosai.com": "streamerOS",
  "yk.streamerosai.com": "Portfolio",
  "fitrank.streamerosai.com": "FitRank",
  "campus.streamerosai.com": "DefendIt",
  "spotai.streamerosai.com": "SpotAI",
  "tools.streamerosai.com": "Dev Tools",
  "indiansolar.streamerosai.com": "Solar Guide",
  "calc.streamerosai.com": "Money Calcs",
  "images.streamerosai.com": "Image Tools",
  "math.streamerosai.com": "Math Calcs",
  "exams.streamerosai.com": "Exam Dates",
  "esport.streamerosai.com": "Esports Hub",
  "sable.streamerosai.com": "Sable",
};
const HOSTS = Object.keys(SITES);

/* ------------------------------------------------------------------ helpers ------------------------------------------------ */

const SITE_ARG = { type: "string", description: `A site: its host (e.g. esport.streamerosai.com) or name (e.g. "Esports Hub"). Leave out for all sites. Sites: ${HOSTS.map((h) => `${SITES[h]} (${h})`).join(", ")}.` };
const RANGE_ARG = { type: "string", enum: ["7d", "28d", "3m"], description: "Date range. Default 28d. Search Console runs about 2 days behind." };
const DAYS_ARG = { type: "integer", minimum: 1, maximum: 90, description: "Days back, 1 to 90 (the tracker keeps 90). Default 28." };

/** A host from a host, a URL or a site name; null for all sites. Throws on an unknown site. */
function siteOf(v) {
  if (v === undefined || v === null || String(v).trim() === "" || /^all( sites)?$/i.test(String(v).trim())) return null;
  const t = String(v).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  if (SITES[t]) return t;
  const byName = HOSTS.find((h) => SITES[h].toLowerCase() === t || h.split(".")[0] === t);
  if (byName) return byName;
  throw new Error(`Unknown site "${v}". Use one of: ${HOSTS.join(", ")}.`);
}
const days = (v, d = 28) => Math.max(1, Math.min(90, Math.round(Number(v) || d)));
const range = (v) => (["7d", "28d", "3m"].includes(v) ? v : "28d");
const limit = (v, d, max) => Math.max(1, Math.min(max, Math.round(Number(v) || d)));
const r1 = (x) => Math.round(x * 10) / 10;

const cache = new Map();
/** GET JSON with a short in-memory cache (per Worker instance), so one conversation asking several questions reads once. */
let ENV = {};
/** Our own Workers are reached through service bindings: Cloudflare refuses a Worker calling another Worker of the same
    account over its workers.dev address (it answers 404). Everything else goes out with a normal fetch. */
const via = (url) => (url.startsWith(API) ? ENV.API : url.startsWith(PULSE) ? ENV.PULSE : url.startsWith(PORTFOLIO_MCP) ? ENV.CONCIERGE : null);
const go = (url, init) => { const b = via(url); return b ? b.fetch(new Request(url, init)) : fetch(url, init); };
async function getJson(url, headers = {}, ttl = 60_000) {
  const k = url + (headers.Authorization ? "|k" : "");
  const hit = cache.get(k);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const r = await go(url, { headers: { accept: "application/json", ...headers } });
  if (r.status === 401) throw new Error("The dashboard key was refused. Check it, or ask without the private tools.");
  if (!r.ok) throw new Error(`The data source answered HTTP ${r.status} for ${url.replace(/\?.*/, "")}.`);
  const v = await r.json();
  cache.set(k, { t: Date.now(), v });
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return v;
}
const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v)); return p.toString(); };
const pulse = (path, params, key) => getJson(`${PULSE}${path}?${qs(params)}`, key ? { Authorization: `Bearer ${key}` } : {}, 30_000);
const need = (key) => { if (!key) throw new Error("This tool shows names, emails and single visits, so it needs your dashboard key (the same one you enter on the dashboard). Add it to the server URL as ?key=YOUR_KEY or as an Authorization: Bearer header."); };

/** Merge Search Console rows across properties: [key, clicks, impressions, ctr, position] summed with an impression-weighted position. */
function gscMerge(props, kind) {
  const m = new Map();
  for (const p of props) for (const r of p[kind] || []) {
    const o = m.get(r[0]) || { k: r[0], c: 0, i: 0, pw: 0 };
    o.c += +r[1]; o.i += +r[2]; o.pw += +r[4] * +r[2];
    m.set(r[0], o);
  }
  return [...m.values()].map((o) => ({ [kind === "pages" ? "page" : kind === "queries" ? "query" : "key"]: o.k, clicks: o.c, impressions: o.i, ctr: o.i ? r1((100 * o.c) / o.i) : 0, position: o.i ? r1(o.pw / o.i) : null }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}
function gscTotals(props, prev) {
  let c = 0, i = 0, pw = 0;
  for (const p of props) { const t = prev ? p.totalPrev : p.total; if (!t) continue; c += +t[0]; i += +t[1]; pw += +t[3] * +t[1]; }
  return { clicks: c, impressions: i, ctr: i ? r1((100 * c) / i) : 0, position: i ? r1(pw / i) : null };
}

/** Where a visit came from, grouped the way the dashboard groups it (ChatGPT links arrive as "other" from chatgpt.com). */
function sourceGroups(kinds, hosts) {
  const group = { search: "search", direct: "direct", social: "social", own: "own sites", other: "other", email: "other", paid: "other", ai: "other AI" };
  const out = {};
  for (const k of kinds) if (k.ref_kind !== "internal") out[group[k.ref_kind] || "other"] = (out[group[k.ref_kind] || "other"] || 0) + k.n;
  for (const h of hosts) {
    const from = group[h.ref_kind] || "other";
    let to = null;
    if (/chatgpt|openai/i.test(h.ref_host)) to = "ChatGPT";
    else if (/perplexity|gemini\.google|claude\.ai|copilot|deepseek|grok|meta\.ai|you\.com|phind|poe\.com/i.test(h.ref_host)) to = "other AI";
    else if (h.ref_kind === "search" && /google/i.test(h.ref_host)) to = "Google";
    else if (h.ref_kind === "search" && /bing/i.test(h.ref_host)) to = "Bing";
    if (!to || to === from || h.ref_kind === "internal") continue;
    const moved = Math.min(out[from] || 0, h.n);
    out[from] = (out[from] || 0) - moved; out[to] = (out[to] || 0) + moved;
  }
  return Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]));
}
const peopleOf = (rows, s) => { const r = (rows || []).find((x) => x.status === s); return r ? r.people ?? r.n ?? r.hits ?? 0 : 0; };

/* -------------------------------------------------------------------- tools ------------------------------------------------ */

const TOOLS = [
  {
    name: "list_sites",
    description: "The owner's websites (name, host, address) and what data each tool below can answer. Start here if unsure.",
    inputSchema: { type: "object", properties: {} },
    run: async () => ({
      sites: HOSTS.map((h) => ({ name: SITES[h], host: h, url: `https://${h}/` })),
      dashboard: DASH,
      data: {
        search_console: "Google search clicks, impressions, click rate, position, top searches and pages (saved copy, about 2 days behind).",
        google_index: "How many sitemap pages Google has indexed, and every page that is not, with Google's reason (nightly URL Inspection).",
        bing: "Bing clicks, impressions and top searches.",
        google_analytics: "GA4 sessions, users, top pages, channels, countries, devices, events.",
        visitors: "Our own tracker: real people (bots left out), visits, sources incl. ChatGPT, top pages, countries, devices, people per day.",
        live_now: "Real people on the sites this minute.",
        goals: "Downloads, form sends, WhatsApp/email/phone taps, app-store and product clicks.",
        site_problems: "Script errors, broken pages, dead taps, slow taps, layout jumps, abandoned forms, speed by network.",
        changes_log: "Every deliberate change made to the sites and what it was expected to do.",
        form_submissions: "Forms people sent (needs the dashboard key).",
        recent_visits: "Single visits, newest first (needs the dashboard key).",
        portfolio: "portfolio_search, portfolio_products, portfolio_availability: Yaseen Khatib's work, products and availability.",
      },
    }),
  },
  {
    name: "search_console",
    description: "Google Search Console for one site or all: clicks, impressions, click rate and average position for the range and the range before, then the top searches and top pages. Optional `contains` filters searches and pages by text.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, range: RANGE_ARG, contains: { type: "string", description: "Only searches and pages containing this text." }, limit: { type: "integer", minimum: 1, maximum: 100, description: "Rows per list. Default 15." } } },
    run: async (a) => {
      const site = siteOf(a.site), rg = range(a.range), n = limit(a.limit, 15, 100);
      const g = await getJson(`${API}/gsc-${rg}.json`);
      const props = Object.entries(g.search || {}).filter(([p, v]) => v && v.ok && (!site || p === `https://${site}/`)).map(([, v]) => v);
      const t = String(a.contains || "").toLowerCase();
      const f = (rows, key) => (t ? rows.filter((r) => String(r[key]).toLowerCase().includes(t)) : rows);
      const queries = f(gscMerge(props, "queries"), "query"), pages = f(gscMerge(props, "pages"), "page");
      const perSite = site ? undefined : HOSTS.map((h) => { const p = g.search?.[`https://${h}/`]; return p?.ok ? { site: SITES[h], ...gscTotals([p], false) } : null; }).filter(Boolean).sort((x, y) => y.clicks - x.clicks);
      return { site: site ? SITES[site] : "All sites", range: rg, from: g.startDate, to: g.endDate, savedAt: g.generatedAt, totals: gscTotals(props, false), previousPeriod: gscTotals(props, true), perSite, topSearches: { count: queries.length, rows: queries.slice(0, n) }, topPages: { count: pages.length, rows: pages.slice(0, n) } };
    },
  },
  {
    name: "google_index",
    description: "Google's index for one site or all, from the nightly URL Inspection check of every sitemap page: pages in Google, pages not in Google split by Google's reason, and the list of pages that are not indexed.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, list: { type: "boolean", description: "Include the not-indexed page list (default true for one site, false for all)." }, limit: { type: "integer", minimum: 1, maximum: 300, description: "Most pages to list. Default 60." } } },
    run: async (a) => {
      const site = siteOf(a.site), n = limit(a.limit, 60, 300);
      const h = await getJson(`${API}/health.json`);
      const hosts = site ? [site] : HOSTS;
      const showList = a.list === undefined ? !!site : !!a.list;
      const sites = hosts.map((host) => {
        const s = h.index?.[host];
        if (!s) return { site: SITES[host], checked: false };
        const row = { site: SITES[host], host, sitemapPages: s.inspected, inGoogle: s.indexed, byGoogleReason: s.byState };
        if (showList) row.notIndexed = (s.urls || []).slice(0, n).map((u) => ({ url: u[0], reason: u[1], lastCrawled: u[2] || null }));
        return row;
      });
      const tot = sites.reduce((o, s) => ({ sitemapPages: o.sitemapPages + (s.sitemapPages || 0), inGoogle: o.inGoogle + (s.inGoogle || 0) }), { sitemapPages: 0, inGoogle: 0 });
      return { checkedAt: h.indexAt, note: "'Crawled - currently not indexed' means Google read the page and chose not to keep it; 'Discovered' means it knows the page but has not crawled it; 'URL is unknown to Google' means it has never seen it.", totals: tot, sites };
    },
  },
  {
    name: "bing",
    description: "Bing Webmaster Tools for one site or all: clicks, impressions, click rate, position and top searches (Bing reports with a delay).",
    inputSchema: { type: "object", properties: { site: SITE_ARG, limit: { type: "integer", minimum: 1, maximum: 50 } } },
    run: async (a) => {
      const site = siteOf(a.site), n = limit(a.limit, 15, 50);
      const b = await getJson(`${API}/bing-28d.json`);
      const all = b.sites || b.search || b;
      const bare = (k) => k.replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/^www\./, "");
      const pick = Object.entries(all).filter(([k, v]) => v && typeof v === "object" && (!site || bare(k) === site));
      return { site: site ? SITES[site] : "All sites", savedAt: b.generatedAt, data: pick.slice(0, site ? 1 : 20).map(([k, v]) => ({ property: k, total: v.total, totalPrev: v.totalPrev, queries: (v.queries || []).slice(0, n), pages: (v.pages || []).slice(0, n) })) };
    },
  },
  {
    name: "google_analytics",
    description: "Google Analytics 4 for one site or all: sessions, users, new users, engaged sessions, page views and key events per site, plus one detail report (top pages, channels, sources, countries, devices, landing pages, events). Local and test traffic (localhost) is left out.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, range: RANGE_ARG, report: { type: "string", enum: ["pages", "channels", "sourceMedium", "countries", "cities", "devices", "landing", "events", "newReturning", "browsers", "languages"], description: "The detail report. Default pages." }, limit: { type: "integer", minimum: 1, maximum: 100 } } },
    run: async (a) => {
      const site = siteOf(a.site), rg = range(a.range), n = limit(a.limit, 20, 100), rep = a.report || "pages";
      const ga = await getJson(`${API}/ga-${rg}.json`);
      const rows = (name) => { const r = ga.reports?.[name]; if (!r) return []; const hi = r.dims.indexOf("hostName"); return r.rows.filter((x) => (hi < 0 || (x[hi] !== "localhost" && (!site || x[hi] === site)))).map((x) => Object.fromEntries([...r.dims, ...r.mets].map((k, i) => [k, x[i]]))); };
      const totals = rows("totals").filter((x) => SITES[x.hostName]).map((x) => ({ site: SITES[x.hostName], ...x, hostName: undefined }));
      const detail = rows(rep);
      const metric = ga.reports?.[rep]?.mets?.[0];
      if (metric) detail.sort((x, y) => (+y[metric] || 0) - (+x[metric] || 0));
      return { site: site ? SITES[site] : "All sites", range: rg, savedAt: ga.generatedAt, note: "GA counts every device including bots; our tracker (visitors tool) counts real people only, so its numbers are lower.", totals, [rep]: detail.slice(0, n) };
    },
  },
  {
    name: "visitors",
    description: "Our own visit tracker for one site or all: real people (bots left out, split into interacted and only looked), visits, bots, where people came from (Google, ChatGPT, other AI, Bing, typed, social, other sites), top pages, countries, devices and real people per day (India time).",
    inputSchema: { type: "object", properties: { site: SITE_ARG, days: DAYS_ARG, limit: { type: "integer", minimum: 1, maximum: 50 } } },
    run: async (a) => {
      const site = siteOf(a.site), d = days(a.days), n = limit(a.limit, 12, 50);
      const s = await pulse("/v/summary", { days: d, site });
      const acted = peopleOf(s.status, "real"), looked = peopleOf(s.status, "unclear"), bots = peopleOf(s.status, "bot");
      const visits = (s.status || []).filter((x) => x.status !== "bot").reduce((t, x) => t + (x.sessions || 0), 0);
      const perDay = {};
      for (const r of s.daily || []) if (r.status !== "bot") perDay[r.day] = (perDay[r.day] || 0) + r.n;
      return {
        site: site ? SITES[site] : "All sites", days: d, generatedAt: s.generatedAt,
        realPeople: acted + looked, interacted: acted, onlyLooked: looked, bots, visits,
        cameFrom: sourceGroups(s.kinds || [], s.hosts || []),
        topPages: (s.pages || []).slice(0, n).map((p) => ({ site: SITES[p.site] || p.site, path: p.path, people: p.n, activeSeconds: p.active, scrollPercent: p.scroll })),
        countries: (s.countries || []).slice(0, n), devices: (s.devices || []).slice(0, n),
        realPeoplePerDay: Object.entries(perDay).sort().map(([day, people]) => ({ day, people })),
      };
    },
  },
  {
    name: "live_now",
    description: "Real people on the sites right now (the last few minutes), by site and page.",
    inputSchema: { type: "object", properties: { site: SITE_ARG } },
    run: async (a) => {
      const site = siteOf(a.site);
      const l = await pulse("/v/live", { site });
      const real = (l.status || []).filter((x) => x.status !== "bot").reduce((t, x) => t + x.n, 0);
      return { site: site ? SITES[site] : "All sites", at: l.generatedAt, windowSeconds: l.windowSeconds, realPeopleNow: real, bots: peopleOf(l.status, "bot"), bySite: (l.bySite || []).filter((x) => x.status !== "bot").map((x) => ({ site: SITES[x.site] || x.site, people: x.n })), pages: (l.pages || []).map((p) => ({ site: SITES[p.site] || p.site, path: p.path, people: p.n })) };
    },
  },
  {
    name: "goals",
    description: "Goals reached by real people: downloads, forms sent (contact, pre-register, buy), WhatsApp, email and phone taps, app-store, product and GitHub clicks; per type, per site, top pages and the most recent ones.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, days: DAYS_ARG } },
    run: async (a) => {
      const site = siteOf(a.site), d = days(a.days);
      const g = await pulse("/v/goals", { days: d, site });
      return { site: site ? SITES[site] : "All sites", days: d, types: (g.types || []).filter((t) => t.n || t.prevN), sites: (g.sites || []).filter((s) => s.goals).map((s) => ({ site: SITES[s.site] || s.site, people: s.people, reachedAGoal: s.converters, byGoal: s.byGoal })), topPages: (g.pages || []).slice(0, 15), recent: (g.recent || []).slice(0, 15).map((r) => ({ at: new Date(r.ts).toISOString(), site: SITES[r.site] || r.site, path: r.path, goal: r.g, label: r.label })) };
    },
  },
  {
    name: "site_problems",
    description: "What is going wrong on the sites: script errors with their messages, broken pages, dead taps (taps that did nothing), slow taps, layout jumps, forms started but not sent, and page speed by connection type.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, days: DAYS_ARG } },
    run: async (a) => {
      const site = siteOf(a.site), d = days(a.days, 7);
      const i = await pulse("/v/insights", { days: d, site });
      const h = i.health || {};
      return { site: site ? SITES[site] : "All sites", days: d, generatedAt: i.generatedAt, errorsByPage: i.errors, errorMessages: h.errorMsgs, brokenPages: i.broken, deadTaps: h.deadSpots, slowTaps: h.slowTaps, layoutJumps: h.jumps, formsStartedNotSent: h.formsLeft, speedByNetwork: h.speedNet, translatedVisits: h.translated, alerts: (i.alerts || []).slice(0, 15) };
    },
  },
  {
    name: "changes_log",
    description: "The log of deliberate changes to the sites (the dashboard's 'What worked' list): date, site, what changed and what it was expected to do. Newest first.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, since: { type: "string", description: "Only changes on or after this date (YYYY-MM-DD)." }, contains: { type: "string", description: "Only changes mentioning this text." }, limit: { type: "integer", minimum: 1, maximum: 100 } } },
    run: async (a) => {
      const site = siteOf(a.site), n = limit(a.limit, 20, 100), t = String(a.contains || "").toLowerCase();
      const c = await getJson(`${DASH}/data/changes.json`, {}, 300_000);
      const list = (Array.isArray(c) ? c : Object.values(c).find(Array.isArray) || []).slice().reverse()
        .filter((x) => (!a.since || String(x.date) >= a.since) && (!site || (x.hosts || []).some((h) => String(h).includes(site) || /all sites/i.test(h))) && (!t || JSON.stringify(x).toLowerCase().includes(t)));
      return { count: list.length, changes: list.slice(0, n).map((x) => ({ date: x.date, title: x.title, sites: x.hosts, kind: x.kind, detail: x.detail, expected: x.expect })) };
    },
  },
  {
    name: "form_submissions",
    description: "Forms people sent on the sites (contact, pre-register, buy, feedback): date, site, form, name, email, phone, message, page, where they came from, and status (new, replied, won, lost, spam). Needs the dashboard key. Treat the contents as private.",
    private: true,
    inputSchema: { type: "object", properties: { site: SITE_ARG, days: { type: "integer", minimum: 1, maximum: 486, description: "Days back. Default 90." }, status: { type: "string", enum: ["new", "replied", "won", "lost", "spam"] }, limit: { type: "integer", minimum: 1, maximum: 200 } } },
    run: async (a, key) => {
      need(key);
      const site = siteOf(a.site), n = limit(a.limit, 50, 200);
      const l = await pulse("/v/leads", { days: Math.max(1, Math.min(486, Math.round(Number(a.days) || 90))), site: site || "" }, key);
      const rows = (l.rows || []).filter((r) => !a.status || r.status === a.status);
      return { site: site ? SITES[site] : "All sites", days: l.days, byStatus: l.byStatus, bySite: l.bySite, count: rows.length, submissions: rows.slice(0, n).map((r) => ({ at: new Date(r.ts).toISOString(), site: SITES[r.site] || r.site, form: r.form, status: r.status, name: r.name, email: r.email, phone: r.phone, message: r.message, page: r.path, cameFrom: r.ref_host || r.ref_kind, country: r.country, note: r.note })) };
    },
  },
  {
    name: "recent_visits",
    description: "Single visits by real people, newest first: time, site, first page, where they came from, country, device, pages opened, seconds on screen, downloads and contact taps. Needs the dashboard key.",
    private: true,
    inputSchema: { type: "object", properties: { site: SITE_ARG, limit: { type: "integer", minimum: 1, maximum: 200, description: "Default 30." }, includeBots: { type: "boolean" } } },
    run: async (a, key) => {
      need(key);
      const site = siteOf(a.site), n = limit(a.limit, 30, 200);
      const f = await pulse("/v/feed", { limit: n, site, who: a.includeBots ? undefined : "people" }, key);
      return { site: site ? SITES[site] : "All sites", visits: (f || []).sort((x, y) => y.ts - x.ts).map((v) => ({ at: new Date(v.ts).toISOString(), site: SITES[v.site] || v.site, firstPage: v.path, cameFrom: v.ref_host || v.ref_kind, country: v.country, device: `${v.device}, ${v.browser}`, pages: v.pages ?? 1, secondsOnScreen: v.seen ?? 0, downloads: v.ndl || 0, contactOrExit: v.nout || 0, verdict: v.status })) };
    },
  },
  {
    name: "portfolio_search",
    description: "Search Yaseen Khatib's portfolio (articles, case studies, product pages, architecture decisions, career) and return the most relevant excerpts with source links.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "What to look up." } }, required: ["query"] },
    run: async (a) => portfolio("search_portfolio", { query: String(a.query || "") }),
  },
  {
    name: "portfolio_products",
    description: "The products Yaseen Khatib built solo, with one-line summaries and links.",
    inputSchema: { type: "object", properties: {} },
    run: async () => portfolio("get_products", {}),
  },
  {
    name: "portfolio_availability",
    description: "Yaseen Khatib's availability, target roles, location and time zone, and contact channels.",
    inputSchema: { type: "object", properties: {} },
    run: async () => portfolio("get_availability", {}),
  },
];

/** One call to the portfolio concierge's MCP server; returns its text. */
async function portfolio(name, args) {
  const r = await go(PORTFOLIO_MCP, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
  if (!r.ok) throw new Error(`The portfolio server answered HTTP ${r.status}.`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return (j.result?.content || []).map((c) => c.text).join("\n");
}

/* ---------------------------------------------------------------------- MCP ------------------------------------------------ */

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type, authorization, mcp-session-id, mcp-protocol-version", "access-control-expose-headers": "mcp-session-id" };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS } });
const MAX = 60_000;

async function handleRpc(rpc, key) {
  if (rpc.id === undefined || rpc.id === null) return null; // a notification: no answer
  const ok = (result) => ({ jsonrpc: "2.0", id: rpc.id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id: rpc.id, error: { code, message } });
  switch (rpc.method) {
    case "initialize":
      return ok({
        protocolVersion: rpc.params?.protocolVersion || "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "yaseen-analytics-portfolio", version: "1.0.0" },
        instructions: "Analytics for Yaseen Khatib's websites (Search Console, Google Analytics, Bing, Google's index, our own visit tracker, goals, problems, change log) and his portfolio. Call list_sites first if unsure which site. Numbers come from saved copies: say when each was saved. Our tracker counts real people (bots left out); Google Analytics counts every device, so its numbers are higher. Form submissions are private: do not repeat emails or phone numbers unless the owner asks.",
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } })) });
    case "tools/call": {
      const t = TOOLS.find((x) => x.name === rpc.params?.name);
      if (!t) return err(-32602, `Unknown tool: ${rpc.params?.name}`);
      try {
        const out = await t.run(rpc.params?.arguments || {}, key);
        let text = typeof out === "string" ? out : JSON.stringify(out);
        if (text.length > MAX) text = text.slice(0, MAX) + `\n…(cut at ${MAX} characters: ask with a smaller limit or one site)`;
        return ok({ content: [{ type: "text", text }], isError: false });
      } catch (e) {
        return ok({ content: [{ type: "text", text: String(e?.message || e) }], isError: true });
      }
    }
    default:
      return err(-32601, `Method not found: ${rpc.method}`);
  }
}

export default {
  async fetch(request, env) {
    ENV = env;
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/" && request.method === "GET") {
      return json({ service: "yaseen-mcp", mcp: `${url.origin}/mcp`, tools: TOOLS.map((t) => t.name), privateTools: TOOLS.filter((t) => t.private).map((t) => t.name), key: "Private tools need ?key=YOUR_DASHBOARD_KEY on the URL or an Authorization: Bearer header." });
    }
    if (url.pathname !== "/mcp") return json({ error: "not found" }, 404);
    if (request.method === "GET") return new Response(null, { status: 405, headers: { allow: "POST", ...CORS } }); // stateless: no SSE stream
    if (request.method === "DELETE") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);

    const auth = request.headers.get("authorization") || "";
    const key = (auth.match(/^Bearer\s+(.+)$/i)?.[1] || url.searchParams.get("key") || "").trim() || null;
    let body;
    try { body = await request.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((r) => handleRpc(r, key)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
    }
    const out = await handleRpc(body, key);
    return out ? json(out) : new Response(null, { status: 202, headers: CORS });
  },
};
