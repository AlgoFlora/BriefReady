import { NextRequest, NextResponse } from "next/server";
import { renderBriefPdfBytes } from "@/lib/compose/pdf";
import { getLatestSnapshot, getProjectForWorkspace } from "@/lib/db/repositories";
import { getWorkspace } from "@/lib/security/workspace";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const workspace = await getWorkspace();
  const { id } = await context.params;
  const project = await getProjectForWorkspace(id, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const latest = await getLatestSnapshot(id);
  if (!latest) {
    return NextResponse.json({ error: "No brief version available." }, { status: 404 });
  }

  const modeParam = req.nextUrl.searchParams.get("mode");
  const mode = modeParam === "developer" || modeParam === "passport" ? modeParam : "client";

  const bytes = await renderBriefPdfBytes({
    projectName: project.name,
    clientName: project.client_name,
    version: latest,
    mode,
  });

  const slug =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "brief";
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${slug}-${mode}-v${latest.n}.pdf"`,
    },
  });
}
