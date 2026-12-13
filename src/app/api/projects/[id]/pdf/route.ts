import { NextRequest, NextResponse } from "next/server";
import { renderBriefPdfBytes } from "@/lib/compose/pdf";
import { getLatestSnapshot, getProjectForWorkspace } from "@/lib/db/repositories";
import { getSessionUser } from "@/lib/security/auth";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  const project = getProjectForWorkspace(id, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const latest = getLatestSnapshot(id);
  if (!latest) {
    return NextResponse.json({ error: "No brief version available." }, { status: 404 });
  }

  const modeParam = req.nextUrl.searchParams.get("mode");
  const mode =
    modeParam === "developer" || modeParam === "passport" ? modeParam : "client";

  const bytes = await renderBriefPdfBytes({
    projectName: project.name,
    clientName: project.client_name,
    version: latest,
    mode,
  });

  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "brief";
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${slug}-${mode}-v${latest.n}.pdf"`,
    },
  });
}
