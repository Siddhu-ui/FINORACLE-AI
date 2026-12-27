import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  ExternalLink,
  FlaskConical,
  Loader2,
  Repeat,
  RotateCcw,
  Search,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge } from '@/components/ui';
import { formatCurrency, formatDate } from '@/utils';
import {
  computeCashFlowAnalytics,
  getCashFlowStatus,
  simulateExpenseReduction,
} from '@/utils/dashboardAnalytics';
import type { DashboardData, Transaction } from '@/types';

type CashFlowTab = 'overview' | 'merchants' | 'leaks' | 'whatif' | 'history';

interface NetCashFlowDrawerProps {
  open: boolean;
  onClose: () => void;
  data: DashboardData;
  transactions: Transaction[];
  loadingTransactions: boolean;
  periodLabel: string;
  hideBalances: boolean;
  onOpenTransactionsPage: () => void;
  onOpenScenariosPage: () => void;
}

const TABS: { id: CashFlowTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'merchants', label: 'Merchants' },
  { id: 'leaks', label: 'Recurring' },
  { id: 'whatif', label: 'What-If' },
  { id: 'history', label: 'History' },
];

export function NetCashFlowDrawer({
  open,
  onClose,
  data,
  transactions,
  loadingTransactions,
  periodLabel,
  hideBalances,
  onOpenTransactionsPage,
  onOpenScenariosPage,
}: NetCashFlowDrawerProps) {
  const [activeTab, setActiveTab] = useState<CashFlowTab>('overview');
  const [categoryCuts, setCategoryCuts] = useState<Record<string, number>>({});
  const [historySearch, setHistorySearch] = useState('');
  const [historyType, setHistoryType] = useState<'all' | 'income' | 'expense'>('all');
  const [historyCategory, setHistoryCategory] = useState('');

  const mask = (v: string) => (hideBalances ? '₹•••••' : v);

  const status = useMemo(() => getCashFlowStatus(data), [data]);
  const analytics = useMemo(
    () => computeCashFlowAnalytics(transactions, data, periodLabel),
    [transactions, data, periodLabel]
  );

  const monthsCovered = useMemo(() => {
    const months = new Set(transactions.map((t) => t.date.slice(0, 7)).filter((m) => m.length === 7));
    return Math.max(1, months.size);
  }, [transactions]);

  const simulation = useMemo(
    () => simulateExpenseReduction(data, categoryCuts, monthsCovered),
    [data, categoryCuts, monthsCovered]
  );

  const hasActiveSimulation = Object.values(categoryCuts).some((v) => v > 0);

  const historyCategories = useMemo(
    () => Array.from(new Set(transactions.map((t) => t.category))).sort(),
    [transactions]
  );

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (historyType !== 'all' && tx.type !== historyType) return false;
        if (historyCategory && tx.category !== historyCategory) return false;
        if (!q) return true;
        return (
          tx.description.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q) ||
          tx.date.includes(q)
        );
      })
      .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
  }, [transactions, historySearch, historyType, historyCategory]);

  const filteredHistoryNet = useMemo(() => {
    return filteredHistory.reduce(
      (acc, tx) => (tx.type === 'income' ? acc + tx.amount : acc - tx.amount),
      0
    );
  }, [filteredHistory]);

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Net Cash Flow Details"
      subtitle={`${periodLabel} · ${analytics.transactionCount} recorded transaction(s)`}
      accent="emerald"
      headerBadge={
        <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
          {status.label}
        </span>
      }
    >
      <div className="space-y-5">
        {/* Compact Hero Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--bg)] p-3.5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Net Flow
            </p>
            <p
              className={`mt-1 text-base font-bold tabular-nums sm:text-lg ${
                data.net_cash_flow >= 0 ? 'text-positive' : 'text-negative'
              }`}
            >
              {mask(`${data.net_cash_flow >= 0 ? '+' : ''}${formatCurrency(data.net_cash_flow)}`)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Income
            </p>
            <p className="mt-1 text-base font-bold tabular-nums text-positive sm:text-lg">
              {mask(formatCurrency(data.total_income))}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Expenses
            </p>
            <p className="mt-1 text-base font-bold tabular-nums text-negative sm:text-lg">
              {mask(formatCurrency(data.total_expenses))}
            </p>
          </div>
        </div>

        {/* Accessible Tab Bar */}
        <div
          role="tablist"
          aria-label="Net cash flow analysis tabs"
          className="flex gap-1 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-1 no-scrollbar"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {loadingTransactions && transactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              Loading your period transactions...
            </p>
          </div>
        ) : (
          <>
            {/* TAB 1: Overview & Personalized Money Story */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Your Money Story
                    </h3>
                    <Badge variant="default">Actual Data</Badge>
                  </div>
                  <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {analytics.storyBullets.map((line, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--card-border)] p-3.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Avg daily spend</p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[var(--text-primary)]">
                      {mask(formatCurrency(analytics.avgDailySpend))}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Across {analytics.activeSpendDays} active spend day(s)
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--card-border)] p-3.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Transaction mix</p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[var(--text-primary)]">
                      {analytics.incomeCount} in · {analytics.expenseCount} out
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {analytics.spanDays > 0 ? `${analytics.spanDays}-day recorded span` : periodLabel}
                    </p>
                  </div>
                </div>

                {(analytics.largestExpense || analytics.largestInflow) && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {analytics.largestInflow && (
                      <div className="rounded-xl border border-positive/20 bg-positive/[0.04] p-3.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-positive">
                          <span>Largest Inflow</span>
                          <TrendingUp className="h-3.5 w-3.5" />
                        </div>
                        <p className="mt-1 text-sm font-bold tabular-nums text-positive">
                          +{mask(formatCurrency(analytics.largestInflow.amount))}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {analytics.largestInflow.description} ·{' '}
                          {formatDate(analytics.largestInflow.date, 'short')}
                        </p>
                      </div>
                    )}

                    {analytics.largestExpense && (
                      <div className="rounded-xl border border-negative/20 bg-negative/[0.04] p-3.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-negative">
                          <span>Largest Expense</span>
                          <TrendingDown className="h-3.5 w-3.5" />
                        </div>
                        <p className="mt-1 text-sm font-bold tabular-nums text-negative">
                          −{mask(formatCurrency(analytics.largestExpense.amount))}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {analytics.largestExpense.description} ·{' '}
                          {formatDate(analytics.largestExpense.date, 'short')}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Top Merchants & Spending Behaviour */}
            {activeTab === 'merchants' && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-[var(--card-border)] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Store className="h-4 w-4 text-primary" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                        Top Merchants & Payees
                      </h3>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)]">By total outflow</span>
                  </div>

                  {analytics.topMerchants.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                      No expense transactions recorded in this period.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {analytics.topMerchants.map((m) => (
                        <li key={m.merchant} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[var(--text-primary)]">
                                {m.merchant}
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)]">
                                {m.category} · {m.count}x · avg {mask(formatCurrency(m.avgAmount))}
                              </p>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <p className="font-bold text-[var(--text-primary)]">
                                {mask(formatCurrency(m.total))}
                              </p>
                              <p className="text-[10px] text-[var(--text-muted)]">{m.sharePercent}%</p>
                            </div>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
                            <div
                              className="h-full rounded-full bg-primary transition-all"
                              style={{ width: `${Math.min(100, Math.max(4, m.sharePercent))}%` }}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Spending Behaviour Breakdown */}
                <section className="rounded-2xl border border-[var(--card-border)] p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Spending Behaviour
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-[var(--bg)] p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">Weekday Spend</p>
                      <p className="mt-1 font-bold tabular-nums text-[var(--text-primary)]">
                        {mask(formatCurrency(analytics.behaviour.weekdayTotal))}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {analytics.behaviour.weekdayShare}% of outflows
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--bg)] p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">Weekend Spend</p>
                      <p className="mt-1 font-bold tabular-nums text-[var(--text-primary)]">
                        {mask(formatCurrency(analytics.behaviour.weekendTotal))}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {analytics.behaviour.weekendShare}% of outflows
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--bg)] p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">Peak Spend Day</p>
                      <p className="mt-1 font-bold text-[var(--text-primary)]">
                        {analytics.behaviour.peakDayName || '—'}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {analytics.behaviour.peakDayName
                          ? mask(formatCurrency(analytics.behaviour.peakDayTotal))
                          : 'No expenses yet'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--bg)] p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">Small Spends (≤ ₹200)</p>
                      <p className="mt-1 font-bold tabular-nums text-[var(--text-primary)]">
                        {mask(formatCurrency(analytics.behaviour.smallSpendTotal))}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {analytics.behaviour.smallSpendCount} micro-payments
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 3: Recurring Payments & Potential Money Leaks */}
            {activeTab === 'leaks' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-primary/20 bg-primary/[0.04] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  Detected strictly from merchants appearing <strong>2 or more times</strong> in your{' '}
                  {periodLabel} transactions.
                </div>

                {analytics.recurringAndLeaks.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--card-border)] p-8 text-center">
                    <Repeat className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
                    <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                      No recurring charges or repeat leaks detected
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Merchants charged repeatedly across your transactions will appear here automatically.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {analytics.recurringAndLeaks.map((item) => (
                      <li
                        key={item.merchant}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--card-border)] p-3.5"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                              item.kind === 'recurring'
                                ? 'bg-primary/10 text-primary'
                                : 'bg-warning/15 text-warning'
                            }`}
                          >
                            {item.kind === 'recurring' ? (
                              <Repeat className="h-4 w-4" />
                            ) : (
                              <AlertTriangle className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                {item.merchant}
                              </p>
                              <Badge variant={item.kind === 'recurring' ? 'primary' : 'warning'}>
                                {item.kind === 'recurring' ? 'Recurring' : 'Repeat Leak'}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                              {item.category} · {item.reason}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-xs font-bold text-negative">
                            {mask(formatCurrency(item.total))}
                          </p>
                          <p className="text-[10px] text-[var(--text-muted)]">
                            ~{mask(formatCurrency(item.estimatedMonthly))}/mo
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* TAB 4: Interactive What-If Expense Reduction Simulation */}
            {activeTab === 'whatif' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Expense Reduction Simulator
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="primary">Simulated Preview</Badge>
                    {hasActiveSimulation && (
                      <button
                        type="button"
                        onClick={() => setCategoryCuts({})}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-primary"
                      >
                        <RotateCcw className="h-3 w-3" /> Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Actual vs Simulated Comparison */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--bg)] p-3.5">
                    <span className="inline-block rounded-md bg-[var(--card)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] border border-[var(--card-border)]">
                      Actual
                    </span>
                    <p className="mt-2 text-xs text-[var(--text-muted)]">Net Cash Flow</p>
                    <p
                      className={`text-base font-bold tabular-nums ${
                        simulation.actualNet >= 0 ? 'text-positive' : 'text-negative'
                      }`}
                    >
                      {mask(
                        `${simulation.actualNet >= 0 ? '+' : ''}${formatCurrency(simulation.actualNet)}`
                      )}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Expenses: {mask(formatCurrency(simulation.actualExpenses))}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Savings rate:{' '}
                      {simulation.actualSavingsRate !== null
                        ? `${simulation.actualSavingsRate.toFixed(1)}%`
                        : 'No income'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-primary/35 bg-primary/[0.05] p-3.5">
                    <span className="inline-block rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Simulated
                    </span>
                    <p className="mt-2 text-xs text-[var(--text-muted)]">Projected Net Flow</p>
                    <p
                      className={`text-base font-bold tabular-nums ${
                        simulation.simulatedNet >= 0 ? 'text-positive' : 'text-negative'
                      }`}
                    >
                      {mask(
                        `${simulation.simulatedNet >= 0 ? '+' : ''}${formatCurrency(simulation.simulatedNet)}`
                      )}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      Saved: <strong className="text-positive">+{mask(formatCurrency(simulation.periodReductionAmount))}</strong>
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      New rate:{' '}
                      <strong>
                        {simulation.simulatedSavingsRate !== null
                          ? `${simulation.simulatedSavingsRate.toFixed(1)}%`
                          : 'No income'}
                      </strong>
                    </p>
                  </div>
                </div>

                {simulation.periodReductionAmount > 0 && (
                  <div className="rounded-xl border border-positive/25 bg-positive/[0.06] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                    Simulated annualized impact:{' '}
                    <strong className="text-positive">
                      +{mask(formatCurrency(simulation.annualImpact))}/year
                    </strong>{' '}
                    ({mask(formatCurrency(simulation.monthlyReductionEstimate))}/mo saved). Does not modify
                    your recorded ledger.
                  </div>
                )}

                {/* Real Category Sliders */}
                {data.spending_by_category.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                    Record expenses first to simulate category reductions.
                  </p>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-[var(--card-border)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Adjust category reduction targets (%)
                    </p>
                    {data.spending_by_category.slice(0, 6).map((cat) => {
                      const cutPct = categoryCuts[cat.category] || 0;
                      const savedAmt = Math.round(cat.amount * (cutPct / 100) * 100) / 100;
                      return (
                        <div key={cat.category} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[var(--text-primary)]">
                              {cat.category}{' '}
                              <span className="text-[11px] text-[var(--text-muted)]">
                                ({mask(formatCurrency(cat.amount))})
                              </span>
                            </span>
                            <span className="tabular-nums font-semibold text-primary">
                              −{cutPct}%{' '}
                              {savedAmt > 0 && (
                                <span className="text-positive">
                                  (saves {mask(formatCurrency(savedAmt))})
                                </span>
                              )}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={50}
                            step={5}
                            aria-label={`Reduce ${cat.category} spending percentage`}
                            value={cutPct}
                            onChange={(e) =>
                              setCategoryCuts((prev) => ({
                                ...prev,
                                [cat.category]: Number(e.target.value),
                              }))
                            }
                            className="w-full accent-[var(--primary)] cursor-pointer"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenScenariosPage();
                  }}
                  className="btn-secondary flex w-full items-center justify-center gap-2 py-2.5 text-xs"
                >
                  <span>Open Full What-If Simulator</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* TAB 5: Filtered Transaction History */}
            {activeTab === 'history' && (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search description, merchant, date..."
                      className="input-field py-2 pl-8 text-xs"
                    />
                  </div>
                  <select
                    aria-label="Filter history by category"
                    value={historyCategory}
                    onChange={(e) => setHistoryCategory(e.target.value)}
                    className="select-field py-2 text-xs sm:w-36"
                  >
                    <option value="">All Categories</option>
                    {historyCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1 rounded-lg border border-[var(--card-border)] p-0.5 text-[11px]">
                    {(['all', 'income', 'expense'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setHistoryType(t)}
                        className={`rounded-md px-2.5 py-1 font-medium capitalize transition-colors ${
                          historyType === t
                            ? 'bg-primary text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t === 'all' ? 'All' : t === 'income' ? 'Inflows' : 'Outflows'}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                    {filteredHistory.length} items · Net{' '}
                    <strong className={filteredHistoryNet >= 0 ? 'text-positive' : 'text-negative'}>
                      {mask(
                        `${filteredHistoryNet >= 0 ? '+' : ''}${formatCurrency(filteredHistoryNet)}`
                      )}
                    </strong>
                  </span>
                </div>

                {filteredHistory.length === 0 ? (
                  <p className="rounded-xl border border-[var(--card-border)] py-8 text-center text-xs text-[var(--text-muted)]">
                    No matching transactions for this filter.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--card-border)] rounded-2xl border border-[var(--card-border)]">
                    {filteredHistory.slice(0, 60).map((tx) => (
                      <li
                        key={tx.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              tx.type === 'income'
                                ? 'bg-positive/10 text-positive'
                                : 'bg-negative/10 text-negative'
                            }`}
                          >
                            {tx.type === 'income' ? (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--text-primary)]">
                              {tx.description}
                            </p>
                            <p className="truncate text-[11px] text-[var(--text-muted)]">
                              {tx.category} · {formatDate(tx.date, 'short')}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${
                            tx.type === 'income' ? 'text-positive' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '−'}
                          {mask(formatCurrency(tx.amount))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTransactionsPage();
                  }}
                  className="btn-secondary flex w-full items-center justify-center gap-2 py-2.5 text-xs"
                >
                  <span>Open Full Transactions Ledger</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </SlideOverDrawer>
  );
}
