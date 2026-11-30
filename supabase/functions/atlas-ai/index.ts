import { createAiHandler } from "./handler.mjs";
import { validateInvoice } from "./gst-validation.ts";
import { createGeminiGenerator } from "./gemini-client.ts";
Deno.serve(createAiHandler({
  env: (name: string) => Deno.env.get(name),
  fetchImpl: fetch,
  validateInvoice,
  makeGenerate: createGeminiGenerator,
  log: (
    metadata: { requestId: string | null; status: string; durationMs: number },
  ) => console.info(JSON.stringify(metadata)),
}));
