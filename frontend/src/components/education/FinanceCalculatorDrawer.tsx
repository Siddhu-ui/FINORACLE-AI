import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Loader2,
  RotateCcw,
  Target,
  Wallet,
} from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge } from '@/components/ui';
import { AnimatedCurrency } from '@/components/ui/fintech';
import { dashboardService, goalService } from '@/services/api';
import { formatCurrency, toLocalDateString } from '@/utils';
import {
  calculateEmergencyFund,
  calculateGoalPlan,
  calculateInflation,
  calculateRuleOf72,
  calculateSip,
} from '@/utils/financeCalculators';

export type LearnCalculatorId = 'sip' | 'emergency' | 'rule72' | 'inflation' | 'goal';

interface FinanceCalculatorDrawerProps {
  calculator: LearnCalculatorId | null;
  onClose: () => void;
  onOpenGoalsPage: () => void;
}

const DRAWER_META: Record<
  LearnCalculatorId,
  { title: string; subtitle: string; badge: string }
> = {
  sip: {
    title: 'SIP Wealth Calculator',
    subtitle: 'Estimate systematic monthly investing with optional annual step-up',
    badge: 'Projection',
  },
  emergency: {
    title: 'Emergency Fund Planner',
    subtitle: 'Size your 3–12 month liquid safety buffer and savings timeline',
    badge: 'Safety Buffer',
  },
  rule72: {
    title: 'Rule of 72',
    subtitle: 'Quickly estimate how many years it takes to double your money',
    badge: 'Mental Math',
  },
  inflation: {
    title: 'Inflation Impact Calculator',
    subtitle: 'See how rising prices affect future costs and purchasing power',
    badge: 'Purchasing Power',
  },
  goal: {
    title: 'Goal Planner',
    subtitle: 'Calculate required monthly savings and send straight to Goal Guardian',
    badge: 'Goal Guardian',
  },
};

function SyncedField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  prefix,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step: number;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-text-secondary">{label}</label>
        <div className="relative w-32">
          {prefix && (
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">
              {prefix}
            </span>
          )}
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            aria-label={label}
            value={value}
            onChange={(e) => {
              const n = Number(e.target.value);
              onChange(Number.isFinite(n) ? Math.max(0, n) : 0);
            }}
            className={`input-field py-1.5 text-right text-xs font-bold tabular-nums ${
              prefix ? 'pl-6 pr-2.5' : suffix ? 'pl-2.5 pr-7' : 'px-2.5'
            }`}
          />
          {suffix && (
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-text-muted">
              {suffix}
            </span>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        aria-label={`${label} slider`}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary cursor-pointer"
      />
    </div>
  );
}

function FormulaAccordion({ title, formula, detail }: { title: string; formula: string; detail: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-card-border bg-[var(--bg)] text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-3.5 py-2.5 font-semibold text-text-secondary hover:text-text-primary"
      >
        <span>{title}</span>
        {open ? <ChevronUp className="h-4 w-4 text-text-muted" /> : <ChevronDown className="h-4 w-4 text-text-muted" />}
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-card-border px-3.5 py-3 text-[11px] text-text-secondary">
          <p className="font-mono font-semibold text-text-primary">{formula}</p>
          <p className="leading-relaxed">{detail}</p>
        </div>
      )}
    </div>
  );
}

