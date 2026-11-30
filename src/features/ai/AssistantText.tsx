import React from "react";
// Render a small presentation subset as React text. Never interpret HTML or model URLs.
function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|\[S\d+(?:,\s*S\d+)*\])/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? (
        <strong key={i} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      )
      : /^\[S\d/.test(part)
      ? (
        <span
          key={i}
          className="mx-0.5 inline-flex rounded bg-teal-50 px-1.5 text-[11px] font-medium text-teal-800"
        >
          {part.slice(1, -1)}
        </span>
      )
      : <React.Fragment key={i}>{part}</React.Fragment>
  );
}
export function AssistantText({ text }: { text: string }) {
  return (
    <div className="space-y-4 break-words text-[14px] leading-7 text-slate-700">
      {text.split(/\n\s*\n/).filter(Boolean).map((block, i) => {
        const lines = block.split("\n").map((line) => line.trim()).filter(
          Boolean,
        );
        if (
          lines.length === 1 &&
          (/^(?:#{1,3}\s+).+/.test(lines[0]) ||
            /^\*\*[^*]+\*\*:?$/.test(lines[0]) ||
            (lines[0].length < 110 && !/^[-•]/.test(lines[0]) &&
              /:$/.test(lines[0])))
        ) {
          return (
            <h3 key={i} className="pt-1 text-sm font-semibold text-slate-900">
              {inline(lines[0].replace(/^#{1,3}\s+/, ""))}
            </h3>
          );
        }
        return (
          <div key={i} className="space-y-2">
            {lines.map((line, j) =>
              /^[-•]\s+/.test(line)
                ? (
                  <div key={j} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-3 h-1 w-1 shrink-0 rounded-full bg-slate-400"
                    />
                    <div className="min-w-0">
                      {inline(line.replace(/^[-•]\s+/, ""))}
                    </div>
                  </div>
                )
                : <p key={j}>{inline(line)}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
