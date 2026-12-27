import React, { Suspense, lazy, useState, useEffect, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  PiggyBank,
  Plus,
  ShieldAlert,
  Sliders,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { budgetService, getAuthToken, transactionService, profileService } from '@/services/api';
import { readCache, writeCache } from '@/services/dataCache';
import { ConfirmDialog, Badge } from '@/components/ui';
import {
  BudgetLayoutSkeleton,
  EmeraldWalletCard,
  FrostedCard,
} from '@/components/ui/fintech';
import {
  formatCurrency,
  formatPercent,
  getCurrentMonth,
  getMonthRange,
} from '@/utils';
import { getCategoryMeta } from '@/utils/categoryTheme';
import {
  computeDailySpendingAllowance,
  formatMonthLabel,
  getPreviousMonthKey,
  selectTopBudgetInsight,
} from '@/utils/budgetAnalytics';
import type { Budget, BudgetFormData, Transaction, UserProfile } from '@/types';

const AddTransactionModal = lazy(() =>
  import('@/components/modals/AddTransactionModal').then((m) => ({ default: m.AddTransactionModal }))
);
const IncomeSetupModal = lazy(() =>
  import('@/components/modals/IncomeSetupModal').then((m) => ({ default: m.IncomeSetupModal }))
);
const BudgetCalculatorDrawer = lazy(() =>
  import('@/components/budgets/BudgetCalculatorDrawer').then((m) => ({ default: m.BudgetCalculatorDrawer }))
);
const BudgetCategoryDrawer = lazy(() =>
  import('@/components/budgets/BudgetCategoryDrawer').then((m) => ({ default: m.BudgetCategoryDrawer }))
);
const BudgetWalletDrawer = lazy(() =>
  import('@/components/budgets/BudgetWalletDrawer').then((m) => ({ default: m.BudgetWalletDrawer }))
);

const HIDE_BALANCE_STORAGE_KEY = 'finoracle_hide_balances';

export default function BudgetsPage() {
  const [currentMonth, setCurrentMonth] = useState(getCurrentMonth());
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [activeBudget, setActiveBudget] = useState<Budget | null>(null);
  const [categorySpending, setCategorySpending] = useState<Record<string, number>>({});
  const [prevCategorySpending, setPrevCategorySpending] = useState<Record<string, number>>({});
  const [recordedMonthIncome, setRecordedMonthIncome] = useState<number>(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const [hideBalances, setHideBalances] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HIDE_BALANCE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Drawers & Modals
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [monthTxns, setMonthTxns] = useState<Transaction[]>([]);
  const [loadingMonthTxns, setLoadingMonthTxns] = useState(false);
  const [txnsLoadedMonth, setTxnsLoadedMonth] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);
  const [isAddTxnOpen, setIsAddTxnOpen] = useState(false);
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);

  const prevMonthKey = useMemo(() => getPreviousMonthKey(currentMonth), [currentMonth]);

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

  const loadBudgetData = useCallback(async () => {
    const token = getAuthToken();
    const cacheKey = `budgets:page:${currentMonth}`;
    const cached = readCache<{
      budgets: Budget[];
      profile: UserProfile | null;
      recordedMonthIncome: number;
      categorySpending: Record<string, number>;
      prevCategorySpending: Record<string, number>;
    }>(token, cacheKey);

    if (cached) {
      setBudgets(cached.budgets);
      setProfile(cached.profile);
      setRecordedMonthIncome(cached.recordedMonthIncome);
      setActiveBudget(cached.budgets.find((b) => b.month === currentMonth) || null);
      setCategorySpending(cached.categorySpending);
      setPrevCategorySpending(cached.prevCategorySpending);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const { start, end } = getMonthRange(currentMonth);
      const prevRange = getMonthRange(prevMonthKey);

      const [allBudgets, userProfile, summary, prevSummary] = await Promise.all([
        budgetService.list(),
        profileService.get(),
        transactionService.getSummary(start, end),
        transactionService.getSummary(prevRange.start, prevRange.end).catch(() => null),
      ]);

      setBudgets(allBudgets);
      setProfile(userProfile);
      setRecordedMonthIncome(summary.income || 0);

      const matching = allBudgets.find((b) => b.month === currentMonth) || null;
      setActiveBudget(matching);

      const spendingMap: Record<string, number> = {};
      summary.spendingByCategory.forEach((item) => {
        spendingMap[item.category] = item.amount;
      });
      setCategorySpending(spendingMap);

      const prevMap: Record<string, number> = {};
      prevSummary?.spendingByCategory.forEach((item) => {
        prevMap[item.category] = item.amount;
      });
      setPrevCategorySpending(prevMap);
      setTxnsLoadedMonth(null);

      writeCache(token, cacheKey, {
        budgets: allBudgets,
        profile: userProfile,
        recordedMonthIncome: summary.income || 0,
        categorySpending: spendingMap,
        prevCategorySpending: prevMap,
      });
    } catch (err) {
      console.error('Failed to load budget data:', err);
    } finally {
      setLoading(false);
    }
  }, [currentMonth, prevMonthKey]);

  useEffect(() => {
    loadBudgetData();
  }, [loadBudgetData]);

  // On-demand transactions fetch only when a user opens a category detail drawer
  const openCategoryDrawer = useCallback(
    async (categoryName: string) => {
      setSelectedCategory(categoryName);
      if (txnsLoadedMonth === currentMonth) return;
      setLoadingMonthTxns(true);
      try {
        const { start, end } = getMonthRange(currentMonth);
        const res = await transactionService.list({
          start_date: start,
          end_date: end,
          per_page: 500,
        });
        setMonthTxns(res.data);
        setTxnsLoadedMonth(currentMonth);
      } catch (err) {
        console.error('Failed to load category transactions:', err);
      } finally {
        setLoadingMonthTxns(false);
      }
    },
    [currentMonth, txnsLoadedMonth]
  );

  const navigateMonth = (direction: 'prev' | 'next') => {
    const [year, month] = currentMonth.split('-').map(Number);
    const dt = new Date(year, month - 1 + (direction === 'next' ? 1 : -1), 1);
    const newMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    setCurrentMonth(newMonth);
  };

  async function handleSaveBudget(payload: BudgetFormData, existingBudgetId?: string) {
    if (existingBudgetId && payload.month === activeBudget?.month) {
      await budgetService.update(existingBudgetId, payload);
    } else {
      await budgetService.create(payload);
    }
    setCurrentMonth(payload.month);
    await loadBudgetData();
  }

  async function handleInlineCategoryLimitUpdate(catName: string, newLimit: number) {
    if (!activeBudget) return;
    const updatedCats = activeBudget.categories.map((c) =>
      c.category.toLowerCase() === catName.toLowerCase()
        ? { category: c.category, limit_amount: newLimit }
        : { category: c.category, limit_amount: c.limit_amount }
    );
    const newTotal = updatedCats.reduce((s, c) => s + c.limit_amount, 0);
    await budgetService.update(activeBudget.id, {
      name: activeBudget.name,
      month: activeBudget.month,
      planned_income: activeBudget.planned_income,
      total_limit: newTotal,
      categories: updatedCats,
    });
    await loadBudgetData();
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    try {
      await budgetService.delete(deleteTarget.id);
      setDeleteTarget(null);
      await loadBudgetData();
    } catch (err) {
      console.error('Failed to delete budget:', err);
    }
  }

  // Core Budget Math (strictly distinguishing planned income vs recorded income)
  const plannedIncome =
    activeBudget?.planned_income && activeBudget.planned_income > 0
      ? activeBudget.planned_income
      : profile?.monthly_income || 0;

  const totalAllocated = activeBudget ? activeBudget.total_limit : 0;
  const totalActualSpent = Object.values(categorySpending).reduce((a, b) => a + b, 0);
  const remainingAllocated = Math.round((totalAllocated - totalActualSpent) * 100) / 100;
  const unallocatedBalance = Math.round((plannedIncome - totalAllocated) * 100) / 100;
  const utilizationRate = totalAllocated > 0 ? (totalActualSpent / totalAllocated) * 100 : 0;

  const dailyAllowance = useMemo(
    () => computeDailySpendingAllowance(activeBudget, categorySpending, currentMonth),
    [activeBudget, categorySpending, currentMonth]
  );

  const topInsight = useMemo(
    () => selectTopBudgetInsight(activeBudget, categorySpending, plannedIncome),
    [activeBudget, categorySpending, plannedIncome]
  );

  const mask = (v: string) => (hideBalances ? '₹•••••' : v);

  const walletStatus: { label: string; tone: 'positive' | 'negative' | 'warning' | 'neutral' } =
    remainingAllocated < 0
      ? { label: 'Over Budget', tone: 'negative' }
      : utilizationRate >= 85
        ? { label: 'Near Cap', tone: 'warning' }
        : totalActualSpent === 0
          ? { label: 'Ready', tone: 'neutral' }
          : { label: 'On Track', tone: 'positive' };

  return (
    <div className="space-y-5 min-w-0 w-full">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 pb-2 border-b border-card-border/60">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-text-primary tracking-tight">
            Budget Management
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
            Allocate your planned income, track daily spending headroom, and inspect category pace on demand.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month Selector */}
          <div className="flex items-center bg-card border border-card-border rounded-xl px-1.5 py-1">
            <button
              type="button"
              onClick={() => navigateMonth('prev')}
              className="p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors"
              aria-label="Previous Month"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-text-primary px-2.5 min-w-[96px] text-center">
              {formatMonthLabel(currentMonth, 'short')}
            </span>
            <button
              type="button"
              onClick={() => navigateMonth('next')}
              className="p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors"
              aria-label="Next Month"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsAddTxnOpen(true)}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
          >
            <Plus className="w-3.5 h-3.5 text-primary" />
            <span>Record Outflow</span>
          </button>

          <button
            type="button"
            onClick={() => setCalculatorOpen(true)}
            className="btn-primary text-xs flex items-center gap-1.5 py-2 px-3.5 shadow-sm"
          >
            {activeBudget ? <Sliders className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
            <span>{activeBudget ? 'Budget Calculator' : 'Create Budget'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <BudgetLayoutSkeleton />
      ) : !activeBudget ? (
        /* Clean Empty State */
        <FrostedCard className="py-14 px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-4 text-primary">
            <PiggyBank className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-text-primary">
            No Budget Plan for {formatMonthLabel(currentMonth, 'long')}
          </h2>
          <p className="text-xs sm:text-sm text-text-secondary max-w-md mx-auto mt-1.5 mb-6 leading-relaxed">
            Use the Interactive Budget Calculator to set monthly category caps, pick an optional
            allocation template (50/30/20, Student, or Custom), or copy your previous month&apos;s plan.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setCalculatorOpen(true)}
              className="btn-primary text-xs py-2.5 px-5 inline-flex items-center gap-2"
            >
              <Sliders className="w-4 h-4" />
              <span>Open Budget Calculator</span>
            </button>
            <button
              type="button"
              onClick={() => setIsIncomeModalOpen(true)}
              className="btn-secondary text-xs py-2.5 px-4 inline-flex items-center gap-2"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-text-muted" />
              <span>Configure Base Income</span>
            </button>
          </div>
        </FrostedCard>
      ) : (
        <div className="space-y-5">
          {/* Top 3 Hero Cards (Replacing 5 Repetitive Summary Cards) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12 items-stretch">
            {/* 1. PREMIUM BUDGET WALLET (Emerald Virtual Banking Card) */}
            <EmeraldWalletCard
              label="Budget wallet · Remaining"
              statusLabel={`${walletStatus.label} · ${formatPercent(utilizationRate, 0)}`}
              statusTone={walletStatus.tone}
              amount={remainingAllocated}
              signedAmount={remainingAllocated < 0}
              subtitle={`${activeBudget.name} · ${formatMonthLabel(currentMonth, 'long')}`}
              metrics={[
                { label: 'Planned Income', value: formatCurrency(plannedIncome) },
                { label: 'Allocated', value: formatCurrency(totalAllocated) },
                { label: 'Actual Spent', value: formatCurrency(totalActualSpent) },
              ]}
              actionLabel="Explore Budget"
              onAction={() => setWalletDrawerOpen(true)}
              hideBalances={hideBalances}
              onToggleHideBalances={toggleHideBalances}
              className="md:col-span-2 xl:col-span-6"
            />

            {/* 2. UNALLOCATED BALANCE (Compact Frosted-Glass Card) */}
            <FrostedCard className="flex flex-col justify-between md:col-span-1 xl:col-span-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                    Unallocated balance
                  </p>
                  <Badge variant={unallocatedBalance < 0 ? 'negative' : 'positive'}>
                    {unallocatedBalance < 0 ? 'Over-allocated' : 'Free Buffer'}
                  </Badge>
                </div>

                <p
                  className={`mt-3 text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight ${
                    unallocatedBalance < 0 ? 'text-negative' : 'text-positive'
                  }`}
                >
                  {mask(
                    `${unallocatedBalance < 0 ? '−' : ''}${formatCurrency(Math.abs(unallocatedBalance))}`
                  )}
                </p>

                <p className="mt-2 text-xs leading-snug text-text-secondary">
                  {plannedIncome <= 0
                    ? 'Set your planned monthly income to measure unallocated funds.'
                    : unallocatedBalance < 0
                      ? `Caps exceed planned income by ${formatCurrency(Math.abs(unallocatedBalance))}.`
                      : `Unassigned from ${formatCurrency(plannedIncome)} planned income.`}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-card-border pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => setIsIncomeModalOpen(true)}
                  className="font-medium text-text-muted hover:text-primary hover:underline"
                >
                  Edit income
                </button>
                <button
                  type="button"
                  onClick={() => setCalculatorOpen(true)}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <span>Adjust Allocation</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </FrostedCard>

            {/* 3. DAILY SPENDING ALLOWANCE (Transparent Estimate Card) */}
            <FrostedCard className="flex flex-col justify-between md:col-span-1 xl:col-span-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                    Daily allowance
                  </p>
                  <Badge
                    variant={
                      dailyAllowance.status === 'exhausted'
                        ? 'negative'
                        : dailyAllowance.status === 'active'
                          ? 'primary'
                          : 'default'
                    }
                  >
                    Estimate · {dailyAllowance.statusLabel}
                  </Badge>
                </div>

                <p
                  className={`mt-3 text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight ${
                    dailyAllowance.status === 'exhausted'
                      ? 'text-negative'
                      : 'text-text-primary'
                  }`}
                >
                  {mask(formatCurrency(dailyAllowance.amountPerDay))}
                  <span className="text-xs font-medium text-text-muted">/day</span>
                </p>

                <p className="mt-2 text-xs leading-snug text-text-secondary">
                  {dailyAllowance.explanation}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-card-border pt-3 text-[11px] text-text-muted">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5 text-primary" />
                  {dailyAllowance.periodRelation === 'past'
                    ? `${dailyAllowance.daysInMonth}d month closed`
                    : `${dailyAllowance.remainingDays} of ${dailyAllowance.daysInMonth} days`}
                </span>
                {dailyAllowance.reservedSavingsAllocated > 0 && (
                  <span className="truncate font-medium text-positive">
                    {formatCurrency(dailyAllowance.reservedSavingsAllocated)} reserved
                  </span>
                )}
              </div>
            </FrostedCard>
          </div>

          {/* Strictly ONE High-Priority Smart Budget Insight */}
          {topInsight && (
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                topInsight.severity === 'negative'
                  ? 'border-negative/30 bg-negative/[0.06]'
                  : topInsight.severity === 'warning'
                    ? 'border-warning/30 bg-warning/[0.07]'
                    : 'border-positive/25 bg-positive/[0.05]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {topInsight.severity === 'negative' ? (
                  <ShieldAlert className="h-4 w-4 text-negative shrink-0 mt-0.5" />
                ) : topInsight.severity === 'warning' ? (
                  <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-positive shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-bold text-text-primary">{topInsight.title}</p>
                  <p className="mt-0.5 text-text-secondary">{topInsight.message}</p>
                </div>
              </div>
              {topInsight.category && (
                <button
                  type="button"
                  onClick={() => void openCategoryDrawer(topInsight.category!)}
                  className="shrink-0 font-semibold text-primary hover:underline inline-flex items-center gap-1"
                >
                  Inspect {topInsight.category} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Compact Interactive Frosted-Glass Category Cards */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-text-primary">
                  Category Allocations
                </h2>
                <p className="text-xs text-text-muted">
                  Click any category to inspect transactions, prior-month trends, and adjust its limit.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCalculatorOpen(true)}
                  className="btn-secondary py-1.5 px-3 text-xs inline-flex items-center gap-1.5"
                >
                  <Sliders className="h-3.5 w-3.5" /> Edit Limits
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeBudget)}
                  className="p-1.5 rounded-xl text-text-muted hover:bg-negative/10 hover:text-negative transition-colors"
                  aria-label="Delete Budget Plan"
                  title="Delete Budget Plan"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {activeBudget.categories.map((cat) => {
                const spent = categorySpending[cat.category] || 0;
                const limit = cat.limit_amount;
                const remaining = Math.round((limit - spent) * 100) / 100;
                const util = limit > 0 ? (spent / limit) * 100 : spent > 0 ? 100 : 0;
                const isOver = remaining < 0;
                const isUnused = spent === 0 && limit > 0;
                const isNear = !isOver && util >= 85;
                const meta = getCategoryMeta(cat.category);
                const Icon = meta.icon;

                const statusText = isOver
                  ? 'Over Cap'
                  : isUnused
                    ? 'Unused'
                    : isNear
                      ? `${Math.round(util)}% Used`
                      : `${Math.round(util)}%`;

                const barGradient = isOver
                  ? 'linear-gradient(90deg, #E06D63 0%, #C74B41 100%)'
                  : isNear
                    ? 'linear-gradient(90deg, #F59E0B 0%, #D97706 100%)'
                    : `linear-gradient(90deg, ${meta.color}CC 0%, ${meta.color} 100%)`;

                return (
                  <button
                    key={cat.category}
                    type="button"
                    onClick={() => void openCategoryDrawer(cat.category)}
                    className="group text-left rounded-2xl border border-card-border bg-[var(--card)]/95 p-4 shadow-[var(--shadow-soft)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                          style={{ backgroundColor: meta.softBg, color: meta.color }}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="truncate text-xs font-bold text-text-primary">
                          {cat.category}
                        </span>
                      </div>
                      <Badge
                        variant={
                          isOver ? 'negative' : isUnused ? 'default' : isNear ? 'warning' : 'positive'
                        }
                      >
                        {statusText}
                      </Badge>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2 text-xs tabular-nums">
                      <span className="text-text-secondary">
                        <strong className="text-sm font-bold text-text-primary">
                          {mask(formatCurrency(spent))}
                        </strong>{' '}
                        <span className="text-[11px] text-text-muted">
                          / {mask(formatCurrency(limit))}
                        </span>
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          isOver
                            ? 'text-negative'
                            : isUnused
                              ? 'text-text-muted'
                              : 'text-positive'
                        }`}
                      >
                        {isOver
                          ? `Over ${mask(formatCurrency(Math.abs(remaining)))}`
                          : isUnused
                            ? 'Full cap left'
                            : `${mask(formatCurrency(remaining))} left`}
                      </span>
                    </div>

                    {/* Minimal gradient utilization bar */}
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-card-border/70">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(spent > 0 ? 4 : 0, util))}%`,
                          background: barGradient,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Budget Calculator Drawer (lazy-loaded on open) */}
      {calculatorOpen && (
        <Suspense fallback={null}>
          <BudgetCalculatorDrawer
            open={calculatorOpen}
            onClose={() => setCalculatorOpen(false)}
            month={currentMonth}
            editingBudget={activeBudget}
            allBudgets={budgets}
            defaultIncome={profile?.monthly_income || 0}
            defaultSavingsTargetPct={profile?.savings_rate_target || 20}
            onSave={handleSaveBudget}
          />
        </Suspense>
      )}

      {/* Budget Wallet Detail Drawer */}
      {activeBudget && walletDrawerOpen && (
        <Suspense fallback={null}>
          <BudgetWalletDrawer
            open={walletDrawerOpen}
            onClose={() => setWalletDrawerOpen(false)}
            budget={activeBudget}
            plannedIncome={plannedIncome}
            recordedIncome={recordedMonthIncome}
            categorySpending={categorySpending}
            dailyAllowance={dailyAllowance}
            hideBalances={hideBalances}
            onOpenCalculator={() => setCalculatorOpen(true)}
            onSelectCategory={(cat) => void openCategoryDrawer(cat)}
            onDeleteBudget={() => setDeleteTarget(activeBudget)}
          />
        </Suspense>
      )}

      {/* Category Detail Drawer */}
      {selectedCategory && (
        <Suspense fallback={null}>
          <BudgetCategoryDrawer
            open
            onClose={() => setSelectedCategory(null)}
            category={selectedCategory}
            limitAmount={
              activeBudget?.categories.find(
                (c) => c.category.toLowerCase() === (selectedCategory || '').toLowerCase()
              )?.limit_amount || 0
            }
            spentAmount={categorySpending[selectedCategory] || 0}
            prevMonthSpent={prevCategorySpending[selectedCategory] || 0}
            month={currentMonth}
            prevMonth={prevMonthKey}
            remainingDaysInMonth={dailyAllowance.remainingDays}
            transactions={monthTxns}
            loadingTransactions={loadingMonthTxns}
            onUpdateLimit={handleInlineCategoryLimitUpdate}
          />
        </Suspense>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Budget Plan"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? Category allocations will be permanently removed.`}
        confirmLabel="Delete Plan"
        danger
        onConfirm={handleDeleteConfirm}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Income Setup Modal */}
      {isIncomeModalOpen && (
        <Suspense fallback={null}>
          <IncomeSetupModal
            isOpen={isIncomeModalOpen}
            onClose={() => setIsIncomeModalOpen(false)}
            onSaved={() => loadBudgetData()}
            initialProfile={profile}
          />
        </Suspense>
      )}

      {/* Add Transaction Modal */}
      {isAddTxnOpen && (
        <Suspense fallback={null}>
          <AddTransactionModal
            isOpen={isAddTxnOpen}
            onClose={() => setIsAddTxnOpen(false)}
            onSaved={() => loadBudgetData()}
          />
        </Suspense>
      )}
    </div>
  );
}
