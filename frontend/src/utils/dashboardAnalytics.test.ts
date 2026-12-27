import { describe, expect, it } from 'vitest';
import {
  computeCashFlowAnalytics,
  computeSavingsAnalytics,
  simulateExpenseReduction,
} from './dashboardAnalytics';
import type { DashboardData, Transaction } from '@/types';

const baseDashboard: DashboardData = {
  planned_monthly_income: 10000,
  actual_income: 8765,
  total_income: 8765,
  total_expenses: 9421.9,
  net_cash_flow: -656.9,
  savings: 0,
  savings_rate: -7.5,
  savings_rate_target: 20,
  has_income: true,
  total_budget_allocated: 9000,
  budget_utilization: 104.7,
  has_data: true,
  recent_transactions: [],
  spending_by_category: [
    { category: 'Food', amount: 4000, percentage: 42, color: '#159B72' },
    { category: 'Shopping', amount: 3000, percentage: 32, color: '#0D7A59' },
    { category: 'Other', amount: 2421.9, percentage: 26, color: '#172B4D' },
  ],
  income_vs_expenses: [
    { month: 'Nov 1–7', income: 2000, expenses: 2500 },
    { month: 'Nov 8–14', income: 6765, expenses: 6921.9 },
  ],
  savings_trend: [
    { month: 'Nov 1–7', savings: -500 },
    { month: 'Nov 8–14', savings: -156.9 },
  ],
  category_budgets: [],
  active_goals: [],
  insights: [],
};

const sampleTxns: Transaction[] = [
  {
    id: '1',
    user_id: 'u1',
    type: 'expense',
    amount: 30,
    category: 'Investments',
    description: 'Paid to ANGEL ONE LIMITED',
    date: '2026-11-01',
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
  },
  {
    id: '2',
    user_id: 'u1',
    type: 'expense',
    amount: 30,
    category: 'Investments',
    description: 'Paid to ANGEL ONE LIMITED',
    date: '2026-11-05',
    created_at: '2026-11-05T10:00:00Z',
    updated_at: '2026-11-05T10:00:00Z',
  },
  {
    id: '3',
    user_id: 'u1',
    type: 'income',
    amount: 8765,
    category: 'Other Income',
    description: 'Received from EZHIL SUBRAMANIAN',
    date: '2026-11-05',
    created_at: '2026-11-05T12:00:00Z',
    updated_at: '2026-11-05T12:00:00Z',
  },
];

describe('dashboardAnalytics', () => {
  it('detects recurring merchants and computes no-spend streaks accurately', () => {
    const cf = computeCashFlowAnalytics(sampleTxns, baseDashboard, 'all time');
    expect(cf.topMerchants[0].merchant).toBe('ANGEL ONE LIMITED');
    expect(cf.topMerchants[0].count).toBe(2);
    expect(cf.recurringAndLeaks.length).toBe(1);
    expect(cf.recurringAndLeaks[0].kind).toBe('recurring');

    const sav = computeSavingsAnalytics(sampleTxns, baseDashboard, 20);
    expect(sav.actualRate).toBe(-7.5);
    expect(sav.status).toBe('deficit');
    // Nov 1..5 has expenses on Nov 1 and Nov 5 -> Nov 2, 3, 4 are 3 consecutive no-spend days!
    expect(sav.streaks.noSpendDays).toBe(3);
    expect(sav.streaks.longestNoSpendStreak).toBe(3);
  });

  it('handles zero-income case cleanly without NaN or fabricated rates', () => {
    const zeroIncomeData: DashboardData = {
      ...baseDashboard,
      total_income: 0,
      actual_income: 0,
      total_expenses: 1200,
      net_cash_flow: -1200,
      savings_rate: 0,
      has_income: false,
    };
    const sav = computeSavingsAnalytics([], zeroIncomeData, 25);
    expect(sav.hasIncome).toBe(false);
    expect(sav.actualRate).toBeNull();
    expect(sav.displayRateText).toBe('—');
    expect(sav.status).toBe('no_income');
  });

  it('simulates category expense reductions without mutating actual values', () => {
    const sim = simulateExpenseReduction(baseDashboard, { Food: 25, Shopping: 20 }, 1);
    expect(sim.actualExpenses).toBe(9421.9);
    expect(sim.periodReductionAmount).toBe(1600);
    expect(sim.simulatedExpenses).toBe(7821.9);
    expect(sim.simulatedNet).toBe(943.1);
    expect(sim.simulatedSavingsRate).toBe(10.8);
    expect(sim.annualImpact).toBe(19200);
  });
});
