import { describe, expect, it } from "vitest";
import { fileOf, typeOf } from "../src/views/LeadHub";

// The Leads page sorts each tracked moment into a résumé, an app (the betas), another file or a contact tap (10 Dec 2026).
describe("lead moments", () => {
  it("a résumé is any file or button named resume or CV", () => {
    expect(typeOf({ kind: "dl", label: "Download CV", href: "https://yk.streamerosai.com/Resume.pdf" })).toBe("resume");
    expect(typeOf({ kind: "dl", label: "Get it", href: "https://yk.streamerosai.com/Yaseen-IQVIA-Resume.pdf" })).toBe("resume");
  });
  it("installers are the beta downloads", () => {
    expect(typeOf({ kind: "dl", label: "Download for Windows", href: "https://streamerosai.com/downloads/streamerOS_1.0.1_x64-setup.exe" })).toBe("app");
    expect(typeOf({ kind: "dl", label: "Download for Android", href: "https://spotai.streamerosai.com/spotai-demo.apk" })).toBe("app");
  });
  it("other files stay other files", () => {
    expect(typeOf({ kind: "dl", label: "sample report", href: "https://campus.streamerosai.com/sample-final-year-project-report.pdf" })).toBe("file");
  });
  it("email, phone and WhatsApp taps", () => {
    expect(typeOf({ kind: "mail", label: "Email", href: "mailto:a@b.c" })).toBe("email");
    expect(typeOf({ kind: "tel", label: "Call", href: "tel:+91" })).toBe("phone");
    expect(typeOf({ kind: "out", label: "WhatsApp", href: "https://wa.me/91" })).toBe("whatsapp");
  });
  it("the file name is the last part of the link, decoded, without a query", () => {
    expect(fileOf("https://x.com/a/My%20CV.pdf?v=2")).toBe("My CV.pdf");
  });
});
