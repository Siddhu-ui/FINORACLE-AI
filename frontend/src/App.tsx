import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';
import { DashboardLayoutSkeleton } from '@/components/ui/fintech';

// Core entry pages kept eager for instant first paint
import LandingPage from '@/pages/LandingPage';
import LoginPage from '@/pages/LoginPage';
import RegisterPage from '@/pages/RegisterPage';
import ForgotPasswordPage from '@/pages/ForgotPasswordPage';
import OnboardingPage from '@/pages/OnboardingPage';

// Feature routes lazy-loaded to keep initial JS lightweight and fast
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage'));
const BudgetsPage = lazy(() => import('@/pages/BudgetsPage'));
const GoalsPage = lazy(() => import('@/pages/GoalsPage'));
const LoansPage = lazy(() => import('@/pages/LoansPage'));
const ScenariosPage = lazy(() => import('@/pages/ScenariosPage'));
const AssistantPage = lazy(() => import('@/pages/AssistantPage'));
const InsightsPage = lazy(() => import('@/pages/InsightsPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const EducationPage = lazy(() => import('@/pages/EducationPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

const PUBLIC_PATHS = ['/', '/login', '/register', '/forgot-password'];

/** Floating theme switch for public pages (landing / auth) that have no sidebar. */
function PublicThemeToggle() {
  const { pathname } = useLocation();
  if (!PUBLIC_PATHS.includes(pathname)) return null;
  return (
    <div className="fixed right-4 top-4 z-50">
      <ThemeToggle variant="icon" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <PublicThemeToggle />
          <Suspense
            fallback={
              <div className="p-6">
                <DashboardLayoutSkeleton />
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/transactions" element={<TransactionsPage />} />
                <Route path="/budgets" element={<BudgetsPage />} />
                <Route path="/goals" element={<GoalsPage />} />
                <Route path="/loans" element={<LoansPage />} />
                <Route path="/scenarios" element={<ScenariosPage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/insights" element={<InsightsPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/learn" element={<EducationPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
