import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [390, 844],
  [1440, 900],
  [320, 568],
]) {
  test("responsive workspace " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
      expect
        .soft(await page.evaluate(() => document.documentElement.scrollWidth), name)
        .toBeLessThanOrEqual(width);
    };
    await page.goto("/");
    const tour = page.getByRole("complementary", { name: "Project tour" });
    await expect(tour).toBeVisible();
    await capture("tour");
    await page.keyboard.press("Escape");
    await expect(tour).toHaveCount(0);
    await capture("home");
    await page.goto("/dashboard");
    await expect(page.getByText("No projects yet")).toBeVisible();
    await capture("dashboard");
    if (width < 768) {
      const toggle = page.getByRole("button", { name: "Toggle navigation menu" });
      await toggle.click();
      await expect(page.locator("#sidebar a").first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(toggle).toBeFocused();
    }
    await page.goto("/analysis/new?sample=bakery-worked");
    await expect(page.locator("[data-walk=privacy]")).toBeEnabled();
    await capture("new");
    await page.locator("[data-walk=name]").fill("Bakery" + "International".repeat(8));
    await page.locator("[data-walk=privacy]").click();
    await expect(page.locator("[data-walk=create]")).toBeVisible();
    await capture("privacy");
    await page.locator("[data-walk=create]").click();
    const launch = page.locator("[data-walk=launch]");
    await expect(launch).toBeVisible();
    await capture("project");
    await launch.click();
    await page.locator("[data-walk=start]").click();
    await expect(page.locator("[data-walk=answer]")).toBeVisible();
    await expect(page.locator("[data-walk=answer]").locator("..")).toHaveCSS("opacity", "1");
    await capture("quiz");
  });
}

test("dashboard loading, recovery, offline settings and unavailable project", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/projects",
    async (route) => {
      await pending;
      await route.fulfill({ status: 503, json: { error: "Test service unavailable" } });
    },
    { times: 1 },
  );
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Skip tour" }).click();
  await expect(page.getByText("Loading your projects…")).toBeVisible();
  release();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Test service unavailable");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No projects yet")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByText(/No hosted AI key is configured/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("settings.png") });
  await page.goto("/projects/prj_missing");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Project not found");
  await expect(page.locator("[data-walk=launch]")).toHaveCount(0);
});
