import { tmpdir } from "node:os";
import { MAX_UPLOAD_BYTES, maxUploadMB } from "@/lib/uploadLimits";
import { readMedia } from "@/lib/intelligence";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { atomic, getDb } from "@/lib/db";
import {
  getLatestSnapshot,
  getProjectForWorkspace,
  logAudit,
  nowIso,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { extractMediaContent, validateUploadFile } from "@/lib/pipeline/stage1b";
import { runReplyLoop } from "@/lib/pipeline/stageR";
import { newId } from "@/lib/security/links";
import { getWorkspace } from "@/lib/security/workspace";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const workspace = await getWorkspace();
  const { id } = await context.params;
  const project = await getProjectForWorkspace(id, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  if (Number(req.headers.get("content-length")) > MAX_UPLOAD_BYTES + 64 * 1024)
    return NextResponse.json({ error: `Choose a file up to ${maxUploadMB} MB.` }, { status: 413 });
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  const consentGranted = formData.get("consent") === "true";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File field is required." }, { status: 400 });
  }

  const validation = validateUploadFile({
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    consentGranted,
  });

  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const arrayBuf = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const head = buffer.subarray(0, 16).toString("latin1");
  const signatures: Record<string, boolean> = {
    pdf: head.startsWith("%PDF-"),
    docx: head.startsWith("PK\x03\x04") && buffer.includes("word/document.xml"),
    txt: !buffer.includes(0) && !head.startsWith("MZ"),
    image:
      head.startsWith("\x89PNG\r\n\x1a\n") ||
      head.startsWith("\xff\xd8\xff") ||
      head.slice(8, 12) === "WEBP",
    audio: /^(ID3|OggS|RIFF)/.test(head) || head.slice(4, 8) === "ftyp" || buffer[0] === 255,
    video: head.slice(4, 8) === "ftyp" || head.startsWith("\x1a\x45\xdf\xa3"),
  };
  if (!signatures[validation.kind])
    return NextResponse.json(
      { error: "File contents do not match the selected format." },
      { status: 400 },
    );
  const assetId = newId("ast");
  const extension = path.extname(file.name);
  const local = ["image", "video", "audio"].includes(validation.kind);
  // Only media workers need a file. Keep extracted evidence, discard the binary.
  async function extractLocal(kind: string) {
    const uploadDir = fs.mkdtempSync(path.join(tmpdir(), "briefready-"));
    const storagePath = path.join(uploadDir, assetId + extension);
    try {
      fs.writeFileSync(storagePath, buffer);
      return await readMedia(storagePath, kind);
    } finally {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  }
  const extracted = local
    ? await extractLocal(validation.kind).catch(() => ({
        kind: validation.kind,
        lines: undefined,
        extractedText: "",
        extractionStatus: "unsupported",
        notice: "Could not read this file. Try a clearer image or short English recording.",
      }))
    : await extractMediaContent({
        buffer,
        filename: file.name,
        kind: validation.kind,
      });

  const db = getDb();
  const now = nowIso();
  if (!(await getProjectForWorkspace(id, workspace.workspaceId)))
    return NextResponse.json({ error: "Project removed during upload." }, { status: 404 });
  let changed = false;
  // If readable text was extracted (TXT/DOCX/PDF text), re-run extraction on combined text with media provenance!
  let updatedSnapshot = await getLatestSnapshot(id);
  if (
    extracted.extractionStatus === "extracted" &&
    extracted.extractedText.length >= 5 &&
    updatedSnapshot
  ) {
    const before = updatedSnapshot;
    const next = await runReplyLoop(
      {
        id,
        versions: [before],
        context: {
          role: "freelancer",
          projectType: project.project_type,
          language: project.language,
          projectName: project.name,
        },
      },
      extracted.extractedText,
    );
    if ((await getLatestSnapshot(id))?.n !== before.n)
      return NextResponse.json(
        { error: "Project changed during extraction. Review the attachment before retrying." },
        { status: 409 },
      );
    updatedSnapshot = {
      ...next,
      localAI: before.localAI,
      items: next.items.map((item) =>
        item.source === "reply" && !before.items.some((x) => x.id === item.id)
          ? {
              ...item,
              source: "media" as const,
              mediaRef: {
                assetId,
                filename: file.name,
                kind: validation.kind,
                excerpt: item.quote,
                timestampSec:
                  "lines" in extracted
                    ? extracted.lines?.find((l) => item.quote && l.text.includes(item.quote))?.seconds
                    : undefined,
              },
            }
          : item,
      ),
    };
    for (const c of updatedSnapshot.checklist)
      c.checked = before.checklist.some(
        (x) => x.checked && x.text === c.text && x.sourceItemId === c.sourceItemId,
      );
    changed = true;
  }

  await atomic(async () => {
    await db
      .prepare(
        `INSERT INTO media_assets(id, project_id, filename, mime_type, size_bytes, kind, extracted_text, extraction_status, consent_granted, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        assetId,
        id,
        file.name,
        file.type || "application/octet-stream",
        file.size,
        validation.kind,
        extracted.extractedText,
        extracted.extractionStatus,
        consentGranted ? 1 : 0,
        now,
      );

    if (changed && updatedSnapshot) await saveSnapshotToProject(id, updatedSnapshot);
    await logAudit({
      workspaceId: workspace.workspaceId,
      projectId: id,
      actorId: workspace.workspaceId,
      actorType: "owner",
      action: "media_uploaded",
      detail: `Uploaded ${validation.kind} "${file.name}" (${extracted.extractionStatus})`,
    });
  });

  return NextResponse.json(
    {
      asset: {
        id: assetId,
        filename: file.name,
        kind: validation.kind,
        extractionStatus: extracted.extractionStatus,
        notice: extracted.notice,
        extractedPreview: extracted.extractedText.slice(0, 300),
      },
      snapshot: updatedSnapshot,
    },
    { status: 201 },
  );
}