export default function FinanceCalculatorDrawer({
  calculator,
  onClose,
  onOpenGoalsPage,
}: FinanceCalculatorDrawerProps) {
  // SIP state
  const [sipMonthly, setSipMonthly] = useState(5000);
  const [sipReturn, setSipReturn] = useState(12);
  const [sipYears, setSipYears] = useState(10);
  const [sipStepUp, setSipStepUp] = useState(0);

  // Emergency Fund state
  const [efExpenses, setEfExpenses] = useState(25000);
  const [efMonths, setEfMonths] = useState(6);
  const [efExisting, setEfExisting] = useState(0);
  const [efMonthlySave, setEfMonthlySave] = useState(5000);
  const [loadingUserExpenses, setLoadingUserExpenses] = useState(false);
  const [efDataNote, setEfDataNote] = useState<string | null>(null);

  // Rule of 72 state
  const [ruleRate, setRuleRate] = useState(12);

  // Inflation state
  const [infAmount, setInfAmount] = useState(50000);
  const [infRate, setInfRate] = useState(6);
  const [infYears, setInfYears] = useState(10);

  // Goal Planner state
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState(100000);
  const [goalCurrent, setGoalCurrent] = useState(10000);
  const [goalMonths, setGoalMonths] = useState(24);
  const [goalReturn, setGoalReturn] = useState(0);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalSavedMsg, setGoalSavedMsg] = useState<string | null>(null);

  const sipRes = useMemo(
    () =>
      calculateSip({
        monthlyInvestment: sipMonthly,
        annualReturnPct: sipReturn,
        years: sipYears,
        annualStepUpPct: sipStepUp,
      }),
    [sipMonthly, sipReturn, sipYears, sipStepUp]
  );

  const efRes = useMemo(
    () =>
      calculateEmergencyFund({
        essentialMonthlyExpenses: efExpenses,
        coverageMonths: efMonths,
        existingSavings: efExisting,
        monthlyContribution: efMonthlySave,
      }),
    [efExpenses, efMonths, efExisting, efMonthlySave]
  );

  const ruleRes = useMemo(() => calculateRuleOf72(ruleRate), [ruleRate]);

  const infRes = useMemo(
    () =>
      calculateInflation({
        currentAmount: infAmount,
        annualInflationPct: infRate,
        years: infYears,
      }),
    [infAmount, infRate, infYears]
  );

  const goalRes = useMemo(
    () =>
      calculateGoalPlan({
        targetAmount: goalTarget,
        currentSavings: goalCurrent,
        monthsRemaining: goalMonths,
        expectedReturnPct: goalReturn,
      }),
    [goalTarget, goalCurrent, goalMonths, goalReturn]
  );

  async function loadActualExpensesForEmergencyFund() {
    setLoadingUserExpenses(true);
    setEfDataNote(null);
    try {
      const dash = await dashboardService.getData('2000-01-01', '2099-12-31');
      const monthsCount = Math.max(1, dash.income_vs_expenses.length || 1);
      if (dash.total_expenses > 0) {
        const avg = Math.round(dash.total_expenses / monthsCount);
        setEfExpenses(avg);
        setEfDataNote(`Loaded your average monthly expenses (${formatCurrency(avg)}/mo) from your recorded ledger.`);
      } else {
        setEfDataNote('No recorded expenses found yet — adjust the slider or enter your estimate manually.');
      }
    } catch {
      setEfDataNote('Could not load recorded expenses — enter your monthly essentials manually.');
    } finally {
      setLoadingUserExpenses(false);
    }
  }

  async function handleSaveToGoalGuardian() {
    if (goalTarget <= 0) return;
    setSavingGoal(true);
    setGoalSavedMsg(null);
    try {
      const targetDate = new Date();
      targetDate.setMonth(targetDate.getMonth() + Math.max(1, goalMonths));
      const created = await goalService.create({
        title: goalTitle.trim() || `Goal (${formatCurrency(goalTarget)})`,
        description: `Planned via Learn Finance Goal Planner (${goalMonths} months horizon).`,
        target_amount: goalTarget,
        current_amount: goalCurrent,
        target_date: toLocalDateString(targetDate),
        monthly_contribution: Math.max(1, Math.round(goalRes.requiredMonthlyInvested || goalRes.requiredMonthlySimple)),
        color: '#0D9488',
      });
      setGoalSavedMsg(`Saved "${created.title}" to Goal Guardian.`);
    } catch (err) {
      setGoalSavedMsg(err instanceof Error ? err.message : 'Unable to save goal.');
    } finally {
      setSavingGoal(false);
    }
  }

  function handleReset() {
    if (calculator === 'sip') {
      setSipMonthly(5000);
      setSipReturn(12);
      setSipYears(10);
      setSipStepUp(0);
    } else if (calculator === 'emergency') {
      setEfExpenses(25000);
      setEfMonths(6);
      setEfExisting(0);
      setEfMonthlySave(5000);
      setEfDataNote(null);
    } else if (calculator === 'rule72') {
      setRuleRate(12);
    } else if (calculator === 'inflation') {
      setInfAmount(50000);
      setInfRate(6);
      setInfYears(10);
    } else if (calculator === 'goal') {
      setGoalTitle('');
      setGoalTarget(100000);
      setGoalCurrent(10000);
      setGoalMonths(24);
      setGoalReturn(0);
      setGoalSavedMsg(null);
    }
  }

  const meta = calculator ? DRAWER_META[calculator] : null;

  return (
    <SlideOverDrawer
      open={Boolean(calculator)}
      onClose={onClose}
      title={meta?.title || 'Calculator'}
      subtitle={meta?.subtitle}
      accent={calculator === 'sip' ? 'emerald' : 'neutral'}
      headerBadge={
        meta ? (
          <Badge variant={calculator === 'sip' ? 'default' : 'primary'}>{meta.badge}</Badge>
        ) : undefined
      }
    >
      {calculator && (
        <div className="space-y-5">
          {/* SIP CALCULATOR */}
          {calculator === 'sip' && (
            <>
              <div className="rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-[#0B6E4F] via-[#159B72] to-[#0A4D3B] p-5 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-100/90">
                  Estimated Maturity Value (Projection)
                </p>
                <p className="mt-1.5 text-3xl font-bold tracking-tight">
                  <AnimatedCurrency value={sipRes.maturityValue} />
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-emerald-100/75">Total Invested</p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(sipRes.totalInvested)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-emerald-100/75">Est. Wealth Gains</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-emerald-100">
                      +{formatCurrency(sipRes.estimatedGains)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-card-border p-4">
                <SyncedField
                  label="Monthly Investment"
                  value={sipMonthly}
                  onChange={setSipMonthly}
                  min={500}
                  max={150000}
                  step={500}
                  prefix="₹"
                />
                <SyncedField
                  label="Expected Annual Return"
                  value={sipReturn}
                  onChange={setSipReturn}
                  min={0}
                  max={24}
                  step={0.5}
                  suffix="%"
                />
                <SyncedField
                  label="Investment Duration"
                  value={sipYears}
                  onChange={setSipYears}
                  min={1}
                  max={35}
                  step={1}
                  suffix="yr"
                />
                <SyncedField
                  label="Optional Annual Step-Up"
                  value={sipStepUp}
                  onChange={setSipStepUp}
                  min={0}
                  max={30}
                  step={1}
                  suffix="%"
                />
                {sipStepUp > 0 && (
                  <p className="text-[11px] text-text-secondary">
                    With {sipStepUp}% annual step-up, your monthly SIP grows to{' '}
                    <strong>{formatCurrency(sipRes.finalMonthlySip)}/mo</strong> in Year {sipYears}.
                  </p>
                )}
              </div>

              <FormulaAccordion
                title="How SIP compounding works"
                formula="FV = Σ [SIP_year × (1 + r)^months_remaining], where r = annual rate ÷ 12"
                detail="Each monthly installment compounds for the remaining months of your horizon. Optional annual step-up increases your monthly SIP by the chosen percentage at the start of every new year."
              />

              <p className="flex items-start gap-1.5 text-[11px] text-text-muted">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  Illustrative mathematical projection based on your assumed return ({sipReturn}% p.a.).
                  Mutual fund &amp; market returns are subject to market risk and are never guaranteed.
                </span>
              </p>
            </>
          )}

          {/* EMERGENCY FUND CALCULATOR */}
          {calculator === 'emergency' && (
            <>
              <div className="rounded-2xl border border-blue-400/25 bg-gradient-to-br from-[#1E3A8A] via-[#2563EB] to-[#1D4ED8] p-5 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-100/90">
                  Required Emergency Reserve
                </p>
                <p className="mt-1.5 text-3xl font-bold tracking-tight">
                  <AnimatedCurrency value={efRes.requiredReserve} />
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-blue-100/75">
                      {efRes.shortfall > 0 ? 'Shortfall to Build' : 'Surplus Cushion'}
                    </p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(efRes.shortfall > 0 ? efRes.shortfall : efRes.surplus)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-blue-100/75">Est. Timeline</p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {efRes.shortfall === 0
                        ? 'Fully Funded'
                        : efRes.monthsToBuild !== null
                          ? `${efRes.monthsToBuild} month(s)`
                          : 'Set monthly saving'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-card-border bg-[var(--bg)] px-3.5 py-2.5 text-xs">
                <span className="text-text-secondary">Prefill from your recorded ledger?</span>
                <button
                  type="button"
                  disabled={loadingUserExpenses}
                  onClick={() => void loadActualExpensesForEmergencyFund()}
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  {loadingUserExpenses ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wallet className="h-3.5 w-3.5" />
                  )}
                  <span>Use my recorded expenses</span>
                </button>
              </div>
              {efDataNote && <p className="text-[11px] text-primary">{efDataNote}</p>}

              <div className="space-y-4 rounded-2xl border border-card-border p-4">
                <SyncedField
                  label="Essential Monthly Expenses"
                  value={efExpenses}
                  onChange={setEfExpenses}
                  min={2000}
                  max={250000}
                  step={1000}
                  prefix="₹"
                />
                <SyncedField
                  label="Coverage Months (RBI suggests 3–6m)"
                  value={efMonths}
                  onChange={setEfMonths}
                  min={1}
                  max={18}
                  step={1}
                  suffix="mo"
                />
                <SyncedField
                  label="Existing Liquid Savings"
                  value={efExisting}
                  onChange={setEfExisting}
                  min={0}
                  max={1000000}
                  step={2500}
                  prefix="₹"
                />
                <SyncedField
                  label="Monthly Savings Capacity"
                  value={efMonthlySave}
                  onChange={setEfMonthlySave}
                  min={0}
                  max={100000}
                  step={500}
                  prefix="₹"
                />
              </div>

              <FormulaAccordion
                title="How emergency reserve is calculated"
                formula="Required Reserve = Essential Monthly Expenses × Coverage Months"
                detail="Focus only on mandatory expenses (rent/hostel, groceries, utilities, fees, EMIs). Keep this reserve in high-liquidity instruments like savings accounts, sweep-in FDs, or overnight/liquid funds."
              />
            </>
          )}

          {/* RULE OF 72 */}
          {calculator === 'rule72' && (
            <>
              <div className="rounded-2xl border border-violet-400/25 bg-gradient-to-br from-[#4C1D95] via-[#6D28D9] to-[#5B21B6] p-5 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-violet-100/90">
                  Approximate Doubling Period
                </p>
                <p className="mt-1.5 text-3xl font-bold tabular-nums tracking-tight">
                  {ruleRes.approxYears !== null ? `${ruleRes.approxYears} Years` : '—'}
                </p>
                <p className="mt-2 text-xs text-violet-100/85">
                  {ruleRes.exactYears !== null
                    ? `Exact compounding math: ${ruleRes.exactYears} years at ${ruleRate}% p.a.`
                    : 'Enter a positive annual return rate.'}
                </p>
              </div>

              <div className="space-y-4 rounded-2xl border border-card-border p-4">
                <SyncedField
                  label="Assumed Annual Return Rate"
                  value={ruleRate}
                  onChange={setRuleRate}
                  min={1}
                  max={30}
                  step={0.5}
                  suffix="%"
                />
              </div>

              <FormulaAccordion
                title="Simple Rule of 72 formula"
                formula="Years to Double ≈ 72 ÷ Annual Return Rate (%)"
                detail="For example, at 12% assumed annual return, 72 ÷ 12 = 6 years to double your money. You can also divide 72 by the inflation rate (e.g., 72 ÷ 6 = 12 years) to estimate when cash purchasing power halves."
              />

              <p className="flex items-start gap-1.5 text-[11px] text-text-muted">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  Assumes a steady annual rate of return; real investment returns fluctuate and are not guaranteed.
                </span>
              </p>
            </>
          )}

          {/* INFLATION CALCULATOR */}
          {calculator === 'inflation' && (
            <>
              <div className="rounded-2xl border border-rose-400/25 bg-gradient-to-br from-[#9F1239] via-[#E15258] to-[#BE123C] p-5 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-100/90">
                  Future Equivalent Cost ({infYears} Years)
                </p>
                <p className="mt-1.5 text-3xl font-bold tracking-tight">
                  <AnimatedCurrency value={infRes.futureEquivalentCost} />
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-rose-100/75">Today&apos;s Value Worth</p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(infRes.purchasingPowerValue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-rose-100/75">Purchasing Power Loss</p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      −{infRes.purchasingPowerLossPct}%
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-card-border p-4">
                <SyncedField
                  label="Current Cost / Amount"
                  value={infAmount}
                  onChange={setInfAmount}
                  min={1000}
                  max={5000000}
                  step={1000}
                  prefix="₹"
                />
                <SyncedField
                  label="Assumed Annual Inflation"
                  value={infRate}
                  onChange={setInfRate}
                  min={1}
                  max={15}
                  step={0.5}
                  suffix="%"
                />
                <SyncedField
                  label="Time Horizon"
                  value={infYears}
                  onChange={setInfYears}
                  min={1}
                  max={40}
                  step={1}
                  suffix="yr"
                />
              </div>

              <FormulaAccordion
                title="Inflation & purchasing power formula"
                formula="Future Cost = Present Cost × (1 + i)^n · Real Value = Amount ÷ (1 + i)^n"
                detail="Shows what today's lifestyle expense will cost in the future, and how much purchasing power idle cash loses if it doesn't grow faster than inflation."
              />
            </>
          )}

          {/* GOAL PLANNER (Goal Guardian Integration) */}
          {calculator === 'goal' && (
            <>
              <div className="rounded-2xl border border-teal-400/25 bg-gradient-to-br from-[#115E59] via-[#0D9488] to-[#0F766E] p-5 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-teal-100/90">
                  Required Monthly Contribution
                </p>
                <p className="mt-1.5 text-3xl font-bold tracking-tight">
                  <AnimatedCurrency
                    value={goalReturn > 0 ? goalRes.requiredMonthlyInvested : goalRes.requiredMonthlySimple}
                  />
                  <span className="text-sm font-medium text-teal-100/80">/mo</span>
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-teal-100/75">Remaining Gap</p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(goalRes.remainingGap)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-teal-100/75">Current Progress</p>
                    <p className="mt-0.5 font-semibold tabular-nums">{goalRes.progressPct}%</p>
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-card-border p-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-text-secondary">
                    Goal Name (optional, for saving to Goal Guardian)
                  </label>
                  <input
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="e.g. New Laptop, Emergency Fund, Higher Studies"
                    className="input-field py-2 text-xs"
                  />
                </div>
                <SyncedField
                  label="Target Amount"
                  value={goalTarget}
                  onChange={setGoalTarget}
                  min={5000}
                  max={5000000}
                  step={5000}
                  prefix="₹"
                />
                <SyncedField
                  label="Current Savings Toward Goal"
                  value={goalCurrent}
                  onChange={setGoalCurrent}
                  min={0}
                  max={Math.max(goalTarget, 500000)}
                  step={1000}
                  prefix="₹"
                />
                <SyncedField
                  label="Deadline (Months)"
                  value={goalMonths}
                  onChange={setGoalMonths}
                  min={1}
                  max={240}
                  step={1}
                  suffix="mo"
                />
                <SyncedField
                  label="Optional Expected Return (0% = Pure Savings)"
                  value={goalReturn}
                  onChange={setGoalReturn}
                  min={0}
                  max={18}
                  step={0.5}
                  suffix="%"
                />
              </div>

              {goalSavedMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-positive/25 bg-positive/[0.06] px-3.5 py-2.5 text-xs text-positive font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{goalSavedMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingGoal || goalTarget <= 0}
                  onClick={() => void handleSaveToGoalGuardian()}
                  className="btn-primary flex-1 py-2.5 text-xs inline-flex items-center justify-center gap-1.5"
                >
                  {savingGoal ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Target className="h-3.5 w-3.5" />
                  )}
                  <span>Save to Goal Guardian</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenGoalsPage();
                  }}
                  className="btn-secondary py-2.5 px-3.5 text-xs inline-flex items-center gap-1.5"
                >
                  <span>Open Goal Guardian</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>

              <FormulaAccordion
                title="How required monthly saving is computed"
                formula="Simple: (Target − Current) ÷ Months · Invested: PMT solving FV(Current) + FV(SIP) = Target"
                detail="Setting expected return to 0% gives the conservative no-investment monthly amount. Positive expected returns are illustrative estimates only and not guaranteed."
              />
            </>
          )}

          {/* Reset Footer */}
          <div className="flex items-center justify-between border-t border-card-border pt-3">
            <button
              type="button"
              onClick={handleReset}
              className="btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Inputs
            </button>
            <button type="button" onClick={onClose} className="btn-secondary py-1.5 px-4 text-xs">
              Done
            </button>
          </div>
        </div>
      )}
    </SlideOverDrawer>
  );
}
