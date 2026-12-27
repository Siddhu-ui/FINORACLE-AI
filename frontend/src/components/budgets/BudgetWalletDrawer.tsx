import React, { useMemo, useState } from 'react';
import { Sliders, Trash2 } from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge, ProgressBar } from '@/components/ui';
import { formatCurrency, formatPercent } from '@/utils';
import { getCategoryMeta } from '@/utils/categoryTheme';
import {
  formatMonthLabel,
  summarizeAllocationBuckets,
  type DailyAllowanceResult,
} from '@/utils/budgetAnalytics';
import type { Budget } from '@/types';

interface BudgetWalletDrawerProps {
  open: boolean;
  onClose: () => void;
  budget: Budget;
  plannedIncome: number;
  recordedIncome: number;
  categorySpending: Record<string, number>;
  dailyAllowance: DailyAllowanceResult;
  hideBalances: boolean;
  onOpenCalculator: () => void;
  onSelectCategory: (category: string) => void;
  onDeleteBudget: () => void;
}

export function BudgetWalletDrawer({
  open,
  onClose,
  budget,
  plannedIncome,
  recordedIncome,
  categorySpending,
  dailyAllowance,
  hideBalances,
  onOpenCalculator,
  onSelectCategory,
  onDeleteBudget,
}: BudgetWalletDrawerProps) {
  const [tab, setTab] = useState<'overview' | 'health'>('overview');

  const mask = (v: string) => (hideBalances ? '₹•••••' : v);
  const buckets = useMemo(() => summarizeAllocationBuckets(budget.categories), [budget.categories]);
  const totalActual = useMemo(
    () => Object.values(categorySpending).reduce((s, v) => s + v, 0),
    [categorySpending]
  );
  const remaining = Math.round((budget.total_limit - totalActual) * 100) / 100;
  const util = budget.total_limit > 0 ? (totalActual / budget.total_limit) * 100 : 0;

  const rankedCategories = useMemo(() => {
    return budget.categories
      .map((c) => {
        const spent = categorySpending[c.category] || 0;
        const pct = c.limit_amount > 0 ? (spent / c.limit_amount) * 100 : spent > 0 ? 100 : 0;
        return { category: c.category, limit: c.limit_amount, spent, pct };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [budget.categories, categorySpending]);

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={budget.name}
      subtitle={`${formatMonthLabel(budget.month, 'long')} · ${formatPercent(util)} utilized`}
      accent="emerald"
      headerBadge={
        <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white">
          {remaining >= 0 ? 'Within Cap' : 'Over Cap'}
        </span>
      }
    >
      <div className="space-y-5">
        {/* Tabs */}
        <div
          role="tablist"
          className="flex gap-1 rounded-xl border border-card-border bg-[var(--bg)] p-1 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            onClick={() => setTab('overview')}
            className={`flex-1 rounded-lg py-2 font-semibold transition-colors ${
              tab === 'overview' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Wallet Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'health'}
            onClick={() => setTab('health')}
            className={`flex-1 rounded-lg py-2 font-semibold transition-colors ${
              tab === 'health' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Category Health ({rankedCategories.length})
          </button>
        </div>

        {tab === 'overview' ? (
          <div className="space-y-4">
            {/* Planned vs Recorded Income Clarity */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-card-border bg-[var(--bg)] p-3.5">
                <p className="text-[10px] font-semibold uppercase text-text-muted">Planned Income</p>
                <p className="mt-1 text-base font-bold tabular-nums text-text-primary">
                  {mask(formatCurrency(plannedIncome))}
                </p>
                <p className="mt-0.5 text-[11px] text-text-muted">Budget baseline</p>
              </div>
              <div className="rounded-xl border border-card-border bg-[var(--bg)] p-3.5">
                <p className="text-[10px] font-semibold uppercase text-text-muted">Recorded Income</p>
                <p className="mt-1 text-base font-bold tabular-nums text-positive">
                  {mask(formatCurrency(recordedIncome))}
                </p>
                <p className="mt-0.5 text-[11px] text-text-muted">Actual month inflows</p>
              </div>
            </div>

            {/* Bucket Split */}
            <div className="rounded-2xl border border-card-border p-4 space-y-2.5 text-xs">
              <p className="font-bold text-text-primary">Allocation Mix</p>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="text-[10px] uppercase text-text-muted">Essential</p>
                  <p className="mt-0.5 font-bold tabular-nums text-text-primary">
                    {mask(formatCurrency(buckets.essential))}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="text-[10px] uppercase text-text-muted">Discretionary</p>
                  <p className="mt-0.5 font-bold tabular-nums text-text-primary">
                    {mask(formatCurrency(buckets.discretionary))}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="text-[10px] uppercase text-primary">Savings / Inv</p>
                  <p className="mt-0.5 font-bold tabular-nums text-positive">
                    {mask(formatCurrency(buckets.investment))}
                  </p>
                </div>
              </div>
            </div>

            {/* Daily Allowance Transparent Formula */}
            <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-bold text-text-primary">Daily Spending Allowance</p>
                <Badge variant="primary">Estimate</Badge>
              </div>
              <p className="text-lg font-bold tabular-nums text-primary">
                {mask(formatCurrency(dailyAllowance.amountPerDay))}/day
              </p>
              <p className="text-[11px] leading-relaxed text-text-secondary">
                {dailyAllowance.explanation}
              </p>
            </div>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {rankedCategories.map((c) => {
              const meta = getCategoryMeta(c.category);
              const Icon = meta.icon;
              const isOver = c.spent > c.limit && c.limit > 0;
              return (
                <li key={c.category}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectCategory(c.category);
                    }}
                    className="w-full rounded-xl border border-card-border p-3 text-left transition-colors hover:border-primary/50 hover:bg-[var(--bg)]"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 font-semibold text-text-primary">
                        <span
                          className="flex h-6 w-6 items-center justify-center rounded-lg"
                          style={{ backgroundColor: meta.softBg, color: meta.color }}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        {c.category}
                      </span>
                      <span className="tabular-nums text-text-muted">
                        <strong className={isOver ? 'text-negative' : 'text-text-primary'}>
                          {mask(formatCurrency(c.spent))}
                        </strong>{' '}
                        / {mask(formatCurrency(c.limit))}
                      </span>
                    </div>
                    <ProgressBar
                      value={Math.min(100, c.pct)}
                      color={isOver ? 'bg-negative' : c.pct >= 85 ? 'bg-warning' : 'bg-positive'}
                      size="sm"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Drawer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-card-border pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onDeleteBudget();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-negative hover:bg-negative/10"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Plan
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCalculator();
            }}
            className="btn-primary py-2 px-4 text-xs inline-flex items-center gap-1.5"
          >
            <Sliders className="h-3.5 w-3.5" /> Open Budget Calculator
          </button>
        </div>
      </div>
    </SlideOverDrawer>
  );
}
