/**
 * Verified, deterministic personal-finance math functions for FinOracle AI's
 * Loan & EMI Calculator and Learn Finance interactive calculator drawers.
 * Handles edge cases: 0% no-cost EMI, small purchases, step-up SIP, zero return,
 * negative surplus affordability, and zero-income states.
 */
import type { AmortizationEntry } from '@/types';

export type LoanTypeId = 'home' | 'vehicle' | 'education' | 'personal' | 'product' | 'custom';

export interface LoanTypeConfig {
  id: LoanTypeId;
  label: string;
  shortHint: string;
  amountPlaceholder: string;
  ratePlaceholder: string;
  durationPlaceholder: string;
  defaultUnit: 'years' | 'months';
  sliderAmountMax: number;
  sliderAmountStep: number;
  sliderRateMax: number;
  sliderDurationMaxYears: number;
  sliderDurationMaxMonths: number;
}

export const LOAN_TYPE_CONFIGS: LoanTypeConfig[] = [
  {
    id: 'home',
    label: 'Home',
    shortHint: 'Housing & mortgage loans',
    amountPlaceholder: 'e.g. 25,00,000',
    ratePlaceholder: 'e.g. 8.5',
    durationPlaceholder: 'e.g. 15',
    defaultUnit: 'years',
    sliderAmountMax: 2_00_00_000,
    sliderAmountStep: 50_000,
    sliderRateMax: 16,
    sliderDurationMaxYears: 30,
    sliderDurationMaxMonths: 360,
  },
  {
    id: 'vehicle',
    label: 'Vehicle',
    shortHint: 'Car or two-wheeler loans',
    amountPlaceholder: 'e.g. 6,00,000',
    ratePlaceholder: 'e.g. 9.5',
    durationPlaceholder: 'e.g. 5',
    defaultUnit: 'years',
    sliderAmountMax: 50_00_000,
    sliderAmountStep: 10_000,
    sliderRateMax: 18,
    sliderDurationMaxYears: 8,
    sliderDurationMaxMonths: 96,
  },
  {
    id: 'education',
    label: 'Education',
    shortHint: 'Tuition & higher studies',
    amountPlaceholder: 'e.g. 4,00,000',
    ratePlaceholder: 'e.g. 9.0',
    durationPlaceholder: 'e.g. 7',
    defaultUnit: 'years',
    sliderAmountMax: 75_00_000,
    sliderAmountStep: 10_000,
    sliderRateMax: 16,
    sliderDurationMaxYears: 15,
    sliderDurationMaxMonths: 180,
  },
  {
    id: 'personal',
    label: 'Personal',
    shortHint: 'Unsecured personal credit',
    amountPlaceholder: 'e.g. 2,00,000',
    ratePlaceholder: 'e.g. 12.5',
    durationPlaceholder: 'e.g. 3',
    defaultUnit: 'years',
    sliderAmountMax: 25_00_000,
    sliderAmountStep: 5_000,
    sliderRateMax: 28,
    sliderDurationMaxYears: 7,
    sliderDurationMaxMonths: 84,
  },
  {
    id: 'product',
    label: 'Product EMI',
    shortHint: 'Phones, laptops & no-cost EMI',
    amountPlaceholder: 'e.g. 45,000',
    ratePlaceholder: '0 for No-Cost EMI',
    durationPlaceholder: 'e.g. 12',
    defaultUnit: 'months',
    sliderAmountMax: 3_00_000,
    sliderAmountStep: 1_000,
    sliderRateMax: 24,
    sliderDurationMaxYears: 5,
    sliderDurationMaxMonths: 36,
  },
  {
    id: 'custom',
    label: 'Custom',
    shortHint: 'Any amount, rate or tenure',
    amountPlaceholder: 'Enter amount in ₹',
    ratePlaceholder: '0 to 40%',
    durationPlaceholder: 'Months or years',
    defaultUnit: 'months',
    sliderAmountMax: 50_00_000,
    sliderAmountStep: 1_000,
    sliderRateMax: 36,
    sliderDurationMaxYears: 30,
    sliderDurationMaxMonths: 360,
  },
];

