import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useOrg } from "@/features/organizations/OrgContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { getBusinessDate } from "@/lib/dates";
import { formatCurrency, fromPaise } from "@/lib/money";
import { parseStaffDeduction } from "@/services/staff-advances.service";
import {
  peopleRead,
  peopleWrite,
  type Page,
  type Person,
  type BankPage,
  type PayRun,
  type PayrollInputs,
  type Payslip,
} from "@/services/people.service";
import { Pager } from "./Pager";
const money = (n: number) => formatCurrency(fromPaise(n), "INR");
const fields = [
  "gross",
  "wage_basis",
  "pf",
  "esi",
  "tds",
  "pt",
  "other",
] as const;
const labels = {
  gross: "Gross earned pay",
  wage_basis: "Wage basis for recovery limit",
  pf: "Employee PF deduction",
  esi: "Employee ESI deduction",
  tds: "Salary TDS",
  pt: "Professional tax",
  other: "Other agreed deductions",
};
export function PayrollPage() {
  const o = useOrg();
  return !o.currentOrg || !o.currentUser || o.isDemoMode ? (
    <Card>Sign in to review payroll.</Card>
  ) : !["owner", "admin"].includes(o.currentRole ?? "") ? (
    <Card>
      Payroll is restricted to owners and administrators. Open My workspace for
      your own payslips.
    </Card>
  ) : (
    <PayrollWorkspace
      key={o.currentOrg.id + o.currentUser.id}
      org={o.currentOrg.id}
      user={o.currentUser.id}
      editable={o.canWriteOperations}
    />
  );
}
export function PayrollWorkspace({
  org,
  user,
  editable,
}: {
  org: string;
  user: string;
  editable: boolean;
}) {
  const [page, setPage] = useState(0);
  const [staffPage, setStaffPage] = useState(0);
  const [bankPage, setBankPage] = useState(0);
  const [employeeBankPage, setEmployeeBankPage] = useState(0);
  const [staff, setStaff] = useState("");
  const [draftStaff, setDraftStaff] = useState<{ id: string; name: string } | null>(null);
  const [period, setPeriod] = useState(getBusinessDate().slice(0, 7));
  const [id, setId] = useState<string>(crypto.randomUUID());
  const [revision, setRevision] = useState<number>();
  const [amounts, setAmounts] = useState<
    Record<(typeof fields)[number], string>
  >({
    gross: "",
    wage_basis: "",
    pf: "0",
    esi: "0",
    tds: "0",
    pt: "0",
    other: "0",
  });
  const [method, setMethod] = useState("bank");
  const [businessBank, setBusinessBank] = useState("");
  const [employeeBank, setEmployeeBank] = useState("");
  const [note, setNote] = useState("");
  const [paidOn, setPaidOn] = useState(getBusinessDate());
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const scope = ["payroll", org, user];
  const directory = useQuery({
    queryKey: [...scope, "staff", staffPage],
    queryFn: () =>
      peopleRead<Page<Person>>("payroll_read", org, "staff", staffPage),
  });
  const runs = useQuery({
    queryKey: [...scope, "runs", page],
    queryFn: () => peopleRead<Page<PayRun>>("payroll_read", org, "runs", page),
  });
  const banks = useQuery({
    queryKey: ["bank-records", org, user, "business", bankPage],
    queryFn: () =>
      peopleRead<BankPage>("bank_records_read", org, "business", bankPage),
  });
  const employeeBanks = useQuery({
    queryKey: ["bank-records", org, user, "staff", employeeBankPage],
    queryFn: () =>
      peopleRead<BankPage>("bank_records_read", org, "staff", employeeBankPage),
  });
  const mutation = useMutation({
    mutationFn: ({
      action,
      data,
    }: {
      action: string;
      data: Record<string, unknown>;
    }) => peopleWrite("payroll_command", org, action, data),
    onSuccess: () => {
      setConfirmed(false);
      setRevision(undefined);
      setDraftStaff(null);
      setId(crypto.randomUUID());
      void client.invalidateQueries({ queryKey: scope });
      void client.invalidateQueries({ queryKey: ["staff-advances"] });
    },
  });
  const busy = !editable || mutation.isPending;
  function save() {
    setError("");
    try {
      const inputs = {
        ...Object.fromEntries(
          fields.map((k) => [k, parseStaffDeduction(amounts[k])]),
        ),
        method,
        business_bank_id: businessBank || null,
        employee_bank_id: employeeBank || null,
      } as PayrollInputs;
      mutation.mutate({
        action: "save",
        data: { id, revision, staff_id: staff, period: period + "-01", inputs },
      });
    } catch (e) {
      mutation.reset();
      setError(e instanceof Error ? e.message : "Check pay amounts.");
    }
  }
  function act(r: PayRun, action: string) {
    setError("");
    mutation.mutate({
      action,
      data: {
        id: r.id,
        revision: r.revision,
        note,
        confirmed,
        paid_on: paidOn,
        reference,
        reversal_id: crypto.randomUUID(),
      },
    });
  }
  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold text-teal-700">People / Finance</p>
        <h1 className="text-3xl font-bold">Payroll register</h1>
        <p className="mt-2 text-sm text-content-secondary">
          Prepare a draft, review deductions, approve, then record a payment
          already completed outside Atlas.
        </p>
      </header>
      <nav className="flex flex-wrap gap-4 text-sm font-semibold text-teal-700">
        <Link to="/team/staff">Staff & rates</Link>
        <Link to="/team/advances">Advances & payment history</Link>
        <Link to="/bank-accounts">Bank records</Link>
        <Link to="/people">People dashboard</Link>
      </nav>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">
          {revision ? "Edit draft" : "Prepare monthly pay"}
        </h2>
        <p className="text-sm text-content-secondary">
          Enter actual earned gross pay after reviewing attendance, joining
          date, unpaid leave and allowances. PF, ESI, TDS and professional tax
          are employer-reviewed inputs. Atlas does not automatically calculate
          statutory liability or file returns.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="grid gap-3 md:grid-cols-3"
        >
          <Select
            label="Staff member"
            required
            value={staff}
            onChange={(e) => {
              setStaff(e.target.value);
              setEmployeeBank("");
            }}
            options={[
              { value: "", label: "Choose staff" },
              ...(draftStaff && !(directory.data?.rows ?? []).some((p) => p.id === draftStaff.id)
                ? [{ value: draftStaff.id, label: draftStaff.name }]
                : []),
              ...(directory.data?.rows ?? []).map((p) => ({
                value: p.id,
                label: p.display_name,
              })),
            ]}
          />
          <Input
            label="Wage month"
            type="month"
            required
            max={getBusinessDate().slice(0, 7)}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
          <Select
            label="Payment method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            options={[
              { value: "bank", label: "Bank transfer" },
              { value: "upi", label: "UPI" },
              { value: "cash", label: "Cash" },
            ]}
          />
          {fields.map((k) => (
            <Input
              key={k}
              label={labels[k] + " (₹)"}
              required
              inputMode="decimal"
              value={amounts[k]}
              onChange={(e) =>
                setAmounts((a) => ({ ...a, [k]: e.target.value }))
              }
            />
          ))}
          {method === "bank" && (
            <>
              <Select
                label="Reviewed business account"
                required
                value={businessBank}
                onChange={(e) => setBusinessBank(e.target.value)}
                options={[
                  { value: "", label: "Choose bank" },
                  ...(banks.data?.rows ?? [])
                    .filter((b) => b.status === "reviewed")
                    .map((b) => ({
                      value: b.id,
                      label: b.label + " · " + b.last_four,
                    })),
                ]}
              />
              <Select
                label="Reviewed employee account"
                required
                value={employeeBank}
                onChange={(e) => setEmployeeBank(e.target.value)}
                options={[
                  { value: "", label: "Choose bank" },
                  ...(employeeBanks.data?.rows ?? [])
                    .filter(
                      (b) => b.status === "reviewed" && b.staff_id === staff,
                    )
                    .map((b) => ({
                      value: b.id,
                      label: b.label + " · " + b.last_four,
                    })),
                ]}
              />
            </>
          )}
          <Button type="submit" disabled={busy || !staff}>
            Save & calculate draft
          </Button>
        </form>
        <Pager
          page={staffPage}
          count={directory.data?.count ?? 0}
          onChange={(p) => {
            setStaff("");
            setStaffPage(p);
          }}
        />
        {method === "bank" && (
          <>
            <p className="text-xs">Business account pages</p>
            <Pager
              page={bankPage}
              count={banks.data?.count ?? 0}
              onChange={setBankPage}
            />
            <p className="text-xs">Employee account pages</p>
            <Pager
              page={employeeBankPage}
              count={employeeBanks.data?.count ?? 0}
              onChange={setEmployeeBankPage}
            />
          </>
        )}
        {revision && (
          <Button
            variant="outline"
            onClick={() => {
              setRevision(undefined);
              setId(crypto.randomUUID());
            }}
          >
            Start a new draft
          </Button>
        )}
        {error && <p role="alert">{error}</p>}
        {mutation.isError && <p role="alert">{mutation.error.message}</p>}
        {mutation.isSuccess && (
          <p role="status">
            Payroll record saved. Review its current status below.
          </p>
        )}
        {[directory, runs, banks, employeeBanks].some((q) => q.isError) && (
          <p role="alert">
            Some payroll data could not load. Refresh to retry.
          </p>
        )}
      </Card>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Review & payment controls</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            label="Review / correction reason"
            value={note}
            minLength={5}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
          />
          <Input
            label="Actual payment date"
            type="date"
            max={getBusinessDate()}
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
          />
          <Input
            label="Payment reference / cash voucher"
            minLength={3}
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          I reviewed pay, deductions and the payment details. Record payment
          only after funds were actually sent.
        </label>
        {runs.isPending && <p role="status">Loading payroll…</p>}
        {runs.data?.rows.length === 0 && (
          <p>No payroll runs. Prepare the first draft above.</p>
        )}
        {runs.data?.rows.map((r) => (
          <article
            key={r.id}
            className="space-y-3 rounded-xl border border-border p-4"
          >
            <h3 className="font-semibold">
              {r.display_name} · {r.period.slice(0, 7)} ·{" "}
              {r.reversed_at ? "reversed" : r.status}
            </h3>
            <div className="grid gap-2 text-sm sm:grid-cols-4">
              <p>
                Gross{" "}
                <strong className="block">{money(r.preview.gross)}</strong>
              </p>
              <p>
                Other deductions{" "}
                <strong className="block">{money(r.preview.other)}</strong>
              </p>
              <p>
                Advance recovery{" "}
                <strong className="block">{money(r.preview.advance)}</strong>
              </p>
              <p>
                Net pay{" "}
                <strong className="block">{money(r.preview.net)}</strong>
              </p>
            </div>
            <p className="text-xs text-content-secondary">
              PF {money(r.inputs.pf)} · ESI {money(r.inputs.esi)} · TDS{" "}
              {money(r.inputs.tds)} · PT {money(r.inputs.pt)} · Other{" "}
              {money(r.inputs.other)} · {r.inputs.method}
              {r.paid_on
                ? " · Paid " + r.paid_on + " · " + r.payment_reference
                : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {r.status === "draft" && (
                <>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setId(r.id);
                      setRevision(r.revision);
                      setStaff(r.staff_id);
                      setDraftStaff({ id: r.staff_id, name: r.display_name });
                      setPeriod(r.period.slice(0, 7));
                      setMethod(r.inputs.method);
                      setBusinessBank(r.inputs.business_bank_id ?? "");
                      setEmployeeBank(r.inputs.employee_bank_id ?? "");
                      setAmounts(
                        Object.fromEntries(
                          fields.map((k) => [
                            k,
                            fromPaise(r.inputs[k]).toFixed(2),
                          ]),
                        ) as typeof amounts,
                      );
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    Edit draft
                  </Button>
                  <Button
                    disabled={busy || !confirmed || note.trim().length < 5}
                    onClick={() => act(r, "approve")}
                  >
                    Approve
                  </Button>
                </>
              )}
              {r.status === "approved" && (
                <Button
                  disabled={
                    busy || !confirmed || reference.trim().length < 3 || !paidOn
                  }
                  onClick={() => act(r, "record_payment")}
                >
                  Record completed payment
                </Button>
              )}
              {["draft", "approved"].includes(r.status) && (
                <>
                  <Button
                    variant="outline"
                    disabled={busy || note.trim().length < 5}
                    onClick={() => act(r, "reopen")}
                  >
                    Reopen
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || note.trim().length < 5}
                    onClick={() => act(r, "cancel")}
                  >
                    Cancel
                  </Button>
                </>
              )}
              {r.status === "paid" && !r.reversed_at && (
                <Button
                  variant="outline"
                  disabled={busy || note.trim().length < 5}
                  onClick={() => act(r, "reverse")}
                >
                  Reverse pay record
                </Button>
              )}
            </div>
          </article>
        ))}
        <Pager page={page} count={runs.data?.count ?? 0} onChange={setPage} />
        <p className="text-xs text-content-secondary">
          Advance recovery is calculated from scheduled instalments within half
          the reviewed wage basis after other deductions. Recording pay updates
          the staff payday/advance register; it does not post a general-ledger
          journal. Reversing a record does not reverse an actual bank transfer.
        </p>
      </Card>
    </div>
  );
}
export function MyPayslips({ org, user }: { org: string; user: string }) {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Payslip>();
  const q = useQuery({
    queryKey: ["my-payslips", org, user, page],
    queryFn: () => peopleRead<Page<Payslip>>("payroll_read", org, "my", page),
  });
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">My payslips</h2>
      {q.isPending && <p role="status">Loading payslips…</p>}
      {q.isError && <p role="alert">{q.error.message}</p>}
      {q.data?.rows.length === 0 && <p>No pay records published yet.</p>}
      {q.data?.rows.map((p) => (
        <article
          key={p.id}
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 text-sm"
        >
          <p>
            {p.period.slice(0, 7)} · {money(p.net_paise)} ·{" "}
            {p.reversed_at ? "Reversed" : "Recorded"}
          </p>
          <Button variant="outline" onClick={() => setSelected(p)}>
            View payslip
          </Button>
        </article>
      ))}
      <Pager page={page} count={q.data?.count ?? 0} onChange={setPage} />
      {selected && (
        <section
          className="space-y-3 rounded-xl border border-border p-5"
          aria-label="Selected payslip"
        >
          <h3 className="text-xl font-bold">
            {selected.organization_name} · Payslip
          </h3>
          <p>
            {selected.display_name} · {selected.period.slice(0, 7)}{" "}
            {selected.reversed_at ? "· REVERSED" : ""}
          </p>
          <p>Gross: {money(selected.gross_paise)}</p>
          <p>Other deductions: {money(selected.other_deductions_paise)}</p>
          <p>Advance recovery: {money(selected.advance_deductions_paise)}</p>
          <p className="font-bold">Net pay: {money(selected.net_paise)}</p>
          <p>
            {selected.method} · {selected.paid_on || "Legacy recorded payday"} ·{" "}
            {selected.payment_reference || "Reference not recorded"}
          </p>
          <p className="text-xs">Record ID: {selected.id}</p>
          <Button variant="outline" onClick={() => setSelected(undefined)}>
            Close payslip
          </Button>
        </section>
      )}
    </Card>
  );
}
