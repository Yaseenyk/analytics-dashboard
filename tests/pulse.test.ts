import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript Worker, no type declarations
import worker from "../pulse/src/index.js";
// @ts-expect-error plain JavaScript, no type declarations
import { classifyRef, clean, ingest, insights, isDatacenter, meStep, uaInfo, visitorId } from "../pulse/src/lib.js";
// @ts-expect-error plain JavaScript, no type declarations
import { TRACKER } from "../pulse/src/tracker.js";

/* The pulse Worker run against a real SQLite database standing in for D1. node:sqlite is loaded with require because Vite does not know that built-in yet. */
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

const SCHEMA = readFileSync(new URL("../pulse/schema.sql", import.meta.url), "utf8");

function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  return {
    db,
    prepare(sql: string) {
      let args: unknown[] = [];
      const st = {
        bind(...a: unknown[]) { args = a; return st; },
        async all() { const results = db.prepare(sql).all(...(args as never[])); return { results, meta: { rows_read: results.length } }; },
        _run() { return db.prepare(sql).run(...(args as never[])); },
        async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
      };
      return st;
    },
    async batch(stmts: { _run(): unknown }[]) {
      db.exec("BEGIN");
      try { for (const s of stmts) s._run(); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
/* One address per browser tab, as in real life: the same tab id always comes from the same address unless a test says otherwise. */
const ips = new Map<string, string>();
function ipFor(m: unknown) {
  const u = String((m as { u?: string } | null)?.u ?? `anon${ips.size}`);
  if (!ips.has(u)) ips.set(u, `10.${Math.floor(ips.size / 250)}.${ips.size % 250}.7`);
  return ips.get(u)!;
}
function post(msg: unknown, over: { ua?: string; origin?: string | null; cf?: object; raw?: string; ip?: string } = {}) {
  const headers: Record<string, string> = { "User-Agent": over.ua ?? CHROME, "CF-Connecting-IP": over.ip ?? ipFor(msg) };
  if (over.origin !== null) headers.Origin = over.origin ?? "https://calc.streamerosai.com";
  const req = new Request("https://pulse.test/e", { method: "POST", body: over.raw ?? JSON.stringify(msg), headers });
  Object.defineProperty(req, "cf", { value: over.cf ?? { country: "IN", asOrganization: "Reliance Jio", asn: 55836 } });
  return req;
}
const msg = (o: object = {}) => ({ v: 1, s: "calc.streamerosai.com", i: "hit00000001", u: "sess0000001", p: "/emi-calculator/", r: "", m: "||", w: 1280, h: 720, l: "en-IN", hu: 0, a: 0, sc: 0, nc: 0, c: [], ...o });
const rows = (d: ReturnType<typeof fakeD1>, sql: string) => d.db.prepare(sql).all() as Record<string, unknown>[];

describe("classification", () => {
  it("reads browsers, systems and devices, and flags robots", () => {
    expect(uaInfo(CHROME)).toMatchObject({ bot: false, device: "desktop", browser: "Chrome", os: "Windows" });
    expect(uaInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")).toMatchObject({ bot: false, device: "mobile", browser: "Safari", os: "iOS" });
    expect(uaInfo("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)").bot).toBe(true);
    expect(uaInfo("python-requests/2.31").bot).toBe(true);
    expect(uaInfo(CHROME.replace("Chrome/124.0", "HeadlessChrome/124.0")).bot).toBe(true);
    expect(uaInfo("").bot).toBe(true);
  });

  it("does not call a real phone or an in-app browser a robot", () => {
    // a phone brand with "bot" in its name, and the browsers inside the Facebook, Instagram and LinkedIn apps
    expect(uaInfo("Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 21) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36").bot).toBe(false);
    expect(uaInfo("Mozilla/5.0 (Linux; Android 13; SM-G991B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.144 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/446.0.0.34.118;]").bot).toBe(false);
    expect(uaInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.19.113 (iPhone14,5; iOS 17_2; en_IN; en-IN; scale=3.00; 1170x2532; 548339486)").bot).toBe(false);
    expect(uaInfo("Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/121.0.6167.178 Mobile Safari/537.36 [LinkedInApp]/4.1.901").bot).toBe(false);
    expect(uaInfo("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)").bot).toBe(true);
    expect(uaInfo("meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)").bot).toBe(true);
  });

  it("recognises hosting networks but not home or phone networks", () => {
    expect(isDatacenter("HostRoyale Technologies Pvt Ltd", 0)).toBe(true);
    expect(isDatacenter("Meta Platforms Ireland Limited", 0)).toBe(true);
    expect(isDatacenter("IP pools", 0)).toBe(true);
    expect(isDatacenter("Verizon Business", 0)).toBe(false);
    expect(isDatacenter("Orange S.A.", 0)).toBe(false);
    expect(isDatacenter("FPT Telecom Company", 0)).toBe(false);
    expect(isDatacenter("Amazon.com, Inc.", 16509)).toBe(true);
    expect(isDatacenter("Hetzner Online GmbH", 24940)).toBe(true);
    expect(isDatacenter("Reliance Jio Infocomm Limited", 55836)).toBe(false);
    expect(isDatacenter("Bharti Airtel Ltd.", 24560)).toBe(false);
    expect(isDatacenter("Cloudflare, Inc.", 13335)).toBe(false);
  });

  it("sorts where a visitor came from", () => {
    expect(classifyRef("", "calc.streamerosai.com", "", "")).toBe("direct");
    expect(classifyRef("calc.streamerosai.com", "calc.streamerosai.com", "", "")).toBe("internal");
    expect(classifyRef("yk.streamerosai.com", "calc.streamerosai.com", "", "")).toBe("own");
    expect(classifyRef("google.com", "calc.streamerosai.com", "", "")).toBe("search");
    expect(classifyRef("gemini.google.com", "calc.streamerosai.com", "", "")).toBe("ai");
    expect(classifyRef("chatgpt.com", "calc.streamerosai.com", "", "")).toBe("ai");
    expect(classifyRef("lnkd.in", "calc.streamerosai.com", "", "")).toBe("social");
    expect(classifyRef("example.org", "calc.streamerosai.com", "", "")).toBe("other");
    // LinkedIn's app strips the referrer, so the utm_source the bot adds is what identifies it
    expect(classifyRef("", "calc.streamerosai.com", "linkedin", "social")).toBe("social");
    expect(classifyRef("", "calc.streamerosai.com", "news", "email")).toBe("email");
  });
});

describe("clean", () => {
  it("accepts a good message and trims the path and referrer to what is safe to keep", () => {
    const c = clean(msg({ p: "/a/b/?token=secret#x", r: "https://www.reddit.com/r/x/?utm=1" }));
    expect(c).toMatchObject({ path: "/a/b/", refHost: "reddit.com", refPath: "/r/x/" });
    expect(JSON.stringify(c)).not.toContain("secret");
  });

  it("rejects other versions, unknown sites, bad ids and paths that are not paths", () => {
    expect(clean({ ...msg(), v: 2 })).toBeNull();
    expect(clean(msg({ s: "evil.example.com" }))).toBeNull();
    expect(clean(msg({ i: "short" }))).toBeNull();
    expect(clean(msg({ u: "UPPER-CASE-ID" }))).toBeNull();
    expect(clean(msg({ p: "no-slash" }))).toBeNull();
    expect(clean(null)).toBeNull();
  });

  it("a visit through the redirect on an old address keeps the place it really came from", () => {
    const viaChat = clean(msg({ r: "https://esports.streamerosai.com/points-table/free-fire/", m: "chatgpt.com|referral|" }));
    expect(viaChat).toMatchObject({ refHost: "chatgpt.com", refPath: "" });
    expect(classifyRef(viaChat!.refHost, viaChat!.site, viaChat!.utmSource, viaChat!.utmMedium)).toBe("ai");
    const typed = clean(msg({ r: "https://solar.streamerosai.com/", m: "||" }));
    expect(typed).toMatchObject({ refHost: "" });
    expect(classifyRef(typed!.refHost, typed!.site, "", "")).toBe("direct");
    // a campaign name is not a host, so it is not taken as the referrer
    expect(clean(msg({ r: "https://esports.streamerosai.com/", m: "newsletter|email|" }))).toMatchObject({ refHost: "", utmSource: "newsletter" });
  });

  it("keeps download clicks as their own kind", () => {
    const c = clean(msg({ c: [{ n: 1, t: 9, k: "dl", l: "Get the guide", h: "guide.pdf", x: 10, y: 10, g: "main", z: 0 }] }))!.clicks[0];
    expect(c).toMatchObject({ k: "dl", h: "guide.pdf" });
  });

  it("limits click fields, unknown kinds fall back to other, and the list is capped at 30", () => {
    const many = Array.from({ length: 50 }, (_, n) => ({ n: n + 1, t: 5, k: "link", l: "x", h: "/p", x: 50, y: 10, g: "nav", z: 0 }));
    expect(clean(msg({ c: many }))!.clicks).toHaveLength(30);
    const c = clean(msg({ c: [{ n: 1, t: 9, k: "hack", l: "a".repeat(200), h: "/p?email=a@b.c", x: 400, y: -5, g: "", z: 1 }] }))!.clicks[0];
    expect(c).toMatchObject({ k: "other", x: 100, y: 0, z: 1, h: "/p" });
    expect(c.l.length).toBe(40);
  });
});

describe("ingest", () => {
  it("creates a visit, then updates the same one without losing a human signal", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg()), env);
    await ingest(post(msg({ hu: 1, a: 12, sc: 60, nc: 2 })), env);
    await ingest(post(msg({ hu: 0, a: 3, sc: 20 })), env);
    const r = rows(env.DB, "SELECT * FROM hits");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ site: "calc.streamerosai.com", path: "/emi-calculator/", human: 1, active: 12, scroll: 60, clicks: 2, country: "IN", browser: "Chrome", os: "Windows", device: "desktop", dc: 0, bot: 0 });
  });

  it("tells a campaign tag from a referring website, and shows the tag when there is no referrer", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg({ m: "linkedin|social|launch" })), env);
    expect(rows(env.DB, "SELECT ref_kind, ref_host, utm_medium FROM hits")).toEqual([{ ref_kind: "social", ref_host: "linkedin", utm_medium: "social" }]);
  });

  it("stores each click once even if the same batch is sent twice", async () => {
    const env = { DB: fakeD1() };
    const c = { n: 1, t: 1500, k: "link", l: "EMI", h: "/emi-calculator/", x: 40, y: 520, g: "nav", z: 0 };
    await ingest(post(msg({ c: [c] })), env);
    await ingest(post(msg({ c: [c] })), env);
    const r = rows(env.DB, "SELECT * FROM clicks");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: "link", label: "EMI", href: "/emi-calculator/", x: 40, y: 520, sec: "nav", site: "calc.streamerosai.com", path: "/emi-calculator/" });
  });

  it("drops messages from another origin, over-long bodies and junk, and never throws", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg(), { origin: "https://evil.example.com" }), env);
    await ingest(post(null, { raw: "x".repeat(9000) }), env);
    await ingest(post(null, { raw: "not json" }), env);
    expect(rows(env.DB, "SELECT * FROM hits")).toHaveLength(0);
  });

  it("does not let a second site overwrite someone else's visit id", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg({ hu: 1 })), env);
    await ingest(post(msg({ s: "tools.streamerosai.com", hu: 1, a: 999 }), { origin: "https://tools.streamerosai.com" }), env);
    expect(rows(env.DB, "SELECT site, active FROM hits")).toEqual([{ site: "calc.streamerosai.com", active: 0 }]);
  });

  it("records the network, never the address or the user agent", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg()), env);
    const text = JSON.stringify(rows(env.DB, "SELECT * FROM hits"));
    expect(text).not.toMatch(/10\.0\.0\./);
    expect(text).not.toMatch(/Mozilla/);
  });
});

