import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Ban,
  ChevronDown,
  ChevronUp,
  Edit3,
  GitFork,
  ReceiptText,
  Search,
  Settings,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import { formatPaise } from "@/lib/finance/money";
import {
  formatDateTimeIST,
  formatFullMonthLabelIST,
  formatShortMonthDayIST,
  getMonthKeyIST,
} from "@/lib/timezone";
import { EXPENSE_CATEGORIES, type Expense, type GroupCategory } from "@/types/domain";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { AddEditExpenseDialog } from "@/components/expenses/AddEditExpenseDialog";
import { CategoryIconBadge } from "@/components/expenses/CategoryIconBadge";
import { ExpenseDetailDialog } from "@/components/expenses/ExpenseDetailDialog";
import { CreateEditGroupDialog } from "@/components/groups/CreateEditGroupDialog";
import { GroupCategoriesPanel } from "@/components/groups/GroupCategoriesPanel";
import { GroupTotalsPanel } from "@/components/groups/GroupTotalsPanel";
import { InviteMemberDialog } from "@/components/groups/InviteMemberDialog";
import { RecordSettlementDialog } from "@/components/settlements/RecordSettlementDialog";
import { cn } from "@/lib/utils";

type GroupViewTab = "expenses" | "balances" | "totals" | "categories" | "settlements" | "members";

