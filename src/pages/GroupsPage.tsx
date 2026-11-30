import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Archive, ArrowUpRight, Plus, Users } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import { formatPaise } from "@/lib/finance/money";
import { formatDateIST } from "@/lib/timezone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CreateEditGroupDialog } from "@/components/groups/CreateEditGroupDialog";
import { GroupIcon } from "@/components/groups/GroupIcon";

export function GroupsPage() {
  const { user } = useAuth();
  const { groups, membersByGroup, expenses, balancesByGroup } = useAppData();

  const [showArchived, setShowArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const visibleGroups = useMemo(
    () => groups.filter((g) => (showArchived ? g.is_archived : !g.is_archived)),
    [groups, showArchived],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Groups</h1>
          <p className="text-sm text-muted-foreground">
            Manage shared friend circles, trips, and household budgets.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={showArchived ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowArchived((s) => !s)}
          >
            <Archive className="h-4 w-4" />
            {showArchived ? "Show Active" : "Archived"}
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Group
          </Button>
        </div>
      </div>

      {visibleGroups.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Users className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold">
              {showArchived ? "No archived groups" : "No active groups yet"}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              {showArchived
                ? "Archived groups will appear here for read-only historical reference."
                : "Create your first group to start splitting bills and tracking balances with friends."}
            </p>
            {!showArchived && (
              <Button className="mt-4" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Create First Group
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleGroups.map((group) => {
            const members = membersByGroup[group.id] ?? [];
            const groupExpenses = expenses.filter((e) => e.group_id === group.id);
            const totalSpendPaise = groupExpenses.reduce((s, e) => s + e.amount_paise, 0);
            const myBal =
              (balancesByGroup[group.id] ?? []).find((b) => b.userId === user?.id)
                ?.netBalancePaise ?? 0;

            return (
              <Link key={group.id} to={`/groups/${group.id}`} className="group block">
                <Card className="h-full transition hover:border-primary/50 hover:shadow-md">
                  <CardContent className="flex h-full flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <GroupIcon icon={group.icon} />
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate font-semibold group-hover:text-primary">
                              {group.name}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {members.length} {members.length === 1 ? "member" : "members"} ·{" "}
                              {formatDateIST(group.created_at)}
                            </p>
                          </div>
                        </div>
                        <Badge variant="secondary">{group.category}</Badge>
                      </div>
                      {group.description && (
                        <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">
                          {group.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 flex items-end justify-between border-t pt-3">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                          Your balance
                        </p>
                        <p
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            myBal > 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : myBal < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-muted-foreground"
                          }`}
                        >
                          {myBal === 0 ? "Settled" : formatPaise(myBal, { showSign: true })}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                          Total spend
                        </p>
                        <p className="flex items-center gap-1 font-mono text-sm font-medium tabular-nums">
                          {formatPaise(totalSpendPaise)}
                          <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <CreateEditGroupDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
