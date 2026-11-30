import * as XLSX from "xlsx";
import { paiseToInputString } from "@/lib/finance/money";
import { formatDateTimeIST } from "@/lib/timezone";
import type { Expense, Group, Profile, Settlement } from "@/types/domain";
import {
  computeCategoryBreakdown,
  computeIndividualContributions,
  computeMonthlySpending,
} from "@/lib/analytics/metrics";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildExpensesCsv(
  expenses: Expense[],
  groupsById: Record<string, Group>,
  profilesById: Record<string, Profile>,
): string {
  const headers = [
    "Expense ID",
    "Date (IST)",
    "Group",
    "Title",
    "Category",
    "Split Type",
    "Paid By",
    "Amount (INR)",
    "Added By",
    "Notes",
  ];
  const rows = expenses.map((e) => [
    e.id,
    formatDateTimeIST(e.expense_date),
    groupsById[e.group_id]?.name ?? "Group",
    e.title,
    e.category,
    e.split_type,
    profilesById[e.paid_by]?.full_name ?? "Member",
    paiseToInputString(e.amount_paise),
    profilesById[e.created_by]?.full_name ?? "Member",
    e.description ?? "",
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\r\n");
}

export function downloadCsvReport(
  filename: string,
  expenses: Expense[],
  groupsById: Record<string, Group>,
  profilesById: Record<string, Profile>,
): void {
  const csv = buildExpensesCsv(expenses, groupsById, profilesById);
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadExcelReport(
  filename: string,
  expenses: Expense[],
  settlements: Settlement[],
  groupsById: Record<string, Group>,
  profilesById: Record<string, Profile>,
): void {
  const wb = XLSX.utils.book_new();

  const expenseRows = expenses.map((e) => ({
    "Date (IST)": formatDateTimeIST(e.expense_date),
    Group: groupsById[e.group_id]?.name ?? "Group",
    Title: e.title,
    Category: e.category,
    "Split Method": e.split_type,
    "Paid By": profilesById[e.paid_by]?.full_name ?? "Member",
    "Amount (INR)": Number(paiseToInputString(e.amount_paise)),
    "Added By": profilesById[e.created_by]?.full_name ?? "Member",
    Notes: e.description ?? "",
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expenseRows), "Expenses");

  const settlementRows = settlements.map((s) => ({
    "Date (IST)": formatDateTimeIST(s.settled_at),
    Group: groupsById[s.group_id]?.name ?? "Group",
    From: profilesById[s.from_user_id]?.full_name ?? "Member",
    To: profilesById[s.to_user_id]?.full_name ?? "Member",
    "Amount (INR)": Number(paiseToInputString(s.amount_paise)),
    Method: s.payment_method,
    "UPI Reference": s.upi_reference ?? "",
    Status: s.status,
    Note: s.note ?? "",
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(settlementRows), "Settlements");

  const categoryRows = computeCategoryBreakdown(expenses).map((c) => ({
    Category: c.category,
    "Expenses Count": c.count,
    "Total (INR)": Number(paiseToInputString(c.totalPaise)),
    "Share (%)": c.percentage,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(categoryRows), "Categories");

  const monthlyRows = computeMonthlySpending(expenses).map((m) => ({
    Month: m.label,
    "Expenses Count": m.count,
    "Total (INR)": Number(paiseToInputString(m.totalPaise)),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(monthlyRows), "Monthly");

  const individualRows = computeIndividualContributions(expenses, profilesById).map((u) => ({
    Member: u.name,
    "Total Paid (INR)": Number(paiseToInputString(u.paidPaise)),
    "Total Share (INR)": Number(paiseToInputString(u.sharePaise)),
    "Net Contribution (INR)": Number(paiseToInputString(u.netPaise)),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(individualRows), "Members");

  XLSX.writeFile(wb, filename);
}
