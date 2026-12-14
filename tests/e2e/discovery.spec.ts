import { test, expect } from "@playwright/test";
test.use({ viewport: { width: 390, height: 844 } });
test("owner discovery, selected question, mobile correction, approval and scope", async ({
  request,
  page,
}) => {
  const post = async (path: string, data: unknown) => {
    const r = await request.post("/api/" + path, { data });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  expect((await request.get("/api/projects")).status()).toBe(200);
  const text = "I need a modern website for my bakery. It should have delivery and booking. ASAP.";
  const { project, snapshot } = await post("projects", { name: "Bakery", text, projectType: "website" });
  const projectId = project.id;
  const booking = snapshot.questions.find((q: any) => q.id === "Q_HD_BOOKING");
  expect(booking).toBeTruthy();
  const upload = await request.post("/api/projects/" + projectId + "/upload", {
    multipart: {
      file: {
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("We will provide all copy and photographs. The budget is $3000."),
      },
    },
  });
  expect(upload.ok(), await upload.text()).toBeTruthy();
  expect(
    (await upload.json()).snapshot.items.some((x: any) => x.mediaRef?.filename === "notes.txt"),
  ).toBeTruthy();
  const link = await post("links", { projectId, selectedQuestionIds: [booking.id] });
  const url = "/api/client/" + link.token;
  expect((await page.request.get("/api/projects/" + projectId)).status()).toBe(404);
  expect((await (await page.request.get(url)).json()).questions).toHaveLength(1);
  await page.goto(link.clientPath);
  const click = (name: RegExp) => page.getByRole("button", { name }).first().click({ timeout: 8000 });
  await click(/start/i);
  await click(/Time-slot/i);
  await click(/^Next/);
  await click(/^UPI$/);
  await click(/^Next/);
  await click(/QR/);
  await click(/^Next/);
  await expect(page.locator("h1")).toContainText(/proof|verif/i);
  await page.reload();
  await click(/Continue/);
  await click(/^Back/);
  await click(/^Back/);
  await click(/Automatic checkout/);
  await click(/^Next/);
  await expect(page.locator("h1")).toContainText("Review");
  const saved = await (await page.request.get(url)).json();
  expect(saved.responses).toHaveLength(2);
  expect(JSON.stringify(saved.confirmedSummary)).not.toContain("UPI");
  await click(/Submit answers/);
  await page.getByPlaceholder("Your full name").fill("Client");
  page.on("dialog", (dialog) => dialog.accept());
  await click(/Approve scope/);
  await expect(page.locator("h1")).toHaveText("Scope approved");
  const msg = "Also can you add a mobile app?";
  const cr = await post("change-requests", { projectId, title: "App", newRequestText: msg });
  expect(cr.changeRequest.status).toBe("proposed");
  const detail = await (await request.get("/api/projects/" + projectId)).json();
  expect(detail.baselines).toHaveLength(1);
  expect((await request.get("/api/projects/" + projectId + "/pdf")).ok()).toBeTruthy();
  const review = await request.patch("/api/change-requests", {
    data: { projectId, changeRequestId: cr.changeRequest.id, status: "awaiting_client" },
  });
  expect(review.ok()).toBeTruthy();
  await page.goto((await review.json()).clientPath);
  await page.getByPlaceholder("Your full name").fill("Client");
  await click(/Approve change/);
  await expect(page.getByText(/Review closed · accepted/)).toBeVisible();
  const after = await (await request.get("/api/projects/" + projectId)).json();
  expect(after.baselines).toHaveLength(2);
  expect(after.baselines[1]).toEqual(detail.baselines[0]);
  expect(after.baselines[0].snapshot_items_json).toContain(msg);
  const revoke = await request.delete("/api/links", { data: { projectId, sessionId: link.session.id } });
  expect(revoke.ok()).toBeTruthy();
  expect((await page.request.get(url)).status()).toBe(410);
});
test("landing walkthrough", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Try a client question").click();
  await page.getByText("Next month").click();
  await page.getByText("See updated brief").click();
  await expect(page.getByText("Launch · Next month")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("local trial keeps message in browser", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") writes.push(req.url());
  });
  await page.goto("/quick");
  await page.getByRole("button", { name: "Run Quick Analysis" }).click();
  await expect(page.getByText(/Quick Reply Loop/)).toBeVisible();
  expect(writes).toEqual([]);
});
