import { CompanySubscription } from './CompanySubscription';
import { Pager } from "./Pager";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useOrg } from "@/features/organizations/OrgContext";
import { PORTALS, portalEntry, productEntry } from "@/lib/portal-entry";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StaffClockPage } from "@/features/team/StaffClockPage";
import { BankRecords } from "./BankRecords";
import { MyPayslips } from "./PayrollPage";
import {
  peopleRead,
  peopleWrite,
  type PeopleData,
  type Page,
  type Member,
  type Person,
} from "@/services/people.service";
export function PeopleDashboard() {
  const org = useOrg();
  if (!org.currentOrg || !org.currentUser || org.isDemoMode) {
    const portal = portalEntry();
    const isPeoplePortal = ["employee", "manager", "hr", "team_lead"].includes(portal);
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">
          {isPeoplePortal ? PORTALS[portal] + " Portal" : productEntry() === "company" ? "Atlas People — Company Portal" : "People & workplace"}
        </h1>
        <Card>
          <p>
            {portal === "employee"
              ? "Sign in to a cloud workspace to use employee attendance."
              : "Sign in to your online workspace to open your people portal."}
          </p>
          <p className="mt-2 text-sm text-content-secondary">
            No staff, payroll or bank records are simulated in this preview.
          </p>
        </Card>
      </div>
    );
  }
  return (<>
    {productEntry() === 'company' && <header className="mb-5 flex items-center gap-4">{org.currentOrg.logoUrl && <img className="h-14 w-14 rounded-lg object-contain" src={org.currentOrg.logoUrl} alt="Company logo"/>}<div><p className="text-xs font-semibold text-violet-700">Atlas People · company workspace</p><h2 className="text-xl font-bold">{org.currentOrg.name}</h2></div></header>}
    {productEntry() === 'company' && ['owner','admin'].includes(org.currentRole || '') && <details className="mb-6 rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Company plan, payments & profile</summary><div className="mt-4"><CompanySubscription org={org.currentOrg.id}/></div></details>}
    <PeopleWorkspace
      key={org.currentOrg.id + org.currentUser.id}
      org={org.currentOrg.id}
      user={org.currentUser.id}
      editable={org.canWriteOperations}
    />
  </>);
}
export function PeopleWorkspace({
  org,
  user,
  editable,
}: {
  org: string;
  user: string;
  editable: boolean;
}) {
  const portal = portalEntry();
  const initial =
    portal === "hr" || portal === "manager" || portal === "owner" || portal === "workspace"
      ? "hr"
      : portal === "team_lead"
        ? "team_lead"
        : "employee";
  const [view, setView] = useState(initial);
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState("overview");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [reason, setReason] = useState("");
  const [requestId, setRequestId] = useState(crypto.randomUUID());
  const [reviewNote, setReviewNote] = useState("");
  const client = useQueryClient();
  const scope = ["people", org, user];
  const query = useQuery({
    queryKey: [...scope, view, page],
    queryFn: () => peopleRead<PeopleData>("people_read", org, view, page),
    refetchInterval: 30000,
  });
  const mutation = useMutation({
    mutationFn: ({
      action,
      data,
    }: {
      action: string;
      data: Record<string, unknown>;
    }) => peopleWrite("people_command", org, action, data),
    onSuccess: () => {
      setReason("");
      setRequestId(crypto.randomUUID());
      void client.invalidateQueries({ queryKey: scope });
      void client.invalidateQueries({ queryKey: ["portal-access"] });
    },
  });
  const data = query.data;
  const employee = view === "employee";
  const busy = !editable || mutation.isPending;
  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold text-teal-700">
          People & workplace
        </p>
        <h1 className="text-3xl font-bold">
          {view === "hr"
            ? "HR dashboard"
            : view === "team_lead"
              ? "Team lead dashboard"
              : "My workspace"}
        </h1>
        <p className="mt-2 text-sm text-content-secondary">
          {employee
            ? "Your shift, leave requests, payslips and bank records."
            : view === "hr"
              ? "Workforce attendance, daily reports and leave reviews."
              : "Attendance and leave for staff explicitly assigned to your team."}
        </p>
      </header>
      <nav className="flex flex-wrap gap-2">
        {[
          "overview",
          "attendance",
          ...(!employee ? ["reports"] : []),
          "leave",
          ...(employee ? ["payslips", "bank"] : []),
          ...(data?.owner ? ["access"] : []),
        ].map((t) => (
          <Button
            key={t}
            variant={tab === t ? "primary" : "outline"}
            onClick={() => {
              setTab(t);
              setPage(0);
            }}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </nav>
      {["workspace", "owner"].includes(portal) && (
        <Select
          label="Dashboard view"
          value={view}
          onChange={(e) => {
            setView(e.target.value);
            setPage(0);
            setTab("overview");
          }}
          options={[
            { value: "employee", label: "My workspace" },
            { value: "hr", label: "HR" },
            { value: "team_lead", label: "My assigned team" },
          ]}
        />
      )}
      {query.isPending && <Card role="status">Loading your portal…</Card>}
      {query.isError && (
        <Card>
          <p role="alert">{query.error.message}</p>
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </Card>
      )}
      {mutation.isError && (
        <p role="alert" className="text-red-700">
          {mutation.error.message}
        </p>
      )}
      {data && (
        <>
          {tab === "overview" && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  ["Staff in this view", data.count],
                  ["Checked in today", data.present],
                  ["Pending leave", data.pending_leave],
                ].map(([label, value]) => (
                  <Card key={label}>
                    <p className="text-sm text-content-secondary">{label}</p>
                    <p className="mt-2 text-3xl font-bold">{value}</p>
                  </Card>
                ))}
              </div>
              <Card className="space-y-3">
                <h2 className="text-lg font-semibold">Today’s roster</h2>
                <p className="text-sm text-content-secondary">
                  No check-in means unrecorded; it does not automatically mean
                  absent. Times use IST.
                </p>
                {data.rows.length === 0 && (
                  <p>
                    No staff linked to this view. Ask the owner to complete
                    staff and team setup.
                  </p>
                )}
                {data.rows.map((p) => (
                  <article key={p.id} className="border-t border-border py-3">
                    <p className="font-semibold">
                      {p.display_name}{" "}
                      <span className="text-sm font-normal text-content-secondary">
                        ·{" "}
                        {p.checked_out_at
                          ? "Shift completed"
                          : p.break_started_at
                            ? "On break"
                            : p.checked_in_at
                              ? "Working"
                              : "No check-in"}
                      </span>
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                      {p.work_summary || "No completed daily report yet."}
                    </p>
                  </article>
                ))}
                <Pager page={page} count={data.count} onChange={setPage} />
              </Card>
              {data.payroll && (
                <Card className="flex flex-wrap gap-4 text-sm font-semibold">
                  <Link to="/payroll">Payroll register →</Link>
                  <Link to="/team/staff">Staff & pay rates →</Link>
                  <Link to="/team/advances">Advances & recoveries →</Link>
                  <Link to="/bank-accounts">
                    Business & staff bank records →
                  </Link>
                </Card>
              )}
            </>
          )}
          {tab === "reports" && (
            <Card className="space-y-4">
              <h2 className="text-lg font-semibold">
                Daily reports · last 31 days
              </h2>
              {data.reports.length === 0 && (
                <p>No recorded shifts for this team.</p>
              )}
              {data.reports.map((r) => (
                <article
                  key={r.id}
                  className="border-t border-border py-3 text-sm"
                >
                  <h3 className="font-semibold">
                    {r.display_name} · {r.work_date} ·{" "}
                    {r.checked_out_at ? "Completed" : "Open shift"}
                  </h3>
                  <p className="mt-2 whitespace-pre-wrap break-words">
                    {r.work_summary || "Report pending checkout"}
                  </p>
                </article>
              ))}
              <Pager page={page} count={data.report_count} onChange={setPage} />
            </Card>
          )}
          {tab === "attendance" && <StaffClockPage selfOnly />}
          {tab === "leave" && (
            <Card className="space-y-4">
              <h2 className="text-lg font-semibold">Leave requests</h2>
              {employee ? (
                <form
                  className="grid gap-3 sm:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutation.mutate({
                      action: "leave_request",
                      data: {
                        id: requestId,
                        starts_on: starts,
                        ends_on: ends,
                        reason,
                      },
                    });
                  }}
                >
                  <Input
                    label="From"
                    type="date"
                    required
                    value={starts}
                    onChange={(e) => setStarts(e.target.value)}
                  />
                  <Input
                    label="To"
                    type="date"
                    required
                    min={starts}
                    value={ends}
                    onChange={(e) => setEnds(e.target.value)}
                  />
                  <Input
                    label="Reason"
                    required
                    minLength={5}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <Button type="submit" disabled={busy}>
                    Request leave
                  </Button>
                </form>
              ) : (
                <Input
                  label="Review note (required for approval or rejection)"
                  minLength={5}
                  maxLength={500}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              )}
              {data.leave.length === 0 && <p>No leave requests.</p>}
              {data.leave.map((l) => (
                <article
                  className="space-y-2 border-t border-border py-3 text-sm"
                  key={l.id}
                >
                  <p className="font-semibold">
                    {l.display_name} · {l.starts_on} to {l.ends_on} · {l.status}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{l.reason}</p>
                  {l.review_note && <p>Review: {l.review_note}</p>}
                  {l.status === "pending" &&
                    (employee ? (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          mutation.mutate({
                            action: "leave_cancel",
                            data: { id: l.id },
                          })
                        }
                      >
                        Cancel request
                      </Button>
                    ) : (
                      <div className="flex gap-2">
                        {["approved", "rejected"].map((status) => (
                          <Button
                            key={status}
                            variant="outline"
                            disabled={busy || reviewNote.trim().length < 5}
                            onClick={() =>
                              mutation.mutate({
                                action: "leave_review",
                                data: { id: l.id, status, note: reviewNote },
                              })
                            }
                          >
                            {status === "approved" ? "Approve" : "Reject"}
                          </Button>
                        ))}
                      </div>
                    ))}
                </article>
              ))}
              <Pager page={page} count={data.leave_count} onChange={setPage} />
              <p className="text-xs text-content-secondary">
                Approved leave does not automatically deduct salary. Payroll
                must be reviewed separately.
              </p>
            </Card>
          )}
          {tab === "payslips" && <MyPayslips org={org} user={user} />}
          {tab === "bank" && (
            <BankRecords
              org={org}
              user={user}
              area="my"
              staffId={data.rows[0]?.id}
              editable={editable}
            />
          )}
          {tab === "access" && data.owner && (
            <PeopleAccess org={org} user={user} editable={editable} />
          )}
        </>
      )}
    </div>
  );
}
function PeopleAccess({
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
  const [staff, setStaff] = useState("");
  const client = useQueryClient();
  const members = useQuery({
    queryKey: ["people", org, user, "access", page],
    queryFn: () => peopleRead<Page<Member>>("people_read", org, "access", page),
  });
  const staffList = useQuery({
    queryKey: ["people", org, user, "staff", staffPage],
    queryFn: () =>
      peopleRead<Page<Person>>("payroll_read", org, "staff", staffPage),
  });
  const mutation = useMutation({
    mutationFn: ({
      action,
      data,
    }: {
      action: string;
      data: Record<string, unknown>;
    }) => peopleWrite("people_command", org, action, data),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["people", org, user] });
      void client.invalidateQueries({ queryKey: ["portal-access"] });
    },
  });
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">
        Portal access & team assignments
      </h2>
      <p className="text-sm">
        Create staff profiles, invite each person with their own account, then
        link employee sign-ins under Attendance. Grant HR or team lead here. Use
        Viewer membership for staff who should have no ERP access.
      </p>
      <Link className="font-semibold text-teal-700" to="/team">
        Invite and manage members →
      </Link>
      <Select
        label="Staff member to assign"
        value={staff}
        onChange={(e) => setStaff(e.target.value)}
        options={[
          { value: "", label: "Choose staff" },
          ...(staffList.data?.rows ?? []).map((s) => ({
            value: s.id,
            label: s.display_name,
          })),
        ]}
      />
      <Pager
        page={staffPage}
        count={staffList.data?.count ?? 0}
        onChange={(p) => {
          setStaffPage(p);
          setStaff("");
        }}
      />
      {(members.isError || staffList.isError) && (
        <p role="alert">Could not load access setup. Refresh to retry.</p>
      )}
      {mutation.isError && <p role="alert">{mutation.error.message}</p>}
      {members.data?.rows.map((m) => (
        <article
          key={m.user_id}
          className="space-y-2 border-t border-border py-3"
        >
          <p className="font-semibold">
            {m.email} · {m.role}
            {!m.is_active ? " · Inactive" : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            {["hr", "team_lead"].map((cap) => (
              <Button
                key={cap}
                variant="outline"
                disabled={!editable || !m.is_active || mutation.isPending}
                onClick={() =>
                  mutation.mutate({
                    action: "grant",
                    data: {
                      user_id: m.user_id,
                      capability: cap,
                      active: !m.capabilities.includes(cap),
                    },
                  })
                }
              >
                {m.capabilities.includes(cap) ? "Remove" : "Grant"}{" "}
                {cap === "hr" ? "HR" : "team lead"}
              </Button>
            ))}
            <Button
              variant="outline"
              disabled={
                !staff || !editable || !m.is_active || mutation.isPending
              }
              onClick={() =>
                mutation.mutate({
                  action: m.staff_ids.includes(staff) ? "unassign" : "assign",
                  data: { user_id: m.user_id, staff_id: staff },
                })
              }
            >
              {m.staff_ids.includes(staff)
                ? "Remove selected staff"
                : "Assign selected staff"}
            </Button>
          </div>
          <p className="text-sm text-content-secondary">
            Assigned team: {m.staff_ids.length} staff. Select a staff member
            above to check or remove that assignment.
          </p>
        </article>
      ))}
      <Pager page={page} count={members.data?.count ?? 0} onChange={setPage} />
    </Card>
  );
}
