import { useState } from "react";
import { Plus } from "lucide-react";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { parseRupeesToPaise } from "@/lib/finance/money";
import { fromISTDateTimeLocalInput, toISTDateTimeLocalInput } from "@/lib/timezone";
import {
  PERSONAL_PAYMENT_METHODS,
  type PersonalPaymentMethod,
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
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

export function AddPersonalExpenseDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { allCategoryNames, addPersonalExpense, addCustomCategory } = usePersonalFinance();
  const { toast } = useToast();

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Food");
  const [expenseDate, setExpenseDate] = useState(() => toISTDateTimeLocalInput());
  const [paymentMethod, setPaymentMethod] = useState<PersonalPaymentMethod>("UPI");
  const [notes, setNotes] = useState("");
  const [customCatName, setCustomCatName] = useState("");
  const [showCustomCat, setShowCustomCat] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAddCustomCat = async () => {
    if (!customCatName.trim()) return;
    try {
      await addCustomCategory(customCatName.trim());
      setCategory(customCatName.trim());
      setCustomCatName("");
      setShowCustomCat(false);
      toast({ title: "Custom category added", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not add category",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amountPaise = parseRupeesToPaise(amount);
      if (amountPaise <= 0) throw new Error("Enter a valid positive amount");
      if (!description.trim()) throw new Error("Description is required");

      setSaving(true);
      await addPersonalExpense({
        amountPaise,
        description: description.trim(),
        category,
        expenseDate: fromISTDateTimeLocalInput(expenseDate),
        paymentMethod,
        notes: notes.trim(),
      });

      toast({ title: "Personal expense recorded", variant: "success" });
      setAmount("");
      setDescription("");
      setNotes("");
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Failed to save expense",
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
          <DialogTitle>Add Personal Expense</DialogTitle>
          <DialogDescription>
            Private to your My Finance ledger. Not shared with any group.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pe-amount">Amount (₹)</Label>
              <Input
                id="pe-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="250.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pe-method">Payment Method</Label>
              <select
                id="pe-method"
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
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pe-desc">Description</Label>
            <Input
              id="pe-desc"
              placeholder="e.g. Morning coffee, Petrol refill"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="pe-cat">Category</Label>
              <button
                type="button"
                onClick={() => setShowCustomCat((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <Plus className="h-3 w-3" />
                Custom category
              </button>
            </div>
            <select
              id="pe-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              {allCategoryNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {showCustomCat && (
              <div className="mt-2 flex gap-2">
                <Input
                  placeholder="New category name"
                  value={customCatName}
                  onChange={(e) => setCustomCatName(e.target.value)}
                />
                <Button type="button" variant="secondary" onClick={handleAddCustomCat}>
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pe-date">Date &amp; Time (IST)</Label>
            <Input
              id="pe-date"
              type="datetime-local"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pe-notes">Notes (optional)</Label>
            <Textarea
              id="pe-notes"
              rows={2}
              placeholder="Any optional memo..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
