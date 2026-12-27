import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  Check,
  Loader2,
  Pencil,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge, ProgressBar } from '@/components/ui';
import { formatCurrency, formatDate } from '@/utils';
import { getCategoryMeta } from '@/utils/categoryTheme';
import { formatMonthLabel } from '@/utils/budgetAnalytics';
import type { Transaction } from '@/types';

interface BudgetCategoryDrawerProps {
  open: boolean;
  onClose: () => void;
  category: string | null;
  limitAmount: number;
  spentAmount: number;
  prevMonthSpent: number;
  month: string;
  prevMonth: string;
  remainingDaysInMonth: number;
  transactions: Transaction[];
  loadingTransactions: boolean;
  onUpdateLimit: (category: string, newLimit: number) => Promise<void>;
}

export function BudgetCategoryDrawer({
  open,
  onClose,
  category,
  limitAmount,
  spentAmount,
  prevMonthSpent,
  month,
  prevMonth,
  remainingDaysInMonth,
  transactions,
  loadingTransactions,
  onUpdateLimit,
}: BudgetCategoryDrawerProps) {
  const [draftLimit, setDraftLimit] = useState(String(limitAmount));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setDraftLimit(String(limitAmount));
    setSavedNotice(false);
    setSearch('');
  }, [category, limitAmount, open]);

  const catTxns = useMemo(() => {
    if (!category) return [];
    const q = search.trim().toLowerCase();
    return transactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.category.toLowerCase() === category.toLowerCase() &&
          (!q || t.description.toLowerCase().includes(q) || t.date.includes(q))
      )
      .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
  }, [transactions, category, search]);

  if (!category) return null;

  const meta = getCategoryMeta(category);
  const Icon = meta.icon;
  const remaining = Math.round((limitAmount - spentAmount) * 100) / 100;
  const isOver = remaining < 0;
  const isUnused = spentAmount === 0 && limitAmount > 0;
  const util = limitAmount > 0 ? (spentAmount / limitAmount) * 100 : spentAmount > 0 ? 100 : 0;

  const dailySafe =
    remaining > 0 && remainingDaysInMonth > 0
      ? Math.round((remaining / remainingDaysInMonth) * 100) / 100
      : 0;

  const momDelta = Math.round((spentAmount - prevMonthSpent) * 100) / 100;
  const momPct =
    prevMonthSpent > 0 ? Math.round(((spentAmount - prevMonthSpent) / prevMonthSpent) * 100) : null;

  let recommendation = '';
  if (isOver) {
    recommendation = `You exceeded ${category} by ${formatCurrency(Math.abs(remaining))}. Pause non-essential ${category} spends or rebalance your cap below.`;
  } else if (isUnused) {
    recommendation = `No ${category} spending recorded yet this month — ${formatCurrency(limitAmount)} remains fully available.`;
  } else if (util >= 85) {
    recommendation = `You have used ${Math.round(util)}% of your ${category} cap. Keeping daily spends under ${formatCurrency(dailySafe)}/day keeps you within limit.`;
  } else {
    recommendation =
      remainingDaysInMonth > 0
        ? `Healthy pace — up to ${formatCurrency(dailySafe)}/day remaining across the next ${remainingDaysInMonth} day(s).`
        : `${formatCurrency(remaining)} stayed under your ${category} limit for this month.`;
  }

  async function handleSaveLimit(e: React.FormEvent) {
    e.preventDefault();
    if (!category) return;
    const parsed = Number(draftLimit);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setSaving(true);
    try {
      await onUpdateLimit(category, Math.round(parsed));
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={category}
      subtitle={`${formatMonthLabel(month, 'long')} · ${catTxns.length} expense transaction(s)`}
      headerBadge={
        <Badge variant={isOver ? 'negative' : isUnused ? 'default' : util >= 85 ? 'warning' : 'positive'}>
          {isOver ? 'Over Limit' : isUnused ? 'Unused' : util >= 85 ? 'Near Cap' : 'On Track'}
        </Badge>
      }
    >
      <div className="space-y-5">
        {/* Category Hero Strip */}
        <div className="rounded-2xl border border-card-border bg-[var(--bg)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: meta.softBg, color: meta.color }}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-text-muted">Spent</p>
                <p className="text-xl font-bold tabular-nums text-text-primary">
                  {formatCurrency(spentAmount)}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-text-muted">
                {isOver ? 'Over by' : 'Remaining'}
              </p>
              <p
                className={`text-xl font-bold tabular-nums ${
                  isOver ? 'text-negative' : 'text-positive'
                }`}
              >
                {isOver ? `−${formatCurrency(Math.abs(remaining))}` : formatCurrency(remaining)}
              </p>
            </div>
          </div>

          <ProgressBar
            value={Math.min(100, util)}
            color={isOver ? 'bg-negative' : util >= 85 ? 'bg-warning' : 'bg-positive'}
            size="sm"
          />

          <div className="flex items-center justify-between text-[11px] text-text-secondary">
            <span>{Math.round(util)}% of {formatCurrency(limitAmount)} cap</span>
            {remainingDaysInMonth > 0 && remaining > 0 && (
              <span>Est. {formatCurrency(dailySafe)}/day left</span>
            )}
          </div>
        </div>

        {/* Previous-Period Comparison & Recommendation */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-card-border p-3.5 text-xs">
            <p className="text-[11px] text-text-muted">
              vs {formatMonthLabel(prevMonth, 'short')}
            </p>
            <div className="mt-1 flex items-center gap-1.5">
              {prevMonthSpent > 0 ? (
                <>
                  {momDelta > 0 ? (
                    <TrendingUp className="h-4 w-4 text-negative" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-positive" />
                  )}
                  <span
                    className={`font-bold tabular-nums ${
                      momDelta > 0 ? 'text-negative' : 'text-positive'
                    }`}
                  >
                    {momDelta >= 0 ? '+' : ''}
                    {formatCurrency(momDelta)}
                    {momPct !== null ? ` (${momPct >= 0 ? '+' : ''}${momPct}%)` : ''}
                  </span>
                </>
              ) : (
                <span className="font-medium text-text-secondary">No prior-month spend</span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-text-muted">
              Prior month: {formatCurrency(prevMonthSpent)}
            </p>
          </div>

          <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3.5 text-xs">
            <p className="text-[11px] font-semibold text-primary">Guidance</p>
            <p className="mt-1 leading-relaxed text-text-secondary">{recommendation}</p>
          </div>
        </div>

        {/* Inline Editable Category Limit */}
        <form
          onSubmit={handleSaveLimit}
          className="rounded-2xl border border-card-border p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
              <Pencil className="h-3.5 w-3.5 text-primary" />
              Edit {category} Monthly Cap
            </label>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-positive">
                <Check className="h-3.5 w-3.5" /> Limit updated
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">
                ₹
              </span>
              <input
                type="number"
                min={0}
                value={draftLimit}
                onChange={(e) => setDraftLimit(e.target.value)}
                className="input-field py-2 pl-7 text-xs font-bold tabular-nums"
              />
            </div>
            <button type="submit" disabled={saving} className="btn-primary py-2 px-4 text-xs">
              {saving ? 'Saving...' : 'Update Cap'}
            </button>
          </div>
        </form>

        {/* Filtered Category Transactions */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">
              {category} Transactions ({catTxns.length})
            </h3>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${category} transactions...`}
              className="input-field py-2 pl-8 text-xs"
            />
          </div>

          {loadingTransactions ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : catTxns.length === 0 ? (
            <p className="rounded-xl border border-card-border py-8 text-center text-xs text-text-muted">
              No {category} expenses recorded for {formatMonthLabel(month, 'short')}.
            </p>
          ) : (
            <ul className="divide-y divide-card-border rounded-2xl border border-card-border">
              {catTxns.map((tx) => (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-negative/10 text-negative">
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text-primary">{tx.description}</p>
                      <p className="text-[11px] text-text-muted">
                        {formatDate(tx.date, 'short')}
                        {tx.payment_method ? ` · ${tx.payment_method}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-text-primary">
                    −{formatCurrency(tx.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </SlideOverDrawer>
  );
}
