import React, { useEffect, useMemo, useState } from "react";
import { HandCoins, Info } from "lucide-react";
import { useAppData } from "@/features/data/AppDataContext";
import { paiseToInputString, parseRupeesToPaise } from "@/lib/finance/money";
import { fromISTDateTimeLocalInput, toISTDateTimeLocalInput } from "@/lib/timezone";
import { PAYMENT_METHODS, type PaymentMethod } from "@/types/domain";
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
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

interface RecordSettlementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  prefillFromUserId?: string;
  prefillToUserId?: string;
  prefillAmountPaise?: number;
}

export function RecordSettlementDialog({
  open,
  onOpenChange,
  groupId,
  prefillFromUserId,
  prefillToUserId,
  prefillAmountPaise,
}: RecordSettlementDialogProps) {
  const { membersByGroup, profilesById, recordSettlement } = useAppData();
  const { toast } = useToast();

  const members = useMemo(() => membersByGroup[groupId] ?? [], [membersByGroup, groupId]);

  const [fromUserId, setFromUserId] = useState("");
  const [toUserId, setToUserId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [upiReference, setUpiReference] = useState("");
  const [note, setNote] = useState("");
  const [settledAtLocal, setSettledAtLocal] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFromUserId(prefillFromUserId || members[0]?.user_id || "");
    setToUserId(prefillToUserId || members[1]?.user_id || members[0]?.user_id || "");
    setAmountInput(prefillAmountPaise ? paiseToInputString(prefillAmountPaise) : "");
    setPaymentMethod("UPI");
    setUpiReference("");
    setNote("");
    setSettledAtLocal(toISTDateTimeLocalInput());
  }, [open, prefillFromUserId, prefillToUserId, prefillAmountPaise, members]);

  const receiverUpi = profilesById[toUserId]?.upi_id;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromUserId || !toUserId || fromUserId === toUserId) {
      toast({ title: "Select two distinct members", variant: "error" });
      return;
    }

    let amountPaise = 0;
    try {
      amountPaise = parseRupeesToPaise(amountInput);
      if (amountPaise <= 0) throw new Error("Amount must be greater than ₹0");
    } catch (err) {
      toast({
        title: "Invalid amount",
        description: err instanceof Error ? err.message : "Check amount",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await recordSettlement({
        groupId,
        fromUserId,
        toUserId,
        amountPaise,
        paymentMethod,
        upiReference,
        note,
        settledAt: fromISTDateTimeLocalInput(settledAtLocal),
      });
      toast({
        title: res.queuedOffline ? "Settlement queued offline" : "Settlement recorded",
        description: res.queuedOffline
          ? "Will sync automatically when back online."
          : undefined,
        variant: "success",
      });
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Failed to record settlement",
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
          <DialogTitle className="flex items-center gap-2">
            <HandCoins className="h-5 w-5 text-primary" />
            Record Settlement
          </DialogTitle>
          <DialogDescription>
            Supports partial or full repayments without modifying historical expenses.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Paid By (Sender)</Label>
              <Select value={fromUserId} onValueChange={setFromUserId}>
                <SelectTrigger>
                  <SelectValue />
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
              <Label>Paid To (Receiver)</Label>
              <Select value={toUserId} onValueChange={setToUserId}>
                <SelectTrigger>
                  <SelectValue />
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
          </div>

          {receiverUpi && (
            <div className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">
              Receiver UPI ID: <strong className="font-mono">{receiverUpi}</strong>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settle-amount">Amount (₹)</Label>
              <Input
                id="settle-amount"
                required
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Select
                value={paymentMethod}
                onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((pm) => (
                    <SelectItem key={pm} value={pm}>
                      {pm}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {paymentMethod === "UPI" && (
            <div className="space-y-1.5">
              <Label htmlFor="upi-ref">UPI Transaction Reference (optional)</Label>
              <Input
                id="upi-ref"
                value={upiReference}
                onChange={(e) => setUpiReference(e.target.value)}
                placeholder="e.g. UTR / Ref 432198765432"
                className="font-mono text-xs"
              />
              <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Entering a UPI reference records your reference note and does not automatically
                verify a bank transfer.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="settle-date">Payment Date & Time (IST)</Label>
            <Input
              id="settle-date"
              type="datetime-local"
              value={settledAtLocal}
              onChange={(e) => setSettledAtLocal(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-note">Note (optional)</Label>
            <Textarea
              id="settle-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Partial payment for Goa trip..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Recording..." : "Record Settlement"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
