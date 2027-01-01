import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Wallet,
  Plus,
  SlidersHorizontal,
  CheckCircle2,
  Calendar,
  ShieldCheck,
  Sparkles,
  Activity,
  MessageSquareText,
  FlaskConical,
  FileText,
  Info,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { dashboardService, profileService, transactionService } from '@/services/api';
import { DashboardLayoutSkeleton } from '@/components/ui/fintech';
import { SampleLedgerBanner } from '@/components/ai/SampleLedgerBanner';
import { FinanceBentoGrid } from '@/components/dashboard/FinanceBentoGrid';
import type {
  DashboardData,
  StatementImportResponse,
  StatementParseResult,
  Transaction,
  UserProfile,
} from '@/types';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/utils';

const NetCashFlowDrawer = lazy(() =>
  import('@/components/dashboard/NetCashFlowDrawer').then((m) => ({ default: m.NetCashFlowDrawer }))
);
const SavingsRateDrawer = lazy(() =>
  import('@/components/dashboard/SavingsRateDrawer').then((m) => ({ default: m.SavingsRateDrawer }))
);
const AddTransactionModal = lazy(() =>
  import('@/components/modals/AddTransactionModal').then((m) => ({ default: m.AddTransactionModal }))
);
const IncomeSetupModal = lazy(() =>
  import('@/components/modals/IncomeSetupModal').then((m) => ({ default: m.IncomeSetupModal }))
);
const StatementImportModal = lazy(() =>
  import('@/components/modals/StatementImportModal').then((m) => ({ default: m.StatementImportModal }))
);

type PeriodFilter = 'all_time' | 'this_month' | 'last_month' | 'last_3_months';

const PERIOD_STORAGE_KEY = 'finoracle_dashboard_period';
const HIDE_BALANCE_STORAGE_KEY = 'finoracle_hide_balances';

/** Format a local Date as YYYY-MM-DD without UTC timezone shift (fixes IST off-by-one-day bug). */
function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDateBoundsForPeriod(activePeriod: PeriodFilter): { start: string; end: string } {
  const now = new Date();
  let start: string;
  let end: string = toLocalISODate(now);

  if (activePeriod === 'this_month') {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    start = toLocalISODate(monthStart);
  } else if (activePeriod === 'last_month') {
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    start = toLocalISODate(lastMonthStart);
    end = toLocalISODate(lastMonthEnd);
  } else if (activePeriod === 'last_3_months') {
    const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    start = toLocalISODate(threeMonthsAgo);
  } else {
    start = '2000-01-01';
    end = '2099-12-31';
  }
  return { start, end };
}

