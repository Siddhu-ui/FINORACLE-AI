import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
} from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge } from '@/components/ui';
import { formatCurrency } from '@/utils';
import { getCategoryMeta } from '@/utils/categoryTheme';
import {
  ALLOCATION_PRESETS,
  buildPresetAllocationRows,
  formatMonthLabel,
  getPreviousMonthKey,
  summarizeAllocationBuckets,
  type AllocationPresetId,
} from '@/utils/budgetAnalytics';
import { EXPENSE_CATEGORIES, type Budget, type BudgetFormData } from '@/types';

interface CategoryRow {
  category: string;
  limit_amount: number;
}

interface BudgetCalculatorDrawerProps {
  open: boolean;
  onClose: () => void;
  month: string;
  editingBudget: Budget | null;
  allBudgets: Budget[];
  defaultIncome: number;
  defaultSavingsTargetPct: number;
  onSave: (payload: BudgetFormData, existingBudgetId?: string) => Promise<void>;
}

export function BudgetCalculatorDrawer({
  open,
  onClose,
  month,
  editingBudget,
  allBudgets,
  defaultIncome,
  defaultSavingsTargetPct,
  onSave,
}: BudgetCalculatorDrawerProps) {
  const [name, setName] = useState('');
  const [targetMonth, setTargetMonth] = useState(month);
  const [plannedIncome, setPlannedIncome] = useState<number>(0);
  const [savingsPct, setSavingsPct] = useState<number>(defaultSavingsTargetPct || 20);
  const [selectedPreset, setSelectedPreset] = useState<AllocationPresetId>('custom');
  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [pendingPresetConfirm, setPendingPresetConfirm] = useState<AllocationPresetId | null>(null);
  const [confirmCopyPrev, setConfirmCopyPrev] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevMonthKey = useMemo(() => getPreviousMonthKey(targetMonth), [targetMonth]);
  const previousBudget = useMemo(
    () => allBudgets.find((b) => b.month === prevMonthKey) || null,
    [allBudgets, prevMonthKey]
  );

  // Hydrate form whenever drawer opens
  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowPreview(false);
    setPendingPresetConfirm(null);
    setConfirmCopyPrev(false);

    if (editingBudget) {
      setName(editingBudget.name);
      setTargetMonth(editingBudget.month);
      const inc = editingBudget.planned_income && editingBudget.planned_income > 0
        ? editingBudget.planned_income
        : defaultIncome;
      setPlannedIncome(inc);
      const existingRows = editingBudget.categories.map((c) => ({
        category: c.category,
        limit_amount: Number(c.limit_amount) || 0,
      }));
      setRows(existingRows);
      setSelectedPreset('custom');
      const invSum = summarizeAllocationBuckets(existingRows).investment;
      setSavingsPct(inc > 0 && invSum > 0 ? Math.min(80, Math.round((invSum / inc) * 100)) : defaultSavingsTargetPct || 20);
    } else {
      setName(`Budget - ${formatMonthLabel(month, 'long')}`);
      setTargetMonth(month);
      setPlannedIncome(defaultIncome);
      setSavingsPct(defaultSavingsTargetPct || 20);
      setSelectedPreset('custom');
      setRows([
        { category: 'Housing', limit_amount: 0 },
        { category: 'Food', limit_amount: 0 },
        { category: 'Groceries', limit_amount: 0 },
        { category: 'Transportation', limit_amount: 0 },
        { category: 'Utilities', limit_amount: 0 },
        { category: 'Savings', limit_amount: 0 },
      ]);
    }
  }, [open, editingBudget, month, defaultIncome, defaultSavingsTargetPct]);

  const buckets = useMemo(() => summarizeAllocationBuckets(rows), [rows]);
  const savingsRupees = useMemo(
    () => (plannedIncome > 0 ? Math.round((plannedIncome * savingsPct) / 100) : 0),
    [plannedIncome, savingsPct]
  );

  // Avoid double-counting: if user already allocated Savings/Investments rows inside categories,
  // compare total category caps directly against plannedIncome; otherwise show unallocated vs income.
  const unallocated = Math.round((plannedIncome - buckets.total) * 100) / 100;
  const isOverAllocated = plannedIncome > 0 && unallocated < 0;

  function handleSavingsPctChange(nextPct: number) {
    const clamped = Math.max(0, Math.min(80, Math.round(nextPct)));
    setSavingsPct(clamped);
    setSelectedPreset('custom');
    if (plannedIncome > 0) {
      const targetAmt = Math.round((plannedIncome * clamped) / 100);
      syncSavingsCategoryRow(targetAmt);
    }
  }

  function handleSavingsRupeesChange(nextRupees: number) {
    const safe = Math.max(0, nextRupees);
    if (plannedIncome > 0) {
      setSavingsPct(Math.min(80, Math.round((safe / plannedIncome) * 100)));
    }
    setSelectedPreset('custom');
    syncSavingsCategoryRow(Math.round(safe));
  }

  function syncSavingsCategoryRow(amount: number) {
    setRows((prev) => {
      const idx = prev.findIndex((r) => getCategoryMeta(r.category).bucket === 'investment');
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], limit_amount: amount };
        return next;
      }
      return prev;
    });
  }

  function requestApplyPreset(presetId: AllocationPresetId) {
    if (presetId === 'custom') {
      setSelectedPreset('custom');
      setPendingPresetConfirm(null);
      return;
    }
    const hasNonZero = rows.some((r) => r.limit_amount > 0);
    if (hasNonZero && editingBudget) {
      setPendingPresetConfirm(presetId);
      return;
    }
    applyPresetNow(presetId);
  }

  function applyPresetNow(presetId: AllocationPresetId) {
    const preset = ALLOCATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPreset(presetId);
    setSavingsPct(preset.savingsPct);
    setRows(buildPresetAllocationRows(plannedIncome, presetId));
    setPendingPresetConfirm(null);
  }

  function applyCopyPreviousBudget() {
    if (!previousBudget) return;
    if (previousBudget.planned_income && previousBudget.planned_income > 0) {
      setPlannedIncome(previousBudget.planned_income);
    }
    setRows(
      previousBudget.categories.map((c) => ({
        category: c.category,
        limit_amount: Number(c.limit_amount) || 0,
      }))
    );
    setSelectedPreset('custom');
    setConfirmCopyPrev(false);
  }

  function handleReset() {
    if (editingBudget) {
      setPlannedIncome(
        editingBudget.planned_income && editingBudget.planned_income > 0
          ? editingBudget.planned_income
          : defaultIncome
      );
      setRows(
        editingBudget.categories.map((c) => ({
          category: c.category,
          limit_amount: Number(c.limit_amount) || 0,
        }))
      );
    } else {
      setRows((prev) => prev.map((r) => ({ ...r, limit_amount: 0 })));
    }
    setSelectedPreset('custom');
    setShowPreview(false);
    setError(null);
  }

  function updateRowAmount(idx: number, raw: string) {
    const parsed = parseFloat(raw);
    const val = isNaN(parsed) ? 0 : Math.max(0, parsed);
    setSelectedPreset('custom');
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], limit_amount: val };
      return next;
    });
  }

  function updateRowPercent(idx: number, raw: string) {
    const parsed = parseFloat(raw);
    const pct = isNaN(parsed) ? 0 : Math.max(0, Math.min(100, parsed));
    const val = plannedIncome > 0 ? Math.round((plannedIncome * pct) / 100) : 0;
    setSelectedPreset('custom');
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], limit_amount: val };
      return next;
    });
  }

  function addCategory(catName: string) {
    if (catName && rows.some((r) => r.category.toLowerCase() === catName.toLowerCase())) return;
    setRows((prev) => [...prev, { category: catName, limit_amount: 0 }]);
  }

  async function handleSave() {
    setError(null);
    if (!name.trim()) {
      setError('Please enter a budget plan name.');
      return;
    }
    const valid = rows.filter((r) => r.category.trim().length > 0);
    if (valid.length === 0) {
      setError('Add at least one category allocation.');
      return;
    }

    const totalLimit = valid.reduce((s, r) => s + r.limit_amount, 0);
    const payload: BudgetFormData = {
      name: name.trim(),
      month: targetMonth,
      planned_income: plannedIncome,
      total_limit: totalLimit,
      categories: valid.map((r) => ({
        category: r.category.trim(),
        limit_amount: r.limit_amount,
      })),
    };

    setSubmitting(true);
    try {
      await onSave(payload, editingBudget?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save budget.');
    } finally {
      setSubmitting(false);
    }
  }

  const pctOfIncome = (amt: number) =>
    plannedIncome > 0 ? Math.round((amt / plannedIncome) * 1000) / 10 : 0;

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={editingBudget ? 'Interactive Budget Calculator' : 'Build Monthly Budget Plan'}
      subtitle={`Synchronize planned income, savings targets, and category caps for ${formatMonthLabel(targetMonth, 'short')}`}
      accent="emerald"
      headerBadge={
        <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white">
          {rows.length} categories
        </span>
      }
    >
      <div className="space-y-5">
        {error && (
          <div className="rounded-xl border border-negative/30 bg-negative/10 p-3 text-xs text-negative">
            {error}
          </div>
        )}

        {/* Plan Name & Month + Copy Previous Month */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Plan Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field py-2 text-xs font-medium"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Month
            </label>
            <input
              type="month"
              value={targetMonth}
              onChange={(e) => setTargetMonth(e.target.value)}
              className="input-field py-2 text-xs font-medium"
            />
          </div>
        </div>

        {/* Copy Previous Month Confirmation */}
        {previousBudget && (
          <div className="rounded-xl border border-card-border bg-[var(--bg)] p-3 text-xs">
            {!confirmCopyPrev ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">
                  Found plan from <strong>{formatMonthLabel(prevMonthKey, 'short')}</strong> (
                  {formatCurrency(previousBudget.total_limit)})
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmCopyPrev(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Previous Month</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-text-primary">
                  Replace current draft rows with {formatMonthLabel(prevMonthKey, 'short')} limits?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={applyCopyPreviousBudget}
                    className="btn-primary py-1 px-3 text-[11px]"
                  >
                    Confirm Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCopyPrev(false)}
                    className="btn-secondary py-1 px-2.5 text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Planned Monthly Income & Synced Savings Target (% <-> ₹) */}
        <section className="rounded-2xl border border-card-border bg-[var(--bg)] p-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Planned Monthly Income (₹)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">
                  ₹
                </span>
                <input
                  type="number"
                  min={0}
                  value={plannedIncome || ''}
                  onChange={(e) => setPlannedIncome(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="e.g. 50000"
                  className="input-field py-2 pl-7 text-xs font-bold tabular-nums"
                />
              </div>
              <p className="mt-1 text-[10px] text-text-muted">
                Planning baseline — distinct from recorded transactions.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Savings Target (% ↔ ₹)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={80}
                    aria-label="Savings target percentage"
                    value={savingsPct}
                    onChange={(e) => handleSavingsPctChange(Number(e.target.value) || 0)}
                    className="input-field py-2 pr-6 text-xs font-semibold tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-text-muted">
                    %
                  </span>
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-text-muted">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={0}
                    aria-label="Savings target rupees"
                    value={savingsRupees || ''}
                    onChange={(e) => handleSavingsRupeesChange(Number(e.target.value) || 0)}
                    className="input-field py-2 pl-6 text-xs font-semibold tabular-nums"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Allocation Bucket Summary */}
          <div className="grid grid-cols-3 gap-2 border-t border-card-border pt-3 text-xs">
            <div className="rounded-xl bg-[var(--card)] p-2.5 border border-card-border">
              <p className="text-[10px] font-semibold uppercase text-text-muted">Essential</p>
              <p className="mt-0.5 font-bold tabular-nums text-text-primary">
                {formatCurrency(buckets.essential)}
              </p>
              <p className="text-[10px] text-text-muted">{pctOfIncome(buckets.essential)}%</p>
            </div>
            <div className="rounded-xl bg-[var(--card)] p-2.5 border border-card-border">
              <p className="text-[10px] font-semibold uppercase text-text-muted">Discretionary</p>
              <p className="mt-0.5 font-bold tabular-nums text-text-primary">
                {formatCurrency(buckets.discretionary)}
              </p>
              <p className="text-[10px] text-text-muted">{pctOfIncome(buckets.discretionary)}%</p>
            </div>
            <div className="rounded-xl bg-[var(--card)] p-2.5 border border-card-border">
              <p className="text-[10px] font-semibold uppercase text-primary">Savings / Inv</p>
              <p className="mt-0.5 font-bold tabular-nums text-positive">
                {formatCurrency(buckets.investment)}
              </p>
              <p className="text-[10px] text-text-muted">{pctOfIncome(buckets.investment)}%</p>
            </div>
          </div>
        </section>

        {/* Editable Allocation Preset Templates (never auto-overwrites saved budgets) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
              <Sliders className="h-3.5 w-3.5 text-primary" />
              Optional Planning Presets
            </span>
            <span className="text-[10px] text-text-muted">Editable templates</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ALLOCATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => requestApplyPreset(preset.id)}
                className={`rounded-xl border p-2.5 text-left transition-all ${
                  selectedPreset === preset.id
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-card-border bg-[var(--card)] text-text-secondary hover:border-primary/45'
                }`}
              >
                <p className="text-xs font-bold text-text-primary">{preset.name}</p>
                <p className="mt-0.5 text-[10px] font-semibold text-primary">{preset.ratioLabel}</p>
              </button>
            ))}
          </div>

          {pendingPresetConfirm && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 p-2.5 text-xs">
              <span className="text-text-primary">
                Apply template to draft limits? Your saved budget stays unchanged until you click Save.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPresetNow(pendingPresetConfirm)}
                  className="btn-primary py-1 px-2.5 text-[11px]"
                >
                  Apply Template
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPresetConfirm(null)}
                  className="btn-secondary py-1 px-2.5 text-[11px]"
                >
                  Keep Current
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Category Limits Editor with Synced ₹ and % Inputs */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-text-primary">Category Limits</span>
            <button
              type="button"
              onClick={() => addCategory('')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Custom Row
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATEGORIES.map((cat) => {
              const exists = rows.some((r) => r.category.toLowerCase() === cat.toLowerCase());
              return (
                <button
                  key={cat}
                  type="button"
                  disabled={exists}
                  onClick={() => addCategory(cat)}
                  className={`rounded-lg border px-2 py-0.5 text-[11px] transition-colors ${
                    exists
                      ? 'cursor-not-allowed border-card-border bg-[var(--bg)] text-text-muted opacity-45'
                      : 'border-card-border bg-[var(--card)] text-text-secondary hover:border-primary hover:text-primary'
                  }`}
                >
                  + {cat}
                </button>
              );
            })}
          </div>

          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {rows.map((row, idx) => {
              const meta = getCategoryMeta(row.category);
              const Icon = meta.icon;
              const pct = plannedIncome > 0 ? Math.round((row.limit_amount / plannedIncome) * 100) : 0;
              return (
                <div
                  key={`${idx}-${row.category}`}
                  className="flex items-center gap-2 rounded-xl border border-card-border bg-[var(--card)] p-2"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: meta.softBg, color: meta.color }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <input
                    type="text"
                    value={row.category}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) => {
                        const next = [...prev];
                        next[idx] = { ...next[idx], category: val };
                        return next;
                      });
                    }}
                    placeholder="Category"
                    className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-text-primary focus:outline-none"
                  />
                  <div className="relative w-24 shrink-0">
                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-text-muted">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      aria-label={`${row.category || 'Category'} limit in rupees`}
                      value={row.limit_amount || ''}
                      onChange={(e) => updateRowAmount(idx, e.target.value)}
                      placeholder="0"
                      className="input-field py-1 pl-5 pr-2 text-right text-xs font-semibold tabular-nums"
                    />
                  </div>
                  {plannedIncome > 0 && (
                    <div className="relative w-16 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`${row.category || 'Category'} percentage of income`}
                        value={pct || ''}
                        onChange={(e) => updateRowPercent(idx, e.target.value)}
                        placeholder="0"
                        className="input-field py-1 pl-2 pr-5 text-right text-xs tabular-nums"
                      />
                      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-text-muted">
                        %
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${row.category || 'category'}`}
                    className="p-1 text-text-muted hover:text-negative"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live Remaining Unallocated & Over-Allocation Warning */}
        <div
          className={`rounded-2xl border p-3.5 text-xs ${
            isOverAllocated
              ? 'border-negative/35 bg-negative/[0.06]'
              : 'border-primary/25 bg-primary/[0.04]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-text-secondary">Total Allocated: </span>
              <strong className="tabular-nums text-text-primary">{formatCurrency(buckets.total)}</strong>
            </div>
            {plannedIncome > 0 && (
              <div>
                <span className="text-text-secondary">
                  {isOverAllocated ? 'Over-allocated by: ' : 'Unallocated Balance: '}
                </span>
                <strong
                  className={`tabular-nums ${isOverAllocated ? 'text-negative' : 'text-positive'}`}
                >
                  {formatCurrency(Math.abs(unallocated))}
                </strong>
              </div>
            )}
          </div>
          {isOverAllocated && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-negative">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Your category limits exceed planned monthly income ({formatCurrency(plannedIncome)}).
                Trim discretionary caps or increase planned income.
              </span>
            </p>
          )}
        </div>

        {/* Preview Before Saving */}
        {showPreview && (
          <div className="rounded-2xl border border-card-border bg-[var(--bg)] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-text-primary">Preview Before Saving</span>
              <Badge variant="primary">{formatMonthLabel(targetMonth, 'short')}</Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <p className="text-text-secondary">
                Planned Income: <strong className="text-text-primary">{formatCurrency(plannedIncome)}</strong>
              </p>
              <p className="text-text-secondary">
                Total Caps: <strong className="text-text-primary">{formatCurrency(buckets.total)}</strong>
              </p>
              <p className="text-text-secondary">
                Essential + Discretionary:{' '}
                <strong className="text-text-primary">
                  {formatCurrency(buckets.essential + buckets.discretionary)}
                </strong>
              </p>
              <p className="text-text-secondary">
                Reserved Savings/Inv:{' '}
                <strong className="text-positive">{formatCurrency(buckets.investment)}</strong>
              </p>
            </div>
          </div>
        )}

        {/* Footer Actions: Reset, Preview, Cancel, Save */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-card-border pt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="btn-ghost px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="btn-ghost px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Eye className="h-3.5 w-3.5" /> {showPreview ? 'Hide Preview' : 'Preview'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-secondary py-2 px-3.5 text-xs">
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSave()}
              className="btn-primary py-2 px-4 text-xs inline-flex items-center gap-1.5"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>{editingBudget ? 'Save Changes' : 'Save Budget'}</span>
            </button>
          </div>
        </div>
      </div>
    </SlideOverDrawer>
  );
}
