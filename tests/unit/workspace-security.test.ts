import { beforeEach, describe, expect, test } from "vitest";
import { resetDbForTests, getDb } from "@/lib/db";
import { changeReview, recordChange } from "@/lib/db/changes";
import {
  createChangeRequestFromScopeCheck,
  createProjectRecord,
  createQuestionnaireLink,
  createScopeBaseline,
  openWorkspace,
  decideChangeRequest,
  getProjectForWorkspace,
  resolveClientToken,
  revokeQuestionnaireSession,
} from "@/lib/db/repositories";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { checkScopeCreep } from "@/lib/pipeline/stageR";
import { validateUploadFile } from "@/lib/pipeline/stage1b";
import { renderBriefPdfBytes } from "@/lib/compose/pdf";

describe("Database Isolation, Tokens, Baseline, Uploads & PDF", () => {
  beforeEach(() => {
    process.env.BRIEFREADY_DB_PATH = ":memory:";
    resetDbForTests();
  });

  test("enforces workspace isolation, client token lifecycle, immutable baseline, and change requests", async () => {
    const ownerA = await openWorkspace("browser-a");
    const ownerB = await openWorkspace("browser-b");
    expect(await openWorkspace("browser-a")).toEqual(ownerA);
    expect(await openWorkspace(ownerA.workspaceId)).not.toEqual(ownerA);

    const snap = await runPipeline("Build a 5-page bakery website with delivery and booking by May 20.", {
      role: "freelancer",
      projectType: "website",
    });

    const project = await createProjectRecord({
      workspaceId: ownerA.workspaceId,

      name: "Bakery Site",
      originalText: snap.requestText,
      snapshot: snap,
    });

    // Cross-workspace isolation: Owner B cannot access Owner A's project
    expect((await getProjectForWorkspace(project.id, ownerA.workspaceId))?.id).toBe(project.id);
    expect(await getProjectForWorkspace(project.id, ownerB.workspaceId)).toBeNull();

    // Unguessable client token lifecycle
    const { session, rawToken } = await createQuestionnaireLink({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.workspaceId,
      questionOrder: snap.questions.map((q) => q.id),
    });

    expect(rawToken.length).toBeGreaterThanOrEqual(24);
    expect((await resolveClientToken(rawToken)).valid).toBe(true);
    expect((await resolveClientToken("invalid-token-123")).reason).toBe("not_found");

    // Scope baseline + out-of-scope change request
    const baseline = await createScopeBaseline({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      label: "Client Approved v1",
      approvedBy: "Maya",
      actorType: "client",
      items: snap.items,
      briefVersionNumber: snap.n,
      sessionId: session.id,
    });
    expect(baseline.version_number).toBe(1);

    const creep = checkScopeCreep(
      { id: project.id, context: { role: "freelancer", projectType: "website" }, versions: [snap] },
      "Also can you add a React Native mobile app and admin panel?",
    );
    expect(creep.verdict).toBe("out_of_scope");

    const cr = await createChangeRequestFromScopeCheck({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      baselineId: baseline.id,
      title: "Add mobile app",
      newRequestText: "Also can you add a React Native mobile app?",
      scopeCheck: creep,
      requestedBy: "Maya",
      actorId: ownerA.workspaceId,
    });
    expect(cr.status).toBe("proposed");

    // Client change amendment review flow
    await decideChangeRequest({
      changeRequestId: cr.id,
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.workspaceId,
      actorName: "Owner A",
      status: "awaiting_client",
    });
    const amendLink = await createQuestionnaireLink({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.workspaceId,
      questionOrder: [],
    });
    await getDb().prepare("INSERT INTO change_links VALUES (?,?)").run(amendLink.session.id, cr.id);
    expect((await changeReview(amendLink.session))?.active).toBe(true);
    expect(await recordChange(amendLink.session, project, true, "Maya")).toBe(true);
    expect((await changeReview(amendLink.session))?.active).toBe(false);
    expect((await changeReview(amendLink.session))?.change.status).toBe("accepted");

    // Revocation check
    await revokeQuestionnaireSession({
      sessionId: session.id,
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.workspaceId,
    });
    expect((await resolveClientToken(rawToken)).reason).toBe("revoked");
  });

  test("validates uploads safely and renders real PDF bytes", async () => {
    expect(
      validateUploadFile({
        filename: "malware.exe",
        mimeType: "application/octet-stream",
        sizeBytes: 500,
        consentGranted: false,
      }).ok,
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "xss.svg",
        mimeType: "image/svg+xml",
        sizeBytes: 500,
        consentGranted: false,
      }).ok,
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "call.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 1024,
        consentGranted: false,
      }).ok,
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "call.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 1024,
        consentGranted: true,
      }).ok,
    ).toBe(true);

    const snap = await runPipeline("Build a 5-page website by May 20. Budget $2,000.", {
      role: "freelancer",
      projectType: "website",
    });
    const pdf = await renderBriefPdfBytes({
      projectName: "Test PDF Project",
      version: snap,
      mode: "passport",
    });
    expect(Buffer.from(pdf.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  });
});
