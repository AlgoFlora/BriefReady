import { test, expect } from "@playwright/test";

test("clinic visual choices, score, save, work list and topic map", async ({ page, browser }) => {
  const api = page.request;
  const { project, snapshot } = await (
    await api.post("/api/projects", {
      data: {
        name: "Family clinic",
        text: "We need a modern website for our doctor clinic with booking and appointments.",
      },
    })
  ).json();
  if (process.env.REQUIRE_LOCAL_MODELS) expect(snapshot.localAI?.model).toBe("MiniLM");
  const q = snapshot.questions.find((x: any) => x.quickOptions?.includes("Warm and friendly"));
  expect(q).toBeTruthy();
  const base = "/projects/" + project.id;
  const link = await (
    await api.post("/api/links", { data: { projectId: project.id, selectedQuestionIds: [q.id] } })
  ).json();
  const client = await browser.newPage({ viewport: { width: 375, height: 810 } });
  await client.goto("http://127.0.0.1:3478" + link.clientPath);
  await client.getByRole("button", { name: /start/i }).click();
  const warm = client.getByRole("button", { name: /Warm and friendly/ });
  await expect(warm.locator("[aria-hidden]").first()).toHaveCSS("background-image", /clinic.png/);
  await warm.click();
  await client.getByRole("button", { name: "Save & exit" }).click();
  await expect(client.getByText(/Answer saved/)).toBeVisible();
  await client.reload();
  await client.getByRole("button", { name: "Continue" }).click();
  await expect(client.getByText(/1 of 1 clear/)).toBeVisible();
  const read = async () => (await api.get("/api" + base)).json();
  const d = await read();
  expect(d.latest.quizScore.ready).toBeGreaterThan(snapshot.readiness.weightedCoverage);
  expect(d.latest.items.filter((i: any) => i.quote === "Warm and friendly")).toHaveLength(1);
  await client.getByRole("button", { name: /Which look/ }).click();
  await client.getByRole("button", { name: /Not sure/ }).click();
  await expect(client.getByText(/0 of 1 clear/)).toBeVisible();
  const reset = await read();
  expect(reset.latest.quizScore.ready).toBe(snapshot.readiness.weightedCoverage);
  expect(reset.latest.items.filter((i: any) => i.quote === "Warm and friendly")).toHaveLength(0);
  await page.goto(base + "/brief");
  const list = page.locator("fieldset").filter({ hasText: "Work checklist" }).last();
  await list.getByRole("checkbox").first().check();
  await expect(list.getByText(/Undo last/)).toBeVisible();
  await page.reload();
  await expect(list.getByRole("checkbox").first()).toBeChecked();
  await list.getByRole("button", { name: "Done", exact: true }).click();
  await expect(list.getByRole("checkbox")).toHaveCount(1);
  await page.goto(base + "/intelligence");
  await expect(page.getByRole("heading", { name: "Build order" })).toBeVisible();
  await page
    .locator("button[aria-pressed]")
    .filter({ hasText: /look and feel/i })
    .click();
  await expect(page.getByText("Ask the client", { exact: true })).toBeVisible();
  await client.close();
});
if (process.env.NETLIFY !== "true")
  test("uploaded image, voice and video add evidence to original project", async ({ request }) => {
    test.setTimeout(120000);
    const fs = await import("node:fs");
    test.skip(
      !fs.existsSync("data/demo/test.wav"),
      "Generate the speech sample before running the media test",
    );
    const { project } = await (
      await request.post("/api/projects", {
        data: { name: "Media example", text: "I need a new bakery website for our local customers." },
      })
    ).json();
    const path = "/api/projects/" + project.id;
    for (const [ext, type] of [
      ["png", "image/png"],
      ["wav", "audio/wav"],
      ["mp4", "video/mp4"],
    ]) {
      const result = await request.post(path + "/upload", {
        multipart: {
          file: { name: "test." + ext, mimeType: type, buffer: fs.readFileSync("data/demo/test." + ext) },
          consent: "true",
        },
        timeout: 60000,
      });
      expect(result.status()).toBe(201);
      const body = await result.json();
      expect(body.asset.extractedPreview).toMatch(/website/i);
      expect(body.snapshot.items.some((i: any) => i.mediaRef?.assetId === body.asset.id)).toBe(true);
      expect(body.snapshot.requestText).toContain("local customers");
    }
    const d = await (await request.get(path)).json();
    expect(d.mediaAssets).toHaveLength(3);
    expect(d.versions).toHaveLength(4);
  });

if (process.env.NETLIFY === "true")
  test("hosted uploads extract notes and explain unsupported media and oversized files", async ({
    request,
  }) => {
    const created = await request.post("/api/projects", {
      data: { name: "Hosted example", text: "I need a new bakery website for our local customers." },
    });
    expect(created.ok()).toBeTruthy();
    const { project, snapshot } = await created.json();
    expect(snapshot.localAI).toBeUndefined();
    const upload = (name: string, buffer: Buffer) =>
      request.post(`/api/projects/${project.id}/upload`, {
        multipart: {
          file: { name, mimeType: name.endsWith(".txt") ? "text/plain" : "image/png", buffer },
        },
      });
    const notes = await upload(
      "notes.txt",
      Buffer.from("The website must support online ordering and payment."),
    );
    expect(notes.status()).toBe(201);
    expect((await notes.json()).asset.extractedPreview).toContain("online ordering");
    const picture = await upload("photo.png", Buffer.from("image"));
    expect(picture.status()).toBe(400);
    expect((await picture.json()).error).toContain("transcript");
    expect((await upload("large.txt", Buffer.alloc(4300000, 65))).status()).toBe(413);
  });
