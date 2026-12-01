import {
  AiError,
  configFrom,
  inputFrom,
  orchestrate,
  TOOL_NAMES,
} from "./core.mjs";
const MESSAGES = {
  plan:
    "AI requires an active Atlas Stride or Atlas Summit subscription. Advanced reviews require Summit.",
  authorization:
    "Sign in again with your authenticator and check workspace permissions.",
  disabled: "Atlas AI is disabled. Your usual Atlas tools are still available.",
  configuration: "Atlas AI is not configured. Contact your administrator.",
  limit:
    "Atlas AI limit reached. Wait before retrying or narrow the date range.",
  timeout: "Atlas AI took too long. Try a shorter question.",
  cancelled: "Request stopped. No financial records changed.",
  provider: "The AI provider is temporarily unavailable. Try again later.",
  safety: "The provider could not answer this request safely.",
  invalid:
    "Atlas AI could not validate this request or response. Try a supported question.",
  database: "Authorized records are temporarily unavailable.",
};
async function boundedJson(request) {
  if (
    !request.headers.get("content-type")?.toLowerCase().startsWith(
      "application/json",
    )
  ) throw new AiError("invalid", 415);
  if (Number(request.headers.get("content-length")) > 16384) {
    throw new AiError("invalid", 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AiError("invalid");
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16384) {
        await reader.cancel();
        throw new AiError("invalid", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new AiError("invalid");
  }
}
export function createAiHandler(
  { env, fetchImpl, makeGenerate, validateInvoice, log = (_metadata) => {} },
) {
  return async (request) => {
    const origin = request.headers.get("origin") ?? "";
    const origins = (env("ATLAS_AI_ALLOWED_ORIGINS") ?? "").split(",").map(
      (s) => s.trim(),
    ).filter(Boolean);
    const allowed = origins.includes(origin) && origins.every((s) => {
      try {
        const u = new URL(s);
        return u.origin === s &&
          (u.protocol === "https:" ||
            u.protocol === "http:" &&
              ["localhost", "127.0.0.1"].includes(u.hostname));
      } catch {
        return false;
      }
    });
    const headers = {
      "Cache-Control": "no-store",
      "Vary": "Origin",
      ...(allowed
        ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers":
            "authorization, apikey, content-type, x-client-info, x-atlas-product, x-atlas-portal",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
        }
        : {}),
    };
    const reply = (status, value) =>
      Response.json(value, {
        status,
        headers: {
          ...headers,
          ...(status === 429 ? { "Retry-After": "60" } : {}),
        },
      });
    if (!allowed) return reply(403, { error: "Origin not allowed." });
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") return reply(405, { error: "Use POST." });
    const authorization = request.headers.get("authorization");
    if (!/^Bearer [^\s]+$/i.test(authorization ?? "")) {
      return reply(401, { error: MESSAGES.authorization });
    }
    let input,
      context,
      reserved = false,
      tools = [],
      tokens = 0,
      controller,
      timer;
    const started = Date.now();
    const backend = env("SUPABASE_URL"), key = env("SUPABASE_ANON_KEY");
    const rpc = async (name, args, signal) => {
      const response = await fetchImpl(
        new URL("/rest/v1/rpc/" + name, backend),
        {
          method: "POST",
          headers: {
            Authorization: authorization,
            apikey: key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(args),
          signal,
        },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        if (body.code === "54000") throw new AiError("limit", 429);
        if (
          response.status === 401 || response.status === 403 ||
          body.code === "42501" || body.code === "PT401"
        ) throw new AiError("authorization", 403);
        throw new AiError("database", 503);
      }
      const text = await response.text();
      if (text.length > 2000000) throw new AiError("database", 503);
      try {
        return text ? JSON.parse(text) : null;
      } catch {
        throw new AiError("database", 503);
      }
    };
    const finish = (status) =>
      rpc("atlas_ai_finish", {
        p_org_id: context.organizationId,
        p_request_id: input.requestId,
        p_status: status,
        p_tools: tools,
        p_tokens: tokens,
        p_duration_ms: Math.min(120000, Date.now() - started),
      }, AbortSignal.timeout(2500));
    try {
      if (!backend || !key) throw new AiError("configuration", 503);
      let backendUrl;
      try {
        backendUrl = new URL(backend);
      } catch {
        throw new AiError("configuration", 503);
      }
      if (
        backendUrl.username || backendUrl.password ||
        backendUrl.protocol !== "https:" &&
          !(backendUrl.protocol === "http:" &&
            ["127.0.0.1", "localhost"].includes(backendUrl.hostname))
      ) throw new AiError("configuration", 503);
      const configuration = configFrom(env);
      controller = new AbortController();
      timer = setTimeout(
        () => controller.abort(new AiError("timeout", 504)),
        configuration.timeout,
      );
      const signal = AbortSignal.any([request.signal, controller.signal]);
      const run = async () => {
        input = inputFrom(await boundedJson(request));
        signal.throwIfAborted();
        const userResponse = await fetchImpl(
          new URL("/auth/v1/user", backend),
          { headers: { Authorization: authorization, apikey: key }, signal },
        );
        if (!userResponse.ok) throw new AiError("authorization", 401);
        const user = await userResponse.json();
        if (
          typeof user?.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
            .test(user.id)
        ) throw new AiError("authorization", 401);
        context = await rpc(
          "atlas_ai_context",
          { p_org_id: input.workspaceId },
          signal,
        );
        if (
          !context || context.userId !== user.id ||
          context.organizationId !== input.workspaceId ||
          !["owner", "admin", "accounts"].includes(context.role)
        ) throw new AiError("authorization", 403);
        if (context.eligible !== true) throw new AiError("plan", 403);
        const planConfig = {
          ...configuration,
          maxTools: context.advanced === true ? 8 : 3,
          maxCalls: context.advanced === true ? 4 : 3,
          allowedTools: TOOL_NAMES.filter((name) =>
            context.advanced === true ||
            !["findPotentialDuplicatePayments", "validateInvoiceTaxBreakdown"]
              .includes(name)
          ),
        };
        if (!configuration.enabled || context.enabled !== true) {
          throw new AiError("disabled", 503);
        }
        await rpc("atlas_ai_reserve", {
          p_org_id: context.organizationId,
          p_request_id: input.requestId,
          p_model: configuration.model,
          p_daily_limit: configuration.dailyLimit,
        }, signal);
        reserved = true;
        const generate = makeGenerate(planConfig);
        const response = await orchestrate({
          input,
          config: planConfig,
          generate,
          validateInvoice,
          signal,
          read: (name, args, s) =>
            rpc("atlas_ai_read", {
              p_org_id: context.organizationId,
              p_tool: name,
              p_args: args,
            }, s),
          onUsage: (usage) => {
            tools = usage.tools;
            tokens = usage.tokens;
          },
        });
        // Recheck live authorization before releasing a response (membership may have been revoked mid-call).
        const fresh = await rpc("atlas_ai_context", {
          p_org_id: context.organizationId,
        }, signal);
        if (
          fresh?.enabled !== true || fresh.eligible !== true ||
          fresh.plan !== context.plan || fresh.advanced !== context.advanced ||
          fresh.userId !== context.userId ||
          fresh.organizationId !== context.organizationId ||
          !["owner", "admin", "accounts"].includes(fresh.role)
        ) throw new AiError("authorization", 403);
        if (!configFrom(env).enabled) throw new AiError("disabled", 503);
        signal.throwIfAborted();
        await finish("success");
        reserved = false;
        return response;
      };
      // Enforce a wall-clock deadline even if a provider ignores its AbortSignal.
      const response = await Promise.race([
        run(),
        new Promise((_, reject) => {
          signal.addEventListener("abort", () =>
            reject(
              request.signal.aborted
                ? new AiError("cancelled", 499)
                : new AiError("timeout", 504),
            ), { once: true });
          if (signal.aborted) {
            reject(new AiError("cancelled", 499));
          }
        }),
      ]);
      return reply(200, response);
    } catch (error) {
      let category = error instanceof AiError
        ? error.category
        : error?.status === 429
        ? "limit"
        : "provider";
      let status = error instanceof AiError
        ? error.status
        : category === "limit"
        ? 429
        : 502;
      if (request.signal.aborted) {
        category = "cancelled";
        status = 499;
      } else if (controller?.signal.aborted) {
        category = "timeout";
        status = 504;
      }
      if (reserved) {
        try {
          await finish(
            ["safety", "configuration", "disabled"].includes(category)
              ? "invalid"
              : category,
          );
        } catch {
          /* Reservation remains pending and still consumes quota. No prompt or provider error is logged. */
        }
      }
      log({
        requestId: input?.requestId ?? null,
        status: category,
        durationMs: Math.min(120000, Date.now() - started),
      });
      return reply(status, {
        error: MESSAGES[category] ?? MESSAGES.provider,
        category,
        requestId: input?.requestId ?? null,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}
