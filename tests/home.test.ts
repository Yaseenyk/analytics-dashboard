import { describe, expect, it } from "vitest";
import { dayPeople, istToday, reasonOf, splitPeople } from "../src/lib/home";

describe("real people on Home", () => {
  it("counts people who interacted and people who only looked; bots stay apart", () => {
    expect(splitPeople([{ status: "real", n: 3 }, { status: "unclear", n: 5 }, { status: "bot", n: 9 }])).toEqual({ people: 8, acted: 3, looked: 5, bots: 9 });
  });
  it("an only-looked visitor alone is still a real person", () => {
    expect(splitPeople([{ status: "unclear", n: 2 }]).people).toBe(2);
    expect(splitPeople(undefined)).toEqual({ people: 0, acted: 0, looked: 0, bots: 0 });
  });
  it("reads one Indian day from the tracker's daily rows", () => {
    const rows = [
      { day: "2026-11-29", status: "real", n: 4 },
      { day: "2026-11-30", status: "real", n: 1 },
      { day: "2026-11-30", status: "unclear", n: 6 },
      { day: "2026-11-30", status: "bot", n: 20 },
    ];
    expect(dayPeople(rows, "2026-11-30")).toEqual({ people: 7, acted: 1, looked: 6, bots: 20 });
  });
  it("Indian day turns over at 18:30 UTC", () => {
    expect(istToday(Date.parse("2026-11-30T18:29:00Z"))).toBe("2026-11-30");
    expect(istToday(Date.parse("2026-11-30T18:31:00Z"))).toBe("2026-12-01");
  });
});

describe("index reasons", () => {
  it("files Search Console states under the three reasons and leaves the rest out", () => {
    expect(reasonOf("Crawled - currently not indexed")).toBe("crawled");
    expect(reasonOf("Discovered - currently not indexed")).toBe("discovered");
    expect(reasonOf("URL is unknown to Google")).toBe("unknown");
    expect(reasonOf("New page: Google has not checked it yet")).toBeNull();
    expect(reasonOf("Excluded by ‘noindex’ tag")).toBeNull();
    expect(reasonOf("Submitted and indexed")).toBeNull();
  });
});

import { sourceGroups } from "../src/lib/home";
describe("where visitors came from", () => {
  it("splits ChatGPT, Google and Bing out of their kinds and keeps the rest in the kind", () => {
    const g = sourceGroups(
      [{ ref_kind: "ai", n: 5 }, { ref_kind: "search", n: 20 }, { ref_kind: "direct", n: 9 }, { ref_kind: "internal", n: 99 }, { ref_kind: "email", n: 1 }, { ref_kind: "other", n: 2 }],
      [{ ref_kind: "ai", ref_host: "chatgpt.com", n: 3 }, { ref_kind: "ai", ref_host: "perplexity.ai", n: 2 }, { ref_kind: "search", ref_host: "www.google.com", n: 15 }, { ref_kind: "search", ref_host: "www.bing.com", n: 4 }],
    );
    const by = Object.fromEntries(g.map((x) => [x.key, x.n]));
    expect(by).toMatchObject({ chatgpt: 3, ai: 2, google: 15, bing: 4, search: 1, direct: 9, other: 3 });
  });
});
