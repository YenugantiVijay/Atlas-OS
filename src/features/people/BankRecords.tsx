import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useOrg } from "@/features/organizations/OrgContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  peopleRead,
  peopleWrite,
  revealBankRecord,
  type BankPage,
  type Page,
  type Person,
} from "@/services/people.service";
import { Pager } from "./Pager";
export function BankAccountsPage() {
  const {
    currentOrg,
    currentUser,
    canWriteOperations,
    isDemoMode,
    currentRole,
  } = useOrg();
  const [area, setArea] = useState("business");
  return !currentOrg || !currentUser || isDemoMode ? (
    <Card>Sign in to manage bank records.</Card>
  ) : (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Bank records</h1>
      <Select
        label="Record type"
        value={area}
        onChange={(e) => setArea(e.target.value)}
        options={[
          { value: "business", label: "Business accounts" },
          ...(["owner", "admin"].includes(currentRole ?? "")
            ? [{ value: "staff", label: "Employee accounts" }]
            : []),
          { value: "my", label: "My account" },
        ]}
      />
      <BankRecords
        key={currentOrg.id + currentUser.id + area}
        org={currentOrg.id}
        user={currentUser.id}
        area={area}
        editable={canWriteOperations}
      />
    </div>
  );
}
export function BankRecords({
  org,
  user,
  area,
  staffId,
  editable,
}: {
  org: string;
  user: string;
  area: string;
  staffId?: string;
  editable: boolean;
}) {
  const revealGeneration = useRef(0);
  const [revealed, setRevealed] = useState<{ id: string; number: string }>();
  const [revealError, setRevealError] = useState("");
  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(undefined), 30000);
    return () => window.clearTimeout(timer);
  }, [revealed]);
  useEffect(
    () => () => {
      revealGeneration.current++;
    },
    [],
  );
  async function reveal(id: string) {
    setRevealed(undefined);
    setRevealError("");
    const generation = ++revealGeneration.current;
    try {
      const value = await revealBankRecord(org, id);
      if (generation === revealGeneration.current)
        setRevealed({ id, number: value });
    } catch {
      if (generation === revealGeneration.current)
        setRevealError("Could not reveal account details.");
    }
  }
  const [page, setPage] = useState(0);
  const [staffPage, setStaffPage] = useState(0);
  const [staff, setStaff] = useState(staffId ?? "");
  const [id, setId] = useState(crypto.randomUUID());
  const [label, setLabel] = useState("");
  const [holder, setHolder] = useState("");
  const [bank, setBank] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [number, setNumber] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [note, setNote] = useState("");
  const client = useQueryClient();
  const records = useQuery({
    queryKey: ["bank-records", org, user, area, page],
    queryFn: () => peopleRead<BankPage>("bank_records_read", org, area, page),
  });
  const directory = useQuery({
    queryKey: ["bank-staff", org, user, staffPage],
    queryFn: () =>
      peopleRead<Page<Person>>(
        area === "my" ? "people_read" : "payroll_read",
        org,
        area === "my" ? "employee" : "staff",
        staffPage,
      ),
    enabled: area !== "business" && !staffId,
  });
  const person =
    staffId ||
    staff ||
    (area === "my" ? directory.data?.rows[0]?.id : undefined);
  // Keep account numbers only in the controlled form; never persist them in browser storage or query caches.
  const mutation = useMutation({
    mutationFn: ({
      action,
      data,
    }: {
      action: string;
      data: Record<string, unknown>;
    }) =>
      peopleWrite(
        "bank_records_command",
        org,
        action,
        action === "add" ? { ...data, account_number: number } : data,
      ),
    gcTime: 0,
    onSuccess: () => {
      setNumber("");
      setConfirmation("");
      setId(crypto.randomUUID());
      void client.invalidateQueries({ queryKey: ["bank-records", org, user] });
    },
  });
  const busy = !editable || mutation.isPending;
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">
        {area === "my"
          ? "My salary account"
          : area === "staff"
            ? "Employee bank records"
            : "Business bank records"}
      </h2>
      <p className="text-sm text-content-secondary">
        Store account details for payment reconciliation. Lists show the last
        four digits. An owner or administrator reviews details against the
        account holder’s proof. Atlas does not verify ownership with the bank,
        connect to bank feeds or transfer money.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (number !== confirmation) return;
          mutation.mutate({
            action: "add",
            data: {
              id,
              staff_id: area === "business" ? null : person,
              label,
              holder,
              bank_name: bank,
              ifsc,
            },
          });
        }}
        className="grid gap-3 sm:grid-cols-2"
      >
        {area === "staff" && (
          <Select
            label="Staff member"
            required
            value={staff}
            onChange={(e) => setStaff(e.target.value)}
            options={[
              { value: "", label: "Choose staff" },
              ...(directory.data?.rows ?? []).map((s) => ({
                value: s.id,
                label: s.display_name,
              })),
            ]}
          />
        )}
        <Input
          label="Account label"
          required
          minLength={2}
          maxLength={60}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Input
          label="Account holder"
          required
          minLength={2}
          maxLength={100}
          value={holder}
          onChange={(e) => setHolder(e.target.value)}
        />
        <Input
          label="Bank name"
          required
          minLength={2}
          maxLength={100}
          value={bank}
          onChange={(e) => setBank(e.target.value)}
        />
        <Input
          label="IFSC"
          required
          pattern="[A-Z]{4}0[A-Z0-9]{6}"
          maxLength={11}
          value={ifsc}
          onChange={(e) => setIfsc(e.target.value.toUpperCase())}
        />
        <Input
          label="Account number"
          type="password"
          autoComplete="off"
          required
          inputMode="numeric"
          pattern="[0-9]{6,20}"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
        <Input
          label="Confirm account number"
          type="password"
          autoComplete="off"
          required
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
        />
        {confirmation && number !== confirmation && (
          <p role="alert">Account numbers must match.</p>
        )}
        <Button
          type="submit"
          disabled={
            busy || number !== confirmation || (area !== "business" && !person)
          }
        >
          Submit for review
        </Button>
      </form>
      {area === "staff" && (
        <Pager
          page={staffPage}
          count={directory.data?.count ?? 0}
          onChange={(p) => {
            setStaff("");
            setStaffPage(p);
          }}
        />
      )}
      {revealError && <p role="alert">{revealError}</p>}
      {mutation.isError && <p role="alert">{mutation.error.message}</p>}
      {mutation.isSuccess && <p role="status">Bank record updated.</p>}
      {records.isPending && <p role="status">Loading bank records…</p>}
      {(records.isError || directory.isError) && (
        <p role="alert">
          Bank records or staff directory could not load. Refresh to retry.
        </p>
      )}
      {records.data?.can_review && (
        <Input
          label="Review or archive reason"
          minLength={5}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      {records.data?.rows.length === 0 && <p>No bank records yet.</p>}
      {records.data?.rows.map((b) => (
        <article
          key={b.id}
          className="space-y-2 border-t border-border py-3 text-sm"
        >
          <h3 className="font-semibold">
            {b.label} · {b.status}
          </h3>
          <p>
            {b.display_name || "Business"} · {b.holder}
          </p>
          <p>
            {b.bank_name} · {b.ifsc} · •••• {b.last_four}
          </p>
          {b.status !== "archived" && (
            <div>
              {revealed?.id === b.id ? (
                <>
                  <p className="font-mono">{revealed.number}</p>
                  <Button
                    variant="outline"
                    onClick={() => {
                      revealGeneration.current++;
                      setRevealed(undefined);
                    }}
                  >
                    Hide number
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void reveal(b.id)}
                >
                  Reveal number for 30 seconds
                </Button>
              )}
            </div>
          )}
          {b.review_note && <p>Review: {b.review_note}</p>}
          {records.data.can_review && b.status !== "archived" && (
            <div className="flex gap-2">
              {b.status === "pending" && (
                <Button
                  variant="outline"
                  disabled={busy || note.trim().length < 5}
                  onClick={() =>
                    mutation.mutate({
                      action: "review",
                      data: { id: b.id, note },
                    })
                  }
                >
                  Mark reviewed
                </Button>
              )}
              <Button
                variant="outline"
                disabled={busy || note.trim().length < 5}
                onClick={() =>
                  mutation.mutate({
                    action: "archive",
                    data: { id: b.id, note },
                  })
                }
              >
                Archive
              </Button>
            </div>
          )}
        </article>
      ))}
      <Pager page={page} count={records.data?.count ?? 0} onChange={setPage} />
      <p className="text-xs text-content-secondary">
        Never enter banking passwords, PINs, OTPs or card details. Replace
        incorrect records by archiving and submitting a new one.
      </p>
    </Card>
  );
}
