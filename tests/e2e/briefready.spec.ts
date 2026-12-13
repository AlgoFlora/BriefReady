import { expect, test } from "@playwright/test";

test.describe("BriefReady End-to-End Owner + Client Quiz + Scope Protection", () => {
  test("full bakery discovery, interactive adaptive client quiz, scope approval, and tripwire flow", async ({
    page,
    context,
  }) => {
    // 1. Landing page interactive example
    await page.goto("/");
    await expect(page.getByText("Understand the project")).toBeVisible();

    // 2. Sign up as Owner (works in production mode too)
    await page.goto("/sign-up");
    await page.getByPlaceholder("Asha Design Studio").fill("E2E Bakery Owner");
    await page.getByPlaceholder("asha@studio.com").fill(`owner-${Date.now()}@example.org`);
    await page.locator('input[type="password"]').fill("StrongPass123!");
    await page.getByRole("button", { name: /Create workspace/i }).click();
    await page.waitForURL(/\/dashboard/);

    // 3. Create Bakery Worked Example Project
    await page.goto("/analysis/new?sample=bakery-worked");
    await page.getByRole("button", { name: /Check privacy/i }).click();
    await expect(page.getByText(/Message after hiding personal details/i)).toBeVisible();
    await page.getByRole("button", { name: /Create project/i }).click();
    await page.waitForURL(/\/projects\/prj_/);

    // 4. Verify Requirements page shows bakery, delivery, booking & auto-generated quiz link!
    await expect(page.getByText(/bakery/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Launch Interactive Quiz/i })).toBeVisible();

    // 5. Publish Interactive Client Quiz Link (or verify it exists)
    await page.getByRole("link", { name: "Quiz & Client Link", exact: true }).click();
    await page.waitForURL(/\/questions/);
    await page.getByRole("button", { name: /Publish New Client Quiz Link/i }).click();
    const previewLink = page.getByRole("link", { name: /Preview as Client/i });
    await expect(previewLink).toBeVisible();
    const clientHref = await previewLink.getAttribute("href");
    expect(clientHref).toContain("/c/");

    // 6. Open Client Quiz in a separate clean page (no owner cookies needed for token view)
    const clientPage = await context.newPage();
    await clientPage.goto(clientHref!);
    await expect(clientPage.getByText(/Artisan Bakery Website/i).first()).toBeVisible();
    await clientPage.getByRole("button", { name: /Let’s start|Start/i }).click();

    // Answer questions until Review screen appears
    for (let step = 0; step < 16; step++) {
      const reviewHeading = clientPage.getByRole("heading", { name: /Review your answers/i });
      if (await reviewHeading.isVisible()) break;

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
      await clientPage.waitForTimeout(150);
    }

    await expect(clientPage.getByRole("heading", { name: /Review your answers/i })).toBeVisible();
    await clientPage.getByRole("button", { name: /Submit answers/i }).click();

    // Approve Scope
    await clientPage.getByLabel(/Your full name/i).fill("Maya Baker");
    clientPage.once("dialog", (dialog) => dialog.accept());
    await clientPage.getByRole("button", { name: /Approve scope/i }).click();
    await expect(clientPage.getByRole("heading", { name: /Scope approved/i })).toBeVisible();
    await clientPage.close();

    // 7. Verify Scope Guard & Proof Center
    await page.getByRole("link", { name: "Scope Guard", exact: true }).click();
    await page.waitForURL(/\/scope/);
    await expect(page.getByText(/Approved Scope Baseline/i)).toBeVisible();

    await page.goto("/proof");
    await expect(page.getByText(/100%/).first()).toBeVisible();
  });
});
