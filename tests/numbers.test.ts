import { describe, expect, it } from "vitest";
import health from "./fixtures/health.json";
import summary from "./fixtures/summary.json";
import goals from "./fixtures/goals.json";
import leads from "./fixtures/leads.json";
import { goalOf, inboxForms, indexBreakdown, notCounted, reachedGoal, reconciles, sources, trackerTotals } from "../src/lib/numbers";
import { dayPeople, sourceGroups, splitPeople } from "../src/lib/home";
import { splitAll, splitIndex } from "../src/lib/indexing";
import type { HealthSite } from "../src/lib/types";

// Fixtures are the real saved files of 30 Nov 2026 (health.json from the index check, /v/summary and /v/goals for 28 days),
// trimmed of URL lists; leads.json is made up, in the /v/leads shape, with no personal data.
const sites = Object.values(health.index) as HealthSite[];

describe("Google indexing reconciles", () => {
  it("indexed + not indexed + noindex on purpose + new + failed = pages in the sitemap, for all sites", () => {
    const b = indexBreakdown(sites);
    expect(reconciles(b)).toBe(true);
    expect(b.sitemap).toBe(876);
    expect(b.indexed).toBe(452);
    expect(b.notIndexed).toBe(280);
    // the bucket the old screen never showed: 137 noindex on purpose + 7 new, not checked yet
    expect(b.onPurpose).toBe(137);
    expect(b.waiting).toBe(7);
    expect(notCounted(b)).toBe(144);
    expect(b.indexed + b.notIndexed + notCounted(b)).toBe(b.sitemap);
  });
  it("not indexed is exactly its three reasons (plus any other reason Google gave)", () => {
    const b = indexBreakdown(sites);
    expect(b.crawled + b.discovered + b.unknown + b.otherNot).toBe(b.notIndexed);
    expect([b.crawled, b.discovered, b.unknown]).toEqual([166, 67, 47]);
  });
  it("reconciles for every site on its own, and the per-site rows add up to the all-sites row", () => {
    let sum = 0;
    for (const s of sites) {
      const b = indexBreakdown([s]);
      expect(reconciles(b), s.property).toBe(true);
      sum += b.notIndexed;
    }
    expect(sum).toBe(indexBreakdown(sites).notIndexed);
  });
  it("matches the table's own split (splitIndex), so the card and the table never disagree", () => {
    const t = splitAll(sites);
    const b = indexBreakdown(sites);
    expect(t.real).toBe(b.notIndexed);
    expect(t.indexed).toBe(b.indexed);
    expect(t.checked).toBe(b.sitemap);
    expect(t.onPurpose + t.waiting + t.failed).toBe(notCounted(b));
  });
  it("an older copy whose states do not cover every page still adds up (the gap is not indexed, reason not given)", () => {
    const s: HealthSite = { property: "x", inspected: 10, indexed: 4, notIndexed: 6, byState: { "Submitted and indexed": 4, "Not found (404)": 2 }, urls: [] };
    const b = indexBreakdown([s]);
    expect(reconciles(b)).toBe(true);
    expect(b.otherNot).toBe(6);
    expect(splitIndex(s).real).toBe(b.notIndexed);
  });
});

describe("tracker numbers are one number everywhere", () => {
  it("real people = interacted + only looked; bots stay apart", () => {
    const t = trackerTotals(summary as never);
    expect(t).toMatchObject({ acted: 172, looked: 237, people: 409, bots: 40 });
    expect(t.people).toBe(t.acted + t.looked);
    // the same rule Home's 'visited today' and 'online now' use
    expect(splitPeople(summary.status.map((r) => ({ status: r.status, n: r.people }))).people).toBe(t.people);
  });
  it("visits are real people's visits only", () => {
    expect(trackerTotals(summary as never).visits).toBe(204 + 237);
  });
  it("visited today never exceeds the period's daily rows", () => {
    const day = summary.daily[summary.daily.length - 1]!.day;
    const p = dayPeople(summary.daily as never, day);
    expect(p.people).toBe(p.acted + p.looked);
  });
  it("source boxes add up to every arrival from outside the site", () => {
    const s = sources(summary as never)!;
    const outside = summary.kinds.filter((k) => k.ref_kind !== "internal").reduce((a, k) => a + k.n, 0);
    expect(s.total).toBe(outside);
    expect(sourceGroups(summary.kinds, summary.hosts).reduce((a, g) => a + g.n, 0)).toBe(outside);
  });
  it("ChatGPT visits tagged utm_source=chatgpt.com (filed as 'other') count as ChatGPT, so the AI tile matches the ChatGPT box", () => {
    const s = sources(summary as never)!;
    expect(s.chatgpt).toBe(59 + 3);
    expect(s.ai).toBe(s.chatgpt + s.otherAi);
    expect(s.other).toBe(60 - 59);
  });
});

describe("goals and forms", () => {
  it("reached a goal = people who completed any goal, the same number Home and Watch show", () => {
    expect(reachedGoal(goals as never)).toBe(21);
    expect(reachedGoal(null)).toBeNull();
  });
  it("reached a goal is never more than real people on those sites", () => {
    const people = goals.sites.reduce((a, s) => a + s.people, 0);
    expect(reachedGoal(goals as never)!).toBeLessThanOrEqual(people);
  });
  it("a goal type the tracker did not list reads as zero, not as missing", () => {
    expect(goalOf(goals as never, "whatsapp")).toEqual({ n: 0, people: 0, prevN: 0 });
    expect(goalOf(goals as never, "download")?.n).toBe(8);
  });
  it("forms submitted = rows in the form inbox; locked (null) without the key", () => {
    expect(inboxForms(leads)).toBe(4);
    expect(inboxForms(null)).toBeNull();
    // the tracker's 'form sent' goal (16 sends) is a different number and is never shown as 'forms submitted'
    expect(goalOf(goals as never, "form")?.n).not.toBe(inboxForms(leads));
  });
});
