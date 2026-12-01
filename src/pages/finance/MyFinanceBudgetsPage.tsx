import { useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { formatPaise, parseRupeesToPaise } from "@/lib/finance/money";
import { formatMonthKeyTitle } from "@/lib/finance/personalFinance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

export function MyFinanceBudgetsPage() {
  const {
    selectedMonthKey,
    allCategoryNames,
    budgetUtilizations,
    upsertBudget,
    deleteBudget,
  } = usePersonalFinance();
  const { toast } = useToast();

  const [category, setCategory] = useState("Food");
  const [limit, setLimit] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const limitPaise = parseRupeesToPaise(limit);
      if (limitPaise <= 0) throw new Error("Budget limit must be positive");
      setSaving(true);
      await upsertBudget({
        category,
        monthKey: selectedMonthKey,
        limitPaise,
      });
      toast({ title: `Budget set for ${category}`, variant: "success" });
      setLimit("");
    } catch (err) {
      toast({
        title: "Failed to save budget",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Monthly Budgets</h1>
        <p className="text-sm text-muted-foreground">
          Category limits for {formatMonthKeyTitle(selectedMonthKey)} (includes Personal expenses +
          your Synced Group share).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Set / Update Category Budget</CardTitle>
          <CardDescription>
            Receive automatic alerts when spending reaches 80% or exceeds 100%.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="bud-cat">Category</Label>
              <select
                id="bud-cat"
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bud-limit">Monthly Limit (₹)</Label>
              <Input
                id="bud-limit"
                type="number"
                step="0.01"
                min="1"
                placeholder="5000.00"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                required
              />
            </div>

            <div className="flex items-end">
              <Button type="submit" disabled={saving} className="w-full">
                <Plus className="h-4 w-4" />
                {saving ? "Saving..." : "Save Budget"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {budgetUtilizations.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No budgets configured for {formatMonthKeyTitle(selectedMonthKey)} yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {budgetUtilizations.map(({ budget, spentPaise, remainingPaise, percentUsed, status }) => {
            const barWidth = Math.min(100, percentUsed);
            return (
              <Card key={budget.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold">{budget.category}</p>
                      {status === "exceeded" ? (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="h-3 w-3" /> Exceeded ({percentUsed}%)
                        </Badge>
                      ) : status === "warning" ? (
                        <Badge variant="secondary" className="gap-1 text-amber-400">
                          <AlertTriangle className="h-3 w-3" /> {percentUsed}% used
                        </Badge>
                      ) : (
                        <Badge variant="credit" className="gap-1">
                          <CheckCircle2 className="h-3 w-3" /> {percentUsed}%
                        </Badge>
                      )}
                    </div>

                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deleteBudget(budget.id)}
                      aria-label="Delete budget"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${
                        status === "exceeded"
                          ? "bg-destructive"
                          : status === "warning"
                            ? "bg-amber-500"
                            : "bg-primary"
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Spent:{" "}
                      <strong className="font-mono text-foreground">
                        {formatPaise(spentPaise)}
                      </strong>{" "}
                      / {formatPaise(budget.limit_paise)}
                    </span>
                    <span
                      className={`font-mono font-medium ${
                        remainingPaise < 0 ? "text-destructive" : "text-[hsl(var(--credit))]"
                      }`}
                    >
                      {remainingPaise >= 0
                        ? `${formatPaise(remainingPaise)} left`
                        : `${formatPaise(Math.abs(remainingPaise))} over`}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
