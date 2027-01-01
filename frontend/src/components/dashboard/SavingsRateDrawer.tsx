import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ExternalLink,
  Flame,
  Lightbulb,
  Loader2,
  Lock,
  Plus,
  Target,
  TrendingUp,
} from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge, ProgressBar } from '@/components/ui';
import { goalService } from '@/services/api';
import { formatCurrency } from '@/utils';
import { computeSavingsAnalytics } from '@/utils/dashboardAnalytics';
import type { DashboardData, Transaction } from '@/types';

type SavingsTab = 'overview' | 'milestones' | 'streaks' | 'projections' | 'goals';

interface SavingsRateDrawerProps {
  open: boolean;
  onClose: () => void;
  data: DashboardData;
  transactions: Transaction[];
  loadingTransactions: boolean;
  periodLabel: string;
  savingsTarget: number;
  onSaveTarget: (nextTarget: number) => Promise<void>;
  onConfigureIncome: () => void;
  onOpenGoalsPage: () => void;
  onGoalUpdated: () => void;
}

const TABS: { id: SavingsTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'milestones', label: 'Milestones' },
  { id: 'streaks', label: 'Streaks' },
  { id: 'projections', label: 'Projections' },
  { id: 'goals', label: 'Goals' },
];

const TARGET_PRESETS = [15, 20, 30, 40];

