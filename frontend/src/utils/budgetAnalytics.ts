/**
 * Pure, deterministic Budget Management & Daily Allowance analytics engine.
 * Grounded strictly in real budget plans and authenticated transactions.
 * Avoids double-counting reserved savings/investment allocations in daily spending caps.
 */
import type { Budget } from '@/types';
import { formatCurrency } from '@/utils';
import { getCategoryMeta } from '@/utils/categoryTheme';

export type BudgetPeriodRelation = 'past' | 'current' | 'future';

export interface DailyAllowanceResult {
  amountPerDay: number;
  remainingSpendablePool: number;
  spendableBudgetLimit: number;
  spendableActualSpent: number;
  reservedSavingsAllocated: number;
  remainingDays: number;
  daysInMonth: number;
  periodRelation: BudgetPeriodRelation;
  status: 'active' | 'exhausted' | 'past' | 'future' | 'no_budget';
  statusLabel: string;
  explanation: string;
}

export interface SmartBudgetInsight {
  severity: 'negative' | 'warning' | 'positive' | 'info';
  title: string;
  message: string;
  category?: string;
}

export type AllocationPresetId = 'balanced' | 'student' | 'savings_focused' | 'custom';

export interface AllocationPreset {
  id: AllocationPresetId;
  name: string;
  ratioLabel: string;
  description: string;
  essentialPct: number;
  discretionaryPct: number;
  savingsPct: number;
}

export const ALLOCATION_PRESETS: AllocationPreset[] = [
  {
    id: 'balanced',
    name: 'Balanced',
    ratioLabel: '50 / 30 / 20',
    description: '50% essentials, 30% discretionary lifestyle, 20% savings & investments.',
    essentialPct: 50,
    discretionaryPct: 30,
    savingsPct: 20,
  },
  {
    id: 'student',
    name: 'Student',
    ratioLabel: '60 / 25 / 15',
    description: '60% hostel/food/commute/education, 25% flexible spends, 15% savings.',
    essentialPct: 60,
    discretionaryPct: 25,
    savingsPct: 15,
  },
  {
    id: 'savings_focused',
    name: 'Savings Focused',
    ratioLabel: '50 / 20 / 30',
    description: '50% core living needs, 20% discretionary, 30% wealth building & reserves.',
    essentialPct: 50,
    discretionaryPct: 20,
    savingsPct: 30,
  },
  {
    id: 'custom',
    name: 'Custom',
    ratioLabel: 'Your rules',
    description: 'Fine-tune every category cap and savings target manually.',
    essentialPct: 50,
    discretionaryPct: 30,
    savingsPct: 20,
  },
];

export function getPreviousMonthKey(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(yearMonth: string, style: 'short' | 'long' = 'long'): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', {
    month: style === 'short' ? 'short' : 'long',
    year: 'numeric',
  });
}

function isReservedSavingsCategory(category: string): boolean {
  return getCategoryMeta(category).bucket === 'investment';
}

/**
 * Compute daily spending allowance accurately for current, past, future, and exhausted months.
 * Excludes reserved Savings / Investments budget categories from the daily spending pool
 * so committed savings/investments are never double-counted as spendable daily cash.
 */
