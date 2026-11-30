import React, { useCallback, useEffect, useState } from "react";
import { Copy, Link2, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatDateTimeIST } from "@/lib/timezone";
import type { Invitation } from "@/types/domain";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  groupName: string;
}

export function InviteMemberDialog({
  open,
  onOpenChange,
  groupId,
  groupName,
}: InviteMemberDialogProps) {
  const { toast } = useToast();

  const [email, setEmail] = useState("");
  const [expiryHours, setExpiryHours] = useState("72");
  const [creating, setCreating] = useState(false);
  const [latestUrl, setLatestUrl] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);

  const loadInvitations = useCallback(async () => {
    const { data } = await supabase
      .from("invitations")
      .select("*")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false })
      .limit(15);
    setInvitations((data ?? []) as Invitation[]);
  }, [groupId]);

  useEffect(() => {
    if (open) {
      setLatestUrl(null);
      loadInvitations();
    }
  }, [open, loadInvitations]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-invite", {
        body: {
          invite_type: "group",
          group_id: groupId,
          email: email.trim() || null,
          expires_in_hours: Number(expiryHours),
          app_origin: window.location.origin,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setLatestUrl(data.invite_url);
      setEmail("");
      toast({ title: "Single-use group invite created", variant: "success" });
      await loadInvitations();
    } catch (err) {
      toast({
        title: "Failed to generate invite",
        description: err instanceof Error ? err.message : "Check permissions",
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (invitationId: string) => {
    try {
      const { error } = await supabase.rpc("revoke_invitation_tx", {
        p_invitation_id: invitationId,
      });
      if (error) throw error;
      toast({ title: "Invitation revoked", variant: "success" });
      await loadInvitations();
    } catch (err) {
      toast({
        title: "Failed to revoke",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Invite Friends to {groupName}</DialogTitle>
          <DialogDescription>
            Each invitation link is single-use and expires automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleGenerate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="invite-friend-email">Friend Email (optional)</Label>
              <Input
                id="invite-friend-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Lock to specific email or leave blank"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-expiry">Expires In</Label>
              <Select value={expiryHours} onValueChange={setExpiryHours}>
                <SelectTrigger id="invite-expiry">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="24">24 hours</SelectItem>
                  <SelectItem value="72">3 days</SelectItem>
                  <SelectItem value="168">7 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button type="submit" disabled={creating} className="w-full">
            <Link2 className="h-4 w-4" />
            {creating ? "Generating link..." : "Generate One-Time Invite Link"}
          </Button>
        </form>

        {latestUrl && (
          <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <p className="text-xs font-medium text-primary">
              Share this link privately (shown once):
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate font-mono text-xs">{latestUrl}</code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(latestUrl);
                  toast({ title: "Copied to clipboard", variant: "success" });
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Invitations
          </p>
          {invitations.length === 0 ? (
            <p className="text-xs text-muted-foreground">No invitations issued yet.</p>
          ) : (
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {inv.email || "Open single-use link"}
                    </p>
                    <p className="text-muted-foreground">
                      Expires {formatDateTimeIST(inv.expires_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        inv.status === "accepted"
                          ? "credit"
                          : inv.status === "pending"
                            ? "default"
                            : "secondary"
                      }
                    >
                      {inv.status}
                    </Badge>
                    {inv.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(inv.id)}
                        className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Revoke invite"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
