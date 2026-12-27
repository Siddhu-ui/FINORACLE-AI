import { describe, expect, it } from 'vitest';
import {
  calculateEmergencyFund,
  calculateGoalPlan,
  calculateInflation,
  calculateLoanMetrics,
  calculateRuleOf72,
  calculateSip,
  evaluateEmiAffordability,
} from './financeCalculators';

describe('calculateLoanMetrics', () => {
  it('returns null for empty, zero, or invalid inputs', () => {
    expect(calculateLoanMetrics({ principal: 0, annualRate: 8.5, tenureMonths: 12 })).toBeNull();
    expect(calculateLoanMetrics({ principal: -5000, annualRate: 8.5, tenureMonths: 12 })).toBeNull();
    expect(calculateLoanMetrics({ principal: 100000, annualRate: -1, tenureMonths: 12 })).toBeNull();
    expect(calculateLoanMetrics({ principal: 100000, annualRate: 8.5, tenureMonths: 0 })).toBeNull();
    expect(calculateLoanMetrics({ principal: Number.NaN, annualRate: 8.5, tenureMonths: 12 })).toBeNull();
  });

  it('calculates standard EMI, amortization, processing fee, and effective total cost separately', () => {
    const res = calculateLoanMetrics({
      principal: 10_00_000,
      annualRate: 10,
      tenureMonths: 12,
      processingFeePercent: 1,
    });
    expect(res).not.toBeNull();
    expect(res!.isZeroInterest).toBe(false);
    expect(res!.emi).toBeCloseTo(87915.89, 1);
    expect(res!.totalRepayment).toBeCloseTo(10_54_990.65, 0);
    expect(res!.totalInterest).toBeCloseTo(54990.65, 0);
    expect(res!.processingFee).toBe(10000);
    expect(res!.effectiveTotalCost).toBeCloseTo(res!.totalRepayment + 10000, 1);
    expect(res!.amortization).toHaveLength(12);
    expect(res!.amortization[11].balance).toBe(0);
    expect(res!.yearlyTrend[0].periodLabel).toBe('M1');
  });

  it('supports 0% No-Cost Product EMI accurately', () => {
    const res = calculateLoanMetrics({
      principal: 18000,
      annualRate: 0,
      tenureMonths: 6,
      processingFeePercent: 1,
    });
    expect(res).not.toBeNull();
    expect(res!.isZeroInterest).toBe(true);
    expect(res!.emi).toBe(3000);
    expect(res!.totalInterest).toBe(0);
    expect(res!.totalRepayment).toBe(18000);
    expect(res!.processingFee).toBe(180);
    expect(res!.effectiveTotalCost).toBe(18180);
    expect(res!.amortization).toHaveLength(6);
    expect(res!.amortization[5].balance).toBe(0);
  });

  it('computes prepayment months and interest saved', () => {
    const res = calculateLoanMetrics({
      principal: 25_00_000,
      annualRate: 8.5,
      tenureMonths: 240,
      extraMonthlyPrepayment: 5000,
    });
    expect(res).not.toBeNull();
    expect(res!.prepayment.active).toBe(true);
    expect(res!.prepayment.monthsSaved).toBeGreaterThan(40);
    expect(res!.prepayment.interestSaved).toBeGreaterThan(5_00_000);
    expect(res!.prepayment.newTenureMonths).toBeLessThan(240);
  });
});

describe('evaluateEmiAffordability', () => {
  it('returns needs_income when income is zero', () => {
    const res = evaluateEmiAffordability({
      newEmi: 5000,
      monthlyIncome: 0,
      monthlyExpenses: 10000,
      existingEmis: 0,
    });
    expect(res.verdict).toBe('needs_income');
    expect(res.emiToIncomePct).toBeNull();
  });

  it('classifies comfortable, stretch, and high_risk correctly', () => {
    const ok = evaluateEmiAffordability({
      newEmi: 10000,
      monthlyIncome: 80000,
      monthlyExpenses: 30000,
      existingEmis: 5000,
    });
    expect(ok.verdict).toBe('comfortable');
    expect(ok.postEmiSurplus).toBe(35000);

    const stretch = evaluateEmiAffordability({
      newEmi: 25000,
      monthlyIncome: 80000,
      monthlyExpenses: 35000,
      existingEmis: 7000,
    });
    expect(stretch.verdict).toBe('stretch');

    const risky = evaluateEmiAffordability({
      newEmi: 35000,
      monthlyIncome: 60000,
      monthlyExpenses: 30000,
      existingEmis: 5000,
    });
    expect(risky.verdict).toBe('high_risk');
    expect(risky.postEmiSurplus).toBe(-10000);
  });
});