export interface LoanCalculationResult {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  processingFeePercent: number;
  extraMonthlyPrepayment: number;
  isZeroInterest: boolean;
  emi: number;
  totalInterest: number;
  totalRepayment: number;
  processingFee: number;
  effectiveTotalCost: number;
  amortization: AmortizationEntry[];
  yearlyTrend: {
    periodLabel: string;
    balance: number;
    interestPaid: number;
    principalPaid: number;
  }[];
  prepayment: {
    active: boolean;
    newTenureMonths: number;
    monthsSaved: number;
    newTotalInterest: number;
    interestSaved: number;
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Computes exact EMI, amortization schedule, fees, and prepayment savings.
 * Explicitly supports 0% interest (No-Cost / Product EMI) and fractional/short tenures.
 */
export function calculateLoanMetrics(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  processingFeePercent?: number;
  extraMonthlyPrepayment?: number;
}): LoanCalculationResult | null {
  const principal = Number(params.principal);
  const annualRate = Number(params.annualRate);
  const tenureMonths = Math.round(Number(params.tenureMonths));
  const processingFeePercent = Math.max(0, Number(params.processingFeePercent) || 0);
  const extraMonthlyPrepayment = Math.max(0, Number(params.extraMonthlyPrepayment) || 0);

  if (
    !Number.isFinite(principal) ||
    principal <= 0 ||
    !Number.isFinite(annualRate) ||
    annualRate < 0 ||
    annualRate > 100 ||
    !Number.isFinite(tenureMonths) ||
    tenureMonths < 1 ||
    tenureMonths > 600
  ) {
    return null;
  }

  const isZeroInterest = annualRate === 0;
  const r = annualRate / 12 / 100;

  const exactEmi = isZeroInterest
    ? principal / tenureMonths
    : (principal * r * Math.pow(1 + r, tenureMonths)) / (Math.pow(1 + r, tenureMonths) - 1);

  const totalRepayment = exactEmi * tenureMonths;
  const totalInterest = Math.max(0, totalRepayment - principal);
  const processingFee = (principal * processingFeePercent) / 100;

  let balance = principal;
  let cumInterest = 0;
  let cumPrincipal = 0;
  const amortization: AmortizationEntry[] = [];
  const yearlyTrend: LoanCalculationResult['yearlyTrend'] = [];
  const showMonthlyTrend = tenureMonths <= 12;

  for (let m = 1; m <= tenureMonths; m++) {
    const interestForMonth = isZeroInterest ? 0 : balance * r;
    const principalForMonth = m === tenureMonths ? balance : Math.min(balance, exactEmi - interestForMonth);
    balance = Math.max(0, balance - principalForMonth);

    cumInterest += interestForMonth;
    cumPrincipal += principalForMonth;

    amortization.push({
      month: m,
      emi: round2(principalForMonth + interestForMonth),
      principal: round2(principalForMonth),
      interest: round2(interestForMonth),
      balance: round2(balance),
    });

    if (showMonthlyTrend || m % 12 === 0 || m === tenureMonths) {
      yearlyTrend.push({
        periodLabel: showMonthlyTrend ? `M${m}` : `Yr ${Math.ceil(m / 12)}`,
        balance: round2(balance),
        interestPaid: round2(cumInterest),
        principalPaid: round2(cumPrincipal),
      });
    }
  }

  // Prepayment simulation
  let prepayMonths = tenureMonths;
  let prepayInterest = totalInterest;
  if (extraMonthlyPrepayment > 0) {
    let pBal = principal;
    let pMonths = 0;
    let pInt = 0;
    const pEmi = exactEmi + extraMonthlyPrepayment;
    while (pBal > 0.01 && pMonths < tenureMonths) {
      pMonths += 1;
      const mInt = isZeroInterest ? 0 : pBal * r;
      pInt += mInt;
      const mPrin = Math.min(pBal, Math.max(0.01, pEmi - mInt));
      pBal = Math.max(0, pBal - mPrin);
    }
    prepayMonths = pMonths;
    prepayInterest = pInt;
  }

  return {
    principal: round2(principal),
    annualRate: round2(annualRate),
    tenureMonths,
    processingFeePercent: round2(processingFeePercent),
    extraMonthlyPrepayment: round2(extraMonthlyPrepayment),
    isZeroInterest,
    emi: round2(exactEmi),
    totalInterest: round2(totalInterest),
    totalRepayment: round2(totalRepayment),
    processingFee: round2(processingFee),
    effectiveTotalCost: round2(totalRepayment + processingFee),
    amortization,
    yearlyTrend,
    prepayment: {
      active: extraMonthlyPrepayment > 0,
      newTenureMonths: prepayMonths,
      monthsSaved: Math.max(0, tenureMonths - prepayMonths),
      newTotalInterest: round2(prepayInterest),
      interestSaved: round2(Math.max(0, totalInterest - prepayInterest)),
    },
  };
}

export interface EmiAffordabilityResult {
  verdict: 'comfortable' | 'stretch' | 'high_risk' | 'needs_income';
  label: string;
  emiToIncomePct: number | null;
  totalObligations: number;
  postEmiSurplus: number;
  summary: string;
}

export function evaluateEmiAffordability(params: {
  newEmi: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  existingEmis: number;
}): EmiAffordabilityResult {
  const { newEmi, monthlyIncome, monthlyExpenses, existingEmis } = params;
  const totalObligations = round2(Math.max(0, existingEmis) + Math.max(0, newEmi));

  if (monthlyIncome <= 0) {
    return {
      verdict: 'needs_income',
      label: 'Enter Income',
      emiToIncomePct: null,
      totalObligations,
      postEmiSurplus: round2(-monthlyExpenses - totalObligations),
      summary: 'Enter your monthly income (or load from your profile) to check EMI affordability.',
    };
  }

  const emiToIncomePct = round2((totalObligations / monthlyIncome) * 100);
  const postEmiSurplus = round2(monthlyIncome - Math.max(0, monthlyExpenses) - totalObligations);

  if (postEmiSurplus < 0 || emiToIncomePct > 45) {
    return {
      verdict: 'high_risk',
      label: 'High Strain',
      emiToIncomePct,
      totalObligations,
      postEmiSurplus,
      summary:
        postEmiSurplus < 0
          ? `Expenses + EMIs exceed monthly income by ₹${Math.abs(postEmiSurplus).toLocaleString('en-IN')}.`
          : `Total EMIs take ${emiToIncomePct.toFixed(1)}% of income (above the 40% prudential threshold).`,
    };
  }

  if (emiToIncomePct > 35 || postEmiSurplus < monthlyIncome * 0.1) {
    return {
      verdict: 'stretch',
      label: 'Manageable Stretch',
      emiToIncomePct,
      totalObligations,
      postEmiSurplus,
      summary: `Total EMIs use ${emiToIncomePct.toFixed(1)}% of monthly income, leaving ₹${postEmiSurplus.toLocaleString('en-IN')}/mo cushion.`,
    };
  }

  return {
    verdict: 'comfortable',
    label: 'Comfortable',
    emiToIncomePct,
    totalObligations,
    postEmiSurplus,
    summary: `Within the 35% EMI guideline (${emiToIncomePct.toFixed(1)}% of income) with ₹${postEmiSurplus.toLocaleString('en-IN')}/mo remaining.`,
  };
}

// ---------------------------------------------------------------------------
// Learn Finance Calculators
// ---------------------------------------------------------------------------

export interface SipResult {
  totalInvested: number;
  estimatedGains: number;
  maturityValue: number;
  finalMonthlySip: number;
}

export function calculateSip(params: {
  monthlyInvestment: number;
  annualReturnPct: number;
  years: number;
  annualStepUpPct?: number;
}): SipResult {
  const baseSip = Math.max(0, Number(params.monthlyInvestment) || 0);
  const annualRate = Math.max(0, Number(params.annualReturnPct) || 0);
  const years = Math.max(1, Math.min(50, Math.round(Number(params.years) || 1)));
  const stepUp = Math.max(0, Math.min(50, Number(params.annualStepUpPct) || 0));

  const monthlyRate = annualRate / 12 / 100;
  let totalInvested = 0;
  let balance = 0;
  let currentSip = baseSip;

  for (let yr = 1; yr <= years; yr++) {
    for (let m = 1; m <= 12; m++) {
      totalInvested += currentSip;
      balance = (balance + currentSip) * (1 + monthlyRate);
    }
    if (yr < years && stepUp > 0) {
      currentSip = currentSip * (1 + stepUp / 100);
    }
  }

  return {
    totalInvested: round2(totalInvested),
    estimatedGains: round2(Math.max(0, balance - totalInvested)),
    maturityValue: round2(balance),
    finalMonthlySip: round2(currentSip),
  };
}

export interface EmergencyFundResult {
  requiredReserve: number;
  shortfall: number;
  surplus: number;
  monthsCurrentlyCovered: number;
  monthsToBuild: number | null;
}

export function calculateEmergencyFund(params: {
  essentialMonthlyExpenses: number;
  coverageMonths: number;
  existingSavings: number;
  monthlyContribution?: number;
}): EmergencyFundResult {
  const essential = Math.max(0, Number(params.essentialMonthlyExpenses) || 0);
  const months = Math.max(1, Math.min(24, Math.round(Number(params.coverageMonths) || 6)));
  const existing = Math.max(0, Number(params.existingSavings) || 0);
  const monthlyContrib = Math.max(0, Number(params.monthlyContribution) || 0);

  const requiredReserve = round2(essential * months);
  const shortfall = round2(Math.max(0, requiredReserve - existing));
  const surplus = round2(Math.max(0, existing - requiredReserve));
  const monthsCurrentlyCovered = essential > 0 ? round2(existing / essential) : 0;
  const monthsToBuild =
    shortfall === 0 ? 0 : monthlyContrib > 0 ? Math.ceil(shortfall / monthlyContrib) : null;

  return {
    requiredReserve,
    shortfall,
    surplus,
    monthsCurrentlyCovered,
    monthsToBuild,
  };
}

export interface RuleOf72Result {
  approxYears: number | null;
  exactYears: number | null;
}

export function calculateRuleOf72(annualReturnPct: number): RuleOf72Result {
  const r = Number(annualReturnPct);
  if (!Number.isFinite(r) || r <= 0) {
    return { approxYears: null, exactYears: null };
  }
  const approxYears = round2(72 / r);
  const exactYears = round2(Math.log(2) / Math.log(1 + r / 100));
  return { approxYears, exactYears };
}

export interface InflationResult {
  futureEquivalentCost: number;
  purchasingPowerValue: number;
  purchasingPowerLossPct: number;
}

export function calculateInflation(params: {
  currentAmount: number;
  annualInflationPct: number;
  years: number;
}): InflationResult {
  const amt = Math.max(0, Number(params.currentAmount) || 0);
  const rate = Math.max(0, Number(params.annualInflationPct) || 0) / 100;
  const years = Math.max(1, Math.min(50, Math.round(Number(params.years) || 1)));

  const factor = Math.pow(1 + rate, years);
  const futureEquivalentCost = round2(amt * factor);
  const purchasingPowerValue = factor > 0 ? round2(amt / factor) : amt;
  const purchasingPowerLossPct =
    amt > 0 ? round2(((amt - purchasingPowerValue) / amt) * 100) : 0;

  return {
    futureEquivalentCost,
    purchasingPowerValue,
    purchasingPowerLossPct,
  };
}

export interface GoalPlanResult {
  remainingGap: number;
  progressPct: number;
  monthsRemaining: number;
  requiredMonthlySimple: number;
  requiredMonthlyInvested: number;
}

export function calculateGoalPlan(params: {
  targetAmount: number;
  currentSavings: number;
  monthsRemaining: number;
  expectedReturnPct?: number;
}): GoalPlanResult {
  const target = Math.max(0, Number(params.targetAmount) || 0);
  const current = Math.max(0, Number(params.currentSavings) || 0);
  const months = Math.max(1, Math.min(600, Math.round(Number(params.monthsRemaining) || 12)));
  const r = Math.max(0, Number(params.expectedReturnPct) || 0) / 12 / 100;

  const remainingGap = round2(Math.max(0, target - current));
  const progressPct = target > 0 ? Math.min(100, round2((current / target) * 100)) : 0;
  const requiredMonthlySimple = round2(remainingGap / months);

  let requiredMonthlyInvested = requiredMonthlySimple;
  if (r > 0 && remainingGap > 0) {
    const fvCurrent = current * Math.pow(1 + r, months);
    const neededFromSip = Math.max(0, target - fvCurrent);
    if (neededFromSip <= 0) {
      requiredMonthlyInvested = 0;
    } else {
      const annuityFactor = ((Math.pow(1 + r, months) - 1) / r) * (1 + r);
      requiredMonthlyInvested = round2(neededFromSip / annuityFactor);
    }
  }

  return {
    remainingGap,
    progressPct,
    monthsRemaining: months,
    requiredMonthlySimple,
    requiredMonthlyInvested,
  };
}
