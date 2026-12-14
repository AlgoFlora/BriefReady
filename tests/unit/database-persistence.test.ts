import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { atomic, getDb, resetDbForTests } from "@/lib/db";
import {
  createProjectRecord,
  createQuestionnaireLink,
  getLatestSnapshot,
  getProjectForWorkspace,
  openWorkspace,
  resolveClientToken,
} from "@/lib/db/repositories";
import { runPipeline } from "@/lib/pipeline/orchestrator";

afterEach(() => {
  resetDbForTests();
  vi.unstubAllEnvs();
});

test("a failed inner write rolls back independently, and a failed outer write rolls back both", async () => {
  vi.stubEnv("BRIEFREADY_DB_PATH", ":memory:");
  const names = async () => await getDb().prepare("SELECT name FROM workspaces").all();
  await atomic(async () => {
    await openWorkspace("outer");
    await expect(
      atomic(async () => {
        await openWorkspace("inner");
        throw Error("inner error");
      }),
    ).rejects.toThrow("inner error");
    expect(await names()).toHaveLength(1);
  });
  await expect(
    atomic(async () => {
      await openWorkspace("second outer");
      await atomic(async () => await openWorkspace("second inner"));
      throw Error("outer error");
    }),
  ).rejects.toThrow("outer error");
  expect(await names()).toHaveLength(1);
});

test("reopening the same SQLite file preserves project history, link validity and workspace isolation", async () => {
  const directory = mkdtempSync(join(tmpdir(), "briefready-test-"));
  try {
    vi.stubEnv("BRIEFREADY_DB_PATH", join(directory, "workspace.db"));
    const { workspaceId } = await openWorkspace("original");
    const text = "We need a bakery website with delivery and booking.";
    const snapshot = await runPipeline(text, { role: "freelancer", projectType: "website" });
    const project = await createProjectRecord({
      workspaceId,
      name: "Bakery",
      originalText: text,
      snapshot,
    });
    const link = await createQuestionnaireLink({
      workspaceId,
      projectId: project.id,
      actorId: workspaceId,
      questionOrder: snapshot.questions.map((q) => q.id),
    });
    resetDbForTests();
    expect((await openWorkspace("original")).workspaceId).toBe(workspaceId);
    expect((await getProjectForWorkspace(project.id, workspaceId))?.name).toBe("Bakery");
    expect(
      await getProjectForWorkspace(project.id, (await openWorkspace("other")).workspaceId),
    ).toBeNull();
    expect(await getLatestSnapshot(project.id)).toEqual(snapshot);
    expect((await resolveClientToken(link.rawToken)).valid).toBe(true);
    expect(await getDb().prepare("PRAGMA integrity_check").get()).toMatchObject({
      integrity_check: "ok",
    });
    expect(await getDb().prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    resetDbForTests();
    rmSync(directory, { recursive: true, force: true });
  }
});
