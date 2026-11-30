import React, { useCallback, useEffect, useState } from "react";
import { Edit3, ExternalLink, History, MessageSquare, Send, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import { formatPaise } from "@/lib/finance/money";
import { supabase } from "@/lib/supabase";
import { formatDateTimeIST } from "@/lib/timezone";
import type { Expense, ExpenseComment } from "@/types/domain";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface ExpenseDetailDialogProps {
  expense: Expense | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (expense: Expense) => void;
}

export function ExpenseDetailDialog({
  expense,
  open,
  onOpenChange,
  onEdit,
}: ExpenseDetailDialogProps) {
  const { user } = useAuth();
  const { profilesById, activityLogs, deleteExpense } = useAppData();
  const { toast } = useToast();

  const [comments, setComments] = useState<ExpenseComment[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);

  const loadCommentsAndReceipt = useCallback(async () => {
    if (!expense) return;
    const { data } = await supabase
      .from("expense_comments")
      .select("*")
      .eq("expense_id", expense.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    setComments((data ?? []) as ExpenseComment[]);

    if (expense.receipt_path) {
      const { data: signed } = await supabase.storage
        .from("receipts")
        .createSignedUrl(expense.receipt_path, 300);
      setReceiptUrl(signed?.signedUrl ?? null);
    } else {
      setReceiptUrl(null);
    }
  }, [expense]);

  useEffect(() => {
    if (open && expense) {
      setConfirmDelete(false);
      loadCommentsAndReceipt();
    }
  }, [open, expense, loadCommentsAndReceipt]);

  if (!expense) return null;

  const payerName = profilesById[expense.paid_by]?.full_name ?? "Member";
  const creatorName = profilesById[expense.created_by]?.full_name ?? "Member";
  const expenseHistory = activityLogs.filter((l) => l.entity_id === expense.id);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      const { error } = await supabase.from("expense_comments").insert({
        expense_id: expense.id,
        user_id: user.id,
        body: commentBody.trim(),
      });
      if (error) throw error;
      setCommentBody("");
      await loadCommentsAndReceipt();
    } catch (err) {
      toast({
        title: "Could not post comment",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setPostingComment(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteExpense(expense.id);
      toast({ title: "Expense deleted (balances recalculated)", variant: "success" });
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Permission denied",
        variant: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-start justify-between gap-3 pr-6">
            <div>
              <DialogTitle>{expense.title}</DialogTitle>
              <DialogDescription className="mt-1">
                {expense.category} · {formatDateTimeIST(expense.expense_date)} IST
              </DialogDescription>
            </div>
            <div className="text-right">
              <p className="font-mono text-xl font-bold tabular-nums">
                {formatPaise(expense.amount_paise)}
              </p>
              <Badge variant="secondary" className="mt-1 capitalize">
                {expense.split_type} split
              </Badge>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="rounded-xl border bg-muted/40 p-3">
            <p>
              <strong>{payerName}</strong> paid{" "}
              <strong className="font-mono">{formatPaise(expense.amount_paise)}</strong>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Added by {creatorName} · Rev v{expense.version}
            </p>
            {expense.description && (
              <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                {expense.description}
              </p>
            )}
            {receiptUrl && (
              <a
                href={receiptUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View Attached Receipt
              </a>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Participant Shares
            </p>
            <div className="space-y-1.5">
              {(expense.expense_splits ?? []).map((s) => {
                const prof = profilesById[s.user_id];
                return (
                  <div
                    key={s.user_id}
                    className="flex items-center justify-between rounded-lg border px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <Avatar name={prof?.full_name ?? "Member"} size="sm" />
                      <span>{prof?.full_name ?? "Member"}</span>
                    </div>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatPaise(s.share_paise)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Comments */}
          <div className="border-t pt-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <MessageSquare className="h-3.5 w-3.5" />
              Comments ({comments.length})
            </p>
            <div className="max-h-36 space-y-2 overflow-y-auto pr-1">
              {comments.map((c) => (
                <div key={c.id} className="rounded-lg bg-muted/50 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {profilesById[c.user_id]?.full_name ?? "Member"}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateTimeIST(c.created_at)}
                    </span>
                  </div>
                  <p className="mt-1">{c.body}</p>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddComment} className="mt-2 flex gap-2">
              <Input
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Add a comment or note..."
                className="h-9 text-xs"
              />
              <Button type="submit" size="sm" disabled={postingComment || !commentBody.trim()}>
                <Send className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>

          {/* Audit history */}
          {expenseHistory.length > 0 && (
            <div className="border-t pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <History className="h-3.5 w-3.5" />
                Audit History
              </p>
              <div className="max-h-28 space-y-1.5 overflow-y-auto text-xs text-muted-foreground">
                {expenseHistory.map((log) => (
                  <div key={log.id} className="flex items-center justify-between">
                    <span>
                      <strong>{profilesById[log.actor_id]?.full_name ?? "Member"}</strong> ·{" "}
                      {log.action.replace("_", " ")}
                    </span>
                    <span>{formatDateTimeIST(log.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-destructive">Confirm delete?</span>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={deleting}
                  onClick={handleDelete}
                >
                  {deleting ? "Deleting..." : "Yes, Delete"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onEdit(expense);
              }}
            >
              <Edit3 className="h-4 w-4" />
              Edit Expense
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
