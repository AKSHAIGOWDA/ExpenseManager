import { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "@/app/ThemeProvider";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider, useAuth } from "@/features/auth/AuthContext";
import { AppDataProvider } from "@/features/data/AppDataContext";
import { PersonalFinanceProvider } from "@/features/finance/PersonalFinanceContext";
import { AppShell } from "@/components/layout/AppShell";
import { AddEditExpenseDialog } from "@/components/expenses/AddEditExpenseDialog";
import { AddPersonalExpenseDialog } from "@/components/finance/AddPersonalExpenseDialog";
import { ActivityPage } from "@/pages/ActivityPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { GroupDetailPage } from "@/pages/GroupDetailPage";
import { GroupsPage } from "@/pages/GroupsPage";
import { InviteAcceptPage } from "@/pages/InviteAcceptPage";
import { LoginPage } from "@/pages/LoginPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { ReportsPage } from "@/pages/ReportsPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { MyFinanceBudgetsPage } from "@/pages/finance/MyFinanceBudgetsPage";
import { MyFinanceDashboardPage } from "@/pages/finance/MyFinanceDashboardPage";
import { MyFinanceReportsPage } from "@/pages/finance/MyFinanceReportsPage";
import { MyFinanceTransactionsPage } from "@/pages/finance/MyFinanceTransactionsPage";

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickPersonalOpen, setQuickPersonalOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading your workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AppDataProvider>
      <PersonalFinanceProvider>
        <Routes>
          <Route
            element={
              <AppShell
                onOpenAddExpense={() => setQuickAddOpen(true)}
                onOpenAddPersonalExpense={() => setQuickPersonalOpen(true)}
              />
            }
          >
            <Route
              path="/"
              element={<DashboardPage onOpenAddExpense={() => setQuickAddOpen(true)} />}
            />
            <Route path="/groups" element={<GroupsPage />} />
            <Route path="/groups/:groupId" element={<GroupDetailPage />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/profile" element={<ProfilePage />} />

            {/* My Finance Module */}
            <Route path="/finance" element={<MyFinanceDashboardPage />} />
            <Route path="/finance/transactions" element={<MyFinanceTransactionsPage />} />
            <Route path="/finance/budgets" element={<MyFinanceBudgetsPage />} />
            <Route path="/finance/reports" element={<MyFinanceReportsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>

        <AddEditExpenseDialog open={quickAddOpen} onOpenChange={setQuickAddOpen} />
        <AddPersonalExpenseDialog open={quickPersonalOpen} onOpenChange={setQuickPersonalOpen} />
      </PersonalFinanceProvider>
    </AppDataProvider>
  );
}

function PublicOnlyLogin() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return <LoginPage />;
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<PublicOnlyLogin />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/invite/:token" element={<InviteAcceptPage />} />
              <Route path="/*" element={<ProtectedRoutes />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
