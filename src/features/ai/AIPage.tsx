import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUp,
  ChevronDown,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
} from "lucide-react";
import { useOrg } from "@/features/organizations/OrgContext";
import { Button } from "@/components/ui/Button";
import { AssistantText } from "./AssistantText";
import { hasPermission } from "@/lib/permissions";
import {
  aiAssistantService,
  type CalculationStep,
  type CitationRecord,
} from "@/services/ai-assistant.service";
import {
  type AtlasAiResponse,
  atlasAiService,
} from "@/services/atlas-ai.service";
interface Message {
  role: "user" | "assistant";
  text: string;
  sources?: Array<CitationRecord | AtlasAiResponse["sources"][number]>;
  calculations?: CalculationStep[];
  warnings?: string[];
  requestId?: string;
}
const cloudPrompts = [
  "Explain this month’s GST summary.",
  "Show possible CGST, SGST or IGST inconsistencies.",
  "Summarize overdue invoices.",
  "Identify possible duplicate payments.",
  "Explain why this invoice failed validation.",
  "Summarize sales and expenses for this month.",
  "Explain this Tally or BUSY import error.",
];
const demoPrompts = [[
  "Summarize active orders and sales",
  "Summarize recent sales orders and bookings volume.",
], [
  "Low-stock reorder suggestions",
  "Which SKUs are below their reorder threshold?",
], [
  "Customers with overdue receivables",
  "Show customers with overdue receivables and unpaid invoices.",
], [
  "Inventory valuation breakdown",
  "What is our total inventory valuation at purchase cost?",
]];
export const AIPage: React.FC = () => {
  const { currentOrg, currentUser, currentRole, isMockAuth } = useOrg();
  const [input, setInput] = useState(""),
    [messages, setMessages] = useState<Message[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [retry, setRetry] = useState("");
  const [planInfo, setPlanInfo] = useState<{ eligible?: boolean; advanced?: boolean; plan?: string; monthlyLimit?: number | null; monthlyRemaining?: number | null }>({});
  const [enabled, setEnabled] = useState(false),
    [sharing, setSharing] = useState(false),
    [statusError, setStatusError] = useState("");
  const active = useRef<AbortController | null>(null),
    epoch = useRef(0),
    log = useRef<HTMLDivElement>(null),
    prompt = useRef<HTMLTextAreaElement>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false),
    [suggestionsOpen, setSuggestionsOpen] = useState(false),
    [morePrompts, setMorePrompts] = useState(false);
  const frame = useRef<HTMLElement>(null);
  const [frameHeight, setFrameHeight] = useState<number>();
  const organizationId = currentOrg?.id;
  useLayoutEffect(() => {
    const measure = () => {
      if (frame.current) {
        setFrameHeight(
          Math.max(
            320,
            Math.floor(
              (window.visualViewport?.height ?? window.innerHeight) -
                frame.current.getBoundingClientRect().top - 20,
            ),
          ),
        );
      }
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(measure)
      : null;
    if (frame.current?.parentElement) {
      observer?.observe(frame.current.parentElement);
    }
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [organizationId, currentUser?.id]);
  const canRead = hasPermission(currentRole, "reports:financial"),
    canManage = currentRole === "owner" || currentRole === "admin";
  useEffect(() => {
    epoch.current++;
    active.current?.abort();
    setMessages([]);
    setInput("");
    setError("");
    setRetry("");
    setLoading(false);
    setPlanInfo({});
    setEnabled(false);
    setSharing(false);
    setStatusError("");
    setPrivacyOpen(false);
    setSuggestionsOpen(false);
    setMorePrompts(false);
    const version = epoch.current;
    if (organizationId && !isMockAuth && canRead) {
      void atlasAiService.status(organizationId).then((s) => {
        if (epoch.current === version) {
          setPlanInfo(s);
          setEnabled(s.enabled);
          setSharing(s.enabled);
          if (!s.enabled) setPrivacyOpen(true);
        }
      }).catch((e) => {
        if (epoch.current === version) {
          setStatusError(e.message);
        }
      });
    }
    return () => {
      epoch.current = version + 1;
      active.current?.abort();
    };
  }, [organizationId, currentUser?.id, currentRole, isMockAuth, canRead]);
  useEffect(() => {
    log.current?.scrollTo?.({
      top: messages.length || loading ? log.current.scrollHeight : 0,
      behavior: "auto",
    });
  }, [messages, loading, frameHeight]);
  const send = async (text: string, appendUser = true) => {
    if (
      !currentOrg || loading || !text.trim() ||
      (!isMockAuth && (!canRead || !enabled || (planInfo.monthlyLimit != null && planInfo.monthlyRemaining === 0)))
    ) return;
    const controller = new AbortController();
    active.current = controller;
    const version = epoch.current;
    const previousQuestions = messages.filter((m) => m.role === "user").map(
      (m) => m.text,
    );
    const history = appendUser
      ? previousQuestions
      : previousQuestions.slice(0, -1);
    if (appendUser) setMessages((m) => [...m, { role: "user", text }]);
    setInput("");
    setLoading(true);
    setError("");
    setRetry(text);
    try {
      let message: Message;
      if (isMockAuth) {
        const r = await aiAssistantService.processQuery(
          currentOrg.id,
          currentRole ?? "viewer",
          text,
          true,
        );
        message = {
          role: "assistant",
          text: r.answer,
          sources: r.citations,
          calculations: r.calculations,
          warnings: [
            "Local deterministic demo—Gemini was not called. No action can be executed.",
          ],
        };
      } else {
        const r: AtlasAiResponse = await atlasAiService.ask(
          currentOrg.id,
          text,
          history,
          controller.signal,
        );
        message = {
          role: "assistant",
          text: r.message,
          sources: r.sources,
          warnings: r.warnings,
          requestId: r.requestId,
        };
      }
      if (version === epoch.current && !controller.signal.aborted) {
        setMessages((m) => [...m, message]);
        setRetry("");
      }
    } catch (e) {
      if (version === epoch.current && !controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Atlas AI is unavailable.");
      }
    } finally {
      if (version === epoch.current && active.current === controller) {
        setLoading(false);
        active.current = null;
        prompt.current?.focus();
        if (!isMockAuth && organizationId) void atlasAiService.status(organizationId).then(status => { if (epoch.current === version) { setPlanInfo(status); setEnabled(status.enabled); } }).catch(() => {});
      }
    }
  };
  const stop = () => {
    active.current?.abort();
    active.current = null;
    setLoading(false);
    setError("Request stopped. No financial records changed.");
    prompt.current?.focus();
  };
  const saveSharing = async () => {
    if (!currentOrg) return;
    const version = epoch.current;
    try {
      await atlasAiService.setEnabled(currentOrg.id, sharing);
      if (epoch.current === version) {
        setEnabled(sharing);
        setStatusError("");
        if (sharing) setPrivacyOpen(false);
      }
    } catch (e) {
      if (epoch.current === version) {
        setStatusError(e instanceof Error ? e.message : "Setting unavailable.");
      }
    }
  };
  const prompts = isMockAuth
    ? demoPrompts.filter((_, i) => i !== 2 || canRead)
    : cloudPrompts.filter(p => planInfo.advanced === true || !["Identify possible duplicate payments.", "Explain why this invoice failed validation."].includes(p)).map((p) => [p, p]);
  const blocked = loading || !currentOrg ||
    (!isMockAuth && (!canRead || !enabled || (planInfo.monthlyLimit != null && planInfo.monthlyRemaining === 0)));
  const newChat = () => {
    active.current?.abort();
    active.current = null;
    setMessages([]);
    setInput("");
    setLoading(false);
    setError("");
    setRetry("");
    setSuggestionsOpen(false);
    prompt.current?.focus();
  };
  const primaryPrompts = isMockAuth
    ? prompts
    : prompts.slice(0, 4);
  const titles: Record<string, string> = {
    "Summarize active orders and sales": "Sales overview",
    "Low-stock reorder suggestions": "Low stock",
    "Customers with overdue receivables": "Overdue balances",
    "Inventory valuation breakdown": "Inventory value",
    "Explain this month’s GST summary.": "GST summary",
    "Summarize overdue invoices.": "Overdue invoices",
    "Identify possible duplicate payments.": "Payment review",
    "Summarize sales and expenses for this month.": "Sales overview",
  };
  const promptCards = (
    <div className="grid grid-cols-2 gap-2">
      {(morePrompts ? prompts : primaryPrompts).map(([label, text]) => (
        <button
          type="button"
          key={label}
          aria-label={label}
          disabled={blocked}
          onClick={() => {
            setSuggestionsOpen(false);
            void send(text);
          }}
          className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-left text-sm text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50"
        >
          <span className="min-w-0">{titles[label] ?? label}</span>
          <ArrowUp
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 rotate-45 text-slate-500 group-hover:text-teal-700"
          />
        </button>
      ))}
    </div>
  );
  return (
    <section
      ref={frame}
      style={{ height: frameHeight }}
      aria-label="Atlas AI workspace"
      className="mx-auto flex h-[calc(100dvh-9rem)] min-h-[20rem] max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-slate-900">
              ATLAS AI Assistant
            </h1>
            <p className="truncate text-xs text-slate-500">
              {currentOrg?.name ?? "Your workspace"}{" "}
              <span aria-hidden="true">·</span>{" "}
              {isMockAuth ? "Local demo" : planInfo.eligible === false ? "AI is included in active Stride and Summit plans" : planInfo.advanced ? "Summit AI · advanced read-only review · fair use" : planInfo.monthlyLimit ? `Stride AI · ${planInfo.monthlyRemaining ?? 0}/${planInfo.monthlyLimit} questions left this month` : "Read-only financial assistant"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="sr-only">
            Workspace sharing: {enabled ? "enabled" : "disabled"}
          </span>
          {!isMockAuth && (
            <button
              type="button"
              aria-label="Workspace privacy"
              aria-expanded={privacyOpen}
              aria-controls="atlas-ai-privacy"
              onClick={() => setPrivacyOpen((p) => !p)}
              className="flex h-9 items-center gap-2 rounded-lg px-2 sm:px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Privacy</span>
              <span
                aria-hidden="true"
                className={"h-1.5 w-1.5 rounded-full " +
                  (enabled ? "bg-teal-500" : "bg-amber-500")}
              />
            </button>
          )}
          <button
            type="button"
            aria-label="New chat"
            onClick={newChat}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2 sm:px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New chat</span>
          </button>
        </div>
      </header>
      {!isMockAuth && privacyOpen && (
        <div
          id="atlas-ai-privacy"
          className="max-h-[38vh] shrink-0 space-y-3 overflow-y-auto border-b border-slate-200 bg-slate-50 px-4 py-4 text-sm sm:px-6"
        >
          <h2 className="font-semibold text-slate-900">Workspace privacy</h2>
          <p className="max-w-3xl text-xs leading-6 text-slate-600">
            Selected financial fields and your question are sent to the
            configured Google Gemini project. Do not enter passwords, bank
            details or private documents. Review the provider’s data-use terms;
            unpaid API services must not receive confidential client data. Atlas
            keeps this conversation in this tab only; the provider handles
            submitted content under its own terms.
          </p>
          <p className="text-xs text-slate-600">
            Sharing is{" "}
            {enabled ? "enabled" : "disabled"}. The server feature switch must
            also be enabled.
          </p>
          {canRead && canManage && planInfo.eligible !== false && (
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-xs leading-5 text-slate-700">
                <input
                  type="checkbox"
                  checked={sharing}
                  onChange={(e) => setSharing(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />Allow the selected fields to be shared with the configured AI
                provider for this workspace.
              </label>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void saveSharing()}
              >
                Save AI sharing preference
              </Button>
            </div>
          )}
        </div>
      )}
      {!isMockAuth && !canRead && (
        <p
          role="status"
          className="shrink-0 border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-900"
        >
          Financial assistant access requires an owner, administrator or
          accounts role.
        </p>
      )}
      {!isMockAuth && planInfo.monthlyLimit != null && planInfo.monthlyRemaining === 0 && <p role="status" className="shrink-0 border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-900">Your organization has used its monthly AI allowance. It resets on the first day of next month (India time).</p>}
      {statusError && (
        <p
          role="alert"
          className="shrink-0 bg-amber-50 px-5 py-3 text-xs text-amber-900"
        >
          {statusError}
        </p>
      )}
      <div
        ref={log}
        role="log"
        aria-label="Atlas AI conversation"
        aria-live="polite"
        aria-relevant="additions"
        aria-busy={loading}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8"
      >
        {!messages.length
          ? (
            <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center py-6 sm:py-10">
              <div className="mb-5 hidden sm:flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-100 bg-teal-50 text-teal-700">
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="mb-2 hidden text-xs font-medium text-slate-500 sm:block">
                Hello, {currentOrg?.name ?? "your workspace"}.
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                Clarity for your business.
              </h2>
              <p className="mb-5 mt-3 max-w-lg text-sm leading-6 text-slate-500">
                Ask about your invoices, understand GST or review a balance.
                Start with a question below.
              </p>
              {promptCards}
              {!isMockAuth && (
                <button
                  type="button"
                  onClick={() => setMorePrompts((v) => !v)}
                  className="mt-4 self-start text-xs font-medium text-slate-500 hover:text-teal-700"
                >
                  {morePrompts ? "Fewer suggestions" : "More suggestions"}
                </button>
              )}
              {isMockAuth && (
                <p className="mt-5 text-xs leading-5 text-slate-500">
                  Demo mode uses local deterministic examples. No data is sent
                  to Gemini.
                </p>
              )}
            </div>
          )
          : (
            <div className="mx-auto max-w-3xl space-y-8 py-7">
              {messages.map((m, i) => {
                const notes = (m.warnings ?? []).filter((w) =>
                  !/^AI-generated|^Read-only:/.test(w)
                );
                return (
                  <article
                    key={i}
                    aria-label={m.role === "user"
                      ? "Your message"
                      : "Atlas AI response"}
                    className={m.role === "user"
                      ? "ml-auto max-w-[90%] rounded-2xl rounded-tr-md bg-slate-100 px-4 py-3 sm:max-w-[80%]"
                      : "min-w-0"}
                  >
                    {m.role === "user"
                      ? (
                        <div className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
                          {m.text}
                        </div>
                      )
                      : (
                        <>
                          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-800">
                            <Sparkles className="h-3.5 w-3.5 text-teal-700" />Atlas
                            AI
                          </div>
                          <AssistantText text={m.text} />
                          {!!m.calculations?.length && (
                            <div className="mt-4 grid gap-2 sm:grid-cols-2">
                              {m.calculations.map((c, j) => (
                                <div
                                  key={j}
                                  className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs leading-6"
                                >
                                  <p className="font-medium text-slate-600">
                                    {c.label}
                                  </p>
                                  <p className="text-base font-semibold text-slate-900">
                                    {c.value}
                                  </p>
                                  <p className="break-words text-slate-500">
                                    {c.formula}
                                  </p>
                                  <p className="text-slate-500">
                                    {c.explanation}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                          {!!m.sources?.length && (
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-medium text-slate-500">
                                Sources
                              </span>
                              {m.sources.slice(0, 3).map((source, j) => (
                                <Link
                                  key={j}
                                  to={source.url}
                                  title="Open the authorized source module"
                                  className="max-w-full break-words rounded-md border border-slate-200 px-2 py-1 text-[11px] text-teal-800 hover:bg-teal-50"
                                >
                                  {"ref" in source
                                    ? String(source.ref) + " · "
                                    : ""}
                                  {source.label}
                                </Link>
                              ))}
                              {m.sources.length > 3 && (
                                <details className="w-full text-xs">
                                  <summary className="cursor-pointer text-teal-700">
                                    View all {m.sources.length} sources
                                  </summary>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {m.sources.slice(3).map((source, j) => (
                                      <Link
                                        key={j}
                                        to={source.url}
                                        className="max-w-full break-words rounded border border-slate-200 px-2 py-1 text-xs text-teal-800"
                                      >
                                        {source.label}
                                      </Link>
                                    ))}
                                  </div>
                                </details>
                              )}
                            </div>
                          )}
                          {!!notes.length && (
                            <div className="mt-4 space-y-1 border-l-2 border-amber-200 pl-3">
                              {notes.map((note, j) => (
                                <p
                                  key={j}
                                  className="text-xs leading-5 text-slate-500"
                                >
                                  {note}
                                </p>
                              ))}
                            </div>
                          )}
                          {m.requestId && (
                            <details className="mt-3 text-[11px] text-slate-500">
                              <summary className="cursor-pointer">
                                Request details
                              </summary>
                              <p className="mt-1 break-all">
                                Request {m.requestId}
                              </p>
                            </details>
                          )}
                        </>
                      )}
                  </article>
                );
              })}
              {loading && (
                <div
                  role="status"
                  className="flex items-center gap-2 text-xs text-slate-500"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 animate-pulse rounded-full bg-teal-500"
                  />Reading permitted records and preparing an explanation…
                </div>
              )}
            </div>
          )}
      </div>
      <div className="shrink-0 px-3 pb-3 pt-2 sm:px-6 sm:pb-4">
        {error && (
          <div
            role="alert"
            className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            <p>{error}</p>
            {retry && !loading && (
              <button
                type="button"
                onClick={() => void send(retry, false)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold hover:bg-rose-100"
              >
                <RotateCcw className="h-3 w-3" />Retry question
              </button>
            )}
          </div>
        )}
        {messages.length > 0 && (
          <div className="mx-auto mb-2 max-w-3xl">
            <button
              type="button"
              onClick={() => setSuggestionsOpen((v) => !v)}
              aria-expanded={suggestionsOpen}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-teal-700"
            >
              Suggested questions<ChevronDown className="h-3 w-3" />
            </button>
            {suggestionsOpen && (
              <div className="max-h-40 overflow-y-auto pt-2">{promptCards}</div>
            )}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition-shadow focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-100"
        >
          <label htmlFor="atlas-ai-prompt" className="sr-only">
            Your question
          </label>
          <textarea
            ref={prompt}
            id="atlas-ai-prompt"
            rows={2}
            maxLength={4000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={blocked}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                if (!blocked && input.trim()) void send(input);
              }
            }}
            placeholder="Ask Atlas AI about your business…"
            aria-describedby="atlas-ai-input-help"
            className="max-h-36 min-h-12 w-full resize-none border-0 bg-transparent px-1 text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-500 disabled:opacity-50"
          />
          <div className="flex items-center justify-between gap-3">
            <p id="atlas-ai-input-help" className="text-[10px] text-slate-500">
              <span className="hidden sm:inline">
                Enter to send · Shift + Enter for a new line ·
              </span>
              {input.length}/4,000
            </p>
            {loading
              ? (
                <button
                  type="button"
                  aria-label="Stop"
                  onClick={stop}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white hover:bg-slate-700"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              )
              : (
                <button
                  type="submit"
                  aria-label="Send"
                  disabled={blocked || !input.trim()}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white transition-colors hover:bg-teal-800 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
          </div>
        </form>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] leading-4 text-slate-500">
          <ShieldCheck className="h-3 w-3 shrink-0" />AI-generated—verify before
          acting. Read-only Phase 1.
        </p>
      </div>
    </section>
  );
};
