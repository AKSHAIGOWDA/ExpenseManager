import React, { useState } from "react";
import { Lock, Mail, ArrowRight, ShieldCheck, AlertTriangle } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

export function LoginPage() {
  const { signIn, sendPasswordReset, configured } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState<"login" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "login") {
        await signIn(email, password);
        toast({ title: "Signed in", variant: "success" });
      } else {
        await sendPasswordReset(email);
        toast({
          title: "Password reset link sent",
          description: "Check your email inbox to set a new password.",
          variant: "success",
        });
        setMode("login");
      }
    } catch (err) {
      toast({
        title: mode === "login" ? "Sign in failed" : "Reset failed",
        description: err instanceof Error ? err.message : "Please verify your credentials",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-background via-background to-muted/50 px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-teal-400 shadow-lg ring-1 ring-teal-500/30">
          <span className="text-xl font-bold">₹</span>
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">ExpenseManager</h1>
          <p className="text-xs text-muted-foreground">Private Friend Expense Manager</p>
        </div>
      </div>

      {!configured && (
        <div className="mb-4 flex w-full max-w-md items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Supabase environment variables not configured</p>
            <p className="mt-0.5 opacity-90">
              Set <code className="font-mono">VITE_SUPABASE_URL</code> and{" "}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in <code className="font-mono">.env</code> to connect to your backend.
            </p>
          </div>
        </div>
      )}

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{mode === "login" ? "Welcome back" : "Reset password"}</CardTitle>
          <CardDescription>
            {mode === "login"
              ? "Sign in to manage shared group expenses and settlements."
              : "Enter your registered email to receive a password reset link."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email address</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="pl-9"
                  autoComplete="email"
                />
              </div>
            </div>

            {mode === "login" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <button
                    type="button"
                    onClick={() => setMode("reset")}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-9"
                    autoComplete="current-password"
                  />
                </div>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={submitting || !configured}>
              {submitting
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In"
                  : "Send Reset Link"}
              <ArrowRight className="h-4 w-4" />
            </Button>

            {mode === "reset" && (
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => setMode("login")}
              >
                Back to Sign In
              </Button>
            )}
          </form>

          <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p>
              <strong>Invitation-only access:</strong> Public registration is disabled. Open your
              single-use invitation link from a group admin to register.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