describe('Learn Finance calculators', () => {
  it('calculates standard and step-up SIP and 0% return edge case', () => {
    const zeroReturn = calculateSip({
      monthlyInvestment: 5000,
      annualReturnPct: 0,
      years: 2,
    });
    expect(zeroReturn.totalInvested).toBe(120000);
    expect(zeroReturn.maturityValue).toBe(120000);
    expect(zeroReturn.estimatedGains).toBe(0);

    const standard = calculateSip({
      monthlyInvestment: 5000,
      annualReturnPct: 12,
      years: 10,
    });
    expect(standard.totalInvested).toBe(600000);
    expect(standard.maturityValue).toBeGreaterThan(11_00_000);
    expect(standard.estimatedGains).toBeCloseTo(standard.maturityValue - standard.totalInvested, 1);

    const stepped = calculateSip({
      monthlyInvestment: 5000,
      annualReturnPct: 12,
      years: 10,
      annualStepUpPct: 10,
    });
    expect(stepped.totalInvested).toBeGreaterThan(standard.totalInvested);
    expect(stepped.maturityValue).toBeGreaterThan(standard.maturityValue);
    expect(stepped.finalMonthlySip).toBeGreaterThan(10000);
  });

  it('calculates emergency fund shortfall, surplus, and months to build', () => {
    const gap = calculateEmergencyFund({
      essentialMonthlyExpenses: 25000,
      coverageMonths: 6,
      existingSavings: 50000,
      monthlyContribution: 10000,
    });
    expect(gap.requiredReserve).toBe(150000);
    expect(gap.shortfall).toBe(100000);
    expect(gap.surplus).toBe(0);
    expect(gap.monthsCurrentlyCovered).toBe(2);
    expect(gap.monthsToBuild).toBe(10);

    const funded = calculateEmergencyFund({
      essentialMonthlyExpenses: 20000,
      coverageMonths: 6,
      existingSavings: 150000,
    });
    expect(funded.shortfall).toBe(0);
    expect(funded.surplus).toBe(30000);
    expect(funded.monthsToBuild).toBe(0);
  });

  it('calculates Rule of 72 approximate and exact doubling years', () => {
    const res = calculateRuleOf72(12);
    expect(res.approxYears).toBe(6);
    expect(res.exactYears).toBeCloseTo(6.12, 1);
    expect(calculateRuleOf72(0).approxYears).toBeNull();
  });

  it('calculates inflation future cost and purchasing power erosion', () => {
    const res = calculateInflation({
      currentAmount: 100000,
      annualInflationPct: 6,
      years: 10,
    });
    expect(res.futureEquivalentCost).toBeCloseTo(179084.77, 1);
    expect(res.purchasingPowerValue).toBeCloseTo(55839.48, 1);
    expect(res.purchasingPowerLossPct).toBeCloseTo(44.16, 1);
  });

  it('calculates goal planner monthly required savings with and without return', () => {
    const simple = calculateGoalPlan({
      targetAmount: 120000,
      currentSavings: 24000,
      monthsRemaining: 12,
      expectedReturnPct: 0,
    });
    expect(simple.remainingGap).toBe(96000);
    expect(simple.progressPct).toBe(20);
    expect(simple.requiredMonthlySimple).toBe(8000);
    expect(simple.requiredMonthlyInvested).toBe(8000);

    const invested = calculateGoalPlan({
      targetAmount: 120000,
      currentSavings: 24000,
      monthsRemaining: 24,
      expectedReturnPct: 10,
    });
    expect(invested.requiredMonthlyInvested).toBeLessThan(invested.requiredMonthlySimple);
  });
});
