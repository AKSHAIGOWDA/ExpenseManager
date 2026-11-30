import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Ban,
  Edit3,
  HandCoins,
  Plus,
  Search,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import { formatPaise } from "@/lib/finance/money";
import { formatDateIST, formatDateTimeIST } from "@/lib/timezone";
import { EXPENSE_CATEGORIES, type Expense } from "@/types/domain";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { AddEditExpenseDialog } from "@/components/expenses/AddEditExpenseDialog";
import { ExpenseDetailDialog } from "@/components/expenses/ExpenseDetailDialog";
import { CreateEditGroupDialog } from "@/components/groups/CreateEditGroupDialog";
import { GroupIcon } from "@/components/groups/GroupIcon";
import { InviteMemberDialog } from "@/components/groups/InviteMemberDialog";
import { RecordSettlementDialog } from "@/components/settlements/RecordSettlementDialog";

export function GroupDetailPage() {
  const { groupId = "" } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    groups,
    membersByGroup,
    profilesById,
    expenses,
    settlements,
    balancesByGroup,
    simplifiedByGroup,
    archiveGroup,
    removeMember,
    cancelSettlement,
  } = useAppData();
  const { toast } = useToast();

  const group = groups.find((g) => g.id === groupId);
  const members = membersByGroup[groupId] ?? [];
  const myMembership = members.find((m) => m.user_id === user?.id);
  const isAdmin = myMembership?.role === "creator" || myMembership?.role === "admin";

  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");

  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);

  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<{
    from?: string;
    to?: string;
    amount?: number;
  }>({});

  const groupExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.group_id === groupId)
        .filter((e) => (catFilter === "all" ? true : e.category === catFilter))
        .filter((e) =>
          search.trim()
            ? e.title.toLowerCase().includes(search.toLowerCase()) ||
              e.description.toLowerCase().includes(search.toLowerCase())
            : true,
        ),
    [expenses, groupId, catFilter, search],
  );

  const groupSettlements = useMemo(
    () => settlements.filter((s) => s.group_id === groupId),
    [settlements, groupId],
  );

  const balances = balancesByGroup[groupId] ?? [];
  const simplifiedDebts = simplifiedByGroup[groupId] ?? [];

  if (!group) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="font-medium">Group not found or access denied.</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate("/groups")}>
            Back to Groups
          </Button>
        </CardContent>
      </Card>
    );
  }

  const totalSpendPaise = expenses
    .filter((e) => e.group_id === groupId)
    .reduce((acc, e) => acc + e.amount_paise, 0);

  const handleToggleArchive = async () => {
    try {
      await archiveGroup(group.id, !group.is_archived);
      toast({
        title: group.is_archived ? "Group restored" : "Group archived",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Action failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  const handleRemoveMember = async (targetUserId: string, name: string) => {
    try {
      await removeMember(group.id, targetUserId);
      toast({
        title: targetUserId === user?.id ? "You left the group" : `Removed ${name}`,
        variant: "success",
      });
      if (targetUserId === user?.id) navigate("/groups");
    } catch (err) {
      toast({
        title: "Cannot remove member",
        description: err instanceof Error ? err.message : "Settle balances before removing",
        variant: "error",
      });
    }
  };

  const handleCancelSettlement = async (settlementId: string) => {
    const reason = window.prompt("Reason for cancelling this settlement (audit trail):", "Entered by mistake");
    if (reason === null) return;
    try {
      await cancelSettlement(settlementId, reason);
      toast({ title: "Settlement cancelled and balances reversed", variant: "success" });
    } catch (err) {
      toast({
        title: "Failed to cancel settlement",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/groups")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <GroupIcon icon={group.icon} className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{group.name}</h1>
              <Badge variant="secondary">{group.category}</Badge>
              {group.is_archived && <Badge variant="outline">Archived</Badge>}
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {group.description || `Created ${formatDateIST(group.created_at)}`} · Total spend{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatPaise(totalSpendPaise)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <Button variant="outline" size="sm" onClick={() => setInviteOpen(true)}>
                <UserPlus className="h-4 w-4" />
                Invite
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditGroupOpen(true)}>
                <Edit3 className="h-4 w-4" />
                Edit
              </Button>
              <Button variant="outline" size="sm" onClick={handleToggleArchive}>
                {group.is_archived ? (
                  <>
                    <ArchiveRestore className="h-4 w-4" /> Restore
                  </>
                ) : (
                  <>
                    <Archive className="h-4 w-4" /> Archive
                  </>
                )}
              </Button>
            </>
          )}
          {!group.is_archived && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSettlePrefill({});
                  setSettleOpen(true);
                }}
              >
                <HandCoins className="h-4 w-4" />
                Settle Up
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setEditingExpense(null);
                  setAddExpenseOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>
            </>
          )}
        </div>
      </div>

      <Tabs defaultValue="expenses">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="expenses">Expenses ({groupExpenses.length})</TabsTrigger>
          <TabsTrigger value="balances">
            Balances & Debts ({simplifiedDebts.length})
          </TabsTrigger>
          <TabsTrigger value="settlements">
            Settlements ({groupSettlements.length})
          </TabsTrigger>
          <TabsTrigger value="members">Members ({members.length})</TabsTrigger>
        </TabsList>

        {/* EXPENSES TAB */}
        <TabsContent value="expenses" className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search group expenses..."
                className="pl-9"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="all">All categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {groupExpenses.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="font-medium">No expenses match your filter</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Add a shared bill to start calculating member balances.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {groupExpenses.map((exp) => {
                const payer = profilesById[exp.paid_by]?.full_name ?? "Member";
                const myShare =
                  exp.expense_splits?.find((s) => s.user_id === user?.id)?.share_paise ?? 0;
                const myDelta =
                  (exp.paid_by === user?.id ? exp.amount_paise : 0) - myShare;

                return (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => setViewingExpense(exp)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left transition hover:border-primary/40 hover:bg-accent/30"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">{exp.title}</p>
                        <Badge variant="outline" className="hidden sm:inline-flex">
                          {exp.category}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {payer} paid {formatPaise(exp.amount_paise)} ·{" "}
                        {formatDateTimeIST(exp.expense_date)}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-semibold tabular-nums">
                        {formatPaise(exp.amount_paise)}
                      </p>
                      <p
                        className={`font-mono text-xs tabular-nums ${
                          myDelta > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : myDelta < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-muted-foreground"
                        }`}
                      >
                        {myDelta > 0
                          ? `lent ${formatPaise(myDelta)}`
                          : myDelta < 0
                            ? `owe ${formatPaise(Math.abs(myDelta))}`
                            : "not involved"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* BALANCES & SIMPLIFIED DEBTS TAB */}
        <TabsContent value="balances" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Suggested Debt Simplification</CardTitle>
              <CardDescription>
                Minimum repayments preserving every member&apos;s exact net balance.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {simplifiedDebts.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Everyone in this group is completely settled up!
                </p>
              ) : (
                simplifiedDebts.map((debt) => {
                  const fromName = profilesById[debt.fromUserId]?.full_name ?? "Member";
                  const toName = profilesById[debt.toUserId]?.full_name ?? "Member";
                  return (
                    <div
                      key={`${debt.fromUserId}-${debt.toUserId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-3"
                    >
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold">{fromName}</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                        <span className="font-semibold">{toName}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold tabular-nums text-primary">
                          {formatPaise(debt.amountPaise)}
                        </span>
                        {!group.is_archived && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSettlePrefill({
                                from: debt.fromUserId,
                                to: debt.toUserId,
                                amount: debt.amountPaise,
                              });
                              setSettleOpen(true);
                            }}
                          >
                            Settle
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Member Net Balances</CardTitle>
              <CardDescription>
                Paid minus expense share, adjusted by completed settlements.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {balances.map((b) => {
                const prof = profilesById[b.userId];
                return (
                  <div
                    key={b.userId}
                    className="flex items-center justify-between rounded-xl border px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar name={prof?.full_name ?? "Member"} size="sm" />
                      <div>
                        <p className="text-sm font-medium">
                          {prof?.full_name ?? "Member"}
                          {b.userId === user?.id ? " (You)" : ""}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Paid {formatPaise(b.paidPaise)} · Share {formatPaise(b.sharePaise)}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant={
                        b.netBalancePaise > 0
                          ? "credit"
                          : b.netBalancePaise < 0
                            ? "debit"
                            : "secondary"
                      }
                      className="font-mono tabular-nums"
                    >
                      {b.netBalancePaise === 0
                        ? "Settled"
                        : formatPaise(b.netBalancePaise, { showSign: true })}
                    </Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* SETTLEMENTS TAB */}
        <TabsContent value="settlements" className="space-y-3">
          {groupSettlements.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No settlements recorded yet.
              </CardContent>
            </Card>
          ) : (
            groupSettlements.map((st) => {
              const fromName = profilesById[st.from_user_id]?.full_name ?? "Member";
              const toName = profilesById[st.to_user_id]?.full_name ?? "Member";
              const cancelled = st.status === "cancelled";

              return (
                <Card key={st.id} className={cancelled ? "opacity-65" : undefined}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">{fromName}</span>
                        <span className="text-muted-foreground">paid</span>
                        <span className="font-semibold">{toName}</span>
                        <Badge variant={cancelled ? "destructive" : "credit"}>
                          {st.status}
                        </Badge>
                        <Badge variant="outline">{st.payment_method}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDateTimeIST(st.settled_at)} IST
                        {st.upi_reference ? ` · Ref: ${st.upi_reference}` : ""}
                        {st.note ? ` · "${st.note}"` : ""}
                      </p>
                      {cancelled && st.cancellation_reason && (
                        <p className="mt-1 text-xs text-destructive">
                          Reversed: {st.cancellation_reason}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono text-base font-bold tabular-nums ${
                          cancelled ? "line-through text-muted-foreground" : ""
                        }`}
                      >
                        {formatPaise(st.amount_paise)}
                      </span>
                      {!cancelled && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => handleCancelSettlement(st.id)}
                        >
                          <Ban className="h-4 w-4" />
                          Cancel
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        {/* MEMBERS TAB */}
        <TabsContent value="members" className="space-y-3">
          {members.map((m) => {
            const name = m.profile?.full_name ?? "Member";
            const canRemove =
              m.role !== "creator" && (isAdmin || m.user_id === user?.id);

            return (
              <Card key={m.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={name} />
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-medium">
                          {name}
                          {m.user_id === user?.id ? " (You)" : ""}
                        </p>
                        <Badge variant="secondary" className="capitalize">
                          {m.role}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {m.profile?.email}
                        {m.profile?.upi_id ? ` · UPI: ${m.profile.upi_id}` : ""}
                      </p>
                    </div>
                  </div>

                  {canRemove && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRemoveMember(m.user_id, name)}
                    >
                      <UserMinus className="h-4 w-4" />
                      {m.user_id === user?.id ? "Leave" : "Remove"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>
      </Tabs>

      <CreateEditGroupDialog
        open={editGroupOpen}
        onOpenChange={setEditGroupOpen}
        existingGroup={group}
      />
      <InviteMemberDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        groupId={group.id}
        groupName={group.name}
      />
      <AddEditExpenseDialog
        open={addExpenseOpen}
        onOpenChange={(v) => {
          setAddExpenseOpen(v);
          if (!v) setEditingExpense(null);
        }}
        defaultGroupId={group.id}
        existingExpense={editingExpense}
      />
      <ExpenseDetailDialog
        expense={viewingExpense}
        open={Boolean(viewingExpense)}
        onOpenChange={(v) => {
          if (!v) setViewingExpense(null);
        }}
        onEdit={(exp) => {
          setEditingExpense(exp);
          setAddExpenseOpen(true);
        }}
      />
      <RecordSettlementDialog
        open={settleOpen}
        onOpenChange={setSettleOpen}
        groupId={group.id}
        prefillFromUserId={settlePrefill.from}
        prefillToUserId={settlePrefill.to}
        prefillAmountPaise={settlePrefill.amount}
      />
    </div>
  );
}
