import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Calculator,
  Car,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Home,
  Info,
  Loader2,
  PieChart,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sliders,
  Smartphone,
  Table as TableIcon,
  Trash2,
  User,
  Wallet,
  Zap,
} from 'lucide-react';
import { Badge, ConfirmDialog } from '@/components/ui';
import { EmeraldWalletCard, FrostedCard } from '@/components/ui/fintech';
import {
  dashboardService,
  loanService,
  profileService,
  type SavedLoan,
} from '@/services/api';
import { formatCompact, formatCurrency } from '@/utils';
import {
  calculateLoanMetrics,
  evaluateEmiAffordability,
  LOAN_TYPE_CONFIGS,
  type LoanCalculationResult,
  type LoanTypeId,
} from '@/utils/financeCalculators';
import type { LoanDrawerTab } from '@/components/loans/LoanDetailsDrawer';

const LoanDetailsDrawer = lazy(() => import('@/components/loans/LoanDetailsDrawer'));

const LOAN_TYPE_ICONS: Record<LoanTypeId, React.ElementType> = {
  home: Home,
  vehicle: Car,
  education: GraduationCap,
  personal: User,
  product: Smartphone,
  custom: Sliders,
};

export default function LoansPage() {
  // Empty, user-controlled inputs — zero auto-populated loan values
  const [loanType, setLoanType] = useState<LoanTypeId>('home');
  const [amountInput, setAmountInput] = useState<string>('');
  const [rateInput, setRateInput] = useState<string>('');
  const [durationInput, setDurationInput] = useState<string>('');
  const [durationUnit, setDurationUnit] = useState<'years' | 'months'>('years');

  // Expandable Advanced Options (hidden by default)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSliders, setShowSliders] = useState(false);
  const [processingFeeInput, setProcessingFeeInput] = useState<string>('');
  const [extraPrepayInput, setExtraPrepayInput] = useState<string>('');

  // Calculated result state (only populated after valid user input + Calculate)
  const [calculated, setCalculated] = useState<LoanCalculationResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Progressive-disclosure drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<LoanDrawerTab>('schedule');

  // Affordability check (user-controlled; explicit opt-in to load real ledger data)
  const [affordIncomeInput, setAffordIncomeInput] = useState<string>('');
  const [affordExpenseInput, setAffordExpenseInput] = useState<string>('');
  const [affordSourceNote, setAffordSourceNote] = useState<string | null>(null);
  const [loadingLedgerForAfford, setLoadingLedgerForAfford] = useState(false);

  // Explicit Save & Manage Custom Loans (existing /api/loans backend)
  const [savedLoans, setSavedLoans] = useState<SavedLoan[]>(() => loanService.getCachedList() ?? []);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [loanNameInput, setLoanNameInput] = useState('');
  const [savingLoan, setSavingLoan] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedLoan | null>(null);

  const activeConfig = useMemo(
    () => LOAN_TYPE_CONFIGS.find((c) => c.id === loanType) || LOAN_TYPE_CONFIGS[0],
    [loanType]
  );

  useEffect(() => {
    loanService
      .list()
      .then(setSavedLoans)
      .catch(() => {});
  }, []);

  const existingSavedEmis = useMemo(
    () => savedLoans.reduce((sum, l) => sum + (Number(l.emi) || 0), 0),
    [savedLoans]
  );

  function parseNumeric(raw: string): number {
    const cleaned = raw.replace(/,/g, '').trim();
    if (!cleaned) return NaN;
    return Number(cleaned);
  }

  function handleSelectLoanType(id: LoanTypeId) {
    setLoanType(id);
    const cfg = LOAN_TYPE_CONFIGS.find((c) => c.id === id);
    if (cfg && !durationInput.trim()) {
      setDurationUnit(cfg.defaultUnit);
    }
    setFormError(null);
  }

  function computeFromCurrentInputs(overridePrepay?: number) {
    setFormError(null);
    const principal = parseNumeric(amountInput);
    const annualRate = rateInput.trim() === '' ? NaN : parseNumeric(rateInput);
    const durationNum = parseNumeric(durationInput);

    if (!Number.isFinite(principal) || principal <= 0) {
      setFormError('Enter a valid loan amount greater than ₹0.');
      return;
    }
    if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) {
      setFormError('Enter an annual interest rate between 0% (No-Cost EMI) and 100%.');
      return;
    }
    if (!Number.isFinite(durationNum) || durationNum <= 0) {
      setFormError('Enter a valid repayment duration.');
      return;
    }

    const tenureMonths =
      durationUnit === 'years' ? Math.round(durationNum * 12) : Math.round(durationNum);
    if (tenureMonths < 1 || tenureMonths > 600) {
      setFormError('Repayment duration must be between 1 month and 50 years (600 months).');
      return;
    }

    const procFee = processingFeeInput.trim() ? Math.max(0, Number(processingFeeInput) || 0) : 0;
    const extraPrepay =
      overridePrepay !== undefined
        ? overridePrepay
        : extraPrepayInput.trim()
          ? Math.max(0, Number(extraPrepayInput) || 0)
          : 0;

    const res = calculateLoanMetrics({
      principal,
      annualRate,
      tenureMonths,
      processingFeePercent: procFee,
      extraMonthlyPrepayment: extraPrepay,
    });

    if (!res) {
      setFormError('Please verify your inputs and try again.');
      return;
    }
    setCalculated(res);
    setShowSaveForm(false);
    setSaveNotice(null);
  }

  function handleCalculateSubmit(e: React.FormEvent) {
    e.preventDefault();
    computeFromCurrentInputs();
  }

  function handleReset() {
    setAmountInput('');
    setRateInput('');
    setDurationInput('');
    setProcessingFeeInput('');
    setExtraPrepayInput('');
    setCalculated(null);
    setFormError(null);
    setShowSaveForm(false);
    setSaveNotice(null);
  }

  function openDrawerAt(tab: LoanDrawerTab) {
    setDrawerTab(tab);
    setDrawerOpen(true);
  }

  async function handleLoadLedgerForAffordability() {
    setLoadingLedgerForAfford(true);
    try {
      const [profile, dash] = await Promise.all([
        profileService.get(),
        dashboardService.getData('2000-01-01', '2099-12-31'),
      ]);
      const monthCount = Math.max(1, dash.income_vs_expenses.length || 1);
      const avgMonthlyIncome =
        dash.total_income > 0
          ? Math.round(dash.total_income / monthCount)
          : Math.round(profile?.monthly_income || 0);
      const avgMonthlyExpenses =
        dash.total_expenses > 0 ? Math.round(dash.total_expenses / monthCount) : 0;

      if (avgMonthlyIncome > 0) setAffordIncomeInput(String(avgMonthlyIncome));
      if (avgMonthlyExpenses > 0) setAffordExpenseInput(String(avgMonthlyExpenses));
      setAffordSourceNote(
        dash.total_income > 0 || dash.total_expenses > 0
          ? 'Loaded average monthly figures from your recorded FinOracle ledger.'
          : profile?.monthly_income
            ? 'Loaded planned monthly income from your FinOracle profile.'
            : 'No recorded income found yet — enter your monthly income manually.'
      );
    } catch {
      setAffordSourceNote('Could not fetch ledger data — enter your monthly income manually.');
    } finally {
      setLoadingLedgerForAfford(false);
    }
  }

  async function handleSaveLoan(e: React.FormEvent) {
    e.preventDefault();
    if (!calculated) return;
    const cleanName = loanNameInput.trim() || `${activeConfig.label} Loan`;
    setSavingLoan(true);
    try {
      const created = await loanService.create({
        name: cleanName,
        principal: calculated.principal,
        interest_rate: calculated.annualRate,
        tenure_months: calculated.tenureMonths,
        emi: calculated.emi,
      });
      setSavedLoans((prev) => [created, ...prev]);
      setShowSaveForm(false);
      setLoanNameInput('');
      setSaveNotice(`Saved "${created.name}" to your loan list (not added to transactions).`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save loan.');
    } finally {
      setSavingLoan(false);
    }
  }

  async function handleDeleteSavedLoan() {
    if (!deleteTarget) return;
    try {
      await loanService.delete(deleteTarget.id);
      setSavedLoans((prev) => prev.filter((l) => l.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      console.error('Failed to delete saved loan:', err);
    }
  }

  function handleLoadSavedLoan(loan: SavedLoan) {
    setLoanType('custom');
    setAmountInput(String(loan.principal));
    setRateInput(String(loan.interest_rate));
    if (loan.tenure_months % 12 === 0 && loan.tenure_months >= 12) {
      setDurationUnit('years');
      setDurationInput(String(loan.tenure_months / 12));
    } else {
      setDurationUnit('months');
      setDurationInput(String(loan.tenure_months));
    }
    setProcessingFeeInput('');
    setExtraPrepayInput('');
    const res = calculateLoanMetrics({
      principal: loan.principal,
      annualRate: loan.interest_rate,
      tenureMonths: loan.tenure_months,
    });
    setCalculated(res);
    setFormError(null);
  }

  const affordability = useMemo(() => {
    if (!calculated) return null;
    return evaluateEmiAffordability({
      newEmi: calculated.emi,
      monthlyIncome: Math.max(0, Number(affordIncomeInput) || 0),
      monthlyExpenses: Math.max(0, Number(affordExpenseInput) || 0),
      existingEmis: existingSavedEmis,
    });
  }, [calculated, affordIncomeInput, affordExpenseInput, existingSavedEmis]);

  const parsedAmountPreview = parseNumeric(amountInput);

  const formatTenureLabel = (months: number) => {
    const yrs = Math.floor(months / 12);
    const rem = months % 12;
    if (yrs === 0) return `${rem} mo`;
    if (rem === 0) return `${yrs} yr${yrs === 1 ? '' : 's'}`;
    return `${yrs}y ${rem}m`;
  };

  return (
    <div className="space-y-6 min-w-0 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-card-border/60">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-text-primary tracking-tight">
            Loan &amp; EMI Calculator
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
            Calculate exact monthly EMIs for home, education, personal, or 0% no-cost product plans — with schedules &amp; comparisons on demand.
          </p>
        </div>
      </div>

      {/* Compact Selectable Loan Types */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Select loan type">
        {LOAN_TYPE_CONFIGS.map((cfg) => {
          const Icon = LOAN_TYPE_ICONS[cfg.id];
          const active = loanType === cfg.id;
          return (
            <button
              key={cfg.id}
              type="button"
              onClick={() => handleSelectLoanType(cfg.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-card-border bg-[var(--card)] text-text-secondary hover:border-primary/45 hover:text-text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cfg.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Minimal User-Controlled Form (5 cols) */}
        <FrostedCard className="lg:col-span-5">
          <form onSubmit={handleCalculateSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-primary" />
                  <span>{activeConfig.label} EMI Inputs</span>
                </h2>
                <p className="text-[11px] text-text-muted mt-0.5">{activeConfig.shortHint}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSliders((v) => !v)}
                className="text-[11px] font-semibold text-primary hover:underline"
              >
                {showSliders ? 'Hide sliders' : 'Show sliders'}
              </button>
            </div>

            {formError && (
              <div className="rounded-xl border border-negative/30 bg-negative/10 px-3 py-2.5 text-xs text-negative">
                {formError}
              </div>
            )}

            {/* Loan Amount */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="loan-amount-input"
                  className="text-xs font-semibold text-text-secondary"
                >
                  Loan Amount (₹)
                </label>
                {Number.isFinite(parsedAmountPreview) && parsedAmountPreview > 0 && (
                  <span className="text-[11px] font-semibold tabular-nums text-primary">
                    {formatCurrency(parsedAmountPreview)} ({formatCompact(parsedAmountPreview)})
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-text-muted">
                  ₹
                </span>
                <input
                  id="loan-amount-input"
                  type="number"
                  min={1}
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={activeConfig.amountPlaceholder}
                  className="input-field py-2.5 pl-8 text-sm font-semibold tabular-nums"
                />
              </div>
              {showSliders && (
                <input
                  type="range"
                  aria-label="Loan amount slider"
                  min={1000}
                  max={activeConfig.sliderAmountMax}
                  step={activeConfig.sliderAmountStep}
                  value={Number.isFinite(parsedAmountPreview) && parsedAmountPreview > 0 ? Math.min(activeConfig.sliderAmountMax, parsedAmountPreview) : 1000}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="mt-2 w-full accent-primary cursor-pointer"
                />
              )}
            </div>

            {/* Annual Interest Rate (0% supported!) */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="loan-rate-input"
                  className="text-xs font-semibold text-text-secondary"
                >
                  Annual Interest Rate (% p.a.)
                </label>
                <span className="text-[11px] text-text-muted">Enter 0 for No-Cost EMI</span>
              </div>
              <div className="relative">
                <input
                  id="loan-rate-input"
                  type="number"
                  min={0}
                  max={100}
                  step={0.05}
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  placeholder={activeConfig.ratePlaceholder}
                  className="input-field py-2.5 pr-9 text-sm font-semibold tabular-nums"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">
                  %
                </span>
              </div>
              {showSliders && (
                <input
                  type="range"
                  aria-label="Annual interest rate slider"
                  min={0}
                  max={activeConfig.sliderRateMax}
                  step={0.25}
                  value={rateInput !== '' && Number.isFinite(Number(rateInput)) ? Math.min(activeConfig.sliderRateMax, Number(rateInput)) : 0}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="mt-2 w-full accent-primary cursor-pointer"
                />
              )}
            </div>

            {/* Repayment Duration + Months/Years Toggle */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="loan-duration-input"
                  className="text-xs font-semibold text-text-secondary"
                >
                  Repayment Duration
                </label>
                <div className="inline-flex rounded-lg border border-card-border bg-[var(--bg)] p-0.5 text-[11px]">
                  {(['months', 'years'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setDurationUnit(unit)}
                      className={`rounded-md px-2.5 py-0.5 font-semibold capitalize transition-colors ${
                        durationUnit === unit
                          ? 'bg-primary text-white'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="loan-duration-input"
                type="number"
                min={1}
                max={durationUnit === 'years' ? 50 : 600}
                step={durationUnit === 'years' ? 0.5 : 1}
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
                placeholder={activeConfig.durationPlaceholder}
                className="input-field py-2.5 text-sm font-semibold tabular-nums"
              />
              {showSliders && (
                <input
                  type="range"
                  aria-label="Repayment duration slider"
                  min={1}
                  max={
                    durationUnit === 'years'
                      ? activeConfig.sliderDurationMaxYears
                      : activeConfig.sliderDurationMaxMonths
                  }
                  step={1}
                  value={
                    durationInput !== '' && Number.isFinite(Number(durationInput))
                      ? Math.max(1, Number(durationInput))
                      : 1
                  }
                  onChange={(e) => setDurationInput(e.target.value)}
                  className="mt-2 w-full accent-primary cursor-pointer"
                />
              )}
            </div>

            {/* Expandable Advanced Options */}
            <div className="rounded-xl border border-card-border bg-[var(--bg)]">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                aria-expanded={showAdvanced}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-text-secondary hover:text-text-primary"
              >
                <span>Advanced Options (Processing Fee &amp; Prepayment)</span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4 text-text-muted" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-text-muted" />
                )}
              </button>

              {showAdvanced && (
                <div className="grid grid-cols-1 gap-3 border-t border-card-border px-3.5 py-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="loan-proc-fee"
                      className="mb-1 block text-[11px] font-semibold text-text-muted"
                    >
                      Processing Fee (%)
                    </label>
                    <input
                      id="loan-proc-fee"
                      type="number"
                      min={0}
                      max={15}
                      step={0.1}
                      value={processingFeeInput}
                      onChange={(e) => setProcessingFeeInput(e.target.value)}
                      placeholder="e.g. 0.5"
                      className="input-field py-1.5 text-xs font-semibold tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="loan-prepay"
                      className="mb-1 block text-[11px] font-semibold text-text-muted"
                    >
                      Extra Monthly Prepay (₹)
                    </label>
                    <input
                      id="loan-prepay"
                      type="number"
                      min={0}
                      step={500}
                      value={extraPrepayInput}
                      onChange={(e) => setExtraPrepayInput(e.target.value)}
                      placeholder="e.g. 2000"
                      className="input-field py-1.5 text-xs font-semibold tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Calculate & Reset Buttons */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                className="btn-primary flex-1 py-2.5 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Calculator className="h-4 w-4" />
                <span>Calculate EMI</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="btn-secondary py-2.5 px-4 text-xs sm:text-sm inline-flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </form>
        </FrostedCard>

        {/* Right: Clean Empty Prompt OR Emerald Result Card + On-Demand Drawers + Affordability (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {!calculated ? (
            <FrostedCard className="flex flex-col items-center justify-center py-14 px-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 mb-4">
                <Calculator className="h-7 w-7" />
              </div>
              <h2 className="text-base font-bold text-text-primary">
                Enter your loan terms to calculate exact EMI
              </h2>
              <p className="mt-1.5 max-w-md text-xs text-text-secondary leading-relaxed">
                No pre-filled assumptions or fabricated estimates. Enter any loan amount (even a small
                gadget EMI at 0% interest), rate, and duration on the left to inspect your monthly EMI,
                affordability, and repayment schedule.
              </p>
            </FrostedCard>
          ) : (
            <>
              {/* Premium Emerald-Glass Result Card */}
              <EmeraldWalletCard
                label="Monthly EMI"
                statusLabel={
                  calculated.isZeroInterest
                    ? `0% No-Cost · ${formatTenureLabel(calculated.tenureMonths)}`
                    : `${calculated.annualRate}% p.a. · ${formatTenureLabel(calculated.tenureMonths)}`
                }
                statusTone={calculated.isZeroInterest ? 'positive' : 'neutral'}
                amount={calculated.emi}
                subtitle={`Fixed monthly installment across ${calculated.tenureMonths} month${calculated.tenureMonths === 1 ? '' : 's'}`}
                metrics={[
                  { label: 'Principal', value: formatCurrency(calculated.principal) },
                  { label: 'Total Interest', value: formatCurrency(calculated.totalInterest) },
                  { label: 'Total Repayment', value: formatCurrency(calculated.totalRepayment) },
                ]}
                actionLabel="Repayment Schedule"
                onAction={() => openDrawerAt('schedule')}
              />

              {/* Processing Fee & Effective Total Cost (explicitly separate) + Save Loan Action */}
              <FrostedCard className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                        Processing Fee ({calculated.processingFeePercent}%)
                      </p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-text-primary">
                        {formatCurrency(calculated.processingFee)}
                      </p>
                    </div>
                    <div className="h-7 w-px bg-card-border" aria-hidden="true" />
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                        Total Effective Cost
                      </p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-text-primary">
                        {formatCurrency(calculated.effectiveTotalCost)}
                      </p>
                    </div>
                    {calculated.prepayment.active && calculated.prepayment.monthsSaved > 0 && (
                      <>
                        <div className="h-7 w-px bg-card-border" aria-hidden="true" />
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-positive">
                            Prepayment Savings
                          </p>
                          <p className="mt-0.5 text-sm font-bold tabular-nums text-positive">
                            {formatCurrency(calculated.prepayment.interestSaved)} ·{' '}
                            {formatTenureLabel(calculated.prepayment.monthsSaved)} faster
                          </p>
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setLoanNameInput(`${activeConfig.label} Loan`);
                      setShowSaveForm((v) => !v);
                    }}
                    className="btn-secondary py-1.5 px-3 text-xs inline-flex items-center gap-1.5"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-primary" />
                    <span>Save Loan</span>
                  </button>
                </div>

                {showSaveForm && (
                  <form
                    onSubmit={handleSaveLoan}
                    className="mt-3 flex flex-wrap items-center gap-2 border-t border-card-border pt-3"
                  >
                    <input
                      type="text"
                      value={loanNameInput}
                      onChange={(e) => setLoanNameInput(e.target.value)}
                      placeholder="Name this loan (e.g. Laptop No-Cost EMI)"
                      className="input-field py-1.5 text-xs flex-1 min-w-[180px]"
                      required
                    />
                    <button
                      type="submit"
                      disabled={savingLoan}
                      className="btn-primary py-1.5 px-3.5 text-xs inline-flex items-center gap-1.5"
                    >
                      {savingLoan ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      )}
                      <span>Confirm Save</span>
                    </button>
                  </form>
                )}

                {saveNotice && (
                  <p className="mt-2.5 text-[11px] font-medium text-positive">{saveNotice}</p>
                )}
              </FrostedCard>

              {/* 4 Progressive-Disclosure Drawer Triggers */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { id: 'schedule', label: 'Repayment Schedule', icon: TableIcon },
                    { id: 'prepayment', label: 'Prepayment Savings', icon: Zap },
                    { id: 'breakdown', label: 'Principal vs Interest', icon: PieChart },
                    { id: 'compare', label: 'Compare Loans', icon: Scale },
                  ] as const
                ).map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => openDrawerAt(action.id)}
                    className="flex flex-col items-start gap-1.5 rounded-2xl border border-card-border bg-[var(--card)]/95 p-3 text-left text-xs font-semibold text-text-primary shadow-[var(--shadow-soft)] transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <action.icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="leading-tight">{action.label}</span>
                  </button>
                ))}
              </div>

              {/* Simple EMI Affordability Check */}
              {affordability && (
                <FrostedCard className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-primary" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">
                        EMI Affordability Check
                      </h3>
                      <Badge
                        variant={
                          affordability.verdict === 'comfortable'
                            ? 'positive'
                            : affordability.verdict === 'high_risk'
                              ? 'negative'
                              : affordability.verdict === 'stretch'
                                ? 'warning'
                                : 'default'
                        }
                      >
                        {affordability.label}
                      </Badge>
                    </div>
                    <button
                      type="button"
                      disabled={loadingLedgerForAfford}
                      onClick={() => void handleLoadLedgerForAffordability()}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline"
                    >
                      {loadingLedgerForAfford ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wallet className="h-3 w-3" />
                      )}
                      <span>Use my recorded income &amp; expenses</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-text-muted">
                        Monthly Take-Home Income (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={affordIncomeInput}
                        onChange={(e) => setAffordIncomeInput(e.target.value)}
                        placeholder="Enter monthly income"
                        className="input-field py-1.5 text-xs font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-text-muted">
                        Monthly Expenses (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={affordExpenseInput}
                        onChange={(e) => setAffordExpenseInput(e.target.value)}
                        placeholder="Enter monthly expenses"
                        className="input-field py-1.5 text-xs font-semibold tabular-nums"
                      />
                    </div>
                  </div>

                  <p className="text-xs text-text-secondary">{affordability.summary}</p>
                  <p className="flex items-start gap-1.5 text-[11px] text-text-muted">
                    <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      {affordSourceNote ? `${affordSourceNote} ` : ''}
                      Assumes a 35%–40% EMI-to-income ceiling
                      {existingSavedEmis > 0
                        ? ` and includes ${formatCurrency(existingSavedEmis)}/mo from your ${savedLoans.length} saved loan(s). `
                        : '. '}
                      Simulated loans are never added to your transactions automatically.
                    </span>
                  </p>
                </FrostedCard>
              )}
            </>
          )}

          {/* Saved Custom Loans List (only shown when user has explicitly saved loans) */}
          {savedLoans.length > 0 && (
            <FrostedCard className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">
                  Saved Loans ({savedLoans.length})
                </h3>
                <span className="text-[11px] tabular-nums text-text-muted">
                  Combined EMI: <strong>{formatCurrency(existingSavedEmis)}/mo</strong>
                </span>
              </div>
              <ul className="divide-y divide-card-border">
                {savedLoans.map((loan) => (
                  <li
                    key={loan.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs first:pt-0 last:pb-0"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSavedLoan(loan)}
                      className="min-w-0 text-left hover:text-primary"
                    >
                      <p className="truncate font-semibold text-text-primary">{loan.name}</p>
                      <p className="text-[11px] text-text-muted tabular-nums">
                        {formatCurrency(loan.principal)} · {loan.interest_rate}% p.a. ·{' '}
                        {formatTenureLabel(loan.tenure_months)}
                      </p>
                    </button>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-bold tabular-nums text-primary">
                        {formatCurrency(loan.emi)}/mo
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(loan)}
                        aria-label={`Delete saved loan ${loan.name}`}
                        className="p-1 text-text-muted hover:text-negative"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </FrostedCard>
          )}
        </div>
      </div>

      {/* Lazy-Loaded Loan Details Drawer */}
      {calculated && (
        <Suspense fallback={null}>
          <LoanDetailsDrawer
            open={drawerOpen}
            initialTab={drawerTab}
            onClose={() => setDrawerOpen(false)}
            result={calculated}
            savedLoans={savedLoans}
            onApplyExtraPrepayment={(amt) => {
              setExtraPrepayInput(amt > 0 ? String(amt) : '');
              computeFromCurrentInputs(amt);
            }}
          />
        </Suspense>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Saved Loan"
        description={`Remove "${deleteTarget?.name}" (${deleteTarget ? formatCurrency(deleteTarget.emi) : ''}/mo) from your saved loans?`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDeleteSavedLoan}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
