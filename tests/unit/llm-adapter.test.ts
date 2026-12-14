import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { callStructuredLlm, getActiveLlmProviderName } from "@/lib/llm/adapter";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const options = {
  systemPrompt: "Return a JSON object.",
  userPrompt: "Classify this example.",
  schema: z.object({ topic: z.string() }),
};

test("offline mode requires no network request", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await callStructuredLlm(options)).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

const content = JSON.stringify({ topic: "bakery" });
test.each([
  ["OpenAI", "OPENAI_API_KEY", { choices: [{ message: { content } }] }],
  ["Anthropic", "ANTHROPIC_API_KEY", { content: [{ text: content }] }],
  ["Gemini", "GEMINI_API_KEY", { candidates: [{ content: { parts: [{ text: content }] } }] }],
] as const)("%s parses and validates a mocked provider response", async (provider, key, response) => {
  vi.stubEnv(key, "mock-only");
  const fetch = vi.fn().mockResolvedValue(Response.json(response));
  vi.stubGlobal("fetch", fetch);
  expect(getActiveLlmProviderName()).toBe(provider);
  const result = await callStructuredLlm(options);
  expect(result).toMatchObject({ ok: true, data: { topic: "bakery" } });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("invalid responses never become verified output", async () => {
  vi.stubEnv("OPENAI_API_KEY", "mock-only");
  const fetch = vi
    .fn()
    .mockImplementation(async () =>
      Response.json({ choices: [{ message: { content: '{"topic":false}' } }] }),
    );
  vi.stubGlobal("fetch", fetch);
  const result = await callStructuredLlm({ ...options, userPrompt: "Invalid response test" });
  expect(result.ok).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("extraction masks email in both prompt copies and falls back if the provider is unavailable", async () => {
  const { preprocessInput } = await import("@/lib/pipeline/stage0");
  const { runExtraction } = await import("@/lib/pipeline/stage2");
  const prep = preprocessInput(
    "We need a bakery website with delivery. Email owner@example.org for the menu.",
    "request",
  );
  const offline = await runExtraction(prep);
  expect(offline.candidates.length).toBeGreaterThan(0);
  vi.stubEnv("OPENAI_API_KEY", "test-server-key");
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  expect(await runExtraction(prep)).toEqual(offline);
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [, init] of fetch.mock.calls) {
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-server-key" });
    expect(init.body).toContain("bakery website");
    expect(init.body).not.toContain("owner@example.org");
    expect(init.body).not.toContain("test-server-key");
  }
});
