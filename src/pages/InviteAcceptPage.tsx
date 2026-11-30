import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Clock, Mail, ShieldAlert, UserPlus } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { supabase } from "@/lib/supabase";
import { formatDateTimeIST } from "@/lib/timezone";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

interface InvitePreview {
  valid: boolean;
  invite_type: "platform" | "group";
  group_id: string | null;
  group_name: string | null;
  inviter_name: string;
  bound_email: string | null;
  expires_at: string;
}

export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const { user, signIn } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [mode, setMode] = useState<"register" | "login">("register");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [upiId, setUpiId] = useState("");

  useEffect(() => {
    async function loadPreview() {
      if (!token) {
        setError("Missing invitation token");
        setLoading(false);
        return;
      }
      try {
        const { data, error: fnErr } = await supabase.functions.invoke("accept-invite", {
          body: { action: "preview", token },
        });
        if (fnErr) throw fnErr;
        if (data?.error) throw new Error(data.error);
        setPreview(data as InvitePreview);
        if (data.bound_email) setEmail(data.bound_email);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Invalid or expired invitation");
      } finally {
        setLoading(false);
      }
    }
    loadPreview();
  }, [token]);

  const handleAcceptAuthenticated = async () => {
    setSubmitting(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke("accept-invite", {
        body: { action: "accept", token },
      });
      if (fnErr) throw fnErr;
      if (data?.error) throw new Error(data.error);
      toast({
        title: preview?.group_name ? `Joined ${preview.group_name}` : "Invitation accepted",
        variant: "success",
      });
      navigate(data.group_id ? `/groups/${data.group_id}` : "/", { replace: true });
    } catch (err) {
      toast({
        title: "Could not accept invitation",
        description: err instanceof Error ? err.message : "Error accepting invite",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "login") {
        await signIn(email, password);
        const { data, error: fnErr } = await supabase.functions.invoke("accept-invite", {
          body: { action: "accept", token },
        });
        if (fnErr) throw fnErr;
        if (data?.error) throw new Error(data.error);
        toast({ title: "Signed in and joined group", variant: "success" });
        navigate(data.group_id ? `/groups/${data.group_id}` : "/", { replace: true });
        return;
      }

      const { data, error: fnErr } = await supabase.functions.invoke("accept-invite", {
        body: {
          action: "accept",
          token,
          email: email.trim().toLowerCase(),
          password,
          full_name: fullName.trim(),
          upi_id: upiId.trim() || null,
        },
      });
      if (fnErr) throw fnErr;
      if (data?.error) throw new Error(data.error);

      await signIn(email.trim().toLowerCase(), password);
      toast({
        title: "Account created & invitation accepted",
        variant: "success",
      });
      navigate(data.group_id ? `/groups/${data.group_id}` : "/", { replace: true });
    } catch (err) {
      toast({
        title: "Invitation failed",
        description: err instanceof Error ? err.message : "Unable to complete registration",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" />
            Private Invitation
          </CardTitle>
          <CardDescription>Single-use invite link for ExpenseManager</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Verifying invitation token...</p>
          ) : error || !preview ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">Invitation unavailable</p>
                  <p className="mt-1 text-xs">{error ?? "This invitation link is invalid."}</p>
                </div>
              </div>
              <Button variant="outline" className="w-full" onClick={() => navigate("/login")}>
                Go to Sign In
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-xl border bg-muted/40 p-4 text-sm">
                <p>
                  <strong>{preview.inviter_name}</strong> invited you{" "}
                  {preview.group_name ? (
                    <>
                      to join <strong>{preview.group_name}</strong>
                    </>
                  ) : (
                    "to join ExpenseManager"
                  )}
                  .
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  Expires {formatDateTimeIST(preview.expires_at)} IST
                </p>
              </div>

              {user ? (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Signed in as <strong>{user.email}</strong>
                  </p>
                  <Button
                    className="w-full"
                    disabled={submitting}
                    onClick={handleAcceptAuthenticated}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? "Accepting..." : "Accept Invitation"}
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleRegisterAndAccept} className="space-y-3.5">
                  <div className="flex gap-2 rounded-lg bg-muted p-1">
                    <button
                      type="button"
                      onClick={() => setMode("register")}
                      className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                        mode === "register" ? "bg-card shadow-sm" : "text-muted-foreground"
                      }`}
                    >
                      New Account
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("login")}
                      className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                        mode === "login" ? "bg-card shadow-sm" : "text-muted-foreground"
                      }`}
                    >
                      Existing Account
                    </button>
                  </div>

                  {mode === "register" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="invite-name">Full name</Label>
                      <Input
                        id="invite-name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Rohan Sharma"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-email">Email</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="invite-email"
                        type="email"
                        required
                        disabled={Boolean(preview.bound_email)}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-password">Password</Label>
                    <Input
                      id="invite-password"
                      type="password"
                      minLength={8}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                    />
                  </div>

                  {mode === "register" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="invite-upi">UPI ID (optional)</Label>
                      <Input
                        id="invite-upi"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="e.g. rohan@okaxis"
                      />
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting
                      ? "Processing..."
                      : mode === "register"
                        ? "Create Account & Join"
                        : "Sign In & Join"}
                  </Button>
                </form>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
