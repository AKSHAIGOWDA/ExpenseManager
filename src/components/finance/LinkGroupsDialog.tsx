import { useState } from "react";
import { Check, Link2, RefreshCw, Unlink } from "lucide-react";
import { useAppData } from "@/features/data/AppDataContext";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { GroupIcon } from "@/components/groups/GroupIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

export function LinkGroupsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { groups, membersByGroup } = useAppData();
  const { linkedGroupIds, linkGroup, unlinkGroup, syncAllLinkedGroups } = usePersonalFinance();
  const { toast } = useToast();
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const handleToggle = async (groupId: string, isCurrentlyLinked: boolean) => {
    try {
      setBusyGroupId(groupId);
      if (isCurrentlyLinked) {
        await unlinkGroup(groupId);
        toast({ title: "Group unlinked from My Finance", variant: "success" });
      } else {
        await linkGroup(groupId);
        toast({ title: "Group linked and synchronized!", variant: "success" });
      }
    } catch (err) {
      toast({
        title: "Sync action failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleSyncAll = async () => {
    try {
      setSyncingAll(true);
      await syncAllLinkedGroups();
      toast({ title: "All linked groups synchronized", variant: "success" });
    } catch (err) {
      toast({
        title: "Sync failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Link Splitwise Groups to My Finance</DialogTitle>
          <DialogDescription>
            Synchronize your share, payments, receivables, payables, and settlements from selected
            groups without duplicating personal expenses.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
          {groups.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              You do not belong to any groups yet.
            </p>
          ) : (
            groups.map((g) => {
              const linked = linkedGroupIds.has(g.id);
              const memberCount = (membersByGroup[g.id] ?? []).length;
              return (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <GroupIcon icon={g.icon} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">{g.name}</p>
                        {linked && (
                          <Badge variant="credit" className="gap-1 text-[10px]">
                            <Check className="h-3 w-3" /> Linked
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {g.category} · {memberCount} {memberCount === 1 ? "member" : "members"}
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant={linked ? "outline" : "default"}
                    disabled={busyGroupId === g.id}
                    onClick={() => handleToggle(g.id, linked)}
                  >
                    {linked ? (
                      <>
                        <Unlink className="h-3.5 w-3.5" />
                        Unlink
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        Link
                      </>
                    )}
                  </Button>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={syncingAll || linkedGroupIds.size === 0}
            onClick={handleSyncAll}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? "animate-spin" : ""}`} />
            Re-sync Linked Groups
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
