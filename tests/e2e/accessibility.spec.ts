import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test("public and workspace screens pass automated WCAG A and AA checks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Skip tour" }).click();
  for (const path of [
    "/",
    "/dashboard",
    "/analysis/new",
    "/quick",
    "/learn",
    "/settings",
    "/projects",
    "/proof",
    "/help",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    await checkPage(page, path);
  }
});

async function checkPage(page: Page, path: string) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const findings = result.violations.flatMap((rule) =>
    rule.nodes.map((node) => ({
      rule: rule.id,
      element: node.target,
      reason: node.failureSummary,
    })),
  );
  expect.soft(findings, path).toEqual([]);
}

test("saved project sections and client question on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Skip tour" }).click();
  const response = await page.request.post("/api/projects", {
    data: {
      name: "Studio Bakery",
      text: "We need a modern website for our bakery. Add booking and delivery.",
    },
  });
  expect(response.status()).toBe(201);
  const { project, autoLink } = await response.json();
  for (const section of [
    "",
    "questions",
    "readiness",
    "intelligence",
    "brief",
    "versions",
    "scope",
    "passport",
  ]) {
    const path = "/projects/" + project.id + (section ? "/" + section : "");
    const loaded = page.waitForResponse((r) => r.url().includes("/api/projects/" + project.id) && r.ok());
    await page.goto(path);
    await loaded;
    await expect(
      page.getByRole("main").getByText("Studio Bakery", { exact: true }).first(),
    ).toBeAttached();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth), section)
      .toBeLessThanOrEqual(390);
    await checkPage(page, section || "requirements");
  }
  await page.goto("/c/" + autoLink.token);
  await page.locator("[data-walk=start]").click();
  await expect(page.locator("[data-walk=answer]")).toBeVisible();
  // Measure the settled colors, after the question's entrance animation.
  await expect(page.locator("[data-walk=answer]").locator("..")).toHaveCSS("opacity", "1");
  await checkPage(page, "client question");
});
