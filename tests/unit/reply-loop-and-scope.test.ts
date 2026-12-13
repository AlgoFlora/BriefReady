import { describe, expect, test } from "vitest";
import { runPipeline } from "../../src/lib/pipeline/orchestrator";
import { runReplyLoop, checkScopeCreep } from "../../src/lib/pipeline/stageR";
import {
  exportAsEmail,
  exportAsMarkdown,
  exportAsPlainText,
  exportAsWhatsApp,
  exportClientConfirmationSheet,
} from "../../src/lib/compose/exporters";

describe("Stage R: Reply Loop, Versioning & Scope-Creep Tripwire", () => {
  test("resolves missing/unclear items using verified reply quotes and produces v2 diff", async () => {
    const v1 = await runPipeline("Build a modern website quickly.", {
      language:"auto", role: "freelancer",
      projectType: "website",
    });

    const sessionV1 = {
      id: "sess-1",
      context: { language:"auto", role: "freelancer" as const, projectType: "website" },
      versions: [v1],
    };

    const replyText =
      "Need 5 pages (Home, About, Services, Blog, Contact). Deadline is May 15. Budget is $2,500. I will provide all copy and logo.";

    const v2 = await runReplyLoop(sessionV1, replyText);

    expect(v2.n).toBe(2);
    expect(v2.diff).toBeDefined();
    expect(v2.diff!.resolvedItemIds.length).toBeGreaterThanOrEqual(1);
    expect(v2.items.some((i) => i.source === "reply" && i.status === "confirmed")).toBe(true);
    expect(v2.verifyReport.quoteValidityRate).toBe(1);
    expect(v2.questions.some((q) => q.resolved === true)).toBe(true);
    // Ensure zero duplicate item IDs across v1 retained + reply + new missing items
    const itemIds = v2.items.map((i) => i.id);
    expect(new Set(itemIds).size).toBe(itemIds.length);
  });

  test("Scope-Creep Tripwire flags new out-of-scope requests against confirmed brief", async () => {
    const v1 = await runPipeline(
      "Build a 5-page marketing website with a contact form by May 15 for $2,500.",
      { language:"auto", role: "freelancer", projectType: "website" }
    );
    const session = {
      id: "sess-2",
      context: { language:"auto", role: "freelancer" as const, projectType: "website" },
      versions: [v1],
    };

    const outOfScope = checkScopeCreep(
      session,
      "Also can you add a full mobile app in React Native and Stripe subscription billing?"
    );
    expect(outOfScope.verdict).toBe("out_of_scope");

    const inScope = checkScopeCreep(
      session,
      "Just checking on the contact form on the 5-page marketing website."
    );
    expect(["in_scope", "needs_confirmation"]).toContain(inScope.verdict);
  });

  test("Exporters format Markdown, Plain Text, WhatsApp, Email, and Confirmation Sheet cleanly", async () => {
    const v1 = await runPipeline(
      "Build a website with <script>alert(1)</script> landing page by June 1.",
      { language:"auto", role: "freelancer", projectType: "website" }
    );
    const md = exportAsMarkdown(v1);
    const txt = exportAsPlainText(v1);
    const wa = exportAsWhatsApp(v1.questions);
    const email = exportAsEmail(v1.questions);
    const sheet = exportClientConfirmationSheet(v1);

    expect(md).toContain("PROJECT BRIEF");
    expect(md).toContain("To be confirmed");
    expect(txt).toContain("PROJECT BRIEF");
    expect(wa.length).toBeGreaterThan(20);
    expect(email).toContain("Subject:");
    expect(sheet).toContain("Client Confirmation Sheet");
  });
});

