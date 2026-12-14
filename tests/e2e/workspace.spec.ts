import { test, expect } from "@playwright/test";

const data = {
  name: "Bakery",
  text: "I need a modern website for my bakery. It should have delivery and booking. ASAP.",
};

test("first streamed project persists, stays isolated and supports a complete client decision", async ({
  request,
  playwright,
  baseURL,
}) => {
  const client = await playwright.request.newContext({ baseURL });
  try {
    const stream = await request.post("/api/projects?stream=1", { data });
    expect(stream.status()).toBe(200);
    expect(stream.headers()["content-type"]).toContain("text/event-stream");
    const events = await stream.text();
    expect(events).not.toContain("event: error");
    const { project, autoLink, snapshot } = JSON.parse(events.split("event: result\ndata: ")[1]);
    if (process.env.REQUIRE_LOCAL_MODELS) expect(snapshot.localAI?.model).toBe("MiniLM");
    const projectId = project.id;
    const path = "/api/projects/" + projectId;
    expect((await request.get(path)).ok()).toBe(true);
    expect((await client.get(path)).status()).toBe(404);
    expect((await client.get(path + "/pdf")).status()).toBe(404);
    expect((await client.delete(path)).status()).toBe(404);
    expect((await (await client.get("/api/projects")).json()).projects).toEqual([]);
    expect((await request.put("/api/settings", { data: { name: "  " } })).status()).toBe(400);
    expect((await request.put("/api/settings", { data: { name: "Studio" } })).ok()).toBe(true);
    expect((await (await request.get("/api/settings")).json()).name).toBe("Studio");
    const questionId = snapshot.questions[0].id;
    const publish = await request.post("/api/links", {
      data: { projectId, selectedQuestionIds: [questionId] },
    });
    expect(publish.status()).toBe(201);
    const { token, session } = await publish.json();
    const quiz = "/api/client/" + token;
    const view = await (await client.get(quiz)).json();
    expect(view.questions).toHaveLength(1);
    expect(view).not.toHaveProperty("requestText");
    expect((await client.post(quiz, { data: { action: "complete" } })).status()).toBe(409);
    const blank = await client.post(quiz, {
      data: { action: "answer", answer: { questionId, answerValue: [" ", ""] } },
    });
    expect(blank.status()).toBe(400);
    const answer = await client.post(quiz, {
      data: {
        action: "answer",
        answer: { questionId, answerValue: "Not sure", answerConfidence: "not_sure" },
      },
    });
    expect(answer.ok(), await answer.text()).toBe(true);
    expect((await client.post(quiz, { data: { action: "complete" } })).ok()).toBe(true);
    const revision = (await (await client.get(quiz)).json()).revision;
    const approval = await client.post(quiz, {
      data: { action: "approve", revision, approverName: "Maya" },
    });
    expect(approval.ok(), await approval.text()).toBe(true);
    expect((await (await request.get(path)).json()).baselines).toHaveLength(1);
    for (const mode of ["client", "developer", "passport"]) {
      const pdf = await request.get(path + "/pdf?mode=" + mode);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }
    expect(
      (
        await request.post("/api/scope-check", {
          data: { projectId, laterMessage: "Can we also add a mobile app?" },
        })
      ).ok(),
    ).toBe(true);
    const proposal = await request.post("/api/change-requests", {
      data: { projectId, title: "Mobile app", newRequestText: "Please add a mobile app too." },
    });
    expect(proposal.status()).toBe(201);
    const changeRequestId = (await proposal.json()).changeRequest.id;
    const review = await request.patch("/api/change-requests", {
      data: { projectId, changeRequestId, status: "awaiting_client" },
    });
    const amendment = (await review.json()).clientPath.replace("/c/", "/api/client/");
    const decision = await client.post(amendment, {
      data: { action: "decide", accept: true, name: "Maya" },
    });
    expect(decision.ok(), await decision.text()).toBe(true);
    expect((await (await request.get(path)).json()).baselines).toHaveLength(2);
    // A later amendment must never change the approval shown on the original quiz.
    expect((await (await client.get(quiz)).json()).approvedBaseline.versionNumber).toBe(1);
    expect(
      (await request.delete("/api/links", { data: { projectId, sessionId: session.id } })).ok(),
    ).toBe(true);
    expect((await client.get(quiz)).status()).toBe(410);
    expect((await request.delete("/api/settings")).ok()).toBe(true);
    expect((await request.get(path)).status()).toBe(404);
    expect((await client.get("/api/client/" + autoLink.token)).status()).toBe(404);
    const empty = await (await request.get("/api/projects")).json();
    expect(empty.projects).toEqual([]);
    expect(empty.auditLogs).toEqual([]);
  } finally {
    await client.dispose();
  }
});

