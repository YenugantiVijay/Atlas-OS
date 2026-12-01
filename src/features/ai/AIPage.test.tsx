import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AIPage } from "./AIPage";
const state = vi.hoisted(() => ({
  org: { id: "org-a", name: "School supplier" },
  user: { id: "user-a" },
  role: "owner",
  mock: false,
}));
const api = vi.hoisted(() => ({
  status: vi.fn(),
  setEnabled: vi.fn(),
  ask: vi.fn(),
}));
vi.mock(
  "@/features/organizations/OrgContext",
  () => ({
    useOrg: () => ({
      currentOrg: state.org,
      currentUser: state.user,
      currentRole: state.role,
      isMockAuth: state.mock,
    }),
  }),
);
vi.mock("@/services/atlas-ai.service", () => ({ atlasAiService: api }));
const response = {
  message: "Review totals [S1].",
  sources: [{
    id: "invoice-a",
    type: "invoice",
    label: "Invoice A",
    url: "/invoices",
    ref: "S1",
  }],
  warnings: ["AI-generated—verify before acting."],
  requestId: "request-a",
};
const view = () =>
  render(
    <MemoryRouter>
      <AIPage />
    </MemoryRouter>,
  );
async function ready() {
  await screen.findByText(/Workspace sharing: enabled/);
}
describe("Atlas AI read-only interface", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.org = { id: "org-a", name: "School supplier" };
    state.user = { id: "user-a" };
    state.role = "owner";
    state.mock = false;
    api.status.mockResolvedValue({ enabled: true });
    api.setEnabled.mockResolvedValue(undefined);
    api.ask.mockResolvedValue(response);
  });
  it("renders model HTML as inert text, visible warning and server-built source links without write controls", async () => {
    api.ask.mockResolvedValue({
      ...response,
      message: "<script>alert(1)</script><img src=x onerror=alert(1)>",
    });
    view();
    await ready();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Your question"), "Explain GST");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/<script>alert/)).toBeVisible();
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: /Invoice A/ })).toHaveAttribute(
      "href",
      "/invoices",
    );
    expect(screen.queryByRole("button", { name: /Log Suggestion|Approve/ }))
      .toBeNull();
  });
  it("Stop cancels the request and ignores a late provider response", async () => {
    let resolve!: (v: typeof response) => void;
    api.ask.mockImplementation(() =>
      new Promise((r) => {
        resolve = r;
      })
    );
    view();
    await ready();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Your question"), "Explain overdue");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(api.ask.mock.calls[0][3].aborted).toBe(true);
    await act(async () => resolve(response));
    expect(screen.queryByText(/Review totals/)).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Request stopped");
  });
  it("clears questions and aborts in-flight work on workspace changes", async () => {
    let resolve!: (v: typeof response) => void;
    api.ask.mockImplementation(() =>
      new Promise((r) => {
        resolve = r;
      })
    );
    const page = view();
    await ready();
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText("Your question"),
      "Private first workspace question",
    );
    await user.click(screen.getByRole("button", { name: "Send" }));
    state.org = { id: "org-b", name: "Other workspace" };
    page.rerender(
      <MemoryRouter>
        <AIPage />
      </MemoryRouter>,
    );
    await ready();
    await act(async () => resolve(response));
    expect(screen.queryByText("Private first workspace question")).toBeNull();
    expect(screen.queryByText(/Review totals/)).toBeNull();
    expect(api.ask.mock.calls[0][3].aborted).toBe(true);
  });
  it("shows errors and retries through the backend without switching to a local cloud fallback", async () => {
    api.ask.mockRejectedValueOnce(
      new Error("The AI provider is temporarily unavailable."),
    );
    view();
    await ready();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Summarize overdue invoices." }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "temporarily unavailable",
    );
    await user.click(screen.getByRole("button", { name: "Retry question" }));
    expect(await screen.findByText(/Review totals/)).toBeVisible();
    expect(api.ask).toHaveBeenCalledTimes(2);
    expect(screen.getAllByLabelText("Your message")).toHaveLength(1);
  });
  it("blocks non-financial roles without requesting data", async () => {
    state.role = "sales";
    view();
    expect(screen.getByText(/Financial assistant access requires/))
      .toBeVisible();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(api.status).not.toHaveBeenCalled();
  });
  it("requires explicit owner sharing preference and never enables it on load", async () => {
    api.status.mockResolvedValue({ enabled: false });
    view();
    await screen.findByText(/Workspace sharing: disabled/);
    expect(api.setEnabled).not.toHaveBeenCalled();
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: "Save AI sharing preference" }),
    );
    await waitFor(() =>
      expect(api.setEnabled).toHaveBeenCalledWith("org-a", true)
    );
  });
  it("keeps privacy controls compact after consent and lets the owner reopen them", async () => {
    view();
    await ready();
    expect(screen.queryByRole("checkbox")).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Workspace privacy" }));
    expect(screen.getByRole("checkbox")).toBeVisible();
  });
  it("new chat clears the conversation and aborts a pending request without changing sharing", async () => {
    let resolve!: (v: typeof response) => void;
    api.ask.mockImplementation(() =>
      new Promise((r) => {
        resolve = r;
      })
    );
    view();
    await ready();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Your question"), "Explain invoices");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(api.ask.mock.calls[0][3].aborted).toBe(true);
    await act(async () => resolve(response));
    expect(screen.queryByText(/Review totals/)).toBeNull();
    expect(screen.queryByLabelText("Your message")).toBeNull();
    expect(api.setEnabled).not.toHaveBeenCalled();
  });
  it("formats response emphasis without turning model HTML or URLs into executable content", async () => {
    api.ask.mockResolvedValue({
      ...response,
      message:
        "**Stored facts**\n\n- Invoice total: **118** [S1]\n\n<script>alert(1)</script> [unsafe](javascript:alert(1))",
    });
    view();
    await ready();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Summarize overdue invoices." }),
    );
    expect(await screen.findByRole("heading", { name: "Stored facts" }))
      .toBeVisible();
    expect(screen.getByText("118").tagName).toBe("STRONG");
    expect(document.querySelector("script")).toBeNull();
    expect(screen.queryByRole("link", { name: "unsafe" })).toBeNull();
  });
  it("keeps deterministic and professional-verification warnings visible alongside the answer", async () => {
    api.ask.mockResolvedValue({
      ...response,
      warnings: [
        "Stored header totals differ from the deterministic calculation.",
        "For filing or compliance decisions, obtain professional verification.",
      ],
    });
    view();
    await ready();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Summarize overdue invoices." }),
    );
    expect(
      await screen.findByText(
        "Stored header totals differ from the deterministic calculation.",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        "For filing or compliance decisions, obtain professional verification.",
      ),
    ).toBeVisible();
  });
});

it("shows Stride monthly allowance and disables sending when exhausted", async () => {
 vi.clearAllMocks();
 api.status.mockResolvedValue({enabled:true,eligible:true,plan:"professional",advanced:false,monthlyLimit:100,monthlyRemaining:0});
 view();await screen.findByText(/used its monthly AI allowance/);
 expect(screen.getByRole("button",{name:"Send"})).toBeDisabled();
 expect(api.ask).not.toHaveBeenCalled();
});
it("shows Summit advanced suggestions only for the advanced entitlement", async () => {
 api.status.mockResolvedValue({enabled:true,eligible:true,plan:"enterprise_network",advanced:true,monthlyLimit:null});
 view();await ready();
 await userEvent.click(screen.getByRole("button",{name:"More suggestions"}));
 expect(screen.getByRole("button",{name:"Identify possible duplicate payments."})).toBeInTheDocument();
});
