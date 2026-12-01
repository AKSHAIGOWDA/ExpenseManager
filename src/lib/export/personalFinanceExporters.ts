import * as XLSX from "xlsx";
import { paiseToInputString } from "@/lib/finance/money";
import { formatDateTimeIST } from "@/lib/timezone";
import type { Group } from "@/types/domain";
import type {
  IncomeTransaction,
  MonthlyFinanceMetrics,
  PersonalExpense,
  SyncedGroupTransaction,
} from "@/types/personalFinance";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPersonalFinanceCsv(
  personalExpenses: PersonalExpense[],
  syncedGroupTx: SyncedGroupTransaction[],
  incomes: IncomeTransaction[],
  groupsById: Record<string, Group>,
): string {
  const headers = [
    "Type",
    "Date (IST)",
    "Category / Source",
    "Description",
    "Group",
    "Total Amount (INR)",
    "Your Share / Personal (INR)",
    "You Paid (INR)",
    "Owed To You (INR)",
    "You Owe (INR)",
    "Payment Method",
  ];

  const rows: (string | number)[][] = [];

  for (const inc of incomes) {
    rows.push([
      "Income",
      formatDateTimeIST(inc.credit_date),
      inc.source,
      inc.description || inc.source,
      "-",
      paiseToInputString(inc.amount_paise),
      paiseToInputString(inc.amount_paise),
      "0.00",
      "0.00",
      "0.00",
      "-",
    ]);
  }

  for (const pe of personalExpenses) {
    if (pe.deleted_at) continue;
    rows.push([
      "Personal Expense",
      formatDateTimeIST(pe.expense_date),
      pe.category,
      pe.description,
      "-",
      paiseToInputString(pe.amount_paise),
      paiseToInputString(pe.amount_paise),
      paiseToInputString(pe.amount_paise),
      "0.00",
      "0.00",
      pe.payment_method,
    ]);
  }

  for (const s of syncedGroupTx) {
    if (s.is_deleted) continue;
    rows.push([
      s.source_type === "settlement" ? "Group Settlement" : "Group Expense (Synced)",
      formatDateTimeIST(s.transaction_date),
      s.category,
      s.title,
      groupsById[s.group_id]?.name ?? "Group",
      paiseToInputString(s.total_amount_paise),
      paiseToInputString(s.user_share_paise),
      paiseToInputString(s.paid_by_user_paise),
      paiseToInputString(s.owed_to_user_paise),
      paiseToInputString(s.user_owes_paise),
      s.settlement_direction,
    ]);
  }

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\r\n");
}

export function downloadPersonalFinanceCsv(
  filename: string,
  personalExpenses: PersonalExpense[],
  syncedGroupTx: SyncedGroupTransaction[],
  incomes: IncomeTransaction[],
  groupsById: Record<string, Group>,
): void {
  const csv = buildPersonalFinanceCsv(personalExpenses, syncedGroupTx, incomes, groupsById);
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadPersonalFinanceExcel(
  filename: string,
  metrics: MonthlyFinanceMetrics,
  personalExpenses: PersonalExpense[],
  syncedGroupTx: SyncedGroupTransaction[],
  incomes: IncomeTransaction[],
  groupsById: Record<string, Group>,
): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Metric: "Month", Value: metrics.monthKey },
    { Metric: "Opening Balance (INR)", Value: Number(paiseToInputString(metrics.openingBalancePaise)) },
    { Metric: "Total Income (INR)", Value: Number(paiseToInputString(metrics.totalIncomePaise)) },
    { Metric: "Personal Expenses (INR)", Value: Number(paiseToInputString(metrics.personalExpensesPaise)) },
    { Metric: "Group Expenses - Your Share (INR)", Value: Number(paiseToInputString(metrics.groupSharePaise)) },
    { Metric: "Actual Group Cash Paid (INR)", Value: Number(paiseToInputString(metrics.actualGroupPaidPaise)) },
    { Metric: "Settlements Paid (INR)", Value: Number(paiseToInputString(metrics.settlementsPaidPaise)) },
    { Metric: "Settlements Received (INR)", Value: Number(paiseToInputString(metrics.settlementsReceivedPaise)) },
    { Metric: "Net Receivable (INR)", Value: Number(paiseToInputString(metrics.receivablePaise)) },
    { Metric: "Net Payable (INR)", Value: Number(paiseToInputString(metrics.payablePaise)) },
    { Metric: "Net Savings (INR)", Value: Number(paiseToInputString(metrics.savingsPaise)) },
    { Metric: "Available Cash / Closing Balance (INR)", Value: Number(paiseToInputString(metrics.availableCashBalancePaise)) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "Summary");

  const personalRows = personalExpenses
    .filter((e) => !e.deleted_at)
    .map((e) => ({
      "Date (IST)": formatDateTimeIST(e.expense_date),
      Category: e.category,
      Description: e.description,
      "Amount (INR)": Number(paiseToInputString(e.amount_paise)),
      "Payment Method": e.payment_method,
      Notes: e.notes ?? "",
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(personalRows), "Personal Expenses");

  const incomeRows = incomes.map((i) => ({
    "Credit Date (IST)": formatDateTimeIST(i.credit_date),
    Source: i.source,
    "Amount (INR)": Number(paiseToInputString(i.amount_paise)),
    Description: i.description ?? "",
    Recurring: i.is_recurring ? "Yes" : "No",
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(incomeRows), "Income");

  const groupRows = syncedGroupTx
    .filter((s) => !s.is_deleted)
    .map((s) => ({
      "Date (IST)": formatDateTimeIST(s.transaction_date),
      Group: groupsById[s.group_id]?.name ?? "Group",
      Type: s.source_type,
      Title: s.title,
      Category: s.category,
      "Total Expense (INR)": Number(paiseToInputString(s.total_amount_paise)),
      "Paid By You (INR)": Number(paiseToInputString(s.paid_by_user_paise)),
      "Your Share (INR)": Number(paiseToInputString(s.user_share_paise)),
      "Owed To You (INR)": Number(paiseToInputString(s.owed_to_user_paise)),
      "You Owe (INR)": Number(paiseToInputString(s.user_owes_paise)),
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupRows), "Synced Group Tx");

  XLSX.writeFile(wb, filename);
}
