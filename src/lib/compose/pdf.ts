import path from "node:path";
import PDFDocument from "pdfkit";
import type { VersionSnapshot } from "../schema";

const fonts = path.join(process.cwd(), "assets/fonts");
const regular = path.join(fonts, "NotoSansDevanagari-400.ttf");
const bold = path.join(fonts, "NotoSansDevanagari-700.ttf");

export async function renderBriefPdfBytes(params: {
  projectName: string;
  clientName?: string;
  version: VersionSnapshot;
  mode?: "client" | "developer" | "passport";
}): Promise<Uint8Array> {
  const { version, projectName, clientName, mode = "client" } = params;
  const title = {
    developer: "Developer brief",
    client: "Client brief",
    passport: "Understanding passport",
  }[mode];
  // Embed a shaped Indic typeface so the server and the reader need no system fonts.
  const doc = new PDFDocument({
    size: "A4",
    margin: 48,
    font: regular,
    bufferPages: true,
    info: { Title: projectName, Author: "BriefReady", Subject: title },
  });
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const ink = "#18362F",
    muted = "#495C57",
    accent = "#086954";
  const text = (s: string) => s.normalize("NFC").replace(/[\u0000-\u001F\u007F]/g, " ");
  const room = (height: number) => {
    if (doc.y + height > doc.page.height - 48) doc.addPage();
  };
  doc
    .font(bold)
    .fontSize(10)
    .fillColor(accent)
    .text("BRIEFREADY     /     " + title.toUpperCase() + "     /     V" + version.n);
  doc.moveDown(0.6).fontSize(22).fillColor(ink).text(text(projectName), { lineGap: 2 });
  doc
    .font(regular)
    .fontSize(10)
    .fillColor(muted)
    .text(
      text(clientName || "Client not specified") +
        "    ·    " +
        version.createdAt.slice(0, 10) +
        "    ·    " +
        (version.quizScore?.ready ?? version.readiness.weightedCoverage) +
        "% clear",
    );
  doc
    .moveDown(0.8)
    .text("References in brackets identify the source of a confirmed requirement.", { lineGap: 2 });
  for (const section of new Set(version.brief.map((line) => line.section))) {
    room(70);
    doc.moveDown(0.75).font(bold).fontSize(13).fillColor(accent).text(text(section));
    for (const line of version.brief.filter((line) => line.section === section)) {
      const value = mode === "developer" && line.devText && !line.userEdited ? line.devText : line.text;
      const source = line.userEdited
        ? " [Edited]"
        : line.kind === "confirmed"
          ? " [" + line.sourceItemId + "]"
          : "";
      doc
        .font(regular)
        .fontSize(10.5)
        .fillColor(line.kind === "to_be_confirmed" ? muted : ink);
      const body = text(value + source);
      const opts = { lineGap: 2, paragraphGap: 5 };
      room(Math.min(120, doc.heightOfString(body, opts)));
      doc.text(body, opts);
    }
  }
  const { count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index++) {
    doc.switchToPage(index);
    doc
      .font(regular)
      .fontSize(8)
      .fillColor(muted)
      .text(
        "BriefReady    /    " + title + "    ·    " + (index + 1) + " of " + count,
        48,
        doc.page.height - 32,
        { lineBreak: false },
      );
  }
  doc.end();
  return output;
}
