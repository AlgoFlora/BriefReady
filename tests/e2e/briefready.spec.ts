import { expect, test } from "@playwright/test";

test.describe("BriefReady End-to-End Owner + Client Quiz + Scope Protection", () => {
  test("full bakery discovery, interactive adaptive client quiz, scope approval, and tripwire flow", async ({
    page,
    browser,
  }) => {
    // Landing page interactive example
    await page.goto("/");
    await expect(page.getByText("Understand the project")).toBeVisible();

    await page.getByRole("button", { name: "Skip tour" }).click();
    await page.goto("/analysis/new?sample=bakery-worked");
    await page.getByRole("button", { name: /Check privacy/i }).click();
    await expect(page.getByText(/Message after hiding personal details/i)).toBeVisible();
    await page.getByRole("button", { name: /Create project/i }).click();
    await page.waitForURL(/\/projects\/prj_/);

    // Verify Requirements page shows bakery, delivery, booking & auto-generated quiz link!
    await expect(page.getByText(/bakery/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Launch Interactive Quiz/i })).toBeVisible();

    // Publish Interactive Client Quiz Link (or verify it exists)
    await page.getByRole("link", { name: "Quiz & Client Link", exact: true }).click();
    await page.waitForURL(/\/questions/);
    await page.getByRole("button", { name: /Publish New Client Quiz Link/i }).click();
    const previewLink = page.getByRole("link", { name: /Preview as Client/i });
    await expect(previewLink).toBeVisible();
    const clientHref = await previewLink.getAttribute("href");
    expect(clientHref).toContain("/c/");

    // Open Client Quiz in a separate clean page (no owner cookies needed for token view)
    const clientPage = await browser.newPage();
    await clientPage.goto(new URL(clientHref!, page.url()).href);
    await expect(clientPage.getByText(/Artisan Bakery Website/i).first()).toBeVisible();
    await clientPage.getByRole("button", { name: /Let’s start|Start/i }).click();

    // Answer questions until Review screen appears
    for (let step = 0; step < 16; step++) {
      const reviewHeading = clientPage.getByRole("heading", { name: /Review your answers/i });
      if (await reviewHeading.isVisible()) break;

      const question = await clientPage.getByRole("heading", { level: 1 }).innerText();
      const options = clientPage.locator("button.option");
      if ((await options.count()) > 0) {
        await options.first().click();
        await clientPage.getByRole("button", { name: "Next →", exact: true }).click();
      } else {
        const notSure = clientPage.getByRole("button", { name: /Not sure/i });
        if (await notSure.isVisible()) {
          await notSure.click();
        }
      }
      await expect(clientPage.getByRole("heading", { level: 1 })).not.toHaveText(question);
    }

    await expect(clientPage.getByRole("heading", { name: /Review your answers/i })).toBeVisible();
    await clientPage.getByRole("button", { name: /Submit answers/i }).click();

    // Approve Scope
    await clientPage.getByLabel(/Your full name/i).fill("Maya Baker");
    clientPage.once("dialog", (dialog) => dialog.accept());
    await clientPage.getByRole("button", { name: /Approve scope/i }).click();
    await expect(clientPage.getByRole("heading", { name: /Scope approved/i })).toBeVisible();
    await clientPage.close();

    // Verify Scope Guard & quality checks
    await page.getByRole("link", { name: "Scope Guard", exact: true }).click();
    await page.waitForURL(/\/scope/);
    await expect(page.getByText(/Approved Scope Baseline v1/i)).toBeVisible();

    await page.goto("/proof");
    await page.getByRole("button", { name: "Run checks" }).click();
    await expect(page.getByText("Quote Validity", { exact: true })).toBeVisible();
  });
});