const BANNER_GRADIENTS: Record<GroupCategory, string> = {
  Home: "from-[#7a280a] via-[#4f1906] to-[#260d04]",
  Friends: "from-[#145345] via-[#0e3930] to-[#081f1a]",
  Travel: "from-[#173b61] via-[#0f2740] to-[#081523]",
  Events: "from-[#5c1f4a] via-[#3c1431] to-[#1f0a19]",
  Custom: "from-[#3b2f5e] via-[#261f3d] to-[#141021]",
};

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
    deleteGroup,
    toggleSimplifyDebts,
    removeMember,
    cancelSettlement,
  } = useAppData();
  const { toast } = useToast();

  const group = groups.find((g) => g.id === groupId);
  const members = membersByGroup[groupId] ?? [];
  const myMembership = members.find((m) => m.user_id === user?.id);
  const isCreator = myMembership?.role === "creator" || group?.created_by === user?.id;
  const isAdmin = myMembership?.role === "creator" || myMembership?.role === "admin";

  const [activeTab, setActiveTab] = useState<GroupViewTab>("expenses");
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [simplifyLearnMore, setSimplifyLearnMore] = useState(false);
  const [balanceSummaryExpanded, setBalanceSummaryExpanded] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");

  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingGroup, setDeletingGroup] = useState(false);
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

  const groupedExpensesByMonth = useMemo(() => {
    const groupsMap = new Map<string, { label: string; items: Expense[] }>();
    for (const exp of groupExpenses) {
      const key = getMonthKeyIST(exp.expense_date);
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          label: formatFullMonthLabelIST(exp.expense_date),
          items: [],
        });
      }
      groupsMap.get(key)!.items.push(exp);
    }
    return Array.from(groupsMap.entries());
  }, [groupExpenses]);

  const groupSettlements = useMemo(
    () => settlements.filter((s) => s.group_id === groupId),
    [settlements, groupId],
  );

  const balances = balancesByGroup[groupId] ?? [];
  const simplifiedDebts = simplifiedByGroup[groupId] ?? [];

  const myBalance = balances.find((b) => b.userId === user?.id)?.netBalancePaise ?? 0;
  const mySimplifiedDebts = simplifiedDebts.filter(
    (d) => d.fromUserId === user?.id || d.toUserId === user?.id,
  );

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

  const allGroupExpenses = expenses.filter((e) => e.group_id === groupId);

  const handleToggleArchive = async () => {
    try {
      await archiveGroup(group.id, !group.is_archived);
      setSettingsOpen(false);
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

  const bannerGradient = BANNER_GRADIENTS[group.category] ?? BANNER_GRADIENTS.Custom;

  return (
    <div className="-mx-4 -mt-6 space-y-4 pb-24 sm:mx-0 sm:mt-0 sm:pb-10">
      {/* Splitwise-style Hero Banner */}
      <div
        className={cn(
          "relative overflow-hidden bg-gradient-to-br px-4 pb-5 pt-4 text-white sm:rounded-2xl sm:px-6 sm:pt-5",
          bannerGradient,
        )}
      >
        {/* Subtle receipt/grid pattern overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              "linear-gradient(12deg, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(102deg, rgba(255,255,255,0.12) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate("/groups")}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/60"
            aria-label="Back to groups"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/60"
              aria-label="Search expenses"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/60"
              aria-label="Group settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative z-10 mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {group.name}
            </h1>
            {group.is_archived && (
              <span className="rounded-full bg-black/40 px-2.5 py-0.5 text-xs font-medium text-white/90">
                Archived
              </span>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("members")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/35 px-3 py-1 text-xs font-medium text-white/95 backdrop-blur-sm transition hover:bg-black/50"
            >
              <Users className="h-3.5 w-3.5" />
              {members.length} {members.length === 1 ? "person" : "people"}
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setInviteOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/35 px-3 py-1 text-xs font-medium text-white/95 backdrop-blur-sm transition hover:bg-black/50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Invite
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Settings Drawer */}
      {settingsOpen && (
        <div className="mx-4 space-y-3 rounded-xl border bg-card p-3.5 sm:mx-0">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setInviteOpen(true)}>
                  <UserPlus className="h-4 w-4" />
                  Invite Member
                </Button>
                <Button variant="outline" size="sm" onClick={() => setEditGroupOpen(true)}>
                  <Edit3 className="h-4 w-4" />
                  Edit Group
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
                {isCreator && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => {
                      setDeleteStep(1);
                      setDeleteAck(false);
                      setDeleteConfirmText("");
                      setDeleteConfirmOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Group
                  </Button>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Only group admins can edit or archive this group.
              </p>
            )}
          </div>

          <div className="border-t pt-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <GitFork className="mt-0.5 h-5 w-5 shrink-0 rotate-180 text-muted-foreground" />
                <div>
                  <p className="text-sm font-semibold text-foreground">Simplify group debts</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Automatically combines debts to reduce the total number of repayments between
                    group members.{" "}
                    <button
                      type="button"
                      onClick={() => setSimplifyLearnMore((v) => !v)}
                      className="font-semibold text-primary hover:underline"
                    >
                      {simplifyLearnMore ? "Hide" : "Learn more"}
                    </button>
                  </p>
                  {simplifyLearnMore && (
                    <p className="mt-2 rounded-lg border bg-muted/40 p-2.5 text-xs leading-relaxed text-muted-foreground">
                      When enabled, if A owes B ₹100 and B owes C ₹100, KhataFlow simplifies this
                      to a single transfer: A pays C ₹100. When disabled, direct member-to-member
                      debts are shown instead. Every member&apos;s net balance remains identical.
                    </p>
                  )}
                </div>
              </div>
              <Switch
                aria-label="Simplify group debts"
                checked={group.simplify_debts !== false}
                disabled={!isAdmin}
                onCheckedChange={async (checked) => {
                  try {
                    await toggleSimplifyDebts(group.id, checked);
                    toast({
                      title: checked
                        ? "Debt simplification enabled"
                        : "Debt simplification disabled",
                      variant: "success",
                    });
                  } catch (err) {
                    toast({
                      title: "Could not update setting",
                      description: err instanceof Error ? err.message : "Error",
                      variant: "error",
                    });
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Personal Net Balance Summary Line (Splitwise style) */}
      <div className="px-4 sm:px-0">
        {mySimplifiedDebts.length === 0 ? (
          <p className="text-sm font-medium text-muted-foreground">
            {myBalance === 0
              ? "You are all settled up in this group"
              : myBalance > 0
                ? "You are owed overall"
                : "You owe overall"}
          </p>
        ) : mySimplifiedDebts.length === 1 && group.simplify_debts !== false ? (
          <div className="space-y-1">
            {mySimplifiedDebts.map((debt) => {
              const iAmLender = debt.toUserId === user?.id;
              const otherId = iAmLender ? debt.fromUserId : debt.toUserId;
              const otherName = profilesById[otherId]?.full_name ?? "Member";
              return (
                <p
                  key={`${debt.fromUserId}-${debt.toUserId}`}
                  className="text-sm font-medium text-foreground"
                >
                  {iAmLender ? (
                    <>
                      {otherName} owes you{" "}
                      <span className="font-semibold tabular-nums text-[hsl(var(--credit))]">
                        {formatPaise(debt.amountPaise)}
                      </span>
                    </>
                  ) : (
                    <>
                      You owe {otherName}{" "}
                      <span className="font-semibold tabular-nums text-[hsl(var(--debit))]">
                        {formatPaise(debt.amountPaise)}
                      </span>
                    </>
                  )}
                </p>
              );
            })}
          </div>
        ) : (
          <div>
            <button
              type="button"
              onClick={() => setBalanceSummaryExpanded((v) => !v)}
              aria-expanded={balanceSummaryExpanded}
              className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold text-foreground transition hover:opacity-90"
            >
              <span>
                {myBalance > 0 ? (
                  <>
                    You are owed{" "}
                    <span className="tabular-nums text-[hsl(var(--credit))]">
                      {formatPaise(myBalance)}
                    </span>{" "}
                    overall
                  </>
                ) : myBalance < 0 ? (
                  <>
                    You owe{" "}
                    <span className="tabular-nums text-[hsl(var(--debit))]">
                      {formatPaise(Math.abs(myBalance))}
                    </span>{" "}
                    overall
                  </>
                ) : (
                  "You are settled up overall"
                )}
              </span>
              {balanceSummaryExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
            </button>

            {balanceSummaryExpanded && (
              <div className="mt-2 ml-0.5 space-y-1 border-l-2 border-border pl-3.5">
                {mySimplifiedDebts.map((debt) => {
                  const iAmLender = debt.toUserId === user?.id;
                  const otherId = iAmLender ? debt.fromUserId : debt.toUserId;
                  const otherName = profilesById[otherId]?.full_name ?? "Member";
                  return (
                    <p
                      key={`${debt.fromUserId}-${debt.toUserId}`}
                      className="text-sm font-medium text-foreground"
                    >
                      {iAmLender ? (
                        <>
                          {otherName} owes you{" "}
                          <span className="font-semibold tabular-nums text-[hsl(var(--credit))]">
                            {formatPaise(debt.amountPaise)}
                          </span>
                        </>
                      ) : (
                        <>
                          You owe {otherName}{" "}
                          <span className="font-semibold tabular-nums text-[hsl(var(--debit))]">
                            {formatPaise(debt.amountPaise)}
                          </span>
                        </>
                      )}
                    </p>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Horizontal Scrollable Pill Action Bar */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:px-0">
        {!group.is_archived && (
          <button
            type="button"
            onClick={() => {
              setSettlePrefill({});
              setSettleOpen(true);
            }}
            className="shrink-0 rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-foreground transition hover:bg-accent"
          >
            Settle up
          </button>
        )}
        {(
          [
            { id: "expenses", label: "Expenses" },
            { id: "balances", label: "Balances" },
            { id: "totals", label: "Totals" },
            { id: "categories", label: "Categories" },
            { id: "settlements", label: `Settlements (${groupSettlements.length})` },
            { id: "members", label: "Members" },
          ] as { id: GroupViewTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition",
              activeTab === tab.id
                ? "border-primary/60 bg-primary/15 text-primary"
                : "border-border bg-card text-foreground hover:bg-accent",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Collapsible Search & Category Filter */}
      {searchOpen && activeTab === "expenses" && (
        <div className="flex flex-col gap-2 px-4 sm:flex-row sm:px-0">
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
      )}

      {/* TAB: EXPENSES (Month-grouped Splitwise list) */}
      {activeTab === "expenses" && (
        <div className="px-4 sm:px-0">
          {groupedExpensesByMonth.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="font-medium">No expenses yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tap &ldquo;Add expense&rdquo; to log a shared bill.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-5">
              {groupedExpensesByMonth.map(([monthKey, bucket]) => (
                <div key={monthKey} className="space-y-1">
                  <h2 className="py-1 text-xs font-semibold tracking-wide text-muted-foreground">
                    {bucket.label}
                  </h2>

                  <div className="divide-y divide-border/40">
                    {bucket.items.map((exp) => {
                      const payerName =
                        exp.paid_by === user?.id
                          ? "You"
                          : profilesById[exp.paid_by]?.full_name ?? "Member";
                      const myShare =
                        exp.expense_splits?.find((s) => s.user_id === user?.id)?.share_paise ?? 0;
                      const myDelta =
                        (exp.paid_by === user?.id ? exp.amount_paise : 0) - myShare;
                      const { month, day } = formatShortMonthDayIST(exp.expense_date);

                      return (
                        <button
                          key={exp.id}
                          type="button"
                          onClick={() => setViewingExpense(exp)}
                          className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-accent/30 sm:rounded-xl sm:px-2"
                        >
                          {/* Date Column */}
                          <div className="w-8 shrink-0 text-center leading-tight">
                            <p className="text-[11px] font-medium text-muted-foreground">{month}</p>
                            <p className="text-[15px] font-medium tabular-nums text-foreground">
                              {day}
                            </p>
                          </div>

                          {/* Category Icon Square */}
                          <CategoryIconBadge category={exp.category} />

                          {/* Title + Paid subtitle */}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-medium text-foreground">
                              {exp.title}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {payerName} paid {formatPaise(exp.amount_paise)}
                            </p>
                          </div>

                          {/* Right Status + Amount */}
                          <div className="shrink-0 text-right leading-tight">
                            {myDelta > 0 ? (
                              <>
                                <p className="text-[11px] font-medium text-[hsl(var(--credit))]">
                                  you lent
                                </p>
                                <p className="text-sm font-semibold tabular-nums text-[hsl(var(--credit))]">
                                  {formatPaise(myDelta)}
                                </p>
                              </>
                            ) : myDelta < 0 ? (
                              <>
                                <p className="text-[11px] font-medium text-[hsl(var(--debit))]">
                                  you borrowed
                                </p>
                                <p className="text-sm font-semibold tabular-nums text-[hsl(var(--debit))]">
                                  {formatPaise(Math.abs(myDelta))}
                                </p>
                              </>
                            ) : (
                              <p className="text-[11px] text-muted-foreground">not involved</p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: BALANCES & SIMPLIFIED DEBTS */}
      {activeTab === "balances" && (
        <div className="grid gap-4 px-4 sm:px-0 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>
                {group.simplify_debts !== false
                  ? "Suggested Debt Simplification"
                  : "Direct Pairwise Debts"}
              </CardTitle>
              <CardDescription>
                {group.simplify_debts !== false
                  ? "Minimum repayments preserving every member's exact net balance."
                  : "Debt simplification is off. Showing direct member-to-member balances."}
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
        </div>
      )}

      {/* TAB: TOTALS */}
      {activeTab === "totals" && (
        <div className="px-4 sm:px-0">
          <GroupTotalsPanel
            groupName={group.name}
            expenses={allGroupExpenses}
            userId={user?.id}
          />
        </div>
      )}

      {/* TAB: CATEGORIES */}
      {activeTab === "categories" && (
        <div className="px-4 sm:px-0">
          <GroupCategoriesPanel
            groupName={group.name}
            expenses={allGroupExpenses}
            userId={user?.id}
          />
        </div>
      )}

      {/* TAB: SETTLEMENTS */}
      {activeTab === "settlements" && (
        <div className="space-y-3 px-4 sm:px-0">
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
        </div>
      )}

      {/* TAB: MEMBERS */}
      {activeTab === "members" && (
        <div className="space-y-3 px-4 sm:px-0">
          {members.map((m) => {
            const name = m.profile?.full_name ?? "Member";
            const canRemove =
              m.role !== "creator" && (isAdmin || m.user_id === user?.id);
            const memberBal =
              balances.find((b) => b.userId === m.user_id)?.netBalancePaise ?? 0;
            const debtWithMe = mySimplifiedDebts.find(
              (d) =>
                (d.fromUserId === m.user_id && d.toUserId === user?.id) ||
                (d.fromUserId === user?.id && d.toUserId === m.user_id),
            );
            const owesMe = debtWithMe && debtWithMe.toUserId === user?.id;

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

                  <div className="flex flex-wrap items-center gap-3">
                    {/* Member owed / net balance */}
                    <div className="text-right leading-tight">
                      {m.user_id === user?.id ? (
                        myBalance > 0 ? (
                          <>
                            <p className="text-[11px] font-medium text-[hsl(var(--credit))]">
                              you are owed
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums text-[hsl(var(--credit))]">
                              {formatPaise(myBalance)}
                            </p>
                          </>
                        ) : myBalance < 0 ? (
                          <>
                            <p className="text-[11px] font-medium text-[hsl(var(--debit))]">
                              you owe
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums text-[hsl(var(--debit))]">
                              {formatPaise(Math.abs(myBalance))}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs font-medium text-muted-foreground">settled up</p>
                        )
                      ) : debtWithMe ? (
                        <>
                          <p
                            className={`text-[11px] font-medium ${
                              owesMe ? "text-[hsl(var(--credit))]" : "text-[hsl(var(--debit))]"
                            }`}
                          >
                            {owesMe ? "owes you" : "you owe"}
                          </p>
                          <p
                            className={`font-mono text-sm font-bold tabular-nums ${
                              owesMe ? "text-[hsl(var(--credit))]" : "text-[hsl(var(--debit))]"
                            }`}
                          >
                            {formatPaise(debtWithMe.amountPaise)}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-medium text-muted-foreground">settled with you</p>
                          {memberBal !== 0 && (
                            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
                              Group net: {formatPaise(memberBal, { showSign: true })}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    {debtWithMe && !group.is_archived && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSettlePrefill({
                            from: debtWithMe.fromUserId,
                            to: debtWithMe.toUserId,
                            amount: debtWithMe.amountPaise,
                          });
                          setSettleOpen(true);
                        }}
                      >
                        Settle
                      </Button>
                    )}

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
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Group-scoped Floating Add Expense Pill */}
      {!group.is_archived && (
        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setAddExpenseOpen(true);
          }}
          className="fixed bottom-20 right-4 z-30 flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-xl transition hover:brightness-110 active:scale-95 md:bottom-6 md:right-6"
        >
          <ReceiptText className="h-4 w-4" />
          Add expense
        </button>
      )}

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

      <Dialog
        open={deleteConfirmOpen}
        onOpenChange={(open) => {
          setDeleteConfirmOpen(open);
          if (!open) {
            setDeleteStep(1);
            setDeleteAck(false);
            setDeleteConfirmText("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete &ldquo;{group.name}&rdquo;? (Step {deleteStep} of 2)
            </DialogTitle>
            <DialogDescription>
              {deleteStep === 1
                ? "Review what will be permanently removed for all group members."
                : `To confirm permanent deletion, type "${group.name}" below.`}
            </DialogDescription>
          </DialogHeader>

          {deleteStep === 1 ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-sm">
                <p className="font-semibold text-destructive">This action cannot be undone.</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  <li>
                    {members.length} {members.length === 1 ? "member" : "members"} will be removed
                    from this group (app accounts &amp; other groups stay intact)
                  </li>
                  <li>
                    {allGroupExpenses.length}{" "}
                    {allGroupExpenses.length === 1 ? "expense" : "expenses"} and all splits will be
                    erased
                  </li>
                  <li>
                    {groupSettlements.length}{" "}
                    {groupSettlements.length === 1 ? "settlement" : "settlements"} and group
                    activity will be erased
                  </li>
                </ul>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-foreground">
                <input
                  type="checkbox"
                  checked={deleteAck}
                  onChange={(e) => setDeleteAck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-destructive"
                />
                <span>
                  I understand this will permanently delete &ldquo;{group.name}&rdquo; and all its
                  financial records for every member.
                </span>
              </label>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDeleteConfirmOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!deleteAck}
                  onClick={() => setDeleteStep(2)}
                >
                  Continue
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  Type <span className="font-semibold text-foreground">{group.name}</span> to
                  unlock deletion:
                </p>
                <Input
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={group.name}
                  autoFocus
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deletingGroup}
                  onClick={() => setDeleteStep(1)}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deletingGroup || deleteConfirmText.trim() !== group.name.trim()}
                  onClick={async () => {
                    setDeletingGroup(true);
                    try {
                      await deleteGroup(group.id);
                      toast({ title: `Deleted "${group.name}"`, variant: "success" });
                      setDeleteConfirmOpen(false);
                      navigate("/groups");
                    } catch (err) {
                      toast({
                        title: "Could not delete group",
                        description: err instanceof Error ? err.message : "Error",
                        variant: "error",
                      });
                    } finally {
                      setDeletingGroup(false);
                    }
                  }}
                >
                  {deletingGroup ? "Deleting..." : "Permanently Delete Group"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
