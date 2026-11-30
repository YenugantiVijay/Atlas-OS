import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import * as service from "@/services/people.service";
import { PeopleDashboard } from "./PeopleDashboard";
import { BankRecords } from "./BankRecords";
import { PayrollPage } from "./PayrollPage";
const state = vi.hoisted(() => ({ role: "owner", editable: true, demo: false }));
vi.mock("@/features/organizations/OrgContext", () => ({
  useOrg: () => ({
    currentOrg: { id: "org-a" },
    currentUser: { id: "user-a" },
    currentRole: state.role,
    canWriteOperations: state.editable,
    isDemoMode: state.demo,
  }),
}));
vi.mock("@/features/team/StaffClockPage", () => ({
  StaffClockPage: ({ selfOnly }: { selfOnly: boolean }) => (
    <p>{selfOnly ? "Personal attendance only" : "Team attendance"}</p>
  ),
}));
const data = {
  hr: false,
  team_lead: false,
  payroll: false,
  owner: false,
  count: 1,
  present: 1,
  pending_leave: 0,
  leave: [],
  leave_count: 0,
  reports: [],
  report_count: 0,
  rows: [
    {
      id: "staff-a",
      display_name: "Assigned employee",
      joining_on: "2025-01-01",
      checked_in_at: "2026-11-30T04:00:00Z",
      checked_out_at: null,
      break_started_at: null,
      work_summary: null,
    },
  ],
};
function open(node: React.ReactNode) {
  const c = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={c}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.restoreAllMocks();
  state.role = "owner";
  state.editable = true;
  state.demo = false;
  vi.spyOn(service, "peopleRead").mockResolvedValue(data);
  vi.spyOn(service, "peopleWrite").mockResolvedValue("saved");
});
afterEach(() => window.history.replaceState({}, "", "/"));
describe("People and payroll portals", () => {
  it.each([
    ["employee", "Employee Portal"],
    ["manager", "Manager / HR Portal"],
    ["hr", "HR Portal"],
    ["team_lead", "Team Lead Portal"],
  ])("keeps the %s demo landing read-only and free of cloud requests", (portal, title) => {
    state.demo = true;
    window.history.replaceState({}, "", "/?portal=" + portal);
    open(<PeopleDashboard />);
    expect(screen.getByRole("heading", { name: title })).toBeVisible();
    if (portal === "employee") {
      expect(screen.getByText("Sign in to a cloud workspace to use employee attendance.")).toBeVisible();
    }
    expect(screen.getByText(/No staff, payroll or bank records are simulated/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Payslips" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Payroll register/ })).toBeNull();
    expect(service.peopleRead).not.toHaveBeenCalled();
    expect(service.peopleWrite).not.toHaveBeenCalled();
  });
  it("gives employee personal tabs and keeps payroll administration out", async () => {
    window.history.replaceState({}, "", "/?portal=employee");
    open(<PeopleDashboard />);
    await screen.findByText("Assigned employee");
    expect(screen.getByRole("button", { name: "Payslips" })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Payroll register/ })).toBeNull();
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Attendance" }));
    expect(screen.getByText("Personal attendance only")).toBeVisible();
  });
  it("opens assigned team dashboard and shows reports without bank tabs", async () => {
    window.history.replaceState({}, "", "/?portal=team_lead");
    open(<PeopleDashboard />);
    await screen.findByText("Assigned employee");
    expect(service.peopleRead).toHaveBeenCalledWith(
      "people_read",
      "org-a",
      "team_lead",
      0,
    );
    expect(
      screen.getByRole("heading", { name: "Team lead dashboard" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Reports" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Bank" })).toBeNull();
  });
  it("fails closed when the portal server rejects access", async () => {
    vi.mocked(service.peopleRead).mockRejectedValue(
      new Error("Portal not assigned"),
    );
    open(<PeopleDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Portal not assigned",
    );
    expect(screen.queryByText("Assigned employee")).toBeNull();
  });
  it("requires matching bank numbers and clears the sensitive fields after success", async () => {
    vi.mocked(service.peopleRead).mockResolvedValue({
      rows: [],
      count: 0,
      can_review: false,
    });
    open(
      <BankRecords
        org="org-a"
        user="user-a"
        area="my"
        staffId="staff-a"
        editable
      />,
    );
    const u = userEvent.setup();
    await u.type(screen.getByLabelText(/^Account label/), "Salary account");
    await u.type(screen.getByLabelText(/^Account holder/), "Test Employee");
    await u.type(screen.getByLabelText(/^Bank name/), "Test Bank");
    await u.type(screen.getByLabelText(/^IFSC/), "SBIN0001234");
    await u.type(screen.getByLabelText(/^Account number/), "123456789012");
    expect(
      screen.getByRole("button", { name: "Submit for review" }),
    ).toBeDisabled();
    await u.type(
      screen.getByLabelText(/^Confirm account number/),
      "123456789012",
    );
    await u.click(screen.getByRole("button", { name: "Submit for review" }));
    await waitFor(() =>
      expect(service.peopleWrite).toHaveBeenCalledWith(
        "bank_records_command",
        "org-a",
        "add",
        expect.objectContaining({
          staff_id: "staff-a",
          account_number: "123456789012",
        }),
      ),
    );
    expect(screen.getByLabelText(/^Account number/)).toHaveValue("");
    expect(screen.getByLabelText(/^Confirm account number/)).toHaveValue("");
  });
  it("keeps number lists masked until an explicit authorized reveal", async () => {
    vi.mocked(service.peopleRead).mockResolvedValue({
      rows: [
        {
          id: "bank-a",
          staff_id: "staff-a",
          label: "Salary",
          holder: "Test employee",
          bank_name: "Test Bank",
          ifsc: "SBIN0001234",
          last_four: "9012",
          status: "pending",
        },
      ],
      count: 1,
      can_review: false,
    });
    vi.spyOn(service, "revealBankRecord").mockResolvedValue("123456789012");
    open(
      <BankRecords
        org="org-a"
        user="user-a"
        area="my"
        staffId="staff-a"
        editable
      />,
    );
    await screen.findByText(/•••• 9012/);
    expect(screen.queryByText("123456789012")).toBeNull();
    const u = userEvent.setup();
    await u.click(
      screen.getByRole("button", { name: "Reveal number for 30 seconds" }),
    );
    expect(await screen.findByText("123456789012")).toBeVisible();
    await u.click(screen.getByRole("button", { name: "Hide number" }));
    expect(screen.queryByText("123456789012")).toBeNull();
  });
  it("keeps salary management out of HR and employee accounts", () => {
    state.role = "viewer";
    open(<PayrollPage />);
    expect(screen.getByText(/Payroll is restricted/)).toBeVisible();
    expect(service.peopleRead).not.toHaveBeenCalled();
  });
});
