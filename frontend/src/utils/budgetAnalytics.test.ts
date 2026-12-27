import { describe, expect, it } from 'vitest';
import {
  buildPresetAllocationRows,
  computeDailySpendingAllowance,
  selectTopBudgetInsight,
  summarizeAllocationBuckets,
} from './budgetAnalytics';
import type { Budget } from '@/types';

const sampleBudget: Budget = {
  id: 'b1',
  user_id: 'u1',
  name: 'December Plan',
  month: '2026-12',
  planned_income: 50000,
  total_limit: 40000,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  categories: [
    { id: 'c1', budget_id: 'b1', category: 'Housing', limit_amount: 15000 },
    { id: 'c2', budget_id: 'b1', category: 'Food', limit_amount: 8000 },
    { id: 'c3', budget_id: 'b1', category: 'Shopping', limit_amount: 7000 },
    { id: 'c4', budget_id: 'b1', category: 'Investments', limit_amount: 10000 },
  ],
};

describe('budgetAnalytics', () => {
  it('computes daily allowance excluding reserved savings/investments without double-counting', () => {
    // Reference date: Dec 27, 2026 -> 5 days left inclusive (27, 28, 29, 30, 31)
    // Spendable pool = 15000 + 8000 + 7000 = 30000 (excludes 10000 Investments)
    // Spendable spent = 15000 + 5000 = 20000 (excludes 5000 Investments)
    // Remaining spendable = 10000 / 5 days = 2000/day
    const res = computeDailySpendingAllowance(
      sampleBudget,
      { Housing: 15000, Food: 5000, Investments: 5000 },
      '2026-12',
      new Date(2026, 11, 27)
    );
    expect(res.periodRelation).toBe('current');
    expect(res.remainingDays).toBe(5);
    expect(res.reservedSavingsAllocated).toBe(10000);
    expect(res.spendableBudgetLimit).toBe(30000);
    expect(res.spendableActualSpent).toBe(20000);
    expect(res.remainingSpendablePool).toBe(10000);
    expect(res.amountPerDay).toBe(2000);
    expect(res.status).toBe('active');
  });

  it('handles past, future, and exhausted months cleanly', () => {
    const past = computeDailySpendingAllowance(
      sampleBudget,
      { Housing: 15000, Food: 5000 },
      '2026-11',
      new Date(2026, 11, 27)
    );
    expect(past.status).toBe('past');
    expect(past.remainingDays).toBe(0);
    expect(past.amountPerDay).toBe(0);

    const future = computeDailySpendingAllowance(
      sampleBudget,
      {},
      '2027-01',
      new Date(2026, 11, 27)
    );
    expect(future.status).toBe('future');
    expect(future.remainingDays).toBe(31);
    expect(future.amountPerDay).toBe(Math.round((30000 / 31) * 100) / 100);

    const exhausted = computeDailySpendingAllowance(
      sampleBudget,
      { Housing: 15000, Food: 12000, Shopping: 5000 },
      '2026-12',
      new Date(2026, 11, 27)
    );
    expect(exhausted.status).toBe('exhausted');
    expect(exhausted.amountPerDay).toBe(0);
    expect(exhausted.remainingSpendablePool).toBe(-2000);
  });

  it('surfaces strictly one highest-priority smart insight', () => {
    // Breached category takes highest priority
    const breached = selectTopBudgetInsight(
      sampleBudget,
      { Housing: 15000, Food: 9500 },
      50000
    );
    expect(breached?.severity).toBe('negative');
    expect(breached?.category).toBe('Food');

    // Excessive Other share when nothing breached
    const otherHeavyBudget: Budget = {
      ...sampleBudget,
      total_limit: 10000,
      categories: [
        { id: 'c1', budget_id: 'b1', category: 'Food', limit_amount: 5000 },
        { id: 'c2', budget_id: 'b1', category: 'Other', limit_amount: 5000 },
      ],
    };
    const otherInsight = selectTopBudgetInsight(otherHeavyBudget, { Food: 1000, Other: 1000 }, 20000);
    expect(otherInsight?.severity).toBe('warning');
    expect(otherInsight?.category).toBe('Other');
  });

  it('builds balanced 50/30/20 preset rows without exceeding planned income significantly', () => {
    const rows = buildPresetAllocationRows(100000, 'balanced');
    const summary = summarizeAllocationBuckets(rows);
    expect(summary.essential).toBe(50000);
    expect(summary.discretionary).toBe(30000);
    expect(summary.investment).toBe(20000);
    expect(summary.total).toBe(100000);
  });
});
