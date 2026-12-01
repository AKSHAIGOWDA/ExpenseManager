import { useState } from "react";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { parseRupeesToPaise } from "@/lib/finance/money";
import { getTodayYmdIST } from "@/lib/finance/personalFinance";
import {
  INCOME_SOURCES,
  PERSONAL_PAYMENT_METHODS,
  type PersonalPaymentMethod,
  type RecurrenceInterval,
} from "@/types/personalFinance";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

export function AddRecurringDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { allCategoryNames, addRecurringTransaction } = usePersonalFinance();
  const { toast } = useToast();

  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [title, setTitle] = useState("");
  const [categoryOrSource, setCategoryOrSource] = useState("Rent");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PersonalPaymentMethod>("Bank transfer");
  const [intervalType, setIntervalType] = useState<RecurrenceInterval>("monthly");
  const [customDays, setCustomDays] = useState("15");
  const [nextRunDate, setNextRunDate] = useState(() => getTodayYmdIST());
  const [saving, setSaving] = useState(false);

  const handleKindChange = (nextKind: "income" | "expense") => {
    setKind(nextKind);
    setCategoryOrSource(nextKind === "income" ? "Monthly salary" : "Rent");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amountPaise = parseRupeesToPaise(amount);
      if (amountPaise <= 0) throw new Error("Enter a valid positive amount");
      if (!title.trim()) throw new Error("Title is required");

      setSaving(true);
      await addRecurringTransaction({
        kind,
        title: title.trim(),
        categoryOrSource,
        amountPaise,
        paymentMethod,
        intervalType,
        customIntervalDays: intervalType === "custom" ? Math.max(1, Number(customDays) || 30) : null,
        nextRunDate,
      });

      toast({ title: "Recurring schedule saved", variant: "success" });
      setTitle("");
      setAmount("");
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Failed to save recurring rule",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add Recurring Transaction</DialogTitle>
          <DialogDescription>
            Automate Salary, Rent, EMIs, Subscriptions, Gym memberships, or Utility bills.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={kind === "expense" ? "default" : "outline"}
              onClick={() => handleKindChange("expense")}
            >
              Expense
            </Button>
            <Button
              type="button"
              variant={kind === "income" ? "default" : "outline"}
              onClick={() => handleKindChange("income")}
            >
              Income
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rec-title">Title</Label>
            <Input
              id="rec-title"
              placeholder={kind === "expense" ? "e.g. Apartment Rent, Cult.fit Gym" : "e.g. Tech Corp Salary"}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rec-amount">Amount (₹)</Label>
              <Input
                id="rec-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="15000.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rec-cat">{kind === "income" ? "Source" : "Category"}</Label>
              <select
                id="rec-cat"
                value={categoryOrSource}
                onChange={(e) => setCategoryOrSource(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {(kind === "income" ? INCOME_SOURCES : allCategoryNames).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rec-int">Interval</Label>
              <select
                id="rec-int"
                value={intervalType}
                onChange={(e) => setIntervalType(e.target.value as RecurrenceInterval)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="custom">Custom (days)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rec-next">Next Run Date</Label>
              <Input
                id="rec-next"
                type="date"
                value={nextRunDate}
                onChange={(e) => setNextRunDate(e.target.value)}
                required
              />
            </div>
          </div>

          {intervalType === "custom" && (
            <div className="space-y-1.5">
              <Label htmlFor="rec-days">Repeat every (days)</Label>
              <Input
                id="rec-days"
                type="number"
                min="1"
                value={customDays}
                onChange={(e) => setCustomDays(e.target.value)}
              />
            </div>
          )}

          {kind === "expense" && (
            <div className="space-y-1.5">
              <Label htmlFor="rec-method">Payment Method</Label>
              <select
                id="rec-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PersonalPaymentMethod)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {PERSONAL_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