export function computeDailySpendingAllowance(
  budget: Budget | null,
  categorySpending: Record<string, number>,
  targetMonth: string,
  referenceDate: Date = new Date()
): DailyAllowanceResult {
  const [year, month] = targetMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;

  let periodRelation: BudgetPeriodRelation = 'current';
  if (year < refYear || (year === refYear && month < refMonth)) {
    periodRelation = 'past';
  } else if (year > refYear || (year === refYear && month > refMonth)) {
    periodRelation = 'future';
  }

  if (!budget || budget.total_limit <= 0) {
    return {
      amountPerDay: 0,
      remainingSpendablePool: 0,
      spendableBudgetLimit: 0,
      spendableActualSpent: 0,
      reservedSavingsAllocated: 0,
      remainingDays: periodRelation === 'past' ? 0 : periodRelation === 'future' ? daysInMonth : Math.max(1, daysInMonth - referenceDate.getDate() + 1),
      daysInMonth,
      periodRelation,
      status: 'no_budget',
      statusLabel: 'No Budget',
      explanation: 'Create a monthly budget plan to estimate your safe daily spending allowance.',
    };
  }

  // Separate spendable categories vs reserved savings/investment categories (avoid double counting)
  let spendableLimit = 0;
  let reservedSavingsAllocated = 0;
  const reservedCatNames = new Set<string>();

  for (const cat of budget.categories) {
    if (isReservedSavingsCategory(cat.category)) {
      reservedSavingsAllocated += Number(cat.limit_amount) || 0;
      reservedCatNames.add(cat.category.toLowerCase());
    } else {
      spendableLimit += Number(cat.limit_amount) || 0;
    }
  }

  // If the entire budget consists solely of investment/savings or has no categories array, fall back to total_limit
  if (spendableLimit === 0 && budget.categories.length === 0) {
    spendableLimit = budget.total_limit;
  }

  // Sum actual spending excluding reserved savings/investment transactions
  let spendableSpent = 0;
  for (const [catName, spent] of Object.entries(categorySpending)) {
    if (reservedCatNames.has(catName.toLowerCase()) || isReservedSavingsCategory(catName)) {
      continue;
    }
    spendableSpent += Number(spent) || 0;
  }

  const remainingPool = Math.round((spendableLimit - spendableSpent) * 100) / 100;

  if (periodRelation === 'past') {
    return {
      amountPerDay: 0,
      remainingSpendablePool: remainingPool,
      spendableBudgetLimit: round2(spendableLimit),
      spendableActualSpent: round2(spendableSpent),
      reservedSavingsAllocated: round2(reservedSavingsAllocated),
      remainingDays: 0,
      daysInMonth,
      periodRelation,
      status: 'past',
      statusLabel: 'Month Ended',
      explanation:
        remainingPool >= 0
          ? `Month closed with ${formatCurrency(remainingPool)} unused spending budget across ${daysInMonth} days.`
          : `Month closed ${formatCurrency(Math.abs(remainingPool))} over your spendable cap.`,
    };
  }

  if (periodRelation === 'future') {
    const perDay = spendableLimit > 0 ? round2(spendableLimit / daysInMonth) : 0;
    return {
      amountPerDay: perDay,
      remainingSpendablePool: round2(spendableLimit),
      spendableBudgetLimit: round2(spendableLimit),
      spendableActualSpent: round2(spendableSpent),
      reservedSavingsAllocated: round2(reservedSavingsAllocated),
      remainingDays: daysInMonth,
      daysInMonth,
      periodRelation,
      status: 'future',
      statusLabel: 'Upcoming Estimate',
      explanation: `${formatCurrency(spendableLimit)} spendable budget ÷ ${daysInMonth} days${
        reservedSavingsAllocated > 0 ? ` (excludes ${formatCurrency(reservedSavingsAllocated)} reserved savings)` : ''
      }.`,
    };
  }

  // Current month: remaining eligible days including today
  const remainingDays = Math.max(1, daysInMonth - referenceDate.getDate() + 1);

  if (remainingPool <= 0) {
    return {
      amountPerDay: 0,
      remainingSpendablePool: remainingPool,
      spendableBudgetLimit: round2(spendableLimit),
      spendableActualSpent: round2(spendableSpent),
      reservedSavingsAllocated: round2(reservedSavingsAllocated),
      remainingDays,
      daysInMonth,
      periodRelation,
      status: 'exhausted',
      statusLabel: 'Budget Exhausted',
      explanation:
        remainingPool < 0
          ? `Spending cap exceeded by ${formatCurrency(Math.abs(remainingPool))} with ${remainingDays} day(s) left.`
          : `Spendable cap fully utilized with ${remainingDays} day(s) left in this month.`,
    };
  }

  const amountPerDay = round2(remainingPool / remainingDays);
  return {
    amountPerDay,
    remainingSpendablePool: remainingPool,
    spendableBudgetLimit: round2(spendableLimit),
    spendableActualSpent: round2(spendableSpent),
    reservedSavingsAllocated: round2(reservedSavingsAllocated),
    remainingDays,
    daysInMonth,
    periodRelation,
    status: 'active',
    statusLabel: `${remainingDays}d Left`,
    explanation: `${formatCurrency(remainingPool)} remaining ÷ ${remainingDays} day${remainingDays === 1 ? '' : 's'} (incl. today)${
      reservedSavingsAllocated > 0 ? ` · excludes ${formatCurrency(reservedSavingsAllocated)} reserved` : ''
    }.`,
  };
}

