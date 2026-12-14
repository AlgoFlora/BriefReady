import { execFile } from "node:child_process";
import path from "node:path";
import { z } from "zod";
import type { VersionSnapshot } from "./schema";
import { topics, topicFor } from "./topics";
function worker(data: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const job = execFile(
      process.execPath,
      [path.join(process.cwd(), "scripts", "intelligence.mjs")],
      { timeout: 180000, windowsHide: true, maxBuffer: 2000000 },
      (error, result) => {
        if (error) return reject(Error("Local model could not read this input"));
        try {
          resolve(JSON.parse(result));
        } catch {
          reject(Error("No readable model output"));
        }
      },
    );
    job.stdin?.on("error", () => {});
    job.stdin?.end(JSON.stringify(data));
  });
}
export async function readMedia(file: string, kind: string) {
  const result = z
    .object({
      text: z.string(),
      method: z.string(),
      lines: z
        .array(z.object({ seconds: z.number(), text: z.string(), frame: z.boolean().optional() }))
        .optional(),
    })
    .parse(await worker({ kind, file }));
  const text = result.text.slice(0, 10000);
  return {
    kind,
    lines: result.lines,
    extractedText: text,
    extractionStatus: text ? "extracted" : "unsupported",
    notice: text
      ? result.method +
        " ready. Please check the words before sharing." +
        (kind === "image" ? "" : " First five minutes only.")
      : "No clear words found. Please paste the text.",
  };
}
export async function personalize(snapshot: VersionSnapshot, name: string) {
  if (process.env.BRIEFREADY_HOSTED === "true") return snapshot;
  try {
    const q = snapshot.questions;
    const result = z
      .object({ topic: z.string(), scores: z.array(z.number().finite()).length(q.length) })
      .parse(
        await worker({
          kind: "match",
          text: name + " " + snapshot.privacy.maskedText,
          topics,
          questions: q.map((x) => x.text),
        }),
      );
    const topic = topicFor(name + " " + snapshot.requestText, result.topic);
    const rank = new Map(q.map((x, i) => [x.id, result.scores[i]]));
    const order = { blocking: 3, important: 2, nice: 1 };
    q.sort((a, b) => order[b.priority] - order[a.priority] || rank.get(b.id)! - rank.get(a.id)!);
    snapshot.localAI = { topic, model: "MiniLM" };
  } catch {
    console.warn("Local question ranking unavailable. Using rule order.");
  }
  return snapshot;
}
