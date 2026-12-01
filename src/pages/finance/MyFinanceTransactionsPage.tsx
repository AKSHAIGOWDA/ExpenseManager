import { useMemo, useState } from "react";
import {
  Link2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useAppData } from "@/features/data/AppDataContext";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { formatPaise } from "@/lib/finance/money";
import { formatDateTimeIST, getMonthKeyIST } from "@/lib/timezone";
import { AddIncomeDialog } from "@/components/finance/AddIncomeDialog";
import { AddPersonalExpenseDialog } from "@/components/finance/AddPersonalExpenseDialog";
import { AddRecurringDialog } from "@/components/finance/AddRecurringDialog";
import { LinkGroupsDialog } from "@/components/finance/LinkGroupsDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export function MyFinanceTransactionsPage() {
  const { groups } = useAppData();
  const {
    selectedMonthKey,
    selectedGroupFilterId,
    setSelectedGroupFilterId,
    personalExpenses,
    incomes,
    syncedGroupTransactions,
    linkedGroupIds,
    recurringTransactions,
    deletePersonalExpense,
    deleteIncome,
    toggleRecurringTransaction,
    deleteRecurringTransaction,
    processDueRecurringTransactions,
    syncAllLinkedGroups,
  } = usePersonalFinance();
  const { toast } = useToast();

  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [addIncomeOpen, setAddIncomeOpen] = useState(false);
  const [addRecurringOpen, setAddRecurringOpen] = useState(false);
  const [linkGroupsOpen, setLinkGroupsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );
  const linkedGroupsList = useMemo(
    () => groups.filter((g) => linkedGroupIds.has(g.id)),
    [groups, linkedGroupIds],
  );

  const monthPersonal = useMemo(
    () =>
      personalExpenses.filter(
        (e) => !e.deleted_at && getMonthKeyIST(e.expense_date) === selectedMonthKey,
      ),
    [personalExpenses, selectedMonthKey],
  );

  const monthIncomes = useMemo(
    () => incomes.filter((i) => getMonthKeyIST(i.credit_date) === selectedMonthKey),
    [incomes, selectedMonthKey],
  );

  const monthSynced = useMemo(
    () =>
      syncedGroupTransactions.filter(
        (s) =>
          !s.is_deleted &&
          linkedGroupIds.has(s.group_id) &&
          getMonthKeyIST(s.transaction_date) === selectedMonthKey &&
          (selectedGroupFilterId === "all" || s.group_id === selectedGroupFilterId),
      ),
    [syncedGroupTransactions, linkedGroupIds, selectedMonthKey, selectedGroupFilterId],
  );

  const handleSyncNow = async () => {
    try {
      setSyncing(true);
      await syncAllLinkedGroups();
      toast({ title: "Linked groups synchronized", variant: "success" });
    } catch (err) {
      toast({
        title: "Sync failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions &amp; Recurring</h1>
          <p className="text-sm text-muted-foreground">
            Month: <span className="font-semibold text-foreground">{selectedMonthKey}</span> · Manage
            personal expenses, income, synced groups, and automated rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setLinkGroupsOpen(true)}>
            <Link2 className="h-4 w-4" />
            Link Groups
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAddIncomeOpen(true)}>
            <Plus className="h-4 w-4" />
            Income
          </Button>
          <Button size="sm" onClick={() => setAddExpenseOpen(true)}>
            <Plus className="h-4 w-4" />
            Expense
          </Button>
        </div>
      </div>

      <Tabs defaultValue="personal">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="personal">Personal ({monthPersonal.length})</TabsTrigger>
          <TabsTrigger value="income">Income ({monthIncomes.length})</TabsTrigger>
          <TabsTrigger value="groups">Synced Group Tx ({monthSynced.length})</TabsTrigger>
          <TabsTrigger value="recurring">Recurring ({recurringTransactions.length})</TabsTrigger>
        </TabsList>

        {/* PERSONAL EXPENSES */}
        <TabsContent value="personal" className="space-y-3">
          {monthPersonal.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No personal expenses recorded in {selectedMonthKey}.
              </CardContent>
            </Card>
          ) : (
            monthPersonal.map((pe) => (
              <Card key={pe.id}>
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium">{pe.description}</p>
                      <Badge variant="outline">{pe.category}</Badge>
                      <Badge variant="secondary">{pe.payment_method}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTimeIST(pe.expense_date)}
                      {pe.notes ? ` · ${pe.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums text-[hsl(var(--debit))]">
                      {formatPaise(pe.amount_paise)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deletePersonalExpense(pe.id)}
                      aria-label="Delete personal expense"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* INCOME */}
        <TabsContent value="income" className="space-y-3">
          {monthIncomes.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No income recorded in {selectedMonthKey}.
              </CardContent>
            </Card>
          ) : (
            monthIncomes.map((inc) => (
              <Card key={inc.id}>
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium">{inc.description || inc.source}</p>
                      <Badge variant="credit">{inc.source}</Badge>
                      {inc.is_recurring && <Badge variant="outline">Recurring</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTimeIST(inc.credit_date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums text-[hsl(var(--credit))]">
                      +{formatPaise(inc.amount_paise)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deleteIncome(inc.id)}
                      aria-label="Delete income"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* SYNCED GROUP TRANSACTIONS */}
        <TabsContent value="groups" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={selectedGroupFilterId}
              onChange={(e) => setSelectedGroupFilterId(e.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-medium"
            >
              <option value="all">All Linked Groups ({linkedGroupsList.length})</option>
              {linkedGroupsList.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <Button variant="outline" size="sm" disabled={syncing} onClick={handleSyncNow}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync Now
            </Button>
          </div>

          {monthSynced.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No synced group transactions for {selectedMonthKey}. Link a group to sync
                automatically.
              </CardContent>
            </Card>
          ) : (
            monthSynced.map((s) => (
              <Card key={s.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{s.title}</p>
                      <Badge variant="secondary">
                        {groupsById[s.group_id]?.name ?? "Group"}
                      </Badge>
                      <Badge variant="outline">
                        {s.source_type === "settlement" ? "Settlement" : s.category}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTimeIST(s.transaction_date)}
                    </span>
                  </div>

                  {s.source_type === "expense" ? (
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs sm:grid-cols-5">
                      <div>
                        <p className="text-muted-foreground">Total Expense</p>
                        <p className="font-mono font-semibold tabular-nums">
                          {formatPaise(s.total_amount_paise)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">You Paid</p>
                        <p className="font-mono font-semibold tabular-nums">
                          {formatPaise(s.paid_by_user_paise)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Your Share</p>
                        <p className="font-mono font-semibold tabular-nums">
                          {formatPaise(s.user_share_paise)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Owed to You</p>
                        <p className="font-mono font-semibold tabular-nums text-[hsl(var(--credit))]">
                          {formatPaise(s.owed_to_user_paise)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">You Owe</p>
                        <p className="font-mono font-semibold tabular-nums text-[hsl(var(--debit))]">
                          {formatPaise(s.user_owes_paise)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Settlement ({s.settlement_direction}):{" "}
                      <span className="font-mono font-semibold text-foreground">
                        {formatPaise(s.total_amount_paise)}
                      </span>
                    </p>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* RECURRING */}
        <TabsContent value="recurring" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                const n = await processDueRecurringTransactions();
                toast({
                  title: n > 0 ? `Posted ${n} due item(s)` : "No due items today",
                  variant: n > 0 ? "success" : "default",
                });
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Post Due Items
            </Button>
            <Button size="sm" onClick={() => setAddRecurringOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Recurring Rule
            </Button>
          </div>

          {recurringTransactions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No recurring schedules yet. Add Salary, Rent, EMIs, Subscriptions, or Utility bills.
              </CardContent>
            </Card>
          ) : (
            recurringTransactions.map((r) => (
              <Card key={r.id} className={!r.is_active ? "opacity-60" : undefined}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{r.title}</p>
                      <Badge variant={r.kind === "income" ? "credit" : "outline"}>
                        {r.kind}
                      </Badge>
                      <Badge variant="secondary" className="capitalize">
                        {r.interval_type}
                        {r.interval_type === "custom" ? ` (${r.custom_interval_days}d)` : ""}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.category_or_source} · Next run: {r.next_run_date}
                      {r.last_run_date ? ` · Last: ${r.last_run_date}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {formatPaise(r.amount_paise)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => toggleRecurringTransaction(r.id, !r.is_active)}
                      aria-label={r.is_active ? "Pause" : "Resume"}
                    >
                      {r.is_active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deleteRecurringTransaction(r.id)}
                      aria-label="Delete recurring rule"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>

      <AddPersonalExpenseDialog open={addExpenseOpen} onOpenChange={setAddExpenseOpen} />
      <AddIncomeDialog open={addIncomeOpen} onOpenChange={setAddIncomeOpen} />
      <AddRecurringDialog open={addRecurringOpen} onOpenChange={setAddRecurringOpen} />
      <LinkGroupsDialog open={linkGroupsOpen} onOpenChange={setLinkGroupsOpen} />
    </div>
  );
}
