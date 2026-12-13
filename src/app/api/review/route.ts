import { NextRequest, NextResponse } from "next/server";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { ReviewRequestInputSchema } from "@/lib/schema";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`review:${getClientKey(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = ReviewRequestInputSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 }
    );
  }

  const wantsStream =
    req.nextUrl.searchParams.get("stream") === "1" ||
    req.headers.get("accept")?.includes("text/event-stream");

  const context = parsed.data.context ?? {
    role: "freelancer" as const,
    projectType: "general",
    language: "auto",
  };

  if (!wantsStream) {
    const version = await runPipeline(parsed.data.text, context);
    return NextResponse.json({ version });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };
      try {
        const version = await runPipeline(parsed.data.text, context, (evt) => {
          send("progress", evt);
        });
        send("result", { version });
      } catch (err) {
        send("error", {
          error: err instanceof Error ? err.message : "Pipeline failed.",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
