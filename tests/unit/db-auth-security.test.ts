import { beforeEach, describe, expect, test } from "vitest";
import { resetDbForTests, getDb } from "@/lib/db";
import { changeReview, recordChange } from "@/lib/db/changes";
import {
  authenticateUser,
  createChangeRequestFromScopeCheck,
  createProjectRecord,
  createQuestionnaireLink,
  createScopeBaseline,
  createUserAndWorkspace,
  decideChangeRequest,
  getProjectForWorkspace,
  resolveClientToken,
  revokeQuestionnaireSession,
} from "@/lib/db/repositories";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { checkScopeCreep } from "@/lib/pipeline/stageR";
import { validateUploadFile } from "@/lib/pipeline/stage1b";
import { renderBriefPdfBytes } from "@/lib/compose/pdf";

describe("Database Isolation, Auth, Tokens, Baseline, Uploads & PDF", () => {
  beforeEach(() => {
    process.env.BRIEFREADY_DB_PATH = ":memory:";
    resetDbForTests();
  });

  test("enforces workspace isolation, client token lifecycle, immutable baseline, and change requests", async () => {
    const ownerA = createUserAndWorkspace({
      email: "a@studio.test",
      name: "Owner A",
      password: "Password123!",
    });
    const ownerB = createUserAndWorkspace({
      email: "b@studio.test",
      name: "Owner B",
      password: "Password123!",
    });

    expect(authenticateUser({ email: "a@studio.test", password: "Password123!" })?.userId).toBe(
      ownerA.userId
    );
    expect(authenticateUser({ email: "a@studio.test", password: "wrong" })).toBeNull();

    const snap = await runPipeline(
      "Build a 5-page bakery website with delivery and booking by May 20.",
      { role: "freelancer", projectType: "website" }
    );

    const project = createProjectRecord({
      workspaceId: ownerA.workspaceId,
      ownerId: ownerA.userId,
      name: "Bakery Site",
      originalText: snap.requestText,
      snapshot: snap,
    });

    // Cross-workspace isolation: Owner B cannot access Owner A's project
    expect(getProjectForWorkspace(project.id, ownerA.workspaceId)?.id).toBe(project.id);
    expect(getProjectForWorkspace(project.id, ownerB.workspaceId)).toBeNull();

    // Unguessable client token lifecycle
    const { session, rawToken } = createQuestionnaireLink({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.userId,
      questionOrder: snap.questions.map((q) => q.id),
    });

    expect(rawToken.length).toBeGreaterThanOrEqual(24);
    expect(resolveClientToken(rawToken).valid).toBe(true);
    expect(resolveClientToken("invalid-token-123").reason).toBe("not_found");

    // Scope baseline + out-of-scope change request
    const baseline = createScopeBaseline({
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
      "Also can you add a React Native mobile app and admin panel?"
    );
    expect(creep.verdict).toBe("out_of_scope");

    const cr = createChangeRequestFromScopeCheck({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      baselineId: baseline.id,
      title: "Add mobile app",
      newRequestText: "Also can you add a React Native mobile app?",
      scopeCheck: creep,
      requestedBy: "Maya",
      actorId: ownerA.userId,
    });
    expect(cr.status).toBe("proposed");

    // Client change amendment review flow
    decideChangeRequest({
      changeRequestId: cr.id,
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.userId,
      actorName: "Owner A",
      status: "awaiting_client",
    });
    const amendLink = createQuestionnaireLink({
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.userId,
      questionOrder: [],
    });
    getDb().prepare("INSERT INTO change_links VALUES (?,?)").run(amendLink.session.id, cr.id);
    expect(changeReview(amendLink.session)?.active).toBe(true);
    expect(recordChange(amendLink.session, project, true, "Maya")).toBe(true);
    expect(changeReview(amendLink.session)?.active).toBe(false);
    expect(changeReview(amendLink.session)?.change.status).toBe("accepted");

    // Revocation check
    revokeQuestionnaireSession({
      sessionId: session.id,
      projectId: project.id,
      workspaceId: ownerA.workspaceId,
      actorId: ownerA.userId,
    });
    expect(resolveClientToken(rawToken).reason).toBe("revoked");
  });

  test("validates uploads safely and renders real PDF bytes", async () => {
    expect(
      validateUploadFile({
        filename: "malware.exe",
        mimeType: "application/octet-stream",
        sizeBytes: 500,
        consentGranted: false,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "xss.svg",
        mimeType: "image/svg+xml",
        sizeBytes: 500,
        consentGranted: false,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "call.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 1024,
        consentGranted: false,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "call.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 1024,
        consentGranted: true,
      }).ok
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
