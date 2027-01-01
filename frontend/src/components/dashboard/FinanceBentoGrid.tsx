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
  Pencil,
  X,
} from 'lucide-react';
import { ProgressBar } from '@/components/ui';
import {
  ChartContainer,
  EmeraldWalletCard,
  FrostedCard,
  PREMIUM_CHART_TOOLTIP,
} from '@/components/ui/fintech';
import { formatCurrency, formatDate, formatPercent } from '@/utils';
import { getConsistentCategoryColor } from '@/utils/categoryTheme';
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

  // Ensure consistent category colors across donut and category bar chart
  const coloredCategories = useMemo(
    () =>
      data.spending_by_category.map((item) => ({
        ...item,
        color: getConsistentCategoryColor(item.category),
      })),
    [data.spending_by_category]
  );
  const topCategories = coloredCategories.slice(0, 7);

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

  return (
    <div className="space-y-4 min-w-0 w-full" role="region" aria-label="Financial overview">
      {/* Row 1: Hero strip — Emerald Virtual Banking Card + Frosted Savings Card + Preserved Spending Allocation */}
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12 items-stretch">
        <EmeraldWalletCard
          label="Net cash flow"
          statusLabel={cashFlowStatus.label}
          statusTone={cashFlowStatus.tone}
          amount={data.net_cash_flow}
          signedAmount
          subtitle={`Recorded income minus expenses · ${periodLabel}${
            typeof data.period_transaction_count === 'number' && data.period_transaction_count > 0
              ? ` (${data.period_transaction_count} txns)`
              : ''
          }`}
          metrics={[
            { label: 'Income', value: formatCurrency(data.total_income) },
            { label: 'Expenses', value: formatCurrency(data.total_expenses) },
          ]}
          actionLabel="Explore Details"
          onAction={onExploreCashFlow}
          hideBalances={hideBalances}
          onToggleHideBalances={onToggleHideBalances}
          className="md:col-span-2 xl:col-span-5"
        />

        {/* 2. Savings Rate — Clean Frosted White Financial Card */}
        <FrostedCard
          interactive={!editingTarget}
          onClick={() => {
            if (!editingTarget) onViewSavings?.();
          }}
          className="group flex flex-col justify-between md:col-span-1 xl:col-span-3"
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
        </FrostedCard>

        {/* 3. Spending Allocation — Preserved Compact Frosted Card */}
        <FrostedCard className="flex flex-col justify-between md:col-span-1 xl:col-span-4">
          <TileHeading title="Spending allocation" subtitle="Recorded expenses by category" />
          {coloredCategories.length ? (
            <div className="flex min-w-0 items-center gap-4">
              <div
                className="h-32 w-32 shrink-0"
                role="img"
                aria-label={`Spending allocation across ${coloredCategories.length} categories`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={coloredCategories}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={2.5}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {coloredCategories.map((item) => (
                        <Cell key={item.category} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip {...PREMIUM_CHART_TOOLTIP} formatter={(value: number) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul
                className="max-h-36 w-full min-w-0 space-y-1.5 overflow-y-auto pr-1"
                aria-label="Spending categories"
              >
                {coloredCategories.map((item) => (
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
        </FrostedCard>
      </div>

      {/* Upgraded Recharts & Ledger Bento Grid */}
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Row 2: Gradient-filled Rounded Bar Charts */}
        <ChartContainer
          title="Income and expenses"
          subtitle={isWeekly ? 'Weekly totals from your recorded statement' : 'Monthly totals from recorded transactions'}
          className="md:col-span-2 xl:col-span-2"
        >
          {data.income_vs_expenses.length ? (
            <div className="h-56 min-w-0" role="img" aria-label="Monthly income and expense trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.income_vs_expenses} barGap={6} barCategoryGap="24%">
                  <defs>
                    <linearGradient id="finIncomeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#159B72" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#0D7A59" stopOpacity={0.72} />
                    </linearGradient>
                    <linearGradient id="finExpenseGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E06D63" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#C74B41" stopOpacity={0.72} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" stroke="var(--card-border)" strokeOpacity={0.7} vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatAxisInr} width={52} />
                  <Tooltip {...PREMIUM_CHART_TOOLTIP} formatter={(value: number) => formatCurrency(value)} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar dataKey="income" name="Income" fill="url(#finIncomeGrad)" radius={[7, 7, 2, 2]} maxBarSize={34} isAnimationActive={false} />
                  <Bar dataKey="expenses" name="Expenses" fill="url(#finExpenseGrad)" radius={[7, 7, 2, 2]} maxBarSize={34} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-56 items-center justify-center text-xs text-text-muted">
              No transaction history available for this period.
            </div>
          )}
        </ChartContainer>

        <ChartContainer
          title="Expenses by category"
          subtitle={`Top spending categories in ₹ · ${periodLabel}`}
          className="md:col-span-2 xl:col-span-2"
        >
          {topCategories.length ? (
            <div className="h-56 min-w-0" role="img" aria-label="Category expense bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCategories} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="var(--card-border)" strokeOpacity={0.7} horizontal={false} />
                  <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatAxisInr} />
                  <YAxis type="category" dataKey="category" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} width={96} />
                  <Tooltip {...PREMIUM_CHART_TOOLTIP} formatter={(value: number) => [formatCurrency(value), 'Spent']} />
                  <Bar dataKey="amount" name="Spent" radius={[2, 7, 7, 2]} barSize={18} isAnimationActive={false}>
                    {topCategories.map((item) => (
                      <Cell key={item.category} fill={item.color} fillOpacity={0.88} />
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
        </ChartContainer>

        {/* Row 3: Smooth Translucent Area Chart (only when multi-point trend exists) */}
        {data.savings_trend.length > 1 && (
          <ChartContainer
            title="Savings trend"
            subtitle={isWeekly ? 'Weekly net cash flow surplus/deficit from recorded transactions' : 'Monthly surplus from recorded income and expenses'}
            className="md:col-span-2 xl:col-span-4"
          >
            <div className="h-44 min-w-0" role="img" aria-label="Monthly savings trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.savings_trend}>
                  <defs>
                    <linearGradient id="financeSavings" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#159B72" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#159B72" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" stroke="var(--card-border)" strokeOpacity={0.7} vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatAxisInr} width={54} />
                  <Tooltip {...PREMIUM_CHART_TOOLTIP} formatter={(value: number) => formatCurrency(value)} />
                  <Area type="monotone" dataKey="savings" name="Net Cash Flow" stroke="#159B72" fill="url(#financeSavings)" strokeWidth={2.25} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        )}

        {/* Row 4 (2 + 1 + 1 = 4 cols) */}
        <FrostedCard className="md:col-span-2">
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
        </FrostedCard>

        <FrostedCard>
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
        </FrostedCard>

        <FrostedCard>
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
        </FrostedCard>

        {/* Optional Full-Width Row (4 cols): Financial insights */}
        {data.insights.length > 0 && (
          <FrostedCard className="md:col-span-2 xl:col-span-4">
            <TileHeading title="Financial insights" subtitle="Based on your recorded activity" />
            <ul className="grid gap-3 md:grid-cols-2" aria-label="Financial insights">
              {data.insights.map((insight, index) => (
                <li key={`${insight.title}-${index}`} className={`flex items-start gap-3 rounded-xl border p-3 ${insight.type === 'warning' ? 'border-warning/25 bg-warning/10' : insight.type === 'positive' ? 'border-positive/25 bg-positive/10' : 'border-primary/25 bg-primary/10'}`}>
                  {insight.type === 'warning' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden="true" />}
                  <div className="text-xs"><p className="font-semibold text-text-primary">{insight.title}</p><p className="mt-1 text-text-secondary">{insight.message}</p></div>
                </li>
              ))}
            </ul>
          </FrostedCard>
        )}
      </div>
    </div>
  );
}
