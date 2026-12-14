import { test, expect } from "@playwright/test";

test("guided project from text file to quiz and recent activity", async ({ page }) => {
  test.setTimeout(100000);
  const tour = page.getByRole("complementary", { name: "Project tour" });
  const go = async (name: string) => tour.getByRole("button", { name, exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await go("New project");
  await expect(page.locator("[data-walk=samples] button")).toHaveCount(2);
  const message = "I need a modern website for my bakery. It should have delivery and booking. ASAP.";
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "Cake shop.txt", mimeType: "text/plain", buffer: Buffer.from(message) });
  await expect(page.locator("textarea")).toHaveValue(message);
  await go("Check privacy");
  await go("Create now");
  await go("Open quiz");
  await expect(tour).toHaveCount(0);
  await page.locator("[data-walk=start]").click();
  for (let i = 0; i < 25; i++) {
    const active = page.locator("[data-walk=answer]");
    await page.locator("[data-walk=answer],[data-walk=submit]").first().waitFor();
    if (await page.locator("[data-walk=submit]").isVisible()) break;
    const old = await active.elementHandle();
    await active.getByRole("button", { name: /Not sure/i }).click();
    await page.waitForFunction((el) => !el?.isConnected, old);
  }
  await page.locator("[data-walk=submit]").click();
  await page.locator("[data-walk=return]").click();
  await expect(page.locator("[data-walk=recent]").first()).toContainText("Cake shop");
  await page.goto("/projects");
  await page.locator("[data-open]").first().click();
  await page.locator('[data-walk=progress] a[href$="/intelligence"]').click();
  await page
    .locator("button[aria-pressed]")
    .filter({ hasText: /look and feel/i })
    .click();
  await expect(page.getByText("Ask the client", { exact: true })).toBeVisible();
  await page.getByText("Estimate time and cost", { exact: true }).click();
  await page.getByLabel("Hourly rate (₹)").fill("500");
  await expect(page.getByText(/hours · .*days ·/)).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.locator("[data-walk=new]")).toBeVisible();
  await expect(tour).toHaveCount(0);
  await page.getByRole("button", { name: "Tour", exact: true }).click();
  await expect(tour).toContainText("Step 1 of 5");
  await go("New project");
  await go("Skip tour");
  await page.reload();
  await expect(page.locator("[data-walk=samples]")).toBeVisible();
  await expect(tour).toHaveCount(0);
});

test("spotlight follows the active control and Escape dismisses it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const spotlight = page.locator(".walk-spotlight");
  for (const key of ["new", "samples", "privacy", "create"]) {
    const target = page.locator(`[data-walk="${key}"].walk-focus`);
    await expect(target).toBeVisible();
    await expect(spotlight).toHaveCSS("pointer-events", "none");
    await expect
      .poll(async () => {
        const rect = await target.boundingBox();
        const frame = await spotlight.boundingBox();
        return !!(
          rect &&
          frame &&
          Math.abs(frame.x - rect.x + 7) < 2 &&
          Math.abs(frame.y - rect.y + 7) < 2 &&
          Math.abs(frame.width - rect.width - 14) < 2
        );
      })
      .toBe(true);
    if (key === "create") break;
    if (key === "samples") await target.getByRole("button", { name: "Bakery website" }).click();
    else await target.click();
  }
  await page.keyboard.press("Escape");
  await expect(spotlight).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create project" })).toBeEnabled();
});
