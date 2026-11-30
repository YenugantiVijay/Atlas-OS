import {
  type Content,
  type FunctionDeclaration,
  GoogleGenAI,
} from "@google/genai";
export interface GeminiConfiguration {
  key: string;
  model: string;
  maxOutputTokens: number;
  timeout: number;
}
// An injected client is for the SDK contract test only, never an HTTP request parameter or environment URL.
export function createGeminiGenerator(
  configuration: GeminiConfiguration,
  injectedClient?: GoogleGenAI,
) {
  const client = injectedClient ??
    new GoogleGenAI({
      vertexai: false,
      apiKey: configuration.key,
      httpOptions: {
        timeout: configuration.timeout,
        retryOptions: { attempts: 1 },
      },
    });
  return (
    { contents, systemInstruction, tools, signal }: {
      contents: unknown[];
      systemInstruction: string;
      tools: unknown[];
      signal: AbortSignal;
    },
  ) =>
    client.models.generateContent({
      model: configuration.model,
      contents: contents as Content[],
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: tools as FunctionDeclaration[] }],
        maxOutputTokens: configuration.maxOutputTokens,
        abortSignal: signal,
        temperature: 0.2,
      },
    });
}