test("public pages, backend health, quality checks and retired account routes", async ({ request }) => {
  for (const path of [
    "/",
    "/dashboard",
    "/analysis/new",
    "/learn",
    "/quick",
    "/projects",
    "/proof",
    "/help",
    "/settings",

    "/api/sharing",
  ]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({
    status: "ok",
    db: process.env.BRIEFREADY_TEST_POSTGRES_URL ? "postgres-ready" : "sqlite-ready",
    linksReady: true,
    llmConfigured: false,
  });
  for (const path of ["/sign-up", "/sign-in", "/api/auth/me"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  const preview = await request.post("/api/privacy-preview", {
    data: { text: data.text + " Email me at test@example.org" },
  });
  expect((await preview.json()).privacy.maskedText).not.toContain("test@example.org");
  const evaluation = await request.post("/api/eval");
  expect((await evaluation.json()).summary).toMatchObject({
    passedCases: 30,
    totalCases: 30,
    unsupportedConfirmedCount: 0,
  });
});

test("editing a quiz invalidates stale submissions and dashboard summaries omit raw messages", async ({
  request,
}) => {
  const created = await request.post("/api/projects", { data });
  expect(created.status()).toBe(201);
  const { project, snapshot, autoLink } = await created.json();
  const projectId = project.id;
  const dashboard = await (await request.get("/api/projects")).json();
  expect(dashboard.projects).toHaveLength(1);
  expect(dashboard.projects[0]).toMatchObject({ id: projectId, name: data.name });
  expect(dashboard.projects[0]).not.toHaveProperty("original_text");
  expect(dashboard.projects[0]).not.toHaveProperty("snapshot_json");
  const questionId = snapshot.questions[0].id;
  const invalid = await request.post("/api/links", {
    data: { projectId, selectedQuestionIds: [questionId, "missing"] },
  });
  expect(invalid.status()).toBe(400);
  const edit = await request.post("/api/questions", {
    data: { action: "update_question", projectId, questionId, text: "Which option works best for you?" },
  });
  expect(edit.ok()).toBe(true);
  expect((await (await request.get("/api/projects")).json()).metrics.pendingResponses).toBe(0);
  const stale = await request.post("/api/client/" + autoLink.token, {
    data: { action: "save_progress", currentIndex: 0 },
  });
  expect(stale.status()).toBe(409);
  const reply = await request.post("/api/reply", {
    data: { projectId, replyText: "Our budget is INR 40000 and we need exactly five pages." },
  });
  expect(reply.ok(), await reply.text()).toBe(true);
  const brief = await request.post("/api/briefs", { data: { action: "regenerate", projectId } });
  expect(brief.ok(), await brief.text()).toBe(true);
  const path = "/api/projects/" + projectId;
  const full = await (await request.get(path)).json();
  const compact = await (await request.get(path + "?history=latest")).json();
  expect(full.versions.length).toBeGreaterThan(1);
  expect(compact.versions).toEqual([]);
  expect(compact.latest).toEqual(full.versions.at(-1));
  expect((await request.delete("/api/projects/" + projectId)).ok()).toBe(true);
});

test("a sandbox request can be published as a fresh quiz", async ({ request }) => {
  const review = await request.post("/api/review", { data: { text: data.text } });
  expect(review.ok(), await review.text()).toBe(true);
  const { version } = await review.json();
  const published = await request.post("/api/quiz-step", {
    data: { action: "publish_quick_link", projectName: data.name, snapshot: version },
  });
  expect(published.ok(), await published.text()).toBe(true);
  const { clientPath, token } = await published.json();
  expect((await request.get(clientPath)).status()).toBe(200);
  const client = await (await request.get("/api/client/" + token)).json();
  expect(client.responses).toEqual([]);
  expect(client.questions.length).toBeGreaterThan(0);
});

test("Marathi project names produce readable PDF files in every export mode", async ({ request }) => {
  const { PDFDocument } = await import("pdf-lib");
  const name = "पुणे बेकरी";
  const created = await request.post("/api/projects", {
    data: { name, clientName: "माया देशमुख", text: data.text + " Budget ₹50000." },
  });
  expect(created.status()).toBe(201);
  const { project } = await created.json();
  const path = "/api/projects/" + project.id;
  for (const mode of ["client", "developer", "passport"]) {
    const response = await request.get(path + "/pdf?mode=" + mode);
    expect(response.status(), mode).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");
    const document = await PDFDocument.load(await response.body());
    expect(document.getTitle()).toBe(name);
    expect(document.getPageCount()).toBeGreaterThan(0);
  }
});

test("adaptive corrections remove superseded answers before approval", async ({
  request,
  playwright,
  baseURL,
}) => {
  const created = await request.post("/api/projects", { data });
  expect(created.status()).toBe(201);
  const { project } = await created.json();
  const link = await request.post("/api/links", {
    data: { projectId: project.id, selectedQuestionIds: ["Q_HD_BOOKING"] },
  });
  expect(link.status()).toBe(201);
  const client = await playwright.request.newContext({ baseURL });
  const url = "/api/client/" + (await link.json()).token;
  try {
    const read = async () => {
      const response = await client.get(url);
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const choose = async (index: number, match: RegExp) => {
      const question = (await read()).questions[index];
      const answerValue = question.options.find((option: string) => match.test(option));
      expect(answerValue).toBeTruthy();
      const response = await client.post(url, {
        data: {
          action: "answer",
          currentIndex: index + 1,
          answer: {
            questionId: question.id,
            answerValue,
            answerConfidence: "definite",
          },
        },
      });
      expect(response.ok()).toBe(true);
    };
    await choose(0, /time-slot/i);
    await choose(1, /^UPI$/);
    await choose(2, /QR/i);
    const before = await read();
    expect(before.questions[3].text).toMatch(/proof|verif/i);
    await choose(1, /automatic checkout/i);
    const corrected = await read();
    expect(corrected.responses).toHaveLength(2);
    expect(corrected.questions).toHaveLength(2);
    expect(JSON.stringify(corrected.confirmedSummary)).not.toContain("UPI");
    expect((await client.post(url, { data: { action: "complete" } })).ok()).toBe(true);
    const approve = (revision: number) =>
      client.post(url, { data: { action: "approve", approverName: "Maya", revision } });
    expect((await approve(before.revision)).status()).toBe(409);
    expect((await approve(corrected.revision)).ok()).toBe(true);
    expect((await approve(corrected.revision)).status()).toBe(409);
    const detail = await (await request.get("/api/projects/" + project.id)).json();
    expect(detail.baselines).toHaveLength(1);
    expect(detail.baselines[0].snapshot_items_json).not.toContain("UPI QR");
  } finally {
    await client.dispose();
  }
});
