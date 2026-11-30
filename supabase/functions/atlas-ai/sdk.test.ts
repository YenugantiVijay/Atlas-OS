import { GoogleGenAI } from "@google/genai";
import { createGeminiGenerator } from "./gemini-client.ts";
import { configFrom, orchestrate } from "./core.mjs";
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
Deno.test("real official SDK serializes the allowlist and completes a synthetic read-tool round trip on loopback", async () => {
  const payloads: Record<string, unknown>[] = [];
  const syntheticKey = "synthetic-sdk-test-only";
  const server = Deno.serve({
    hostname: "127.0.0.1",
    port: 0,
    onListen: () => {},
  }, async (request) => {
    check(
      request.headers.get("x-goog-api-key") === syntheticKey,
      "SDK authentication header missing",
    );
    const body = await request.json();
    payloads.push(body);
    return Response.json({
      candidates: [{
        finishReason: "STOP",
        content: {
          role: "model",
          parts: payloads.length === 1
            ? [{
              functionCall: {
                name: "getSalesExpenseSummary",
                args: { startDate: "2026-01-01", endDate: "2026-01-31" },
                id: "sdk-call",
              },
            }]
            : [{ text: "Synthetic sales summary [S1]." }],
        },
      }],
      usageMetadata: { totalTokenCount: 20 },
    });
  });
  try {
    const settings: Record<string, string> = {
      GEMINI_AI_ENABLED: "true",
      GEMINI_DATA_POLICY_REVIEWED: "true",
      GEMINI_API_KEY: syntheticKey,
    };
    const config = configFrom((n: string) => settings[n]);
    const client = new GoogleGenAI({
      vertexai: false,
      apiKey: syntheticKey,
      httpOptions: {
        baseUrl: `http://127.0.0.1:${server.addr.port}`,
        apiVersion: "v1beta",
        retryOptions: { attempts: 1 },
      },
    });
    const result = await orchestrate({
      input: {
        requestId: crypto.randomUUID(),
        workspaceId: crypto.randomUUID(),
        message: "Synthetic test only",
        history: [],
      },
      config,
      generate: createGeminiGenerator(config, client),
      validateInvoice: () => ({}),
      signal: new AbortController().signal,
      onUsage: () => {},
      read: async (name: string, args: unknown) => {
        check(name === "getSalesExpenseSummary", "Unexpected tool");
        check(typeof args === "object", "Arguments missing");
        return { invoiceCount: 1, sales: 118, tax: 18 };
      },
    });
    check(
      result.message === "Synthetic sales summary [S1].",
      "SDK response was not parsed",
    );
    check(payloads.length === 2, "Expected two bounded provider rounds");
    const first = payloads[0] as {
      generationConfig: { maxOutputTokens: number };
      tools: { functionDeclarations: { name: string }[] }[];
      systemInstruction: unknown;
    };
    check(
      first.generationConfig.maxOutputTokens === 1200,
      "Output token cap missing",
    );
    check(
      first.tools[0].functionDeclarations.length === 7,
      "Tool allowlist missing",
    );
    check(!!first.systemInstruction, "System instruction missing");
    check(
      !JSON.stringify(payloads).includes(syntheticKey),
      "Key leaked into model context",
    );
    check(
      result.sources[0].url === "/invoices",
      "Source URL was not built by the server",
    );
  } finally {
    await server.shutdown();
  }
});