describe("reads", () => {
  async function seeded() {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    await ingest(post(msg({ i: "real0000001", u: "sessreal001", hu: 1, a: 20, sc: 80, nc: 1, r: "https://www.google.com/", c: [{ n: 1, t: 3000, k: "link", l: "SIP", h: "/sip-calculator/", x: 30, y: 400, g: "nav", z: 0 }] })), env);
    await ingest(post(msg({ i: "unclear0001", u: "sessunclr01", hu: 0 })), env);
    await ingest(post(msg({ i: "bot00000001", u: "sessbot0001" }), { ua: "Googlebot/2.1 (+http://www.google.com/bot.html)" }), env);
    await ingest(post(msg({ i: "dc000000001", u: "sessdc00001" }), { cf: { country: "US", asOrganization: "Amazon.com, Inc.", asn: 16509 } }), env);
    await ingest(post(msg({ i: "wd000000001", u: "sesswd00001", wd: 1, hu: 0 })), env);
    return env;
  }
  const get = (env: object, path: string, key?: string) =>
    worker.fetch(new Request(`https://pulse.test${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);

  it("counts goals per site from real people only: WhatsApp, form sent, app store, product site", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    const c = (n: number, k: string, l: string, h: string) => ({ n, t: n * 1000, k, l, h, x: 1, y: 1, g: "", z: 0 });
    await ingest(post(msg({ i: "goal0000001", u: "sessgoal001", hu: 1, nc: 4, r: "https://www.google.com/",
      c: [c(1, "out", "Chat", "wa.me"), c(2, "goal", "form:enquiry", ""), c(3, "out", "Get it on Google Play", "play.google.com/store"), c(4, "link", "Home", "/")] })), env);
    await ingest(post(msg({ i: "goal0000002", u: "sessgoal002", hu: 1, nc: 1, c: [c(1, "out", "Live site", "sable.streamerosai.com/")] })), env);
    // a robot tapping WhatsApp is not a goal
    await ingest(post(msg({ i: "goalbot0001", u: "sessgoalbt1", nc: 1, c: [c(1, "out", "Chat", "wa.me")] }), { ua: "Googlebot/2.1 (+http://www.google.com/bot.html)" }), env);
    const j = await (await get(env, "/v/goals?days=7")).json();
    const t = Object.fromEntries(j.types.map((x: { goal: string; n: number }) => [x.goal, x.n]));
    expect(t).toMatchObject({ whatsapp: 1, form: 1, store: 1, product: 1, email: 0 });
    expect(j.sites[0]).toMatchObject({ site: "calc.streamerosai.com", people: 2, converters: 2, goals: 4 });
    expect(j.sources.find((s: { ref_kind: string }) => s.ref_kind === "search")).toMatchObject({ people: 1, n: 3 });
    expect(j.recent).toHaveLength(4);
  });

  it("sorts visits into real, unclear and bot", async () => {
    const env = await seeded();
    const j = await (await get(env, "/v/summary?days=7&who=all")).json();
    const by = Object.fromEntries(j.status.map((s: { status: string; hits: number }) => [s.status, s.hits]));
    expect(by).toEqual({ real: 1, unclear: 1, bot: 3 });
  });

  it("lets a human action beat a robot-looking name or a hosting network, but not an automated browser", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    await ingest(post(msg({ i: "uahuman0001", u: "sessuah0001", hu: 1, a: 12, nc: 2 }), { ua: CHROME + " SomeMonitorApp/2" }), env);
    await ingest(post(msg({ i: "dchuman0001", u: "sessdch0001", hu: 1, a: 9 }), { cf: { country: "US", asOrganization: "M247 Europe SRL", asn: 9009 } }), env);
    await ingest(post(msg({ i: "wdhuman0001", u: "sesswdh0001", hu: 1, wd: 1, a: 9 })), env);
    await ingest(post(msg({ i: "uaidle00001", u: "sessuai0001" }), { ua: CHROME + " SomeMonitorApp/2" }), env);
    await ingest(post(msg({ i: "dcidle00001", u: "sessdci0001" }), { cf: { country: "US", asOrganization: "M247 Europe SRL", asn: 9009 } }), env);
    await ingest(post(msg({ i: "idle0000001", u: "sessidle001" })), env);
    const feed = await (await get(env, "/v/feed", "open-sesame")).json();
    const by = Object.fromEntries(feed.map((r: { id: string; status: string; why: string }) => [r.id, `${r.status}/${r.why}`]));
    expect(by).toEqual({ uahuman0001: "real/acted", dchuman0001: "real/acted", wdhuman0001: "bot/auto", uaidle00001: "bot/ua", dcidle00001: "bot/host", idle0000001: "unclear/left" });
    const people = await (await get(env, "/v/feed?who=people", "open-sesame")).json();
    expect(people.map((r: { id: string }) => r.id).sort()).toEqual(["dchuman0001", "idle0000001", "uahuman0001"]);
    const sum = await (await get(env, "/v/summary?days=7")).json();
    expect(sum.bots).toEqual(expect.arrayContaining([
      { org: "M247 Europe SRL", why: "host", n: 1, active: 0, clicks: 0 },
      { org: "Reliance Jio", why: "ua", n: 1, active: 0, clicks: 0 },
      { org: "Reliance Jio", why: "auto", n: 1, active: 9, clicks: 0 },
    ]));
  });

  it("lists referrers, pages and clicks for people (everyone but bots) by default", async () => {
    const env = await seeded();
    const j = await (await get(env, "/v/summary?days=7")).json();
    expect(j.who).toBe("real");
    // the visitor who did not interact is a person too (owner's decision, 24 Nov 2026); bots stay out
    expect(j.kinds).toEqual(expect.arrayContaining([{ ref_kind: "search", n: 1 }, { ref_kind: "direct", n: 1 }]));
    expect(j.kinds).toHaveLength(2);
    expect(j.pages).toHaveLength(1);
    expect(j.clicks[0]).toMatchObject({ label: "SIP", href: "/sip-calculator/", n: 1 });
  });

  it("shows who is on the sites right now, and not visits that went quiet", async () => {
    const env = await seeded();
    const j = await (await get(env, "/v/live")).json();
    expect(j.status.length).toBeGreaterThan(0);
    env.DB.db.exec("UPDATE hits SET last = last - 120000");
    // /v/live is remembered for 8 seconds, so ask with a different query to see the changed data
    const j2 = await (await get(env, "/v/live?again=1")).json();
    expect(j2.status).toEqual([]);
  });

  it("asks the database once for repeated polls", async () => {
    const env = await seeded();
    const a = await (await get(env, "/v/summary?days=7")).text();
    env.DB.db.exec("DELETE FROM hits");
    const b = await (await get(env, "/v/summary?days=7")).text();
    expect(b).toBe(a);
  });

  it("drops bot visits after a day and keeps real and unclear ones", async () => {
    const env = await seeded();
    const old = Date.now() - 2 * 864e5;
    env.DB.db.exec(`UPDATE hits SET ts=${old}, last=${old}`);
    await worker.scheduled({ scheduledTime: Date.UTC(2026, 10, 25, 9, 17) }, env);
    const left = env.DB.db.prepare("SELECT sid FROM hits ORDER BY sid").all().map((r) => String(r.sid));
    expect(left).toEqual(["sessreal001", "sessunclr01"]);
    const clicks = env.DB.db.prepare("SELECT COUNT(*) AS n FROM clicks").get() as { n: number };
    expect(clicks.n).toBe(1);
  });

  const nu = (env: { DB: object; PULSE_KEY: string }) => ({ DB: Object.assign(Object.create(env.DB), {}), PULSE_KEY: env.PULSE_KEY }); // another Worker instance: empty memory, same database

  it("works an answer out again only when new data has arrived, and shares it between Worker instances", async () => {
    const env = await seeded();
    const a = await (await get(env, "/v/insights?days=7")).text();
    env.DB.db.exec("DELETE FROM hits"); // the numbers would change if they were worked out again...
    expect(await (await get(nu(env), "/v/insights?days=7")).text()).toBe(a); // ...but this is within the gap, so the saved answer is served
    env.DB.db.exec("UPDATE rcache SET t = t - 5 * 60 * 1000"); // 5 minutes later, with nothing new having arrived? data did change (the delete), so this recomputes
    const again = JSON.parse(await (await get(nu(env), "/v/insights?days=7")).text());
    expect(again.flows).toEqual([]);
  });

  it("reuses an answer for half an hour when no new data has arrived, then refreshes it", async () => {
    const env = await seeded();
    const a = await (await get(env, "/v/summary?days=7")).text();
    env.DB.db.exec("UPDATE rcache SET t = t - 20 * 60 * 1000"); // 20 minutes old, same data
    expect(await (await get(nu(env), "/v/summary?days=7")).text()).toBe(a);
    env.DB.db.exec("UPDATE rcache SET t = t - 15 * 60 * 1000"); // 35 minutes old: the date windows have moved, so it is worked out again
    expect(await (await get(nu(env), "/v/summary?days=7")).text()).not.toBe(a);
  });

  it("stretches the wait between calculations as the day's read allowance fills, and stops at 90%", async () => {
    const env = await seeded();
    const day = new Date().toISOString().slice(0, 10);
    const setUsed = (rows: number) => env.DB.db.exec(`INSERT INTO rbudget (day, rows) VALUES ('${day}', ${rows}) ON CONFLICT(day) DO UPDATE SET rows=${rows}`);
    const stamp = async () => JSON.parse(await (await get(nu(env), "/v/summary?days=7")).text()).generatedAt as string;
    const first = await stamp();
    const touch = () => env.DB.db.exec("UPDATE hits SET last = last + 1"); // new activity, so a recalculation is allowed
    const age = (min: number) => env.DB.db.exec(`UPDATE rcache SET t = ${Date.now() - min * 60000}`);
    setUsed(0); touch(); age(3); expect(await stamp()).not.toBe(first); // plenty left: 2-minute gap
    const second = await stamp();
    setUsed(2_500_000); touch(); age(3); expect(await stamp()).toBe(second); // half used: 10-minute gap, so 3 minutes is too soon
    age(11); expect(await stamp()).not.toBe(second); // ...and 11 minutes is enough
    const third = await stamp();
    setUsed(4_700_000); touch(); age(45); expect(await stamp()).toBe(third); // 94% used: the saved answer is served as it is
  });

  it("counts the rows each calculation reads against today's allowance", async () => {
    const env = await seeded();
    await get(env, "/v/summary?days=28");
    const used = (env.DB.db.prepare("SELECT rows FROM rbudget").get() as { rows: number }).rows;
    expect(used).toBeGreaterThan(0);
    await get(nu(env), "/v/summary?days=28"); // served from the saved answer: costs nothing more
    expect((env.DB.db.prepare("SELECT rows FROM rbudget").get() as { rows: number }).rows).toBe(used);
  });

  it("Refresh (fresh=1) asks for new numbers, but a press right after another is served the saved answer", async () => {
    const env = await seeded();
    const nu = () => ({ DB: Object.assign(Object.create(env.DB), {}), PULSE_KEY: env.PULSE_KEY });
    const first = JSON.parse(await (await get(nu(), "/v/summary?days=7&who=all")).text());
    env.DB.db.exec("DELETE FROM hits");
    // an ordinary read keeps showing the saved answer
    expect(JSON.parse(await (await get(nu(), "/v/summary?days=7&who=all")).text())).toEqual(first);
    // a press within a minute of the saved answer does not recompute (protects the database from a flood of presses)
    expect(JSON.parse(await (await get(nu(), "/v/summary?days=7&who=all&fresh=1")).text())).toEqual(first);
    // a press when the saved answer is older than a minute recomputes and replaces it
    env.DB.db.exec("UPDATE rcache SET t = t - 120000");
    const now = JSON.parse(await (await get(nu(), "/v/summary?days=7&who=all&fresh=1")).text());
    expect(now.status).toEqual([]);
    // fresh is not part of the saved key: the next ordinary read sees the new answer
    expect(JSON.parse(await (await get(nu(), "/v/summary?days=7&who=all")).text())).toEqual(now);
  });

  it("finds the next page of each visit in one pass, ignoring reloads, bots and other visits", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    const hit = (id: string, sid: string, path: string, ts: number, human = 1) =>
      env.DB.db.exec(`INSERT INTO hits (id,sid,site,path,ts,last,ref_host,ref_path,ref_kind,country,device,browser,os,human,bot,dc,wd,me) VALUES ('${id}','${sid}','calc.streamerosai.com','${path}',${ts},${ts},'','','direct','IN','mobile','Chrome','Android',${human},0,0,0,0)`);
    const t = Date.now() - 3600e3;
    hit("a1", "s1", "/", t, 1); hit("a2", "s1", "/", t + 1000, 1); hit("a3", "s1", "/emi/", t + 2000, 1); hit("a4", "s1", "/sip/", t + 3000, 1);
    hit("b1", "s2", "/", t, 1); hit("b2", "s2", "/emi/", t + 500, 1);
    env.DB.db.exec("UPDATE hits SET bot=1, human=0 WHERE sid='s3'");
    hit("c1", "s3", "/", t, 0); env.DB.db.exec("UPDATE hits SET bot=1 WHERE id='c1'"); hit("c2", "s3", "/emi/", t + 500, 0); env.DB.db.exec("UPDATE hits SET bot=1 WHERE id='c2'");
    const j = await (await get(env, "/v/insights?days=7&site=calc.streamerosai.com")).json();
    const key = (f: { from_path: string; to_path: string; n: number }) => `${f.from_path}>${f.to_path}:${f.n}`;
    expect(j.flows.map(key).sort()).toEqual(["/>/emi/:2", "/emi/>/sip/:1"]); // the reload / > / is not a step; the bot's step is not counted
  });

  it("keeps one-by-one views behind the key", async () => {
    const env = await seeded();
    expect((await get({ DB: env.DB }, "/v/feed")).status).toBe(503);
    expect((await get(env, "/v/feed")).status).toBe(401);
    expect((await get(env, "/v/feed", "wrong-key-xx")).status).toBe(401);
    const ok = await get(env, "/v/feed?who=real", "open-sesame");
    expect(ok.status).toBe(200);
    const feed = await ok.json();
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ status: "real", path: "/emi-calculator/", ref_kind: "search", country: "IN" });
    const jr = await (await get(env, "/v/journey?sid=sessreal001", "open-sesame")).json();
    expect(jr.hits).toHaveLength(1);
    expect(jr.clicks[0]).toMatchObject({ label: "SIP", kind: "link" });
    const cm = await (await get(env, "/v/clickmap?site=calc.streamerosai.com&path=/emi-calculator/", "open-sesame")).json();
    expect(cm.visits).toBe(2); // the person who interacted and the one who did not; bots left out
    expect(cm.clicks).toHaveLength(1);
  });

  it("answers the browser script and preflight requests", async () => {
    const env = await seeded();
    const js = await get(env, "/p.js");
    expect(js.headers.get("Content-Type")).toContain("javascript");
    const pre = await worker.fetch(new Request("https://pulse.test/v/feed", { method: "OPTIONS", headers: { Origin: "https://analytics.streamerosai.com" } }), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe("https://analytics.streamerosai.com");
    const other = await worker.fetch(new Request("https://pulse.test/v/feed", { method: "OPTIONS", headers: { Origin: "https://evil.example.com" } }), env);
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect((await worker.fetch(new Request("https://pulse.test/e", { method: "POST", body: "{}" }), env)).status).toBe(204);
  });
});

describe("counting people, not page views", () => {
  const get = (env: object, path: string, key?: string) =>
    worker.fetch(new Request(`https://pulse.test${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);
  const sendMine = (env: object, body: object, key?: string) =>
    worker.fetch(new Request("https://pulse.test/v/mine", { method: "POST", body: JSON.stringify(body), headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);
  const statusOf = async (env: object, extra = "") => {
    const j = await (await get(env, `/v/summary?days=7&who=all${extra}`)).json();
    return Object.fromEntries(j.status.map((r: { status: string; people: number; sessions: number; hits: number }) => [r.status, [r.people, r.sessions, r.hits]]));
  };

  it("counts one person once: two tabs and three pages are still one person", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    const ip = "49.36.1.1";
    await ingest(post(msg({ i: "tab1page001", u: "tabone00001", p: "/", hu: 1, a: 8 }), { ip }), env);
    await ingest(post(msg({ i: "tab1page002", u: "tabone00001", p: "/emi-calculator/", hu: 1, a: 5 }), { ip }), env);
    await ingest(post(msg({ i: "tab2page001", u: "tabtwo00001", p: "/sip-calculator/", hu: 1, a: 4 }), { ip }), env);
    // someone else on a different phone
    await ingest(post(msg({ i: "otherpage01", u: "other000001", p: "/", hu: 1, a: 3 }), { ip: "49.36.9.9" }), env);
    expect(await statusOf(env)).toEqual({ real: [2, 3, 4] }); // 2 people, 3 visits, 4 pages
    const ins = await insights(env, new URLSearchParams({ days: "7" }));
    expect(ins.compare).toMatchObject({ real: 2, visits: 3, pages: 4 });
    expect(ins.funnel).toMatchObject({ sessions: 2, multi: 1 });
    // the list of visits has one line per tab, with its page count
    const feed = await (await get(env, "/v/feed", "open-sesame")).json();
    expect(feed.map((r: { sid: string; pages: number }) => [r.sid, r.pages]).sort()).toEqual([["other000001", 1], ["tabone00001", 2], ["tabtwo00001", 1]]);
  });

  it("keeps a visit with one person when the phone changes network half way", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg({ i: "wifipage001", u: "roaming0001", p: "/", hu: 1 }), { ip: "49.36.1.1" }), env);
    await ingest(post(msg({ i: "datapage001", u: "roaming0001", p: "/emi-calculator/", hu: 1 }), { ip: "106.200.5.5" }), env);
    expect(await statusOf(env)).toEqual({ real: [1, 1, 2] });
  });

  it("makes a visitor code that changes with the salt and never contains the address", async () => {
    const a = await visitorId("salt-one", "49.36.1.1", CHROME);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(await visitorId("salt-one", "49.36.1.1", CHROME)).toBe(a);
    expect(await visitorId("salt-two", "49.36.1.1", CHROME)).not.toBe(a);
    expect(await visitorId("salt-one", "49.36.1.2", CHROME)).not.toBe(a);
    const env = { DB: fakeD1() };
    await ingest(post(msg(), { ip: "49.36.1.1" }), env);
    const text = JSON.stringify(rows(env.DB, "SELECT * FROM hits"));
    expect(text).not.toMatch(/49\.36/);
    expect(rows(env.DB, "SELECT vid FROM hits")[0]!.vid).toMatch(/^[0-9a-f]{16}$/);
  });

  it("leaves the owner's own devices out of every number, and lets a visit be marked by hand", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    const mine = "49.36.7.7";
    // the owner opened a page before the device was marked, then again after: both go
    await ingest(post(msg({ i: "minebefore1", u: "minetab0001", p: "/", hu: 1, a: 9 }), { ip: mine }), env);
    await ingest(post(msg({ i: "mineafter01", u: "minetab0002", p: "/emi-calculator/", hu: 1, a: 9, me: 1 }), { ip: mine }), env);
    await ingest(post(msg({ i: "visitor0001", u: "visitortab1", p: "/", hu: 1, a: 3 }), { ip: "49.36.9.9" }), env);
    await ingest(post(msg({ i: "visitor0002", u: "visitortab2", p: "/", hu: 1, a: 3 }), { ip: "49.36.9.10" }), env);
    expect(await statusOf(env)).toEqual({ real: [2, 2, 2] });
    const sum = await (await get(env, "/v/summary?days=7")).json();
    expect(sum.mine).toEqual({ people: 1, visits: 2, hits: 2 });
    expect((await insights(env, new URLSearchParams({ days: "7" }))).compare.real).toBe(2);
    expect((await (await get(env, "/v/live")).json()).status).toEqual([{ status: "real", n: 2 }]);
    expect(await (await get(env, "/v/feed", "open-sesame")).json()).toHaveLength(2);
    expect(await (await get(env, "/v/feed?who=me", "open-sesame")).json()).toHaveLength(2);

    // marking by hand needs the key, and can be undone
    expect((await sendMine(env, { sid: "visitortab1" })).status).toBe(401);
    expect(await (await sendMine(env, { sid: "visitortab1" }, "open-sesame")).json()).toMatchObject({ ok: true, me: 1 });
    expect(await statusOf(env)).toEqual({ real: [1, 1, 1] });
    await sendMine(env, { sid: "visitortab1", me: false }, "open-sesame");
    expect(await statusOf(env)).toEqual({ real: [2, 2, 2] });
    expect(await (await sendMine(env, { sid: "no" }, "open-sesame")).json()).toEqual({ ok: false });
  });

  it("puts a visit on the Indian day it happened", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg({ i: "lateutc0001", u: "latetab0001", hu: 1 })), env);
    // 20:00 UTC yesterday is 01:30 the next morning in India, so it belongs to the next calendar day there
    const now = new Date();
    const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 20, 0);
    const india = new Date(t + 5.5 * 36e5);
    expect(india.toISOString().slice(0, 10)).not.toBe(new Date(t).toISOString().slice(0, 10));
    env.DB.db.exec(`UPDATE hits SET ts=${t}, last=${t}`);
    const j = await (await get(env, "/v/summary?days=7&who=all")).json();
    expect(j.daily).toEqual([{ day: india.toISOString().slice(0, 10), status: "real", n: 1 }]);
    const ins = await insights(env, new URLSearchParams({ days: "7" }));
    expect(ins.hours).toEqual([{ hour: 1, dow: india.getUTCDay(), n: 1 }]);
  });

  it("splits visits that did nothing into left at once and stayed without touching", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: "open-sesame" };
    await ingest(post(msg({ i: "bounce00001", u: "bouncetab01", vs: 1 })), env);
    await ingest(post(msg({ i: "reader00001", u: "readertab01", vs: 40 })), env);
    await ingest(post(msg({ i: "oldrow00001", u: "oldrowtab01" })), env);
    env.DB.db.exec("UPDATE hits SET last = ts + 16000 WHERE id='oldrow00001'"); // a row from before seconds on screen were sent
    const sum = await (await get(env, "/v/summary?days=7")).json();
    expect(sum.idle).toEqual({ left: 1, stayed: 2 });
    const feed = await (await get(env, "/v/feed", "open-sesame")).json();
    expect(Object.fromEntries(feed.map((r: { id: string; why: string }) => [r.id, r.why]))).toEqual({ bounce00001: "left", reader00001: "stayed", oldrow00001: "stayed" });
  });

  it("reports arrivals from Google by site and day, for the Search Console cross-check", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg({ i: "google00001", u: "googletab01", hu: 1, r: "https://www.google.com/" })), env);
    await ingest(post(msg({ i: "google00002", u: "googletab02", r: "android-app://com.google.android.googlequicksearchbox/" })), env);
    await ingest(post(msg({ i: "bing0000001", u: "bingtab0001", hu: 1, r: "https://www.bing.com/" })), env);
    await ingest(post(msg({ i: "gbot0000001", u: "gbottab0001", r: "https://www.google.com/" }), { ua: "Googlebot/2.1 (+http://www.google.com/bot.html)" }), env);
    const ins = await insights(env, new URLSearchParams({ days: "7" }));
    expect(ins.google.rows).toHaveLength(1);
    expect(ins.google.rows[0]).toMatchObject({ site: "calc.streamerosai.com", real: 1, idle: 1 });
    expect(ins.google.starts).toEqual([{ site: "calc.streamerosai.com", day: ins.google.rows[0].day }]);
  });

  it("walks the owner's browser through every site and back to the dashboard", async () => {
    expect(meStep(new URLSearchParams("v=on"))).toBe("https://streamerosai.com/#pulse-me=on-0");
    expect(meStep(new URLSearchParams("v=off&step=3"))).toBe("https://campus.streamerosai.com/#pulse-me=off-3");
    expect(meStep(new URLSearchParams("v=on&step=12"))).toBe("https://sable.streamerosai.com/#pulse-me=on-12");
    expect(meStep(new URLSearchParams("v=on&step=13"))).toBe("https://analytics.streamerosai.com/watch/?me=on");
    expect(meStep(new URLSearchParams("v=https://evil.example&step=999"))).toBe("https://analytics.streamerosai.com/watch/?me=on");
    const r = await get({ DB: fakeD1() }, "/me?v=on&step=11");
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("https://esport.streamerosai.com/#pulse-me=on-11");
    // the script only ever goes back to its own Worker, never to an address taken from the page
    expect(TRACKER).toMatch(/location\.replace\(new URL\(s\.src\)\.origin \+ '\/me\?v='/);
  });
});

