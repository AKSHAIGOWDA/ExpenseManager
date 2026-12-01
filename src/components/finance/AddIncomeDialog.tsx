import { useState } from "react";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { parseRupeesToPaise } from "@/lib/finance/money";
import { fromISTDateTimeLocalInput, toISTDateTimeLocalInput } from "@/lib/timezone";
import { INCOME_SOURCES, type IncomeSource } from "@/types/personalFinance";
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

export function AddIncomeDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { addIncome } = usePersonalFinance();
  const { toast } = useToast();

  const [amount, setAmount] = useState("");
  const [source, setSource] = useState<IncomeSource>("Monthly salary");
  const [creditDate, setCreditDate] = useState(() => toISTDateTimeLocalInput());
  const [description, setDescription] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amountPaise = parseRupeesToPaise(amount);
      if (amountPaise <= 0) throw new Error("Enter a valid positive amount");

      setSaving(true);
      await addIncome({
        amountPaise,
        source,
        creditDate: fromISTDateTimeLocalInput(creditDate),
        description: description.trim(),
        isRecurring,
      });

      toast({ title: "Income recorded", variant: "success" });
      setAmount("");
      setDescription("");
      setIsRecurring(false);
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Failed to save income",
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
          <DialogTitle>Record Income</DialogTitle>
          <DialogDescription>
            Add salary, bonus, incentives, or freelance credits to your private ledger.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="inc-amount">Amount (₹)</Label>
              <Input
                id="inc-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="50000.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-source">Income Source</Label>
              <select
                id="inc-source"
                value={source}
                onChange={(e) => setSource(e.target.value as IncomeSource)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {INCOME_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inc-date">Credit Date (IST)</Label>
            <Input
              id="inc-date"
              type="datetime-local"
              value={creditDate}
              onChange={(e) => setCreditDate(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inc-desc">Description</Label>
            <Input
              id="inc-desc"
              placeholder="e.g. November salary credit"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Repeat monthly as recurring income
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Income"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
