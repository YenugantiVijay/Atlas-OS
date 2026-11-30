import { supabase } from "@/lib/supabase";
export interface Page<T> {
  rows: T[];
  count: number;
}
export interface Person {
  id: string;
  display_name: string;
  joining_on: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  break_started_at: string | null;
  work_summary: string | null;
}
export interface Leave {
  id: string;
  staff_id: string;
  display_name: string;
  starts_on: string;
  ends_on: string;
  reason: string;
  status: string;
  review_note: string | null;
}
export interface PeopleData extends Page<Person> {
  hr: boolean;
  team_lead: boolean;
  payroll: boolean;
  owner: boolean;
  present: number;
  pending_leave: number;
  leave: Leave[];
  leave_count: number;
  reports: {
    id: string;
    display_name: string;
    work_date: string;
    checked_in_at: string;
    checked_out_at: string | null;
    work_summary: string | null;
  }[];
  report_count: number;
}
export interface Member {
  user_id: string;
  email: string;
  is_active: boolean;
  role: string;
  capabilities: string[];
  staff_ids: string[];
}
export interface Bank {
  id: string;
  staff_id: string | null;
  display_name: string | null;
  label: string;
  holder: string;
  bank_name: string;
  ifsc: string;
  last_four: string;
  status: string;
  review_note: string | null;
}
export interface BankPage extends Page<Bank> {
  can_review: boolean;
}
export interface PayrollInputs {
  gross: number;
  wage_basis: number;
  pf: number;
  esi: number;
  tds: number;
  pt: number;
  other: number;
  method: string;
  business_bank_id: string | null;
  employee_bank_id: string | null;
}
export interface PayRun {
  id: string;
  staff_id: string;
  display_name: string;
  period: string;
  status: string;
  revision: number;
  inputs: PayrollInputs;
  preview: {
    gross: number;
    wage_basis: number;
    other: number;
    advance: number;
    net: number;
    rate: { basis: string; amount_paise: number } | null;
  };
  paid_on: string | null;
  payment_reference: string | null;
  reversed_at: string | null;
}
export interface Payslip {
  id: string;
  display_name: string;
  organization_name: string;
  period: string;
  gross_paise: number;
  other_deductions_paise: number;
  advance_deductions_paise: number;
  net_paise: number;
  method: string;
  reversed_at: string | null;
  paid_on: string | null;
  payment_reference: string | null;
}
export async function peopleRead<T>(
  rpc: string,
  org: string,
  area: string,
  page = 0,
): Promise<T> {
  if (!supabase) throw new Error("Sign in to a cloud workspace.");
  const { data, error } = await supabase.rpc(rpc, {
    p_org: org,
    [rpc === "people_read" ? "p_view" : "p_area"]: area,
    p_page: page,
  });
  if (error) throw new Error(error.message);
  if (!data || !Array.isArray(data.rows))
    throw new Error("Invalid server response.");
  return data as T;
}
export async function peopleWrite(
  rpc: string,
  org: string,
  action: string,
  data: Record<string, unknown>,
) {
  if (!supabase) throw new Error("Sign in to a cloud workspace.");
  const result = await supabase.rpc(rpc, {
    p_org: org,
    p_action: action,
    p_data: data,
  });
  if (result.error) throw new Error(result.error.message);
  return result.data as string;
}

export async function revealBankRecord(org: string, id: string) {
  if (!supabase) throw new Error("Sign in to a cloud workspace.");
  const { data, error } = await supabase.rpc("bank_records_reveal", {
    p_org: org,
    p_id: id,
  });
  if (error || typeof data !== "string")
    throw new Error("Bank details could not be revealed for this account.");
  return data;
}
