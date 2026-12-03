import React, { useEffect, useMemo, useState } from "react";
import { Paperclip, ReceiptText } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import {
  formatPaise,
  paiseToInputString,
  parsePercentToBps,
  parseRupeesToPaise,
} from "@/lib/finance/money";
import {
  splitCustomShares,
  splitEqual,
  splitExact,
  splitPercentage,
} from "@/lib/finance/splits";
import { fromISTDateTimeLocalInput, toISTDateTimeLocalInput } from "@/lib/timezone";
import {
  EXPENSE_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type ExpenseSplit,
  type SplitType,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

interface AddEditExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultGroupId?: string;
  existingExpense?: Expense | null;
}

export function AddEditExpenseDialog({
  open,
  onOpenChange,
  defaultGroupId,
  existingExpense,
}: AddEditExpenseDialogProps) {
  const { user } = useAuth();
  const { groups, membersByGroup, createExpense, updateExpense } = useAppData();
  const { toast } = useToast();

  const activeGroups = useMemo(() => groups.filter((g) => !g.is_archived), [groups]);

  const [groupId, setGroupId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Food and dining");
  const [paidBy, setPaidBy] = useState("");
  const [expenseDateLocal, setExpenseDateLocal] = useState("");
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [pctInputs, setPctInputs] = useState<Record<string, string>>({});
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const members = useMemo(() => membersByGroup[groupId] ?? [], [membersByGroup, groupId]);

  useEffect(() => {
    if (!open) return;

    if (existingExpense) {
      setGroupId(existingExpense.group_id);
      setTitle(existingExpense.title);
      setDescription(existingExpense.description ?? "");
      setAmountInput(paiseToInputString(existingExpense.amount_paise));
      setCategory(existingExpense.category);
      setPaidBy(existingExpense.paid_by);
      setExpenseDateLocal(toISTDateTimeLocalInput(existingExpense.expense_date));
      setSplitType(existingExpense.split_type);

      const splits = existingExpense.expense_splits ?? [];
      setSelectedIds(splits.map((s) => s.user_id));

      const exMap: Record<string, string> = {};
      const pcMap: Record<string, string> = {};
      const wtMap: Record<string, string> = {};
      for (const s of splits) {
        exMap[s.user_id] = paiseToInputString(s.share_paise);
        if (s.percentage_bps != null) {
          pcMap[s.user_id] = (s.percentage_bps / 100).toString();
        }
        if (s.share_weight != null) {
          wtMap[s.user_id] = String(s.share_weight);
        }
      }
      setExactInputs(exMap);
      setPctInputs(pcMap);
      setWeightInputs(wtMap);
      setReceiptFile(null);
      return;
    }

    const initialGroup = defaultGroupId || activeGroups[0]?.id || "";
    setGroupId(initialGroup);
    setTitle("");
    setDescription("");
    setAmountInput("");
    setCategory("Food and dining");
    setPaidBy(user?.id ?? "");
    setExpenseDateLocal(toISTDateTimeLocalInput());
    setSplitType("equal");
    setReceiptFile(null);
    setExactInputs({});
    setPctInputs({});
    setWeightInputs({});
  }, [open, existingExpense, defaultGroupId, activeGroups, user?.id]);

  // Synchronize default selected members when switching groups on new expense
  useEffect(() => {
    if (!open || existingExpense || !groupId) return;
    const grpMembers = membersByGroup[groupId] ?? [];
    const ids = grpMembers.map((m) => m.user_id);
    setSelectedIds(ids);
    if (ids.length > 0 && !ids.includes(paidBy)) {
      setPaidBy(user?.id && ids.includes(user.id) ? user.id : ids[0]);
    }
    const equalPct = ids.length > 0 ? (100 / ids.length).toFixed(2) : "0";
    const defaultPct: Record<string, string> = {};
    const defaultWt: Record<string, string> = {};
    ids.forEach((id, idx) => {
      // Ensure default pct sums cleanly to 100.00
      if (idx === 0 && ids.length > 0) {
        const rest = Number(equalPct) * (ids.length - 1);
        defaultPct[id] = (100 - rest).toFixed(2);
      } else {
        defaultPct[id] = equalPct;
      }
      defaultWt[id] = "1";
    });
    setPctInputs(defaultPct);
    setWeightInputs(defaultWt);
  }, [groupId, membersByGroup, open, existingExpense, paidBy, user?.id]);

  const parsedAmount = useMemo(() => {
    try {
      const p = parseRupeesToPaise(amountInput);
      return { paise: p > 0 ? p : 0, error: p <= 0 ? "Amount must be greater than ₹0" : null };
    } catch (e) {
      return { paise: 0, error: e instanceof Error ? e.message : "Invalid amount" };
    }
  }, [amountInput]);

  const computedSplits = useMemo<{
    splits: ExpenseSplit[];
    previewSplits: ExpenseSplit[];
    error: string | null;
  }>(() => {
    if (parsedAmount.paise <= 0) {
      return { splits: [], previewSplits: [], error: parsedAmount.error };
    }
    if (selectedIds.length === 0) {
      return { splits: [], previewSplits: [], error: "Select at least one participant" };
    }

    if (splitType === "exact") {
      const map: Record<string, number> = {};
      const preview: ExpenseSplit[] = [];
      try {
        for (const uid of selectedIds) {
          const raw = (exactInputs[uid] ?? "0").trim() || "0";
          const paise = parseRupeesToPaise(raw);
          map[uid] = paise;
          preview.push({ user_id: uid, share_paise: paise });
        }
        const exact = splitExact(parsedAmount.paise, map);
        return { splits: exact, previewSplits: exact, error: null };
      } catch (err) {
        return {
          splits: [],
          previewSplits: preview,
          error: err instanceof Error ? err.message : "Invalid split",
        };
      }
    }

    try {
      if (splitType === "equal") {
        const eq = splitEqual(parsedAmount.paise, selectedIds);
        return { splits: eq, previewSplits: eq, error: null };
      }

      if (splitType === "percentage") {
        const map: Record<string, number> = {};
        for (const uid of selectedIds) {
          const raw = (pctInputs[uid] ?? "0").trim() || "0";
          map[uid] = parsePercentToBps(raw);
        }
        const pct = splitPercentage(parsedAmount.paise, map);
        return { splits: pct, previewSplits: pct, error: null };
      }

      const map: Record<string, number> = {};
      for (const uid of selectedIds) {
        const w = Number.parseInt((weightInputs[uid] ?? "0").trim() || "0", 10);
        if (!Number.isSafeInteger(w) || w < 0) {
          throw new Error("Shares must be non-negative whole numbers");
        }
        map[uid] = w;
      }
      const custom = splitCustomShares(parsedAmount.paise, map);
      return { splits: custom, previewSplits: custom, error: null };
    } catch (err) {
      return {
        splits: [],
        previewSplits: [],
        error: err instanceof Error ? err.message : "Invalid split",
      };
    }
  }, [
    parsedAmount,
    selectedIds,
    splitType,
    exactInputs,
    pctInputs,
    weightInputs,
  ]);

  const toggleParticipant = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId || !paidBy) {
      toast({ title: "Choose a group and payer", variant: "error" });
      return;
    }
    if (computedSplits.error || computedSplits.splits.length === 0) {
      toast({
        title: "Invalid split",
        description: computedSplits.error ?? "Check participant shares",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const isoDate = fromISTDateTimeLocalInput(expenseDateLocal);
      if (existingExpense) {
        await updateExpense({
          expenseId: existingExpense.id,
          expectedVersion: existingExpense.version,
          groupId,
          title,
          description,
          amountPaise: parsedAmount.paise,
          category,
          splitType,
          paidBy,
          expenseDate: isoDate,
          receiptFile,
          receiptPath: existingExpense.receipt_path,
          splits: computedSplits.splits,
        });
        toast({ title: "Expense updated", variant: "success" });
      } else {
        const res = await createExpense({
          groupId,
          title,
          description,
          amountPaise: parsedAmount.paise,
          category,
          splitType,
          paidBy,
          expenseDate: isoDate,
          receiptFile,
          splits: computedSplits.splits,
        });
        toast({
          title: res.queuedOffline ? "Saved offline" : "Expense added",
          description: res.queuedOffline
            ? "Will sync automatically when you are back online."
            : undefined,
          variant: "success",
        });
      }
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Failed to save expense",
        description: err instanceof Error ? err.message : "Please try again",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptText className="h-5 w-5 text-primary" />
            {existingExpense ? "Edit Expense" : "Add Expense"}
          </DialogTitle>
          <DialogDescription>
            Exact integer-paise split in INR (₹) · Timezone Asia/Kolkata
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Group</Label>
              <Select
                value={groupId}
                onValueChange={setGroupId}
                disabled={Boolean(existingExpense)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select group" />
                </SelectTrigger>
                <SelectContent>
                  {activeGroups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="exp-title">Title</Label>
              <Input
                id="exp-title"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Dinner at Toit, Cab to Airport"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-amount">Amount (₹)</Label>
              <Input
                id="exp-amount"
                required
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="font-mono"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Paid By</Label>
              <Select value={paidBy} onValueChange={setPaidBy}>
                <SelectTrigger>
                  <SelectValue placeholder="Who paid?" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.profile?.full_name ?? "Member"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-date">Date & Time (IST)</Label>
              <Input
                id="exp-date"
                type="datetime-local"
                value={expenseDateLocal}
                onChange={(e) => setExpenseDateLocal(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Split Method</Label>
              <Tabs value={splitType} onValueChange={(v) => setSplitType(v as SplitType)}>
                <TabsList className="h-8">
                  <TabsTrigger value="equal" className="px-2.5 py-1 text-xs">
                    Equal
                  </TabsTrigger>
                  <TabsTrigger value="exact" className="px-2.5 py-1 text-xs">
                    Exact
                  </TabsTrigger>
                  <TabsTrigger value="percentage" className="px-2.5 py-1 text-xs">
                    %
                  </TabsTrigger>
                  <TabsTrigger value="custom" className="px-2.5 py-1 text-xs">
                    Shares
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
              {members.map((m) => {
                const checked = selectedIds.includes(m.user_id);
                const splitRow = computedSplits.previewSplits.find((s) => s.user_id === m.user_id);
                return (
                  <div
                    key={m.user_id}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm"
                  >
                    <label className="flex cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(m.user_id)}
                        className="h-4 w-4 accent-primary"
                      />
                      <span className="font-medium">
                        {m.profile?.full_name ?? "Member"}
                        {m.user_id === user?.id ? " (You)" : ""}
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      {checked && splitType === "exact" && (
                        <Input
                          inputMode="decimal"
                          value={exactInputs[m.user_id] ?? ""}
                          onChange={(e) =>
                            setExactInputs((prev) => ({ ...prev, [m.user_id]: e.target.value }))
                          }
                          placeholder="0.00"
                          className="h-8 w-24 text-right font-mono text-xs"
                        />
                      )}
                      {checked && splitType === "percentage" && (
                        <div className="flex items-center gap-1">
                          <Input
                            inputMode="decimal"
                            value={pctInputs[m.user_id] ?? ""}
                            onChange={(e) =>
                              setPctInputs((prev) => ({ ...prev, [m.user_id]: e.target.value }))
                            }
                            placeholder="0"
                            className="h-8 w-20 text-right font-mono text-xs"
                          />
                          <span className="text-xs text-muted-foreground">%</span>
                        </div>
                      )}
                      {checked && splitType === "custom" && (
                        <div className="flex items-center gap-1">
                          <Input
                            inputMode="numeric"
                            value={weightInputs[m.user_id] ?? "1"}
                            onChange={(e) =>
                              setWeightInputs((prev) => ({ ...prev, [m.user_id]: e.target.value }))
                            }
                            className="h-8 w-16 text-right font-mono text-xs"
                          />
                          <span className="text-xs text-muted-foreground">x</span>
                        </div>
                      )}
                      <span className="w-24 text-right font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                        {checked && splitRow ? formatPaise(splitRow.share_paise) : "₹0.00"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {computedSplits.error && amountInput && (
              <p className="text-xs font-medium text-destructive">{computedSplits.error}</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="exp-desc">Notes (optional)</Label>
              <Textarea
                id="exp-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Any extra context..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-receipt">Receipt (optional)</Label>
              <label
                htmlFor="exp-receipt"
                className="flex h-[68px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input px-3 text-xs text-muted-foreground hover:bg-accent/50"
              >
                <Paperclip className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {receiptFile
                    ? receiptFile.name
                    : existingExpense?.receipt_path
                      ? "Replace uploaded receipt"
                      : "Attach image or PDF (max 5 MB)"}
                </span>
              </label>
              <input
                id="exp-receipt"
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || Boolean(computedSplits.error) || !groupId}
            >
              {saving ? "Saving..." : existingExpense ? "Save Changes" : "Add Expense"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