describe("the browser script", () => {
  it("is valid JavaScript and small", () => {
    expect(() => new Function(TRACKER)).not.toThrow();
    // 13,500: room for the health measurements added 24 Nov 2026 (error messages, translation, taps, layout jumps, forms)
    expect(TRACKER.length).toBeLessThan(13500);
    expect(TRACKER).toMatch(/addEventListener\('submit'/);
  });

  it("marks or unmarks the owner's device and hops to the next site, even with Do Not Track on", () => {
    const run = (hash: string, stored: Record<string, string>) => {
      const went: string[] = [];
      const localStorage = { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; }, removeItem: (k: string) => { delete stored[k]; } };
      const document = { currentScript: { src: "https://pulse.test/p.js", getAttribute: () => null } };
      const location = { hash, hostname: "calc.streamerosai.com", replace: (u: string) => went.push(u) };
      new Function("document", "window", "navigator", "location", "localStorage", TRACKER)(document, {}, { doNotTrack: "1" }, location, localStorage);
      return went;
    };
    const store: Record<string, string> = {};
    expect(run("#pulse-me=on-3", store)).toEqual(["https://pulse.test/me?v=on&step=4"]);
    expect(store).toEqual({ _pme: "1" });
    expect(run("#pulse-me=off-11", store)).toEqual(["https://pulse.test/me?v=off&step=12"]);
    expect(store).toEqual({});
    // without a step number it only sets the flag and stays on the page
    expect(run("#pulse-me=on", store)).toEqual([]);
    expect(store).toEqual({ _pme: "1" });
    expect(run("#section-2", {})).toEqual([]);
  });

  it("holds the privacy rules in code: no cookies, no stored id, no typed text", () => {
    // The one allowed .value: a layout-shift entry's size (a number the browser measures), named shift.value. Nothing else.
    expect(TRACKER.match(/shift\.value/g)).toHaveLength(1);
    expect(TRACKER.replace("shift.value", "")).not.toMatch(/document\.cookie|\.value\b/);
    // the only thing ever kept in the browser beyond the tab is the owner's yes/no "this is my device" flag
    const stored = [...TRACKER.matchAll(/localStorage\.(\w+)\('([^']+)'/g)].map((m) => m[2]);
    expect(stored.length).toBeGreaterThan(0);
    expect(new Set(stored)).toEqual(new Set(["_pme"]));
    expect(TRACKER.match(/localStorage/g)).toHaveLength(stored.length);
    expect(TRACKER).toMatch(/globalPrivacyControl/);
    expect(TRACKER).toMatch(/doNotTrack/);
  });
});

describe("insights", () => {
  const qs = (o: Record<string, string> = {}) => new URLSearchParams({ days: "28", ...o });
  async function seed() {
    const env = { DB: fakeD1() };
    // a real visitor from search opens two pages and downloads a file; a second real visitor only reads; one bot
    await ingest(post(msg({ i: "hit0000001a", u: "sessaaaaaaa", p: "/", r: "https://www.google.com/", hu: 1, a: 20, sc: 80, lc: 1800, st: 200 })), env);
    await ingest(post(msg({ i: "hit0000001b", u: "sessaaaaaaa", p: "/emi-calculator/", r: "https://calc.streamerosai.com/", hu: 1, a: 30, sc: 60, c: [{ n: 1, t: 900, k: "dl", l: "Guide", h: "guide.pdf", x: 10, y: 10, g: "main", z: 0 }, { n: 2, t: 1200, k: "goal", l: "calc_done", h: "", x: 0, y: 0, g: "", z: 0 }] })), env);
    await ingest(post(msg({ i: "hit0000002a", u: "sessbbbbbbb", p: "/", r: "https://dev.to/x", hu: 1, a: 9, sc: 30, er: 2 })), env);
    await ingest(post(msg({ i: "hit0000003a", u: "sessccccccc", p: "/gone/", r: "https://www.bing.com/", hu: 1, a: 4, st: 404 })), env);
    await ingest(post(msg({ i: "hit0000004a", u: "sessddddddd", p: "/", hu: 0 }), { ua: "python-requests/2.31" }), env);
    return env;
  }

  it("counts people, wins, sources, entries and exits, and the second page people go to", async () => {
    const env = await seed();
    // visits are stamped with now(), so the two pages of one session would tie: space them like real life
    env.DB.db.exec("UPDATE hits SET ts = ts - 5000 WHERE id='hit0000001a'");
    const r = await insights(env, qs());
    // three people made three visits and opened four pages; one of them tapped something
    expect(r.compare).toMatchObject({ real: 3, visits: 3, pages: 4, wins: 1, bots: 1 });
    expect(r.sources.find((x: { ref_kind: string }) => x.ref_kind === "search")).toMatchObject({ visits: 1, wins: 0 });
    const home = r.pages.find((x: { path: string }) => x.path === "/");
    expect(home).toMatchObject({ visits: 2, entries: 2, exits: 1 });
    expect(r.pages.find((x: { path: string }) => x.path === "/emi-calculator/")).toMatchObject({ visits: 1, wins: 1, exits: 1 });
    expect(r.flows[0]).toMatchObject({ from_path: "/", to_path: "/emi-calculator/", n: 1 });
    expect(r.funnel).toMatchObject({ sessions: 3 + 0, multi: 1, won: 1 });
    expect(r.actedDaily.reduce((a: number, d: { n: number }) => a + d.n, 0)).toBe(1);
  });

  it("lists broken pages, script errors and speed, and turns them into alerts", async () => {
    const env = await seed();
    const r = await insights(env, qs());
    expect(r.broken[0]).toMatchObject({ path: "/gone/", ref_host: "bing.com", n: 1 });
    expect(r.errors[0]).toMatchObject({ path: "/", errors: 2 });
    expect(r.speed[0]).toMatchObject({ path: "/", lcp: 1800 });
    const titles = r.alerts.map((a: { title: string }) => a.title).join(" | ");
    expect(titles).toMatch(/downloaded guide\.pdf/);
    expect(titles).toMatch(/Goal reached: calc_done/);
    expect(titles).toMatch(/broken page \(\/gone\/\)/);
  });

  it("reports health details: error messages, translated visits, dead taps, slow taps, layout jumps, forms left unsent", async () => {
    const env = await seed();
    // a Brazilian visitor reading through Google Translate hits two script errors and taps on plain text
    await ingest(post(msg({ i: "hit0000005a", u: "sesseeeeeee", p: "/points/", hu: 1, a: 60, er: 2, tr: 1, tl: "pt", nt: "3g", ip: 640, cl: 250,
      em: ["Failed to execute 'removeChild' on 'Node' @app.js:12", "Failed to execute 'removeChild' on 'Node' @app.js:12"],
      c: [{ n: 1, t: 500, k: "other", l: "span", h: "", x: 40, y: 300, g: "main#table", z: 0 }, { n: 2, t: 900, k: "fab", l: "signup", h: "", x: 0, y: 0, g: "", z: 0 }] })), env);
    const r = await insights(env, qs());
    expect(r.health.errorMsgs[0]).toMatchObject({ path: "/points/", n: 2, translated: 2 });
    expect(r.health.errorMsgs[0].msg).toMatch(/removeChild/);
    expect(r.health.translated[0]).toMatchObject({ tl: "pt", visits: 1, errored: 1 });
    expect(r.health.deadSpots[0]).toMatchObject({ path: "/points/", label: "span", sec: "main#table", n: 1 });
    expect(r.health.slowTaps[0]).toMatchObject({ path: "/points/", worst: 640 });
    expect(r.health.jumps[0]).toMatchObject({ path: "/points/", cls: 250 });
    expect(r.health.formsLeft[0]).toMatchObject({ form: "signup", left_unsent: 1, sent: 0 });
    expect(r.alerts.map((a: { title: string }) => a.title).join(" | ")).toMatch(/translated page: \/points\//);
    // a form left unsent is not a win
    expect(r.compare.wins).toBe(1);
  });

  it("files React hydration errors on translated pages as recovered noise, without a script-error alert", async () => {
    const env = { DB: fakeD1() };
    await ingest(post(msg({ i: "hydr0000001", u: "sesshydr001", p: "/points/", hu: 1, er: 2, tr: 1, tl: "pt",
      em: ["Minified React error #418; visit https://react.dev/errors/418?args[]=x @main.js:1", "Minified React error #423; visit https://react.dev/errors/423 @main.js:1"] })), env);
    await ingest(post(msg({ i: "real0000err", u: "sessrealerr", p: "/emi-calculator/", hu: 1, er: 1, em: ["TypeError: x is undefined @app.js:9"] })), env);
    const r = await insights(env, new URLSearchParams({ days: "28" }));
    const hy = r.health.errorMsgs.filter((e: { path: string }) => e.path === "/points/");
    expect(hy.every((e: { noise: number; hydration: number }) => e.noise === 1 && e.hydration === 1)).toBe(true);
    expect(hy[0].msg).not.toMatch(/args/); // query strings are stripped from URLs in messages
    expect(r.errors.find((e: { path: string }) => e.path === "/points/").noise).toBe(1);
    const titles = r.alerts.map((a: { title: string }) => a.title).join(" | ");
    expect(titles).not.toMatch(/\/points\//);
    expect(titles).toMatch(/script error happened on \/emi-calculator\//);
  });

  it("filters by site and never throws on an empty database", async () => {
    const r = await insights({ DB: fakeD1() }, qs({ site: "calc.streamerosai.com" }));
    expect(r.compare).toMatchObject({ real: 0, wins: 0 });
    expect(r.alerts).toEqual([]);
  });
});

describe("form inbox", () => {
  const KEY = "open-sesame";
  const lead = (body: object, origin: string | null = "https://campus.streamerosai.com", ip = "10.9.9.9") => {
    const headers: Record<string, string> = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
    if (origin) headers.Origin = origin;
    const req = new Request("https://pulse.test/lead", { method: "POST", body: JSON.stringify(body), headers });
    Object.defineProperty(req, "cf", { value: { country: "IN" } });
    return req;
  };
  const get = (env: object, path: string, key?: string) =>
    worker.fetch(new Request(`https://pulse.test${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);

  it("keeps a form from one of our sites, with the visit's source, and lists it only with the key", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: KEY };
    // the visitor arrived from ChatGPT, then sent the enquiry form two pages later in the same tab
    await ingest(post(msg({ s: "campus.streamerosai.com", i: "leadhit0001", u: "sesslead001", p: "/guides/bca/", r: "https://chatgpt.com/", hu: 1 }), { origin: "https://campus.streamerosai.com" }), env);
    const r = await worker.fetch(lead({ site: "campus.streamerosai.com", form: "enquiry", name: "Asha", email: "Asha@Example.com", phone: "+91 98765 43210", message: "I need help with my MCA project", path: "/mentored/?x=1", sid: "sesslead001", extra: { degree: "MCA", tier: "Mentored" } }), env);
    expect(r.status).toBe(200);
    expect((await r.json()).ok).toBe(true);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("https://campus.streamerosai.com");

    expect((await get(env, "/v/leads")).status).toBe(401);
    const list = await (await get(env, "/v/leads", KEY)).json();
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0]).toMatchObject({ site: "campus.streamerosai.com", form: "enquiry", name: "Asha", email: "asha@example.com", path: "/mentored/", landing: "/guides/bca/", ref_kind: "ai", ref_host: "chatgpt.com", country: "IN", status: "new" });
    expect(list.rows[0].extra).toEqual({ degree: "MCA", tier: "Mentored" });
    expect(list.bySite[0]).toMatchObject({ site: "campus.streamerosai.com", n: 1 });
    expect(list.bySource[0]).toMatchObject({ ref_host: "chatgpt.com", n: 1 });
  });

  it("lets the owner mark a lead replied, won or spam, and leaves spam out of the breakdowns", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: KEY };
    await worker.fetch(lead({ site: "campus.streamerosai.com", form: "enquiry", email: "a@b.co", message: "hi" }), env);
    const id = (await (await get(env, "/v/leads", KEY)).json()).rows[0].id;
    const upd = (body: object, key?: string) => worker.fetch(new Request("https://pulse.test/v/leads/update", { method: "POST", body: JSON.stringify(body), headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);
    expect((await upd({ id, status: "won" })).status).toBe(401);
    expect(await (await upd({ id, status: "nonsense" }, KEY)).json()).toMatchObject({ ok: false });
    expect(await (await upd({ id, status: "spam", note: "bot text" }, KEY)).json()).toMatchObject({ ok: true, changed: 1 });
    const list = await (await get(env, "/v/leads", KEY)).json();
    expect(list.rows[0]).toMatchObject({ status: "spam", note: "bot text" });
    expect(list.bySite).toHaveLength(0);
  });

  it("refuses other websites, empty or broken forms, and floods; accepts a honeypot silently without saving", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: KEY };
    let n = 0;
    const one = (body: object, origin: string | null = "https://campus.streamerosai.com") => worker.fetch(lead(body, origin, `10.8.0.${++n}`), env);
    expect((await one({ site: "campus.streamerosai.com", message: "x" }, "https://evil.example")).status).toBe(403);
    expect((await one({ site: "campus.streamerosai.com", message: "x" }, null)).status).toBe(403);
    // a site may only file forms for itself
    expect((await one({ site: "indiansolar.streamerosai.com", message: "x" })).status).toBe(400);
    expect((await one({ site: "campus.streamerosai.com", name: "only a name" })).status).toBe(400);
    expect((await one({ site: "campus.streamerosai.com", email: "not-an-email", message: "x" })).status).toBe(400);
    expect((await one({ site: "campus.streamerosai.com", message: "x", website: "http://spam" })).status).toBe(200);
    expect((await (await get(env, "/v/leads", KEY)).json()).rows).toHaveLength(0);
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await worker.fetch(lead({ site: "campus.streamerosai.com", message: `m${i}` }, "https://campus.streamerosai.com", "10.7.7.7"), env)).status);
    expect(codes.slice(0, 5).every((c) => c === 200)).toBe(true);
    expect(codes[6]).toBe(429);
  });

  it("answers the browser's preflight for our sites only", async () => {
    const env = { DB: fakeD1(), PULSE_KEY: KEY };
    const pre = (origin: string) => worker.fetch(new Request("https://pulse.test/lead", { method: "OPTIONS", headers: { Origin: origin } }), env);
    expect((await pre("https://yk.streamerosai.com")).headers.get("Access-Control-Allow-Origin")).toBe("https://yk.streamerosai.com");
    expect((await pre("https://evil.example")).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("esports numbers", () => {
  const ESPORTS = `
    CREATE TABLE users (id TEXT, email TEXT, name TEXT, pw_hash TEXT, created_at TEXT, email_verified_at TEXT, discord_user_id TEXT);
    CREATE TABLE organisations (id TEXT); CREATE TABLE teams (id TEXT); CREATE TABLE events (id TEXT);
    CREATE TABLE tournaments (id TEXT); CREATE TABLE registrations (id TEXT); CREATE TABLE player_profiles (id TEXT);
    CREATE TABLE feedback_reports (id TEXT, created_at INTEGER, kind TEXT, message TEXT, page_path TEXT, signed_in INTEGER, contact TEXT, status TEXT);
    CREATE TABLE contact_messages (id TEXT, name TEXT, email TEXT, message TEXT, created_at TEXT);`;
  function esportsDb() {
    const d = fakeD1();
    d.db.exec(ESPORTS);
    const now = new Date().toISOString();
    d.db.exec(`INSERT INTO users VALUES ('u1','a@x.co','A','secret-hash','${now}','${now}',NULL), ('u2','b@x.co','B','secret-hash','${now}',NULL,'123');
      INSERT INTO organisations VALUES ('o1'); INSERT INTO teams VALUES ('t1'),('t2');
      INSERT INTO feedback_reports VALUES ('f1', ${Math.floor(Date.now() / 1000)}, 'bug', 'Something is broken', '/', 0, '', 'new');`);
    return d;
  }
  const get = (env: object, key?: string) => worker.fetch(new Request("https://pulse.test/v/esports", { headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);

  it("shows sign-ups, confirmed emails, counts and app feedback behind the key, never password hashes or emails", async () => {
    const env = { DB: fakeD1(), ESPORTS_DB: esportsDb(), PULSE_KEY: "open-sesame" };
    expect((await get(env)).status).toBe(401);
    const r = await (await get(env, "open-sesame")).json();
    expect(r.users).toMatchObject({ total: 2, verified: 1, discord: 1 });
    expect(r.inPeriod).toMatchObject({ n: 2, verified: 1 });
    expect(r.counts).toMatchObject({ orgs: 1, teams: 2, events: 0 });
    expect(r.feedback[0]).toMatchObject({ kind: "bug", message: "Something is broken", page_path: "/" });
    expect(JSON.stringify(r)).not.toMatch(/secret-hash|a@x\.co|b@x\.co/);
  });
});
