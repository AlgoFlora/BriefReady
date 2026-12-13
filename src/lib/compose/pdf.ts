import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { VersionSnapshot } from "../schema";

function wrapText(text: string, maxChars: number): string[] {
  const safe = text.replace(/[^\x20-\x7E]/g, " ");
  const words = safe.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = (cur + " " + w).trim();
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export async function renderBriefPdfBytes(params: {
  projectName: string;
  clientName?: string;
  version: VersionSnapshot;
  mode?: "client" | "developer" | "passport";
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  // Header band
  page.drawRectangle({
    x: 0,
    y: pageHeight - 76,
    width: pageWidth,
    height: 76,
    color: rgb(0.118, 0.227, 0.373),
  });
  page.drawText(
    params.mode === "passport"
      ? `BriefReady Understanding Passport — ${params.projectName}`
      : `BriefReady Project Brief (v${params.version.n}) — ${params.projectName}`,
    {
      x: margin,
      y: pageHeight - 38,
      size: 15,
      font: bold,
      color: rgb(1, 1, 1),
    }
  );
  page.drawText(
    `Client: ${params.clientName || "Not specified"}  |  Readiness: ${params.version.readiness.weightedCoverage}% (${params.version.readiness.reworkRisk} Risk)  |  ${params.version.createdAt.slice(0, 10)}`,
    {
      x: margin,
      y: pageHeight - 58,
      size: 9,
      font,
      color: rgb(0.85, 0.9, 0.98),
    }
  );
  y = pageHeight - 100;

  page.drawText(
    "AI-assisted evidence-locked brief. Confirmed items cite verified client quotes or answers.",
    {
      x: margin,
      y,
      size: 8.5,
      font,
      color: rgb(0.35, 0.4, 0.48),
    }
  );
  y -= 20;

  const sections = Array.from(new Set(params.version.brief.map((b) => b.section)));
  for (const sec of sections) {
    ensureSpace(40);
    page.drawText(sec.replace(/[^\x20-\x7E]/g, " "), {
      x: margin,
      y,
      size: 11,
      font: bold,
      color: rgb(0.118, 0.227, 0.373),
    });
    y -= 15;

    const lines = params.version.brief.filter((b) => b.section === sec);
    for (const line of lines) {
      const content =
        params.mode === "developer" && line.devText ? line.devText : line.text;
      const tag = line.userEdited
        ? " [User-edited]"
        : line.kind === "confirmed"
          ? ` [${line.sourceItemId}]`
          : "";
      const wrapped = wrapText(`- ${content}${tag}`, 86);
      for (const w of wrapped) {
        ensureSpace(14);
        page.drawText(w, {
          x: margin + 8,
          y,
          size: 9.5,
          font,
          color:
            line.kind === "to_be_confirmed"
              ? rgb(0.45, 0.48, 0.54)
              : rgb(0.1, 0.12, 0.16),
        });
        y -= 13;
      }
    }
    y -= 6;
  }

  return await doc.save();
}
