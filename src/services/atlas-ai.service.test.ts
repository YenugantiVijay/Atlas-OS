import { beforeEach, expect, it, vi } from "vitest";
import { atlasAiService } from "./atlas-ai.service";
const mocks = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn() }));
vi.mock(
  "@/lib/supabase",
  () => ({ supabase: { functions: { invoke: mocks.invoke }, rpc: mocks.rpc } }),
);
beforeEach(() => {
  vi.clearAllMocks();
});
it("uses only the authenticated backend, bounded context and a fresh request ID", async () => {
  mocks.invoke.mockImplementation(async (_name, options) => ({
    data: {
      message: "Read only.",
      sources: [],
      toolsUsed: [],
      warnings: [],
      usage: { totalTokens: 12 },
      requestId: options.body.requestId,
    },
    error: null,
  }));
  const r = await atlasAiService.ask(
    "workspace",
    "Explain GST",
    Array(6).fill("x".repeat(600)),
    new AbortController().signal,
  );
  expect(r.message).toBe("Read only.");
  const [name, options] = mocks.invoke.mock.calls[0];
  expect(name).toBe("atlas-ai");
  expect(options.body.history).toHaveLength(3);
  expect(options.body.history[0]).toHaveLength(500);
  expect(options.body.role).toBeUndefined();
  expect(options.body.userId).toBeUndefined();
});
it("rejects unsafe source URLs and mismatched request IDs", async () => {
  mocks.invoke.mockResolvedValue({
    data: {
      message: "X",
      sources: [{
        id: "i",
        type: "invoice",
        url: "javascript:alert(1)",
        label: "X",
        ref: "S1",
      }],
      toolsUsed: [],
      warnings: [],
      usage: { totalTokens: 1 },
      requestId: crypto.randomUUID(),
    },
    error: null,
  });
  await expect(
    atlasAiService.ask(
      "workspace",
      "Explain",
      [],
      new AbortController().signal,
    ),
  ).rejects.toThrow(/validated/);
});
it("does not expose provider errors, SQL or internal stack traces", async () => {
  mocks.invoke.mockResolvedValue({
    data: null,
    error: {
      context: Response.json({
        category: "database",
        error: "SELECT private, stack, key",
      }),
    },
  });
  await expect(
    atlasAiService.ask(
      "workspace",
      "Explain",
      [],
      new AbortController().signal,
    ),
  ).rejects.toThrow("Authorized records are temporarily unavailable.");
});

it("reports connection/CORS failures as backend failures without blaming Gemini or exposing raw errors", async () => {
  mocks.invoke.mockResolvedValue({
    data: null,
    error: {
      name: "FunctionsFetchError",
      context: new TypeError("private network detail"),
    },
  });
  await expect(
    atlasAiService.ask(
      "workspace",
      "Explain",
      [],
      new AbortController().signal,
    ),
  ).rejects.toThrow(
    "Atlas AI could not reach its backend. Check the connection and allowed app origin.",
  );
});
it("reports gateway authentication failures safely when no application category is returned", async () => {
  mocks.invoke.mockResolvedValue({
    data: null,
    error: {
      context: Response.json({ message: "private JWT detail" }, {
        status: 401,
      }),
    },
  });
  await expect(
    atlasAiService.ask(
      "workspace",
      "Explain",
      [],
      new AbortController().signal,
    ),
  ).rejects.toThrow(/Sign in again with your authenticator/);
});
