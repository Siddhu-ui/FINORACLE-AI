/**
 * Pure, deterministic real-data analytics for the FinOracle AI progressive-disclosure drawers.
 * Every number, merchant, leak, streak, milestone, and recommendation is computed strictly
 * from the authenticated user's recorded transactions — zero dummy or fabricated values.
 */
import type { DashboardData, FinancialGoal, Transaction } from '@/types';
import { formatCurrency } from '@/utils';

export function normalizeMerchantName(tx: Pick<Transaction, 'description' | 'category'>): string {
  const raw = (tx.description || '').trim();
  const stripped = raw
    .replace(/^(?:paid\s+to|received\s+from|sent\s+to|payment\s+to|transfer\s+to)\s+/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return stripped || raw || tx.category || 'Unknown';
}

export interface MerchantStat {
  merchant: string;
  category: string;
  total: number;
  count: number;
  avgAmount: number;
  sharePercent: number;
}

export interface RecurringOrLeakItem {
  merchant: string;
  category: string;
  kind: 'recurring' | 'frequent_leak';
  count: number;
  total: number;
  avgAmount: number;
  estimatedMonthly: number;
  reason: string;
}

export interface CashFlowAnalytics {
  totalIncome: number;
  totalExpenses: number;
  netCashFlow: number;
  transactionCount: number;
  expenseCount: number;
  incomeCount: number;
  spanDays: number;
  activeSpendDays: number;
  avgDailySpend: number;
  largestExpense: Transaction | null;
  largestInflow: Transaction | null;
  storyBullets: string[];
  topMerchants: MerchantStat[];
  behaviour: {
    weekdayTotal: number;
    weekendTotal: number;
    weekdayShare: number;
    weekendShare: number;
    peakDayName: string | null;
    peakDayTotal: number;
    smallSpendCount: number;
    smallSpendTotal: number;
  };
  recurringAndLeaks: RecurringOrLeakItem[];
}

export interface WhatIfReductionResult {
  actualIncome: number;
  actualExpenses: number;
  actualNet: number;
  actualSavingsRate: number | null;
  simulatedExpenses: number;
  simulatedNet: number;
  simulatedSavingsRate: number | null;
  periodReductionAmount: number;
  monthlyReductionEstimate: number;
  annualImpact: number;
  monthsCovered: number;
}

export type SavingsStatus = 'on_target' | 'below_target' | 'deficit' | 'no_income';

export interface SavingsMilestone {
  id: string;
  title: string;
  detail: string;
  unlocked: boolean;
  progressPercent: number;
}

export interface HistoricalSavingsEntry {
  label: string;
  income: number;
  expenses: number;
  net: number;
  rate: number | null;
}

export interface SavingsRecommendation {
  title: string;
  detail: string;
  estimatedImpact: number;
}

export interface SavingsAnalytics {
  hasIncome: boolean;
  actualRate: number | null; // null when income === 0 and expenses > 0 (or no activity)
  displayRateText: string;
  targetRate: number;
  netCashFlow: number;
  retainedAmount: number;
  targetSavingsAmount: number;
  gapToTarget: number; // positive = shortfall to reach target; <= 0 = ahead of target
  status: SavingsStatus;
  statusLabel: string;
  shortInsight: string;
  monthsCovered: number;
  monthlyAvgIncome: number;
  monthlyAvgExpenses: number;
  monthlyAvgNet: number;
  milestones: SavingsMilestone[];
  historical: HistoricalSavingsEntry[];
  streaks: {
    noSpendDays: number;
    longestNoSpendStreak: number;
    currentNoSpendStreak: number;
    totalSpanDays: number;
  };
  recommendations: SavingsRecommendation[];
  projections: {
    months: number;
    currentPaceTotal: number;
    targetPaceTotal: number;
    difference: number;
  }[];
  goalAssessments: {
    goal: FinancialGoal;
    remaining: number;
    progressPercent: number;
    monthsToTargetDate: number;
    requiredMonthly: number;
    fundedByCurrentPace: boolean;
  }[];
}

function parseIsoDay(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function countDistinctMonths(transactions: Transaction[]): number {
  const months = new Set<string>();
  for (const tx of transactions) {
    if (tx.date && tx.date.length >= 7) months.add(tx.date.slice(0, 7));
  }
  return Math.max(1, months.size);
}

function computeDateSpanDays(transactions: Transaction[]): { minDay: Date | null; maxDay: Date | null; spanDays: number } {
  let minTs = Infinity;
  let maxTs = -Infinity;
  for (const tx of transactions) {
    const d = parseIsoDay(tx.date);
    if (!d) continue;
    const ts = d.getTime();
    if (ts < minTs) minTs = ts;
    if (ts > maxTs) maxTs = ts;
  }
  if (!isFinite(minTs) || !isFinite(maxTs)) {
    return { minDay: null, maxDay: null, spanDays: 0 };
  }
  const spanDays = Math.max(1, Math.round((maxTs - minTs) / 86_400_000) + 1);
  return { minDay: new Date(minTs), maxDay: new Date(maxTs), spanDays };
}

export function getCashFlowStatus(data: Pick<DashboardData, 'total_income' | 'total_expenses' | 'net_cash_flow'>): {
  label: string;
  tone: 'positive' | 'negative' | 'warning' | 'neutral';
} {
  if (data.total_income === 0 && data.total_expenses === 0) {
    return { label: 'No Activity', tone: 'neutral' };
  }
  if (data.total_income === 0 && data.total_expenses > 0) {
    return { label: 'Outflow Only', tone: 'warning' };
  }
  if (data.net_cash_flow > 0) {
    return { label: 'Surplus', tone: 'positive' };
  }
  if (data.net_cash_flow < 0) {
    return { label: 'Deficit', tone: 'negative' };
  }
  return { label: 'Break-even', tone: 'neutral' };
}

export function computeCashFlowAnalytics(
  transactions: Transaction[],
  data: DashboardData,
  periodLabel: string
): CashFlowAnalytics {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const incomes = transactions.filter((t) => t.type === 'income');

  const totalIncome = transactions.length ? incomes.reduce((s, t) => s + t.amount, 0) : data.total_income;
  const totalExpenses = transactions.length ? expenses.reduce((s, t) => s + t.amount, 0) : data.total_expenses;
  const netCashFlow = Math.round((totalIncome - totalExpenses) * 100) / 100;

  const { spanDays } = computeDateSpanDays(transactions);
  const spendDaysSet = new Set(expenses.map((t) => t.date.slice(0, 10)));
  const activeSpendDays = spendDaysSet.size;
  const effectiveDays = Math.max(1, spanDays || activeSpendDays || 1);
  const avgDailySpend = Math.round((totalExpenses / effectiveDays) * 100) / 100;

  const largestExpense = expenses.length
    ? expenses.reduce((best, cur) => (cur.amount > best.amount ? cur : best), expenses[0])
    : null;
  const largestInflow = incomes.length
    ? incomes.reduce((best, cur) => (cur.amount > best.amount ? cur : best), incomes[0])
    : null;

  // Group merchants
  const merchantMap = new Map<
    string,
    { merchant: string; category: string; amounts: number[]; dates: string[]; total: number }
  >();
  for (const tx of expenses) {
    const name = normalizeMerchantName(tx);
    const key = name.toLowerCase();
    const existing = merchantMap.get(key);
    if (existing) {
      existing.amounts.push(tx.amount);
      existing.dates.push(tx.date);
      existing.total += tx.amount;
    } else {
      merchantMap.set(key, {
        merchant: name,
        category: tx.category,
        amounts: [tx.amount],
        dates: [tx.date],
        total: tx.amount,
      });
    }
  }

  const topMerchants: MerchantStat[] = Array.from(merchantMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
    .map((m) => ({
      merchant: m.merchant,
      category: m.category,
      total: Math.round(m.total * 100) / 100,
      count: m.amounts.length,
      avgAmount: Math.round((m.total / m.amounts.length) * 100) / 100,
      sharePercent: totalExpenses > 0 ? Math.round((m.total / totalExpenses) * 1000) / 10 : 0,
    }));

  // Spending behaviour: weekday vs weekend, peak day, micro-spends (< ₹200)
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayTotals = [0, 0, 0, 0, 0, 0, 0];
  let weekdayTotal = 0;
  let weekendTotal = 0;
  let smallSpendCount = 0;
  let smallSpendTotal = 0;

  for (const tx of expenses) {
    if (tx.amount <= 200) {
      smallSpendCount += 1;
      smallSpendTotal += tx.amount;
    }
    const d = parseIsoDay(tx.date);
    if (!d) continue;
    const dow = d.getDay();
    dayTotals[dow] += tx.amount;
    if (dow === 0 || dow === 6) weekendTotal += tx.amount;
    else weekdayTotal += tx.amount;
  }

  let peakIdx = -1;
  let peakDayTotal = 0;
  dayTotals.forEach((tot, i) => {
    if (tot > peakDayTotal) {
      peakDayTotal = tot;
      peakIdx = i;
    }
  });

  const behaviourDenom = weekdayTotal + weekendTotal;
  const weekdayShare = behaviourDenom > 0 ? Math.round((weekdayTotal / behaviourDenom) * 100) : 0;
  const weekendShare = behaviourDenom > 0 ? 100 - weekdayShare : 0;

  // Recurring & potential money leaks (merchants visited >= 2 times)
  const monthsCovered = countDistinctMonths(transactions);
  const recurringAndLeaks: RecurringOrLeakItem[] = [];
  for (const m of merchantMap.values()) {
    if (m.amounts.length < 2) continue;
    const avg = m.total / m.amounts.length;
    const maxDiffRatio =
      avg > 0 ? Math.max(...m.amounts.map((a) => Math.abs(a - avg) / avg)) : 1;
    const uniqueDays = new Set(m.dates.map((d) => d.slice(0, 10))).size;

    const isRecurring = maxDiffRatio <= 0.15 && uniqueDays >= 2;
    const isFrequentLeak = !isRecurring && (m.amounts.length >= 3 || m.total >= 500);
    if (!isRecurring && !isFrequentLeak) continue;

    recurringAndLeaks.push({
      merchant: m.merchant,
      category: m.category,
      kind: isRecurring ? 'recurring' : 'frequent_leak',
      count: m.amounts.length,
      total: Math.round(m.total * 100) / 100,
      avgAmount: Math.round(avg * 100) / 100,
      estimatedMonthly: Math.round((m.total / monthsCovered) * 100) / 100,
      reason: isRecurring
        ? `${m.amounts.length} consistent charges (~${formatCurrency(avg)} each)`
        : `${m.amounts.length} repeat spends averaging ${formatCurrency(avg)} each`,
    });
  }
  recurringAndLeaks.sort((a, b) => b.total - a.total);

  // Personalized money story (100% factual from user's numbers)
  const storyBullets: string[] = [];
  if (totalIncome === 0 && totalExpenses === 0) {
    storyBullets.push(`No transactions recorded for ${periodLabel} yet.`);
  } else if (totalIncome === 0 && totalExpenses > 0) {
    storyBullets.push(
      `You recorded ${formatCurrency(totalExpenses)} in outflows across ${expenses.length} transaction(s) with no inflows recorded for ${periodLabel}.`
    );
  } else if (netCashFlow >= 0) {
    const pct = totalIncome > 0 ? ((netCashFlow / totalIncome) * 100).toFixed(1) : '0.0';
    storyBullets.push(
      `You stayed cash-flow positive for ${periodLabel}, retaining ${formatCurrency(netCashFlow)} (${pct}% of your ${formatCurrency(totalIncome)} inflows).`
    );
  } else {
    storyBullets.push(
      `Outflows (${formatCurrency(totalExpenses)}) exceeded inflows (${formatCurrency(totalIncome)}) by ${formatCurrency(Math.abs(netCashFlow))} during ${periodLabel}.`
    );
  }

  const topCat = data.spending_by_category[0];
  if (topCat && totalExpenses > 0) {
    storyBullets.push(
      `${topCat.category} led your expenses at ${formatCurrency(topCat.amount)} (${topCat.percentage}% of total outflows).`
    );
  }

  if (topMerchants[0]) {
    const tm = topMerchants[0];
    storyBullets.push(
      `Your largest payee was ${tm.merchant} with ${formatCurrency(tm.total)} across ${tm.count} transaction(s).`
    );
  }

  if (smallSpendCount >= 5 && totalExpenses > 0) {
    const microPct = Math.round((smallSpendTotal / totalExpenses) * 100);
    storyBullets.push(
      `Small payments under ₹200 happened ${smallSpendCount} times, totaling ${formatCurrency(smallSpendTotal)} (${microPct}% of expenses).`
    );
  }

  return {
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netCashFlow,
    transactionCount: transactions.length || data.period_transaction_count || 0,
    expenseCount: expenses.length,
    incomeCount: incomes.length,
    spanDays,
    activeSpendDays,
    avgDailySpend,
    largestExpense,
    largestInflow,
    storyBullets,
    topMerchants,
    behaviour: {
      weekdayTotal: Math.round(weekdayTotal * 100) / 100,
      weekendTotal: Math.round(weekendTotal * 100) / 100,
      weekdayShare,
      weekendShare,
      peakDayName: peakIdx >= 0 ? dayNames[peakIdx] : null,
      peakDayTotal: Math.round(peakDayTotal * 100) / 100,
      smallSpendCount,
      smallSpendTotal: Math.round(smallSpendTotal * 100) / 100,
    },
    recurringAndLeaks: recurringAndLeaks.slice(0, 12),
  };
}

export function simulateExpenseReduction(
  data: DashboardData,
  categoryCutsPct: Record<string, number>,
  monthsCovered: number
): WhatIfReductionResult {
  const actualIncome = data.total_income;
  const actualExpenses = data.total_expenses;
  const actualNet = Math.round((actualIncome - actualExpenses) * 100) / 100;
  const actualSavingsRate =
    actualIncome > 0 ? Math.round((actualNet / actualIncome) * 1000) / 10 : null;

  let periodReduction = 0;
  for (const cat of data.spending_by_category) {
    const pct = Math.max(0, Math.min(80, Number(categoryCutsPct[cat.category] || 0)));
    if (pct > 0) {
      periodReduction += cat.amount * (pct / 100);
    }
  }
  periodReduction = Math.min(actualExpenses, Math.round(periodReduction * 100) / 100);

  const simulatedExpenses = Math.max(0, Math.round((actualExpenses - periodReduction) * 100) / 100);
  const simulatedNet = Math.round((actualIncome - simulatedExpenses) * 100) / 100;
  const simulatedSavingsRate =
    actualIncome > 0 ? Math.round((simulatedNet / actualIncome) * 1000) / 10 : null;

  const safeMonths = Math.max(1, monthsCovered);
  const monthlyReductionEstimate = Math.round((periodReduction / safeMonths) * 100) / 100;

  return {
    actualIncome,
    actualExpenses,
    actualNet,
    actualSavingsRate,
    simulatedExpenses,
    simulatedNet,
    simulatedSavingsRate,
    periodReductionAmount: periodReduction,
    monthlyReductionEstimate,
    annualImpact: Math.round(monthlyReductionEstimate * 12 * 100) / 100,
    monthsCovered: safeMonths,
  };
}

export function computeSavingsAnalytics(
  transactions: Transaction[],
  data: DashboardData,
  targetRateInput?: number
): SavingsAnalytics {
  const targetRate = Math.max(1, Math.min(80, Number(targetRateInput ?? data.savings_rate_target ?? 20)));
  const hasIncome = data.total_income > 0;
  const netCashFlow = data.net_cash_flow;
  const retainedAmount = Math.max(0, netCashFlow);

  // Exact actual savings rate — explicitly preserves negative values (e.g. -7.5%) and distinguishes zero-income
  const actualRate = hasIncome
    ? Math.round(((data.total_income - data.total_expenses) / data.total_income) * 1000) / 10
    : null;

  const displayRateText = actualRate === null ? (data.total_expenses > 0 ? '—' : '0.0%') : `${actualRate.toFixed(1)}%`;

  const targetSavingsAmount = hasIncome
    ? Math.round((data.total_income * (targetRate / 100)) * 100) / 100
    : data.planned_monthly_income > 0
      ? Math.round((data.planned_monthly_income * (targetRate / 100)) * 100) / 100
      : 0;
  const gapToTarget = Math.round((targetSavingsAmount - netCashFlow) * 100) / 100;

  let status: SavingsStatus;
  let statusLabel: string;
  let shortInsight: string;

  if (!hasIncome) {
    status = 'no_income';
    statusLabel = data.total_expenses > 0 ? 'No Income' : 'Ready';
    shortInsight =
      data.total_expenses > 0
        ? `Record inflows to calculate rate against your ${targetRate}% target.`
        : `Aim to retain ${targetRate}% of recorded income.`;
  } else if ((actualRate ?? 0) < 0) {
    status = 'deficit';
    statusLabel = 'Deficit';
    shortInsight = `${formatCurrency(Math.abs(netCashFlow))} over income · trim spend to reach ${targetRate}%.`;
  } else if ((actualRate ?? 0) >= targetRate) {
    status = 'on_target';
    statusLabel = 'On Target';
    const above = ((actualRate ?? 0) - targetRate).toFixed(1);
    shortInsight =
      Number(above) > 0
        ? `Retained ${formatCurrency(retainedAmount)} · ${above} pts above target.`
        : `Retained ${formatCurrency(retainedAmount)} · right on your ${targetRate}% target.`;
  } else {
    status = 'below_target';
    statusLabel = 'Below Target';
    shortInsight = `${formatCurrency(Math.max(0, gapToTarget))} more needed to hit ${targetRate}% target.`;
  }

  const monthsCovered = countDistinctMonths(transactions);
  const monthlyAvgIncome = Math.round((data.total_income / monthsCovered) * 100) / 100;
  const monthlyAvgExpenses = Math.round((data.total_expenses / monthsCovered) * 100) / 100;
  const monthlyAvgNet = Math.round((netCashFlow / monthsCovered) * 100) / 100;

  // No-spend streaks across the actual recorded date span
  const { minDay, maxDay, spanDays } = computeDateSpanDays(transactions);
  const expenseDayStrings = new Set(
    transactions.filter((t) => t.type === 'expense').map((t) => t.date.slice(0, 10))
  );
  let noSpendDays = 0;
  let longestNoSpendStreak = 0;
  let currentNoSpendStreak = 0;

  if (minDay && maxDay && spanDays <= 400) {
    let run = 0;
    const cursor = new Date(minDay.getTime());
    while (cursor.getTime() <= maxDay.getTime()) {
      const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      if (!expenseDayStrings.has(iso)) {
        noSpendDays += 1;
        run += 1;
        if (run > longestNoSpendStreak) longestNoSpendStreak = run;
      } else {
        run = 0;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    currentNoSpendStreak = run;
  }

  // Historical savings rates from dashboard series
  const historical: HistoricalSavingsEntry[] = data.income_vs_expenses.map((row) => {
    const net = Math.round((row.income - row.expenses) * 100) / 100;
    const rate = row.income > 0 ? Math.round((net / row.income) * 1000) / 10 : null;
    return {
      label: row.month,
      income: row.income,
      expenses: row.expenses,
      net,
      rate,
    };
  });

  // Grounded savings milestones
  const milestones: SavingsMilestone[] = [
    {
      id: 'positive_cashflow',
      title: 'Positive Cash Flow',
      detail:
        netCashFlow > 0
          ? `Achieved with ${formatCurrency(netCashFlow)} retained.`
          : hasIncome
            ? `Reduce outflows by ${formatCurrency(Math.abs(netCashFlow))} to break even.`
            : 'Record income above expenses to unlock.',
      unlocked: netCashFlow > 0,
      progressPercent:
        hasIncome && data.total_expenses > 0
          ? Math.max(0, Math.min(100, Math.round((data.total_income / data.total_expenses) * 100)))
          : netCashFlow > 0
            ? 100
            : 0,
    },
    {
      id: 'custom_target',
      title: `Personal Target (${targetRate}%)`,
      detail:
        actualRate !== null && actualRate >= targetRate
          ? `Reached ${actualRate.toFixed(1)}% vs your ${targetRate}% goal.`
          : actualRate !== null
            ? `Currently at ${actualRate.toFixed(1)}% (need ${formatCurrency(Math.max(0, gapToTarget))} more).`
            : 'Needs recorded income to measure.',
      unlocked: actualRate !== null && actualRate >= targetRate,
      progressPercent:
        actualRate !== null && targetRate > 0
          ? Math.max(0, Math.min(100, Math.round((actualRate / targetRate) * 100)))
          : 0,
    },
    {
      id: 'benchmark_20',
      title: '20% Savings Benchmark',
      detail:
        actualRate !== null && actualRate >= 20
          ? `Exceeding the 50/30/20 rule at ${actualRate.toFixed(1)}%.`
          : 'Retain at least 20% of inflows for long-term wealth building.',
      unlocked: actualRate !== null && actualRate >= 20,
      progressPercent:
        actualRate !== null ? Math.max(0, Math.min(100, Math.round((actualRate / 20) * 100))) : 0,
    },
    {
      id: 'no_spend_streak',
      title: '3-Day No-Spend Streak',
      detail:
        longestNoSpendStreak >= 3
          ? `Best streak: ${longestNoSpendStreak} consecutive zero-spend days (${noSpendDays} total).`
          : `Best streak so far: ${longestNoSpendStreak} day(s) in this period.`,
      unlocked: longestNoSpendStreak >= 3,
      progressPercent: Math.min(100, Math.round((longestNoSpendStreak / 3) * 100)),
    },
    {
      id: 'goal_builder',
      title: 'Active Goal Guardian',
      detail:
        data.active_goals.length > 0
          ? `Tracking ${data.active_goals.length} active savings goal(s).`
          : 'Create your first savings goal in Goal Guardian.',
      unlocked: data.active_goals.length > 0,
      progressPercent: data.active_goals.length > 0 ? 100 : 0,
    },
  ];

  // Grounded recommendations from real top categories & gap
  const recommendations: SavingsRecommendation[] = [];
  if (!hasIncome && data.total_expenses > 0) {
    recommendations.push({
      title: 'Record your income inflows',
      detail: 'Add salary, allowance, or transfer inflows so FinOracle can compute your true savings rate and target gap.',
      estimatedImpact: 0,
    });
  } else if (gapToTarget > 0) {
    const discretionary = data.spending_by_category.filter((c) =>
      ['Food', 'Shopping', 'Entertainment', 'Other', 'Travel'].includes(c.category)
    );
    const candidates = discretionary.length > 0 ? discretionary : data.spending_by_category;
    const top1 = candidates[0];
    if (top1) {
      const trim = Math.min(gapToTarget, Math.round(top1.amount * 0.2));
      if (trim > 0) {
        recommendations.push({
          title: `Trim ${top1.category} by 20%`,
          detail: `${top1.category} totaled ${formatCurrency(top1.amount)} (${top1.percentage}% of spend). A 20% reduction frees ${formatCurrency(trim)} toward your ${targetRate}% savings goal.`,
          estimatedImpact: trim,
        });
      }
    }
    const top2 = candidates[1];
    if (top2 && gapToTarget > (top1 ? top1.amount * 0.2 : 0)) {
      const trim2 = Math.min(gapToTarget, Math.round(top2.amount * 0.15));
      if (trim2 > 0) {
        recommendations.push({
          title: `Cap ${top2.category} spending`,
          detail: `Setting a 15% tighter cap on ${top2.category} (${formatCurrency(top2.amount)} spent) recovers ${formatCurrency(trim2)}.`,
          estimatedImpact: trim2,
        });
      }
    }
  } else if (hasIncome && netCashFlow > 0) {
    recommendations.push({
      title: 'Channel surplus into Goal Guardian',
      detail: `You retained ${formatCurrency(netCashFlow)} (${actualRate?.toFixed(1)}%). Consider allocating part of your surplus directly to an emergency fund or SIP goal.`,
      estimatedImpact: netCashFlow,
    });
  }

  // Simulated 3M / 6M / 12M projections (clearly tagged as simulated in UI)
  const effectiveMonthlyIncome = monthlyAvgIncome > 0 ? monthlyAvgIncome : data.planned_monthly_income;
  const targetMonthlySavings = Math.round((effectiveMonthlyIncome * (targetRate / 100)) * 100) / 100;
  const projections = [3, 6, 12].map((months) => {
    const currentPaceTotal = Math.round(monthlyAvgNet * months * 100) / 100;
    const targetPaceTotal = Math.round(targetMonthlySavings * months * 100) / 100;
    return {
      months,
      currentPaceTotal,
      targetPaceTotal,
      difference: Math.round((targetPaceTotal - currentPaceTotal) * 100) / 100,
    };
  });

  // Goal Guardian assessments
  const now = new Date();
  const goalAssessments = data.active_goals.map((goal) => {
    const remaining = Math.max(0, goal.target_amount - goal.current_amount);
    const progressPercent =
      goal.target_amount > 0 ? Math.min(100, Math.round((goal.current_amount / goal.target_amount) * 100)) : 0;
    const targetDt = parseIsoDay(goal.target_date);
    const monthsToTargetDate = targetDt
      ? Math.max(1, (targetDt.getFullYear() - now.getFullYear()) * 12 + (targetDt.getMonth() - now.getMonth()))
      : 12;
    const requiredMonthly = Math.round((remaining / monthsToTargetDate) * 100) / 100;
    return {
      goal,
      remaining,
      progressPercent,
      monthsToTargetDate,
      requiredMonthly,
      fundedByCurrentPace: monthlyAvgNet >= requiredMonthly && remaining > 0,
    };
  });

  return {
    hasIncome,
    actualRate,
    displayRateText,
    targetRate,
    netCashFlow,
    retainedAmount,
    targetSavingsAmount,
    gapToTarget,
    status,
    statusLabel,
    shortInsight,
    monthsCovered,
    monthlyAvgIncome,
    monthlyAvgExpenses,
    monthlyAvgNet,
    milestones,
    historical,
    streaks: {
      noSpendDays,
      longestNoSpendStreak,
      currentNoSpendStreak,
      totalSpanDays: spanDays,
    },
    recommendations,
    projections,
    goalAssessments,
  };
}
