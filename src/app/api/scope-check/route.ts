import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAllSnapshots, getLatestBaseline, getProjectForWorkspace } from "@/lib/db/repositories";
import { checkScopeCreep } from "@/lib/pipeline/stageR";
import { ScopeCheckInputSchema } from "@/lib/schema";
import { getWorkspace } from "@/lib/security/workspace";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

const ProjectScopeSchema = z.object({
  projectId: z.string().min(1),
  laterMessage: z.string().trim().min(5).max(5000),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`scope:${getClientKey(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const projParsed = ProjectScopeSchema.safeParse(body.data);
  if (projParsed.success) {
    const workspace = await getWorkspace();
    const project = await getProjectForWorkspace(projParsed.data.projectId, workspace.workspaceId);
    if (!project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }
    const versions = await getAllSnapshots(project.id);
    if (versions.length === 0) {
      return NextResponse.json({ error: "No brief version exists." }, { status: 400 });
    }
    const baseline = await getLatestBaseline(project.id);
    const result = checkScopeCreep(
      {
        id: project.id,
        context: {
          role: "freelancer",
          projectType: project.project_type,
          language: project.language,
          projectName: project.name,
        },
        versions: baseline
          ? versions
              .filter((v) => "v" + v.n === baseline.brief_version_id)
              .map((v) => ({
                ...v,
                brief: JSON.parse(baseline.snapshot_items_json).map(
                  (item: import("@/lib/schema").Item) => ({
                    id: item.id,
                    sourceItemId: item.id,
                    section: item.category,
                    sectionOrder: 0,
                    text: item.statement,
                    kind: "confirmed" as const,
                    userEdited: false,
                  }),
                ),
              }))
          : versions,
      },
      projParsed.data.laterMessage,
    );
    return NextResponse.json({
      result,
      hasBaseline: Boolean(baseline),
      baselineId: baseline?.id ?? null,
    });
  }

  const parsed = ScopeCheckInputSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid scope check payload." },
      { status: 400 },
    );
  }

  const result = checkScopeCreep(parsed.data.session, parsed.data.laterMessage);
  return NextResponse.json({ result });
}
