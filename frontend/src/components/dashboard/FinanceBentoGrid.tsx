import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Pencil,
  X,
} from 'lucide-react';
import { Card, ProgressBar } from '@/components/ui';
import { formatCurrency, formatDate, formatPercent } from '@/utils';
import { computeSavingsAnalytics, getCashFlowStatus } from '@/utils/dashboardAnalytics';
import type { DashboardData } from '@/types';

type FinanceBentoGridProps = {
  data: DashboardData;
  periodLabel: string;
  savingsTarget?: number;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
  onSaveSavingsTarget?: (nextTarget: number) => Promise<void> | void;
  onExploreCashFlow?: () => void;
  onViewSavings?: () => void;
  onAddTransaction: () => void;
  onOpenTransactions: () => void;
  onOpenBudgets: () => void;
  onOpenGoals: () => void;
  onConfigureIncome: () => void;
};

const tooltipStyle = {
  contentStyle: {
    background: 'var(--card)',
    border: '1px solid var(--card-border)',
    borderRadius: '8px',
    fontSize: '12px',
    color: 'var(--text-primary)',
  },
  labelStyle: { color: 'var(--text-secondary)' },
};

function formatAxisInr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}₹${abs}`;
}

function TileHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3.5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function FinanceBentoGrid({
  data,
  periodLabel,
  savingsTarget,
  hideBalances = false,
  onToggleHideBalances,
  onSaveSavingsTarget,
  onExploreCashFlow,
  onViewSavings,
  onAddTransaction,
  onOpenTransactions,
  onOpenBudgets,
  onOpenGoals,
  onConfigureIncome,
}: FinanceBentoGridProps) {
  const effectiveTarget = savingsTarget ?? data.savings_rate_target ?? 20;
  const [editingTarget, setEditingTarget] = useState(false);
  const [draftTarget, setDraftTarget] = useState(String(effectiveTarget));
  const [savingTarget, setSavingTarget] = useState(false);

  useEffect(() => {
    setDraftTarget(String(effectiveTarget));
  }, [effectiveTarget]);

  const isWeekly = data.income_vs_expenses_granularity === 'weekly';
  const topCategories = data.spending_by_category.slice(0, 7);

  const cashFlowStatus = useMemo(() => getCashFlowStatus(data), [data]);
  const savingsSummary = useMemo(
    () => computeSavingsAnalytics([], data, effectiveTarget),
    [data, effectiveTarget]
  );

  const mask = (formatted: string) => (hideBalances ? '₹•••••' : formatted);

  async function commitInlineTarget() {
    const parsed = Number(draftTarget);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 80) {
      setDraftTarget(String(effectiveTarget));
      setEditingTarget(false);
      return;
    }
    const rounded = Math.round(parsed);
    setSavingTarget(true);
    try {
      await onSaveSavingsTarget?.(rounded);
      setEditingTarget(false);
    } finally {
      setSavingTarget(false);
    }
  }

  const savingsStatusPillClass =
    savingsSummary.status === 'on_target'
      ? 'bg-positive/10 text-positive border-positive/20'
      : savingsSummary.status === 'deficit'
        ? 'bg-negative/10 text-negative border-negative/20'
        : savingsSummary.status === 'below_target'
          ? 'bg-warning/10 text-warning border-warning/20'
          : 'bg-background-secondary text-text-muted border-card-border';

  const savingsRateColorClass =
    savingsSummary.status === 'on_target'
      ? 'text-positive'
      : savingsSummary.status === 'deficit'
        ? 'text-negative'
        : 'text-text-primary';

  const cashFlowStatusPillClass =
    cashFlowStatus.tone === 'positive'
      ? 'bg-emerald-300/20 text-emerald-50 border-emerald-200/30'
      : cashFlowStatus.tone === 'negative'
        ? 'bg-rose-400/25 text-rose-50 border-rose-200/35'
        : cashFlowStatus.tone === 'warning'
          ? 'bg-amber-300/25 text-amber-50 border-amber-200/35'
          : 'bg-white/15 text-white/90 border-white/20';

  return (
    <div className="space-y-4 min-w-0 w-full" role="region" aria-label="Financial overview">
      {/* Row 1: Compact, balanced hero strip (Virtual Banking Card + Clean Savings Card + Preserved Spending Allocation) */}
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12 items-stretch">
        {/* 1. Net Cash Flow — Premium Emerald-Gradient Virtual Banking Card */}
        <div
          onClick={() => onExploreCashFlow?.()}
          className="group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-[#0B6E4F] via-[#159B72] to-[#0A4D3B] p-5 text-white shadow-[0_12px_32px_rgba(13,122,89,0.22)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_rgba(13,122,89,0.28)] md:col-span-2 xl:col-span-5 cursor-pointer"
        >
          {/* Subtle geometric card pattern (Apple Wallet / Revolut / CRED inspired) */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 h-56 w-56 text-white/[0.08]"
            viewBox="0 0 220 220"
            fill="none"
          >
            <circle cx="130" cy="90" r="88" stroke="currentColor" strokeWidth="1.25" />
            <circle cx="130" cy="90" r="62" stroke="currentColor" strokeWidth="1" />
            <circle cx="130" cy="90" r="36" stroke="currentColor" strokeWidth="1" />
            <path d="M12 180 L208 24" stroke="currentColor" strokeWidth="0.9" strokeDasharray="4 6" />
          </svg>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-full bg-emerald-300/15 blur-2xl"
          />

          {/* Top Bar: Label, Status & Visibility Toggle */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-100/90">
                Net cash flow
              </p>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${cashFlowStatusPillClass}`}
              >
                {cashFlowStatus.label}
              </span>
            </div>

            {onToggleHideBalances && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleHideBalances();
                }}
                aria-label={hideBalances ? 'Show balances' : 'Hide balances'}
                title={hideBalances ? 'Show balances' : 'Hide balances'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/12 text-emerald-50 backdrop-blur-sm transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {hideBalances ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </div>

          {/* Center Hero Figure */}
          <div className="relative z-10 my-4">
            <p className="text-3xl font-bold tracking-tight tabular-nums text-white sm:text-[34px]">
              {mask(`${data.net_cash_flow >= 0 ? '+' : ''}${formatCurrency(data.net_cash_flow)}`)}
            </p>
            <p className="mt-1 text-xs text-emerald-50/80">
              Recorded income minus expenses · {periodLabel}
              {typeof data.period_transaction_count === 'number' && data.period_transaction_count > 0
                ? ` (${data.period_transaction_count} txns)`
                : ''}
            </p>
          </div>

          {/* Bottom Split: Income / Expenses + Explore Details CTA */}
          <div className="relative z-10 flex flex-wrap items-end justify-between gap-3 border-t border-white/15 pt-3.5">
            <div className="flex items-center gap-5 sm:gap-6">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-100/75">
                  Income
                </p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-white">
                  {mask(formatCurrency(data.total_income))}
                </p>
              </div>
              <div className="h-7 w-px bg-white/15" aria-hidden="true" />
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-100/75">
                  Expenses
                </p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-white">
                  {mask(formatCurrency(data.total_expenses))}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onExploreCashFlow?.();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/25 group-hover:translate-x-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <span>Explore Details</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 2. Savings Rate — Clean Minimalist White Financial Card */}
        <Card
          className="group relative flex min-w-0 flex-col justify-between p-5 transition-all duration-200 hover:border-primary/50 hover:shadow-md md:col-span-1 xl:col-span-3 cursor-pointer"
          onClick={() => {
            if (!editingTarget) onViewSavings?.();
          }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                Savings rate
              </p>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${savingsStatusPillClass}`}
              >
                {savingsSummary.statusLabel}
              </span>
            </div>

            <p className={`mt-3 text-3xl font-bold tabular-nums tracking-tight ${savingsRateColorClass}`}>
              {savingsSummary.displayRateText}
            </p>

            {/* Inline Editable Target */}
            <div
              className="mt-2 flex items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {editingTarget ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-text-muted">Target</span>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    aria-label="Edit savings rate target percentage"
                    value={draftTarget}
                    onChange={(e) => setDraftTarget(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitInlineTarget();
                      if (e.key === 'Escape') {
                        setDraftTarget(String(effectiveTarget));
                        setEditingTarget(false);
                      }
                    }}
                    className="w-14 rounded-lg border border-primary bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold tabular-nums text-text-primary focus:outline-none"
                    autoFocus
                  />
                  <span className="text-xs font-semibold text-text-muted">%</span>
                  <button
                    type="button"
                    disabled={savingTarget}
                    onClick={() => void commitInlineTarget()}
                    aria-label="Save savings target"
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-white hover:bg-primary-hover"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftTarget(String(effectiveTarget));
                      setEditingTarget(false);
                    }}
                    aria-label="Cancel target edit"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-card-border text-text-muted hover:text-text-primary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingTarget(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-card-border bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-text-secondary transition-colors hover:border-primary/50 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title="Edit your target savings rate"
                >
                  <span>Target: {effectiveTarget}%</span>
                  <Pencil className="h-2.5 w-2.5 text-text-muted" aria-hidden="true" />
                </button>
              )}
            </div>

            <p className="mt-2.5 text-xs leading-snug text-text-secondary line-clamp-2">
              {savingsSummary.shortInsight}
            </p>
          </div>

          <div
            className="mt-4 flex items-center justify-between gap-2 border-t border-card-border pt-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onConfigureIncome}
              className="truncate font-medium text-text-muted underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              title="Planned monthly income"
            >
              {data.planned_monthly_income > 0
                ? `${mask(formatCurrency(data.planned_monthly_income))}/mo`
                : 'Set income'}
            </button>

            <button
              type="button"
              onClick={() => onViewSavings?.()}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            >
              <span>View Savings</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          </div>
        </Card>

        {/* 3. Spending Allocation — Preserved Compact Card (aligned height with Hero & Savings cards) */}
        <Card className="flex min-w-0 flex-col justify-between p-5 md:col-span-1 xl:col-span-4">
          <TileHeading title="Spending allocation" subtitle="Recorded expenses by category" />
          {data.spending_by_category.length ? (
            <div className="flex min-w-0 items-center gap-4">
              <div
                className="h-32 w-32 shrink-0"
                role="img"
                aria-label={`Spending allocation across ${data.spending_by_category.length} categories`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.spending_by_category}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {data.spending_by_category.map((item) => (
                        <Cell key={item.category} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip {...tooltipStyle} formatter={(value: number) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul
                className="max-h-36 w-full min-w-0 space-y-1.5 overflow-y-auto pr-1"
                aria-label="Spending categories"
              >
                {data.spending_by_category.map((item) => (
                  <li key={item.category} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 text-text-secondary">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.category}</span>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-text-primary">
                      {item.percentage}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex min-h-32 flex-col items-center justify-center text-center">
              <p className="text-xs text-text-muted">No expenses recorded for this period.</p>
              <button
                type="button"
                onClick={onAddTransaction}
                className="mt-2.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              >
                Record an expense
              </button>
            </div>
          )}
        </Card>
      </div>

      {/* Existing Analytics & Ledger Bento Grid (Preserved, zero extra charts added) */}
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Row 2 (2 + 2 = 4 cols) */}
        <Card className="min-w-0 p-5 md:col-span-2 xl:col-span-2">
          <TileHeading
            title="Income and expenses"
            subtitle={isWeekly ? 'Weekly totals from your recorded statement' : 'Monthly totals from recorded transactions'}
          />
          {data.income_vs_expenses.length ? (
            <div className="h-56 min-w-0" role="img" aria-label="Monthly income and expense trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.income_vs_expenses} barGap={6} barCategoryGap="24%">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatAxisInr} width={52} />
                  <Tooltip {...tooltipStyle} formatter={(value: number) => formatCurrency(value)} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                  <Bar dataKey="income" name="Income" fill="var(--positive)" radius={[6, 6, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                  <Bar dataKey="expenses" name="Expenses" fill="var(--negative)" radius={[6, 6, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-56 items-center justify-center text-xs text-text-muted">
              No transaction history available for this period.
            </div>
          )}
        </Card>

        <Card className="min-w-0 p-5 md:col-span-2 xl:col-span-2">
          <TileHeading
            title="Expenses by category"
            subtitle={`Top spending categories in ₹ · ${periodLabel}`}
          />
          {topCategories.length ? (
            <div className="h-56 min-w-0" role="img" aria-label="Category expense bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCategories} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" horizontal={false} />
                  <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatAxisInr} />
                  <YAxis type="category" dataKey="category" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} width={96} />
                  <Tooltip {...tooltipStyle} formatter={(value: number) => [formatCurrency(value), 'Spent']} />
                  <Bar dataKey="amount" name="Spent" radius={[0, 6, 6, 0]} barSize={18} isAnimationActive={false}>
                    {topCategories.map((item) => (
                      <Cell key={item.category} fill={item.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-56 items-center justify-center text-xs text-text-muted">
              No categorized expenses recorded for this period.
            </div>
          )}
        </Card>

        {/* Row 3 (Full width 4 cols when multi-point trend exists) */}
        {data.savings_trend.length > 1 && (
          <Card className="min-w-0 p-5 md:col-span-2 xl:col-span-4">
            <TileHeading
              title="Savings trend"
              subtitle={isWeekly ? 'Weekly net cash flow surplus/deficit from recorded transactions' : 'Monthly surplus from recorded income and expenses'}
            />
            <div className="h-44 min-w-0" role="img" aria-label="Monthly savings trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.savings_trend}>
                  <defs>
                    <linearGradient id="financeSavings" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--primary)" stopOpacity={0.22} /><stop offset="95%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatAxisInr} width={54} />
                  <Tooltip {...tooltipStyle} formatter={(value: number) => formatCurrency(value)} />
                  <Area type="monotone" dataKey="savings" name="Net Cash Flow" stroke="var(--primary)" fill="url(#financeSavings)" strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        {/* Row 4 (2 + 1 + 1 = 4 cols) */}
        <Card className="min-w-0 p-5 md:col-span-2">
          <TileHeading
            title="Recent transactions"
            subtitle="Latest records in your ledger"
            action={<button type="button" onClick={onOpenTransactions} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">View all <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></button>}
          />
          {data.recent_transactions.length ? (
            <ul className="divide-y divide-card-border" aria-label="Recent financial transactions">
              {data.recent_transactions.slice(0, 5).map((transaction) => (
                <li key={transaction.id} className="flex min-w-0 items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${transaction.type === 'income' ? 'bg-positive/10 text-positive' : 'bg-negative/10 text-negative'}`} aria-hidden="true">
                      {transaction.type === 'income' ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-text-primary">{transaction.description}</p>
                      <p className="truncate text-[11px] text-text-muted">{transaction.category} · {formatDate(transaction.date, 'short')}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 text-xs font-semibold tabular-nums ${transaction.type === 'income' ? 'text-positive' : 'text-text-primary'}`}>
                    {transaction.type === 'income' ? '+' : '−'}{mask(formatCurrency(transaction.amount))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex min-h-32 flex-col items-center justify-center text-center">
              <p className="text-xs text-text-muted">No transactions recorded yet.</p>
              <button type="button" onClick={onAddTransaction} className="mt-3 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">
                Add your first transaction
              </button>
            </div>
          )}
        </Card>

        <Card className="min-w-0 p-5">
          <TileHeading
            title="Budget pacing"
            subtitle={data.total_budget_allocated > 0 ? `${formatPercent(data.budget_utilization)} of total budget used` : 'No budget configured'}
            action={<button type="button" onClick={onOpenBudgets} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">Manage <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></button>}
          />
          {data.category_budgets.length ? (
            <ul className="space-y-3.5" aria-label="Budget category progress">
              {data.category_budgets.slice(0, 4).map((category) => {
                const exceeded = category.utilization > 100;
                return (
                  <li key={category.category}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-text-primary">{category.category}</span>
                      <span className="shrink-0 tabular-nums text-text-muted">
                        <span className={exceeded ? 'font-semibold text-negative' : 'text-text-primary'}>
                          {mask(formatCurrency(category.spent))}
                        </span>{' '}
                        / {mask(formatCurrency(category.limit))}
                      </span>
                    </div>
                    <ProgressBar value={category.utilization} color={exceeded ? 'bg-negative' : category.utilization > 80 ? 'bg-warning' : 'bg-positive'} size="sm" />
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex min-h-32 flex-col items-center justify-center text-center">
              <p className="text-xs text-text-muted">Set category limits to track spending against your budget.</p>
              <button type="button" onClick={onOpenBudgets} className="mt-3 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">
                Set a budget
              </button>
            </div>
          )}
        </Card>

        <Card className="min-w-0 p-5">
          <TileHeading
            title="Savings goals"
            subtitle="Progress from your saved goals"
            action={<button type="button" onClick={onOpenGoals} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">View goals <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></button>}
          />
          {data.active_goals.length ? (
            <ul className="space-y-3.5" aria-label="Active savings goals">
              {data.active_goals.slice(0, 3).map((goal) => {
                const progress = Math.min(100, (goal.current_amount / goal.target_amount) * 100);
                return (
                  <li key={goal.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-text-primary">{goal.title}</span>
                      <span className="shrink-0 text-text-muted">{progress.toFixed(0)}%</span>
                    </div>
                    <ProgressBar value={progress} color="bg-positive" size="sm" />
                    <p className="mt-1 text-right text-[11px] tabular-nums text-text-muted">
                      {mask(formatCurrency(goal.current_amount))} of {mask(formatCurrency(goal.target_amount))}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex min-h-32 flex-col items-center justify-center text-center">
              <p className="text-xs text-text-muted">No active savings goals yet.</p>
              <button type="button" onClick={onOpenGoals} className="mt-3 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">
                Create a goal
              </button>
            </div>
          )}
        </Card>

        {/* Optional Full-Width Row (4 cols): Financial insights */}
        {data.insights.length > 0 && (
          <Card className="min-w-0 p-5 md:col-span-2 xl:col-span-4">
            <TileHeading title="Financial insights" subtitle="Based on your recorded activity" />
            <ul className="grid gap-3 md:grid-cols-2" aria-label="Financial insights">
              {data.insights.map((insight, index) => (
                <li key={`${insight.title}-${index}`} className={`flex items-start gap-3 rounded-xl border p-3 ${insight.type === 'warning' ? 'border-warning/25 bg-warning/10' : insight.type === 'positive' ? 'border-positive/25 bg-positive/10' : 'border-primary/25 bg-primary/10'}`}>
                  {insight.type === 'warning' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden="true" />}
                  <div className="text-xs"><p className="font-semibold text-text-primary">{insight.title}</p><p className="mt-1 text-text-secondary">{insight.message}</p></div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