export function SavingsRateDrawer({
  open,
  onClose,
  data,
  transactions,
  loadingTransactions,
  periodLabel,
  savingsTarget,
  onSaveTarget,
  onConfigureIncome,
  onOpenGoalsPage,
  onGoalUpdated,
}: SavingsRateDrawerProps) {
  const [activeTab, setActiveTab] = useState<SavingsTab>('overview');
  const [targetInput, setTargetInput] = useState(String(savingsTarget));
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetSavedMsg, setTargetSavedMsg] = useState<string | null>(null);

  // Inline Goal Guardian contribution state
  const [contribGoalId, setContribGoalId] = useState<string | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contributing, setContributing] = useState(false);
  const [contribError, setContribError] = useState<string | null>(null);

  useEffect(() => {
    setTargetInput(String(savingsTarget));
  }, [savingsTarget]);

  const analytics = useMemo(
    () => computeSavingsAnalytics(transactions, data, savingsTarget),
    [transactions, data, savingsTarget]
  );

  async function persistTarget(val: number) {
    const clamped = Math.max(1, Math.min(80, Math.round(val)));
    setTargetInput(String(clamped));
    setSavingTarget(true);
    setTargetSavedMsg(null);
    try {
      await onSaveTarget(clamped);
      setTargetSavedMsg(`Target saved at ${clamped}%`);
      window.setTimeout(() => setTargetSavedMsg(null), 2500);
    } finally {
      setSavingTarget(false);
    }
  }

  async function handleTargetFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(targetInput);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 80) return;
    await persistTarget(parsed);
  }

  async function handleContribute(goalId: string) {
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setContribError('Enter a valid amount greater than ₹0.');
      return;
    }
    setContributing(true);
    setContribError(null);
    try {
      await goalService.addContribution(goalId, amt);
      setContribGoalId(null);
      setContribAmount('');
      onGoalUpdated();
    } catch (err) {
      setContribError(err instanceof Error ? err.message : 'Contribution failed.');
    } finally {
      setContributing(false);
    }
  }

  const rateColor =
    analytics.status === 'on_target'
      ? 'text-positive'
      : analytics.status === 'deficit'
        ? 'text-negative'
        : 'text-[var(--text-primary)]';

  const statusVariant =
    analytics.status === 'on_target'
      ? 'positive'
      : analytics.status === 'deficit'
        ? 'negative'
        : analytics.status === 'below_target'
          ? 'warning'
          : 'default';

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Savings Intelligence"
      subtitle={`${periodLabel} · Target ${savingsTarget}%`}
      headerBadge={<Badge variant={statusVariant}>{analytics.statusLabel}</Badge>}
    >
      <div className="space-y-5">
        {/* Compact Rate & Target Summary */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--card-border)] bg-[var(--bg)] p-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Actual Savings Rate
            </p>
            <p className={`mt-1 text-3xl font-bold tabular-nums tracking-tight ${rateColor}`}>
              {analytics.displayRateText}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {analytics.hasIncome
                ? analytics.netCashFlow >= 0
                  ? `Retained ${formatCurrency(analytics.retainedAmount)} of ${formatCurrency(data.total_income)}`
                  : `Deficit of ${formatCurrency(Math.abs(analytics.netCashFlow))} vs ${formatCurrency(data.total_income)} income`
                : 'No income recorded in this period'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Target
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-primary">{savingsTarget}%</p>
            {analytics.hasIncome && (
              <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                {formatCurrency(analytics.targetSavingsAmount)}
              </p>
            )}
          </div>
        </div>

        {/* Accessible Tab Bar */}
        <div
          role="tablist"
          aria-label="Savings rate detail tabs"
          className="flex gap-1 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-1 no-scrollbar"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {loadingTransactions && transactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              Calculating your savings metrics...
            </p>
          </div>
        ) : (
          <>
            {/* TAB 1: Savings Overview & Editable Target */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleTargetFormSubmit}
                  className="rounded-2xl border border-[var(--card-border)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-primary" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                        Editable Savings Target
                      </h3>
                    </div>
                    {targetSavedMsg && (
                      <span className="text-[11px] font-semibold text-positive">
                        {targetSavedMsg}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {TARGET_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={savingTarget}
                        onClick={() => void persistTarget(preset)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                          savingsTarget === preset
                            ? 'border-primary bg-primary text-white'
                            : 'border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-primary/50 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min={1}
                        max={80}
                        aria-label="Custom target savings rate percentage"
                        value={targetInput}
                        onChange={(e) => setTargetInput(e.target.value)}
                        className="input-field py-2 pr-8 text-xs font-semibold tabular-nums"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--text-muted)]">
                        %
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={savingTarget}
                      className="btn-primary py-2 px-4 text-xs"
                    >
                      {savingTarget ? 'Saving...' : 'Save Target'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Saved directly to your FinOracle profile and used across your dashboard and projections.
                  </p>
                </form>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--card-border)] p-3.5">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {analytics.gapToTarget > 0 ? 'Gap to Target' : 'Ahead of Target'}
                    </p>
                    <p
                      className={`mt-1 text-base font-bold tabular-nums ${
                        analytics.gapToTarget > 0 ? 'text-negative' : 'text-positive'
                      }`}
                    >
                      {analytics.hasIncome
                        ? formatCurrency(Math.abs(analytics.gapToTarget))
                        : '—'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {analytics.hasIncome
                        ? analytics.gapToTarget > 0
                          ? `Needed to hit ${savingsTarget}%`
                          : `Surplus above ${savingsTarget}% target`
                        : 'Add income to compute gap'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--card-border)] p-3.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Planned Monthly Income</p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[var(--text-primary)]">
                      {data.planned_monthly_income > 0
                        ? formatCurrency(data.planned_monthly_income)
                        : 'Not set'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onConfigureIncome();
                      }}
                      className="mt-0.5 text-[11px] font-semibold text-primary hover:underline"
                    >
                      Configure income baseline
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Savings Milestones & Achievements */}
            {activeTab === 'milestones' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Real-Data Milestones
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {analytics.milestones.filter((m) => m.unlocked).length} of{' '}
                    {analytics.milestones.length} unlocked
                  </span>
                </div>
                <ul className="space-y-3">
                  {analytics.milestones.map((m) => (
                    <li
                      key={m.id}
                      className={`rounded-2xl border p-3.5 ${
                        m.unlocked
                          ? 'border-positive/30 bg-positive/[0.04]'
                          : 'border-[var(--card-border)] bg-[var(--card)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              m.unlocked
                                ? 'bg-positive/15 text-positive'
                                : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'
                            }`}
                          >
                            {m.unlocked ? (
                              <Award className="h-4 w-4" />
                            ) : (
                              <Lock className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-[var(--text-primary)]">{m.title}</p>
                            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                              {m.detail}
                            </p>
                          </div>
                        </div>
                        <Badge variant={m.unlocked ? 'positive' : 'default'}>
                          {m.unlocked ? 'Unlocked' : `${m.progressPercent}%`}
                        </Badge>
                      </div>
                      {!m.unlocked && (
                        <div className="mt-2.5">
                          <ProgressBar value={m.progressPercent} color="bg-primary" size="sm" />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* TAB 3: Historical Savings & No-Spend Streaks */}
            {activeTab === 'streaks' && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-3 text-center">
                    <Flame className="mx-auto h-4 w-4 text-primary" />
                    <p className="mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {analytics.streaks.longestNoSpendStreak}d
                    </p>
                    <p className="text-[10px] font-medium text-[var(--text-muted)]">
                      Best No-Spend Streak
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-3 text-center">
                    <CheckCircle2 className="mx-auto h-4 w-4 text-positive" />
                    <p className="mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {analytics.streaks.noSpendDays}
                    </p>
                    <p className="text-[10px] font-medium text-[var(--text-muted)]">
                      Zero-Spend Days
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-3 text-center">
                    <TrendingUp className="mx-auto h-4 w-4 text-[var(--text-secondary)]" />
                    <p className="mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {analytics.streaks.currentNoSpendStreak}d
                    </p>
                    <p className="text-[10px] font-medium text-[var(--text-muted)]">
                      Latest Streak
                    </p>
                  </div>
                </div>

                <section className="rounded-2xl border border-[var(--card-border)] p-4">
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    Historical Savings Breakdown
                  </h3>
                  {analytics.historical.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                      No historical intervals recorded yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--card-border)]">
                      {analytics.historical.map((row) => (
                        <li
                          key={row.label}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs first:pt-0 last:pb-0"
                        >
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{row.label}</p>
                            <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                              In {formatCurrency(row.income)} · Out {formatCurrency(row.expenses)}
                            </p>
                          </div>
                          <div className="text-right tabular-nums">
                            <p
                              className={`font-bold ${
                                row.rate === null
                                  ? 'text-[var(--text-muted)]'
                                  : row.rate >= savingsTarget
                                    ? 'text-positive'
                                    : row.rate < 0
                                      ? 'text-negative'
                                      : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {row.rate === null ? 'No income' : `${row.rate.toFixed(1)}%`}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {row.net >= 0 ? '+' : ''}
                              {formatCurrency(row.net)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {/* TAB 4: Personalized Recommendations & Projections */}
            {activeTab === 'projections' && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-[var(--card-border)] p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Actionable Steps From Your Ledger
                    </h3>
                  </div>
                  {analytics.recommendations.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      Add transactions to generate tailored savings recommendations.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {analytics.recommendations.map((rec, idx) => (
                        <li
                          key={idx}
                          className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-3 text-xs"
                        >
                          <p className="font-bold text-[var(--text-primary)]">{rec.title}</p>
                          <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                            {rec.detail}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Cumulative Savings Projections
                    </h3>
                    <Badge variant="primary">Simulated</Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Linear projection comparing your actual monthly pace (
                    <strong>{formatCurrency(analytics.monthlyAvgNet)}/mo</strong>) vs achieving your{' '}
                    <strong>{savingsTarget}%</strong> target.
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {analytics.projections.map((p) => (
                      <div
                        key={p.months}
                        className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3 text-xs"
                      >
                        <p className="font-bold text-[var(--text-muted)]">{p.months} Months</p>
                        <p className="mt-1.5 text-[10px] uppercase text-[var(--text-muted)]">
                          Current Pace
                        </p>
                        <p
                          className={`font-bold tabular-nums ${
                            p.currentPaceTotal >= 0 ? 'text-[var(--text-primary)]' : 'text-negative'
                          }`}
                        >
                          {p.currentPaceTotal >= 0 ? '+' : ''}
                          {formatCurrency(p.currentPaceTotal)}
                        </p>
                        <p className="mt-1.5 text-[10px] uppercase text-primary">At {savingsTarget}% Target</p>
                        <p className="font-bold tabular-nums text-positive">
                          +{formatCurrency(p.targetPaceTotal)}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 5: Goal Guardian Integration */}
            {activeTab === 'goals' && (
              <div className="space-y-4">
                {contribError && (
                  <p className="rounded-xl border border-negative/25 bg-negative/10 px-3 py-2 text-xs text-negative">
                    {contribError}
                  </p>
                )}

                {analytics.goalAssessments.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--card-border)] p-8 text-center">
                    <Target className="mx-auto h-7 w-7 text-primary" />
                    <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                      No active Goal Guardian targets yet
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Create an emergency fund or milestone goal to track how your savings pace funds it.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenGoalsPage();
                      }}
                      className="btn-primary mt-4 py-2 px-4 text-xs"
                    >
                      Create Goal in Goal Guardian
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {analytics.goalAssessments.map((item) => {
                      const isAdding = contribGoalId === item.goal.id;
                      return (
                        <li
                          key={item.goal.id}
                          className="rounded-2xl border border-[var(--card-border)] p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                {item.goal.title}
                              </p>
                              <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                                {formatCurrency(item.goal.current_amount)} of{' '}
                                {formatCurrency(item.goal.target_amount)} ({item.progressPercent}%)
                              </p>
                            </div>
                            <Badge variant={item.fundedByCurrentPace ? 'positive' : 'warning'}>
                              {item.fundedByCurrentPace ? 'On Pace' : 'Needs Boost'}
                            </Badge>
                          </div>

                          <ProgressBar value={item.progressPercent} color="bg-positive" size="sm" />

                          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                            <span>
                              Required: <strong>{formatCurrency(item.requiredMonthly)}/mo</strong> (
                              {item.monthsToTargetDate}m left)
                            </span>
                            {!isAdding && item.remaining > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setContribGoalId(item.goal.id);
                                  setContribAmount('');
                                  setContribError(null);
                                }}
                                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                              >
                                <Plus className="h-3 w-3" /> Contribute
                              </button>
                            )}
                          </div>

                          {isAdding && (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="number"
                                min={1}
                                placeholder="Amount in ₹"
                                value={contribAmount}
                                onChange={(e) => setContribAmount(e.target.value)}
                                className="input-field py-1.5 text-xs flex-1"
                              />
                              <button
                                type="button"
                                disabled={contributing}
                                onClick={() => void handleContribute(item.goal.id)}
                                className="btn-primary py-1.5 px-3 text-xs"
                              >
                                {contributing ? 'Saving...' : 'Add'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setContribGoalId(null)}
                                className="btn-secondary py-1.5 px-2.5 text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenGoalsPage();
                  }}
                  className="btn-secondary flex w-full items-center justify-center gap-2 py-2.5 text-xs"
                >
                  <span>Open Goal Guardian</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </SlideOverDrawer>
  );
}
