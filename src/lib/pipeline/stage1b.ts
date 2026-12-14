import { hosted, maxUploadMB, MAX_UPLOAD_BYTES } from "../uploadLimits";
import mammoth from "mammoth";

export interface ExtractedMediaResult {
  kind: "image" | "pdf" | "docx" | "txt" | "audio" | "video";
  extractedText: string;
  extractionStatus: "extracted" | "provider_unavailable" | "unsupported";
  notice: string;
  pageCount?: number;
}

const ALLOWED_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".pdf",
  ".docx",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".mp3",
  ".wav",
  ".m4a",
  ".ogg",
  ".mp4",
  ".webm",
]);

export { MAX_UPLOAD_BYTES } from "../uploadLimits";

export function validateUploadFile(params: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  consentGranted: boolean;
}): { ok: true; kind: ExtractedMediaResult["kind"] } | { ok: false; error: string } {
  if (params.sizeBytes <= 0) {
    return { ok: false, error: "File is empty." };
  }
  if (params.sizeBytes > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `File exceeds the ${maxUploadMB} MB limit.` };
  }
  const lower = params.filename.toLowerCase();
  const ext = lower.includes(".") ? `.${lower.split(".").pop()}` : "";
  if (hosted && ![".txt", ".md", ".pdf", ".docx"].includes(ext)) {
    return { ok: false, error: "Upload TXT, MD, PDF or DOCX here. For a photo or recording, paste the text or transcript." };
  }
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type (${ext || params.mimeType}). Allowed: TXT, MD, PDF, DOCX, PNG/JPG/WEBP, MP3/WAV/M4A/OGG, MP4/WEBM.`,
    };
  }

  // Block dangerous double extensions or SVG script containers
  if (/\.(exe|bat|cmd|sh|ps1|js|vbs|svg|html|htm)$/i.test(lower)) {
    return { ok: false, error: "Executable or active script files are blocked for security." };
  }

  let kind: ExtractedMediaResult["kind"] = "txt";
  if (ext === ".pdf") kind = "pdf";
  else if (ext === ".docx") kind = "docx";
  else if ([".png", ".jpg", ".jpeg", ".webp"].includes(ext)) kind = "image";
  else if ([".mp3", ".wav", ".m4a", ".ogg"].includes(ext)) kind = "audio";
  else if ([".mp4", ".webm"].includes(ext)) kind = "video";

  if ((kind === "audio" || kind === "video") && !params.consentGranted) {
    return {
      ok: false,
      error: "Explicit client consent is required before uploading audio or video recordings.",
    };
  }

  return { ok: true, kind };
}

/**
 * Lightweight deterministic PDF literal-text extractor (reads uncompressed BT..ET text blocks).
 * Never pretends scanned/encrypted PDFs were read if no readable text is present.
 */
function extractReadablePdfText(buffer: Buffer): { text: string; pages: number } {
  const header = buffer.subarray(0, 8).toString("latin1");
  if (!header.startsWith("%PDF-")) {
    return { text: "", pages: 0 };
  }
  const raw = buffer.toString("latin1");
  const pages = Math.max(1, (raw.match(/\/Type\s*\/Page\b/g) ?? []).length);
  const chunks: string[] = [];
  const parenRegex = /\(([^()\\]{2,200})\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = parenRegex.exec(raw)) !== null) {
    const clean = m[1].replace(/[^\x20-\x7E\n]/g, " ").trim();
    if (clean.length >= 2) chunks.push(clean);
  }
  return { text: chunks.join(" ").replace(/\s+/g, " ").trim(), pages };
}

export async function extractMediaContent(params: {
  buffer: Buffer;
  filename: string;
  kind: ExtractedMediaResult["kind"];
}): Promise<ExtractedMediaResult> {
  if (params.kind === "txt") {
    const text = params.buffer.toString("utf8").replace(/\0/g, "").trim();
    return {
      kind: "txt",
      extractedText: text.slice(0, 10000),
      extractionStatus: text ? "extracted" : "unsupported",
      notice: text
        ? `Extracted ${text.length} characters from ${params.filename}.`
        : "Text file contained no readable content.",
    };
  }

  if (params.kind === "docx") {
    try {
      const res = await mammoth.extractRawText({ buffer: params.buffer });
      const text = res.value.trim();
      return {
        kind: "docx",
        extractedText: text.slice(0, 10000),
        extractionStatus: text ? "extracted" : "unsupported",
        notice: text
          ? `Extracted ${text.length} characters from DOCX (${params.filename}).`
          : "DOCX contained no extractable text.",
      };
    } catch {
      return {
        kind: "docx",
        extractedText: "",
        extractionStatus: "unsupported",
        notice: "Could not parse DOCX structure. Please paste key paragraphs directly.",
      };
    }
  }

  if (params.kind === "pdf") {
    const { text, pages } = extractReadablePdfText(params.buffer);
    if (text.length >= 15) {
      return {
        kind: "pdf",
        extractedText: text.slice(0, 10000),
        extractionStatus: "extracted",
        pageCount: pages,
        notice: `Extracted text from ${pages} PDF page(s). Verify scanned diagrams separately.`,
      };
    }
    return {
      kind: "pdf",
      extractedText: "",
      extractionStatus: "provider_unavailable",
      pageCount: pages,
      notice:
        "PDF appears scanned or compressed without embedded text streams. OCR provider is not configured—BriefReady will NOT fabricate content from unread pages.",
    };
  }

  if (params.kind === "image") {
    return {
      kind: "image",
      extractedText: "",
      extractionStatus: "provider_unavailable",
      notice: `Image "${params.filename}" attached as visual reference. Vision/OCR key is not configured—add captions or notes so BriefReady can verify quotes without guessing.`,
    };
  }

  return {
    kind: params.kind,
    extractedText: "",
    extractionStatus: "provider_unavailable",
    notice: `${params.kind.toUpperCase()} "${params.filename}" stored with client consent. Transcription provider is not configured—paste transcript notes to extract verified requirements.`,
  };
}