/**
 * Selects strictly ONE highest-priority contextual budget insight grounded in real numbers.
 * Zero AI API calls.
 */
export function selectTopBudgetInsight(
  budget: Budget | null,
  categorySpending: Record<string, number>,
  plannedIncome: number
): SmartBudgetInsight | null {
  if (!budget) return null;

  const totalAllocated = budget.total_limit;
  const totalActual = Object.values(categorySpending).reduce((s, v) => s + v, 0);

  // Priority 1: Breached category limits
  const breached = budget.categories
    .map((c) => {
      const spent = categorySpending[c.category] || 0;
      const over = spent - c.limit_amount;
      return { category: c.category, spent, limit: c.limit_amount, over };
    })
    .filter((x) => x.limit > 0 && x.over > 0)
    .sort((a, b) => b.over - a.over);

  if (breached.length > 0) {
    const top = breached[0];
    const extra = breached.length > 1 ? ` (+${breached.length - 1} other category breached)` : '';
    return {
      severity: 'negative',
      title: `${top.category} exceeded its limit by ${formatCurrency(top.over)}`,
      message: `Spent ${formatCurrency(top.spent)} against your ${formatCurrency(top.limit)} cap${extra}. Tap ${top.category} to inspect transactions or adjust its limit.`,
      category: top.category,
    };
  }

  // Priority 2: Over-allocated vs planned income
  if (plannedIncome > 0 && totalAllocated > plannedIncome) {
    const diff = round2(totalAllocated - plannedIncome);
    return {
      severity: 'warning',
      title: `Budget over-allocated by ${formatCurrency(diff)}`,
      message: `Your category caps (${formatCurrency(totalAllocated)}) exceed your planned income (${formatCurrency(plannedIncome)}). Open the Budget Calculator to rebalance.`,
    };
  }

  // Priority 3: Excessive "Other" allocation (> 30% of budget or actual spend)
  const otherCat = budget.categories.find((c) => c.category.toLowerCase() === 'other');
  const otherShareBudget =
    otherCat && totalAllocated > 0 ? (otherCat.limit_amount / totalAllocated) * 100 : 0;
  const otherSpent = categorySpending['Other'] || 0;
  const otherShareSpend = totalActual > 0 ? (otherSpent / totalActual) * 100 : 0;

  if (otherShareBudget >= 30 || otherShareSpend >= 30) {
    const pct = Math.round(Math.max(otherShareBudget, otherShareSpend));
    return {
      severity: 'warning',
      title: `High "Other" category share (${pct}%)`,
      message: `Splitting "Other" (${formatCurrency(Math.max(otherCat?.limit_amount || 0, otherSpent))}) into specific categories like Food, Shopping, or Utilities gives sharper spending control.`,
      category: 'Other',
    };
  }

  // Priority 4: Approaching cap (>= 85% utilized)
  const nearLimit = budget.categories
    .map((c) => {
      const spent = categorySpending[c.category] || 0;
      const pct = c.limit_amount > 0 ? (spent / c.limit_amount) * 100 : 0;
      return { category: c.category, spent, limit: c.limit_amount, pct };
    })
    .filter((x) => x.pct >= 85 && x.pct <= 100)
    .sort((a, b) => b.pct - a.pct);

  if (nearLimit.length > 0) {
    const top = nearLimit[0];
    return {
      severity: 'warning',
      title: `${top.category} is at ${Math.round(top.pct)}% of its cap`,
      message: `${formatCurrency(Math.max(0, top.limit - top.spent))} remaining in ${top.category} (${formatCurrency(top.spent)} of ${formatCurrency(top.limit)} used).`,
      category: top.category,
    };
  }

  // Priority 5: Healthy pacing summary
  const util = totalAllocated > 0 ? (totalActual / totalAllocated) * 100 : 0;
  const remaining = Math.max(0, totalAllocated - totalActual);
  return {
    severity: 'positive',
    title: totalActual === 0 ? 'Budget plan ready for tracking' : `On track · ${util.toFixed(0)}% utilized`,
    message:
      totalActual === 0
        ? `${formatCurrency(totalAllocated)} allocated across ${budget.categories.length} categories. Record expenses or import a statement to track live utilization.`
        : `${formatCurrency(remaining)} cushion remaining across ${budget.categories.length} categories with all limits within bounds.`,
  };
}