function getInitialPeriod(): PeriodFilter {
  try {
    const saved = localStorage.getItem(PERIOD_STORAGE_KEY);
    if (saved === 'all_time' || saved === 'this_month' || saved === 'last_month' || saved === 'last_3_months') {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'all_time';
}

function getInitialHideBalances(): boolean {
  try {
    return localStorage.getItem(HIDE_BALANCE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  const [period, setPeriodState] = useState<PeriodFilter>(getInitialPeriod);
  const initialBounds = getDateBoundsForPeriod(period);
  const initialCachedDash = dashboardService.getCached(initialBounds.start, initialBounds.end);

  const [data, setData] = useState<DashboardData | null>(initialCachedDash);
  const [profile, setProfile] = useState<UserProfile | null>(
    profileService.getCached() ?? user ?? null
  );
  const [loading, setLoading] = useState(!initialCachedDash);
  const [hideBalances, setHideBalances] = useState<boolean>(getInitialHideBalances);
  const [savingsTarget, setSavingsTarget] = useState<number>(
    initialCachedDash?.savings_rate_target ?? user?.savings_rate_target ?? 20
  );

  // Modals & Progressive-Disclosure Drawers
  const [isAddTxnOpen, setIsAddTxnOpen] = useState(false);
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [isStatementModalOpen, setIsStatementModalOpen] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'cashflow' | 'savings' | null>(null);

  // On-demand period transactions cache (fetched only when a drawer opens — zero unnecessary API calls)
  const [drawerTxns, setDrawerTxns] = useState<Transaction[]>([]);
  const [loadingDrawerTxns, setLoadingDrawerTxns] = useState(false);
  const drawerCacheKeyRef = useRef<string | null>(null);

  const [bannerRefreshKey, setBannerRefreshKey] = useState(0);
  const [importedNotice, setImportedNotice] = useState<{
    result: StatementImportResponse;
    periodText: string;
  } | null>(null);

  const setPeriod = useCallback((next: PeriodFilter) => {
    setPeriodState(next);
    drawerCacheKeyRef.current = null;
    try {
      localStorage.setItem(PERIOD_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleHideBalances = useCallback(() => {
    setHideBalances((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HIDE_BALANCE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const loadData = useCallback(async (overridePeriod?: PeriodFilter) => {
    const activePeriod = overridePeriod ?? period;
    const { start, end } = getDateBoundsForPeriod(activePeriod);
    const cached = dashboardService.getCached(start, end);
    if (cached) {
      // Instant render from user-scoped period cache; revalidate silently in background
      setData(cached);
      setSavingsTarget(cached.savings_rate_target ?? profile?.savings_rate_target ?? 20);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const dashResult = await dashboardService.getData(start, end);
      setData(dashResult);
      const persistedTarget =
        dashResult.savings_rate_target ?? profile?.savings_rate_target ?? user?.savings_rate_target ?? 20;
      setSavingsTarget(persistedTarget);
      drawerCacheKeyRef.current = null;
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }, [period, profile?.savings_rate_target, user?.savings_rate_target]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Lazy-load exact period transactions only when a drawer is open (and cache per date range)
  const ensureDrawerTransactions = useCallback(async (activePeriod: PeriodFilter) => {
    const { start, end } = getDateBoundsForPeriod(activePeriod);
    const cacheKey = `${start}_${end}`;
    if (drawerCacheKeyRef.current === cacheKey) return;

    setLoadingDrawerTxns(true);
    try {
      const res = await transactionService.list({
        page: 1,
        per_page: 1000,
        start_date: start,
        end_date: end,
      });
      setDrawerTxns(res.data);
      drawerCacheKeyRef.current = cacheKey;
    } catch (err) {
      console.error('Failed to load drawer transactions:', err);
    } finally {
      setLoadingDrawerTxns(false);
    }
  }, []);

  const openDrawer = useCallback(
    (which: 'cashflow' | 'savings') => {
      setActiveDrawer(which);
      void ensureDrawerTransactions(period);
    },
    [ensureDrawerTransactions, period]
  );

  const handleSaveSavingsTarget = useCallback(async (nextTarget: number) => {
    const clamped = Math.max(1, Math.min(80, Math.round(nextTarget)));
    setSavingsTarget(clamped);
    try {
      const updated = await profileService.upsert({ savings_rate_target: clamped });
      setProfile(updated);
      setData((prev) => (prev ? { ...prev, savings_rate_target: clamped } : prev));
    } catch (err) {
      console.error('Failed to persist savings rate target:', err);
    }
  }, []);

  function handleStatementImported(result: StatementImportResponse, parsed: StatementParseResult) {
    setImportedNotice({ result, periodText: parsed.statement_period });
    setBannerRefreshKey((k) => k + 1);
    setPeriod('all_time');
    void loadData('all_time');
  }

  // Greeting helper
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const userName = profile?.full_name || user?.user_metadata?.full_name || 'Investor';

  const currentMonthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const periodLabel =
    period === 'this_month'
      ? 'this month'
      : period === 'last_month'
        ? 'last month'
        : period === 'last_3_months'
          ? 'last three months'
          : 'all time';

  const hasAnyFinancialActivity = data?.has_data ?? false;
  const periodHasNoTxButLedgerHasSome =
    (data?.period_transaction_count ?? 0) === 0 && (data?.total_transaction_count ?? 0) > 0;

  return (
    <div className="space-y-5 min-w-0 w-full">
      {/* 1. Header with Period Selector & Quick Actions (wraps cleanly with zero horizontal overflow) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 pb-2 border-b border-card-border/60">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary tracking-tight">
              {timeGreeting}, {userName}
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/10 text-primary border border-primary/20">
              <ShieldCheck className="w-3 h-3" /> Real-time
            </span>
          </div>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-text-muted shrink-0" />
            <span>Cycle: {currentMonthLabel}</span>
            {profile?.income_type && (
              <>
                <span className="text-text-muted">•</span>
                <span className="text-text-muted">{profile.income_type}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period Filter Tabs */}
          <div className="flex items-center bg-card border border-card-border rounded-xl p-1 text-xs">
            {(
              [
                { id: 'all_time', label: 'All' },
                { id: 'this_month', label: 'This Month' },
                { id: 'last_month', label: 'Last Month' },
                { id: 'last_3_months', label: '3M' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setPeriod(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg font-medium transition-all ${
                  period === tab.id
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Action buttons */}
          <button
            type="button"
            onClick={() => setIsStatementModalOpen(true)}
            className="btn-primary text-xs flex items-center gap-1.5 py-2 px-3 shadow-sm"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Import Statement PDF</span>
          </button>

          <button
            onClick={() => setIsIncomeModalOpen(true)}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
            title="Configure monthly baseline income"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-text-muted" />
            <span className="hidden sm:inline">Configure</span> Income
          </button>

          <button
            onClick={() => setIsAddTxnOpen(true)}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
          >
            <Plus className="w-4 h-4" />
            <span>Add Transaction</span>
          </button>
        </div>
      </div>

      {/* AI Intelligence Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            path: '/insights',
            icon: Activity,
            tag: 'Scikit-learn ML',
            title: 'AI Insights & Forecast',
            desc: 'Expense forecast, unusual spending alerts and evidence-backed insights.',
          },
          {
            path: '/assistant',
            icon: MessageSquareText,
            tag: 'Copilot + RAG',
            title: 'AI Copilot & RAG',
            desc: 'Ask about your money or RBI / SEBI / AMFI rules with verified citations.',
          },
          {
            path: '/scenarios',
            icon: FlaskConical,
            tag: 'Deterministic Math',
            title: 'What-If Simulator',
            desc: 'Simulate income drops, big purchases and savings changes in ₹.',
          },
        ].map((item) => (
          <button
            key={item.path}
            type="button"
            onClick={() => navigate(item.path)}
            className="group text-left flex items-start gap-3 p-3.5 rounded-2xl bg-card border border-card-border border-l-4 border-l-primary hover:shadow-md hover:border-primary/60 transition-all min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <item.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-primary">{item.tag}</p>
              <p className="text-sm font-bold text-text-primary leading-tight">{item.title}</p>
              <p className="text-[11px] text-text-secondary mt-0.5 leading-snug">{item.desc}</p>
            </div>
          </button>
        ))}
      </div>

      <SampleLedgerBanner
        key={bannerRefreshKey}
        onUploadStatement={() => setIsStatementModalOpen(true)}
        onChanged={() => loadData()}
      />

      {/* Imported Statement Confirmation Banner */}
      {importedNotice && (
        <div className="rounded-2xl border border-positive/30 bg-positive/[0.06] px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-positive shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-bold text-text-primary">
                Statement PDF Loaded Into Your Dashboard ({importedNotice.periodText})
              </p>
              <p className="text-text-secondary mt-0.5">
                Calculated <strong>{importedNotice.result.imported_count}</strong> transactions · Received:{' '}
                <strong className="text-positive">
                  {formatCurrency(importedNotice.result.summary.total_income)}
                </strong>{' '}
                · Expenses:{' '}
                <strong className="text-negative">
                  {formatCurrency(importedNotice.result.summary.total_expenses)}
                </strong>{' '}
                · Net:{' '}
                <strong
                  className={
                    importedNotice.result.summary.net_balance >= 0 ? 'text-positive' : 'text-negative'
                  }
                >
                  {importedNotice.result.summary.net_balance >= 0 ? '+' : ''}
                  {formatCurrency(importedNotice.result.summary.net_balance)}
                </strong>
                {importedNotice.result.budget && (
                  <>
                    {' '}
                    · Budget:{' '}
                    <strong className="text-primary">
                      {formatCurrency(importedNotice.result.budget.total_limit)}/mo
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/transactions')}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              View Ledger
            </button>
            <button
              type="button"
              onClick={() => navigate('/budgets')}
              className="btn-primary text-xs py-1.5 px-3"
            >
              View Budget
            </button>
          </div>
        </div>
      )}

      {/* Helpful notice when selected period filter has 0 txns but ledger has records in other months */}
      {!loading && periodHasNoTxButLedgerHasSome && data?.all_time_summary && (
        <div className="rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-text-primary">
            <Info className="w-4 h-4 text-primary shrink-0" />
            <span>
              No transactions in this period. Your ledger has{' '}
              <strong>{data.all_time_summary.transaction_count}</strong> transactions from{' '}
              <strong>{data.all_time_summary.earliest_date}</strong> to{' '}
              <strong>{data.all_time_summary.latest_date}</strong> (Total Expenses:{' '}
              <strong>{formatCurrency(data.all_time_summary.total_expenses)}</strong>).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPeriod('all_time')}
            className="btn-primary text-xs py-1.5 px-3 shrink-0"
          >
            Show All Statement Data
          </button>
        </div>
      )}

      {/* 2. Loading State (exact-dimension matched skeleton, only on cold load) */}
      {loading ? (
        <DashboardLayoutSkeleton />
      ) : !hasAnyFinancialActivity ? (
        /* 3. Empty State (Statement PDF Upload First — Zero Fabricated Data) */
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div className="bg-gradient-to-b from-card to-background-secondary border border-card-border rounded-2xl p-6 sm:p-10 text-center relative overflow-hidden">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-4 text-primary">
              <FileText className="w-8 h-8" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary mb-2">
              Upload Your Statement PDF to Build Your Dashboard
            </h2>
            <p className="text-sm text-text-secondary max-w-lg mx-auto mb-8 leading-relaxed">
              Import your Google Pay or bank transaction statement PDF to automatically calculate your
              real income, total expenses, category spending breakdown, and personalized monthly budget—zero
              hardcoded sample figures.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setIsStatementModalOpen(true)}
                className="w-full sm:w-auto btn-primary flex items-center justify-center gap-2 py-3 px-6 text-sm"
              >
                <FileText className="w-4 h-4" />
                <span>Upload Statement PDF</span>
              </button>
              <button
                onClick={() => setIsIncomeModalOpen(true)}
                className="w-full sm:w-auto btn-secondary flex items-center justify-center gap-2 py-3 px-6 text-sm"
              >
                <Wallet className="w-4 h-4" />
                <span>Configure Monthly Income</span>
              </button>
              <button
                onClick={() => setIsAddTxnOpen(true)}
                className="w-full sm:w-auto btn-secondary flex items-center justify-center gap-2 py-3 px-6 text-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Record First Transaction</span>
              </button>
            </div>

            {/* Feature Highlights Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-12 text-left pt-8 border-t border-card-border/60">
              <div className="p-4 rounded-xl bg-card/60 border border-card-border/40">
                <div className="text-xs font-semibold text-text-primary mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-positive" />
                  <span>Instant Statement PDF Calculation</span>
                </div>
                <p className="text-xs text-text-muted leading-relaxed">
                  Upload Google Pay or bank PDFs to calculate exact Sent, Received, and Net Balance while excluding self-transfers.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-card/60 border border-card-border/40">
                <div className="text-xs font-semibold text-text-primary mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-positive" />
                  <span>Auto-Generated Monthly Budget</span>
                </div>
                <p className="text-xs text-text-muted leading-relaxed">
                  Automatically categorizes your expenses and builds realistic monthly category limits you can track live.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-card/60 border border-card-border/40">
                <div className="text-xs font-semibold text-text-primary mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  <span>AI Scenario & Forecast Engine</span>
                </div>
                <p className="text-xs text-text-muted leading-relaxed">
                  Forecast future expenses, flag anomalies, and simulate financial decisions from your real statement baseline.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      ) : (
        <>
          <FinanceBentoGrid
            data={data!}
            periodLabel={periodLabel}
            savingsTarget={savingsTarget}
            hideBalances={hideBalances}
            onToggleHideBalances={toggleHideBalances}
            onSaveSavingsTarget={handleSaveSavingsTarget}
            onExploreCashFlow={() => openDrawer('cashflow')}
            onViewSavings={() => openDrawer('savings')}
            onAddTransaction={() => setIsAddTxnOpen(true)}
            onOpenTransactions={() => navigate('/transactions')}
            onOpenBudgets={() => navigate('/budgets')}
            onOpenGoals={() => navigate('/goals')}
            onConfigureIncome={() => setIsIncomeModalOpen(true)}
          />

          {/* Progressive-Disclosure Drawers (lazy-loaded & mounted strictly on demand) */}
          {activeDrawer === 'cashflow' && (
            <Suspense fallback={null}>
              <NetCashFlowDrawer
                open
                onClose={() => setActiveDrawer(null)}
                data={data!}
                transactions={drawerTxns}
                loadingTransactions={loadingDrawerTxns}
                periodLabel={periodLabel}
                hideBalances={hideBalances}
                onOpenTransactionsPage={() => navigate('/transactions')}
                onOpenScenariosPage={() => navigate('/scenarios')}
              />
            </Suspense>
          )}

          {activeDrawer === 'savings' && (
            <Suspense fallback={null}>
              <SavingsRateDrawer
                open
                onClose={() => setActiveDrawer(null)}
                data={data!}
                transactions={drawerTxns}
                loadingTransactions={loadingDrawerTxns}
                periodLabel={periodLabel}
                savingsTarget={savingsTarget}
                onSaveTarget={handleSaveSavingsTarget}
                onConfigureIncome={() => setIsIncomeModalOpen(true)}
                onOpenGoalsPage={() => navigate('/goals')}
                onGoalUpdated={() => {
                  void loadData();
                }}
              />
            </Suspense>
          )}
        </>
      )}

      {/* Lazy-loaded Modals */}
      {isStatementModalOpen && (
        <Suspense fallback={null}>
          <StatementImportModal
            isOpen={isStatementModalOpen}
            onClose={() => setIsStatementModalOpen(false)}
            onImported={handleStatementImported}
          />
        </Suspense>
      )}

      {isIncomeModalOpen && (
        <Suspense fallback={null}>
          <IncomeSetupModal
            isOpen={isIncomeModalOpen}
            onClose={() => setIsIncomeModalOpen(false)}
            onSaved={() => loadData()}
            initialProfile={profile}
          />
        </Suspense>
      )}

      {isAddTxnOpen && (
        <Suspense fallback={null}>
          <AddTransactionModal
            isOpen={isAddTxnOpen}
            onClose={() => setIsAddTxnOpen(false)}
            onSaved={() => loadData()}
          />
        </Suspense>
      )}
    </div>
  );
}
