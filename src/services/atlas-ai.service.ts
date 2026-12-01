import { z } from "zod";
import { supabase } from "@/lib/supabase";
const source = z.object({
  id: z.string().max(100),
  type: z.enum(["invoice", "payment", "summary"]),
  label: z.string().max(100),
  url: z.enum(["/invoices", "/payments"]),
  ref: z.string().regex(/^S[1-9][0-9]*$/),
});
const result = z.object({
  message: z.string().min(1).max(6000),
  sources: z.array(source).max(25),
  toolsUsed: z.array(z.string().max(60)).max(8),
  warnings: z.array(z.string().max(300)).max(12),
  usage: z.object({ totalTokens: z.number().int().nonnegative().max(1000000) }),
  requestId: z.string().uuid(),
});
export type AtlasAiResponse = z.infer<typeof result>;
const errors: Record<string, string> = {
  plan: "AI requires an active Stride or Summit subscription. Advanced reviews require Summit.",
  disabled: "Atlas AI is disabled. Your usual Atlas tools are still available.",
  authorization:
    "Sign in again with your authenticator and check workspace permissions.",
  configuration: "Atlas AI is not configured. Contact your administrator.",
  limit:
    "Atlas AI limit reached. Wait before retrying or narrow the date range.",
  timeout: "Atlas AI took too long. Try a shorter question.",
  cancelled: "Request stopped. No financial records changed.",
  provider: "The AI provider is temporarily unavailable.",
  backend:
    "Atlas AI could not reach its backend. Check the connection and allowed app origin.",
  safety: "The provider could not answer this request safely.",
  invalid:
    "The request or response could not be validated. Try a supported question.",
  database: "Authorized records are temporarily unavailable.",
};
export const atlasAiService = {
  async status(workspaceId: string) {
    if (!supabase) throw new Error(errors.configuration);
    const { data, error } = await supabase.rpc("atlas_ai_context", {
      p_org_id: workspaceId,
    });
    if (error) {
      throw new Error(
        "Atlas AI access is unavailable. Financial permission, current MFA and the AI migration are required.",
      );
    }
    return z.object({ enabled: z.boolean(), eligible: z.boolean().optional(), plan: z.string().optional(), advanced: z.boolean().optional(), monthlyLimit: z.number().nullable().optional(), monthlyRemaining: z.number().nullable().optional() }).parse(data);
  },
  async setEnabled(workspaceId: string, enabled: boolean) {
    if (!supabase) throw new Error(errors.configuration);
    const { error } = await supabase.rpc("atlas_ai_set_enabled", {
      p_org_id: workspaceId,
      p_enabled: enabled,
    });
    if (error) throw new Error("The AI sharing setting could not be saved.");
  },
  async ask(
    workspaceId: string,
    message: string,
    history: string[],
    signal: AbortSignal,
  ): Promise<AtlasAiResponse> {
    if (!supabase) throw new Error(errors.configuration);
    if (!message.trim() || message.length > 4000) {
      throw new Error("Enter a question of up to 4,000 characters.");
    }
    signal.throwIfAborted();
    const requestId = crypto.randomUUID();
    const { data, error } = await supabase.functions.invoke("atlas-ai", {
      body: {
        workspaceId,
        message,
        history: history.slice(-3).map((h) => h.slice(0, 500)),
        requestId,
      },
      signal,
    });
    signal.throwIfAborted();
    if (error) {
      let category = "backend";
      if (error.context instanceof Response) {
        if (error.context.status === 401 || error.context.status === 403) {
          category = "authorization";
        }
        const body = await error.context.json().catch(() => null);
        if (
          body && typeof body.category === "string" &&
          Object.prototype.hasOwnProperty.call(errors, body.category)
        ) category = body.category;
      }
      throw new Error(errors[category]);
    }
    const parsed = result.safeParse(data);
    if (!parsed.success || parsed.data.requestId !== requestId) {
      throw new Error(errors.invalid);
    }
    return parsed.data;
  },
};