/**
 * Generates editable category limits from an income baseline & allocation preset template.
 * Rounded cleanly to ₹50 increments; never mutates existing saved budgets directly.
 */
export function buildPresetAllocationRows(
  plannedIncome: number,
  presetId: AllocationPresetId
): { category: string; limit_amount: number }[] {
  const preset = ALLOCATION_PRESETS.find((p) => p.id === presetId) || ALLOCATION_PRESETS[0];
  const income = Math.max(0, plannedIncome);
  if (income <= 0) {
    return [
      { category: 'Housing', limit_amount: 0 },
      { category: 'Groceries', limit_amount: 0 },
      { category: 'Transportation', limit_amount: 0 },
      { category: 'Utilities', limit_amount: 0 },
      { category: 'Food', limit_amount: 0 },
      { category: 'Shopping', limit_amount: 0 },
      { category: 'Entertainment', limit_amount: 0 },
      { category: 'Investments', limit_amount: 0 },
    ];
  }

  const essTotal = income * (preset.essentialPct / 100);
  const discTotal = income * (preset.discretionaryPct / 100);
  const saveTotal = income * (preset.savingsPct / 100);

  const r50 = (v: number) => Math.max(0, Math.round(v / 50) * 50);

  if (presetId === 'student') {
    return [
      { category: 'Housing', limit_amount: r50(essTotal * 0.45) },
      { category: 'Food', limit_amount: r50(discTotal * 0.55) },
      { category: 'Groceries', limit_amount: r50(essTotal * 0.20) },
      { category: 'Transportation', limit_amount: r50(essTotal * 0.15) },
      { category: 'Education', limit_amount: r50(essTotal * 0.12) },
      { category: 'Utilities', limit_amount: r50(essTotal * 0.08) },
      { category: 'Shopping', limit_amount: r50(discTotal * 0.25) },
      { category: 'Entertainment', limit_amount: r50(discTotal * 0.20) },
      { category: 'Savings', limit_amount: r50(saveTotal) },
    ];
  }

  return [
    { category: 'Housing', limit_amount: r50(essTotal * 0.48) },
    { category: 'Groceries', limit_amount: r50(essTotal * 0.22) },
    { category: 'Utilities', limit_amount: r50(essTotal * 0.12) },
    { category: 'Transportation', limit_amount: r50(essTotal * 0.10) },
    { category: 'Healthcare', limit_amount: r50(essTotal * 0.08) },
    { category: 'Food', limit_amount: r50(discTotal * 0.45) },
    { category: 'Shopping', limit_amount: r50(discTotal * 0.30) },
    { category: 'Entertainment', limit_amount: r50(discTotal * 0.25) },
    { category: 'Investments', limit_amount: r50(saveTotal) },
  ];
}

export function summarizeAllocationBuckets(
  rows: { category: string; limit_amount: number }[]
): { essential: number; discretionary: number; investment: number; total: number } {
  let essential = 0;
  let discretionary = 0;
  let investment = 0;
  for (const row of rows) {
    const amt = Math.max(0, Number(row.limit_amount) || 0);
    const bucket = getCategoryMeta(row.category).bucket;
    if (bucket === 'essential') essential += amt;
    else if (bucket === 'investment') investment += amt;
    else discretionary += amt;
  }
  return {
    essential: round2(essential),
    discretionary: round2(discretionary),
    investment: round2(investment),
    total: round2(essential + discretionary + investment),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
