import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Scale, Sparkles, Table as TableIcon, PieChart as PieIcon, Zap } from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { Badge } from '@/components/ui';
import { PREMIUM_CHART_TOOLTIP } from '@/components/ui/fintech';
import { formatCurrency, formatPercent } from '@/utils';
import {
  calculateLoanMetrics,
  type LoanCalculationResult,
} from '@/utils/financeCalculators';
import type { SavedLoan } from '@/services/api';

export type LoanDrawerTab = 'schedule' | 'prepayment' | 'breakdown' | 'compare';

interface LoanDetailsDrawerProps {
  open: boolean;
  initialTab: LoanDrawerTab;
  onClose: () => void;
  result: LoanCalculationResult;
  savedLoans: SavedLoan[];
  onApplyExtraPrepayment: (amount: number) => void;
}

const TABS: { id: LoanDrawerTab; label: string; icon: React.ElementType }[] = [
  { id: 'schedule', label: 'Schedule', icon: TableIcon },
  { id: 'prepayment', label: 'Prepayment', icon: Zap },
  { id: 'breakdown', label: 'Principal vs Interest', icon: PieIcon },
  { id: 'compare', label: 'Compare', icon: Scale },
];

export default function LoanDetailsDrawer({
  open,
  initialTab,
  onClose,
  result,
  savedLoans,
  onApplyExtraPrepayment,
}: LoanDetailsDrawerProps) {
  const [activeTab, setActiveTab] = useState<LoanDrawerTab>(initialTab);
  const [simPrepay, setSimPrepay] = useState<number>(result.extraMonthlyPrepayment);

  // Compare Option B inputs
  const [compAmount, setCompAmount] = useState<string>(String(result.principal));
  const [compRate, setCompRate] = useState<string>(
    String(Math.max(0, Math.round((result.annualRate - 0.75) * 100) / 100))
  );
  const [compMonths, setCompMonths] = useState<string>(String(result.tenureMonths));

  React.useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSimPrepay(result.extraMonthlyPrepayment);
      setCompAmount(String(result.principal));
      setCompRate(String(Math.max(0, Math.round((result.annualRate - 0.75) * 100) / 100)));
      setCompMonths(String(result.tenureMonths));
    }
  }, [open, initialTab, result]);

  const prepayPreview = useMemo(() => {
    return (
      calculateLoanMetrics({
        principal: result.principal,
        annualRate: result.annualRate,
        tenureMonths: result.tenureMonths,
        processingFeePercent: result.processingFeePercent,
        extraMonthlyPrepayment: simPrepay,
      }) || result
    );
  }, [result, simPrepay]);

  const compareOptionB = useMemo(() => {
    return calculateLoanMetrics({
      principal: Number(compAmount),
      annualRate: Number(compRate),
      tenureMonths: Number(compMonths),
      processingFeePercent: result.processingFeePercent,
    });
  }, [compAmount, compRate, compMonths, result.processingFeePercent]);

  const pieData = [
    { name: 'Principal', value: result.principal, color: '#159B72' },
    { name: 'Total Interest', value: result.totalInterest, color: '#D65A50' },
  ];

  const formatTenure = (months: number) => {
    const yrs = Math.floor(months / 12);
    const rem = months % 12;
    if (yrs === 0) return `${rem} mo`;
    if (rem === 0) return `${yrs} yr${yrs === 1 ? '' : 's'}`;
    return `${yrs}y ${rem}m`;
  };

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Loan Analysis & Breakdown"
      subtitle={`${formatCurrency(result.principal)} · ${result.isZeroInterest ? '0% No-Cost EMI' : `${result.annualRate}% p.a.`} · ${formatTenure(result.tenureMonths)}`}
      accent="emerald"
      headerBadge={
        <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white">
          EMI {formatCurrency(result.emi)}/mo
        </span>
      }
    >
      <div className="space-y-5">
        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Loan analysis views"
          className="flex gap-1 overflow-x-auto rounded-xl border border-card-border bg-[var(--bg)] p-1 no-scrollbar"
        >
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.id)}
                className={`flex-1 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Repayment Schedule */}
        {activeTab === 'schedule' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-text-primary">
                Month-by-Month Amortization ({result.amortization.length} installments)
              </span>
              <span className="text-text-muted">Balances in ₹</span>
            </div>
            <div className="max-h-[62vh] overflow-auto rounded-2xl border border-card-border">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-background-secondary text-[10px] uppercase text-text-muted">
                  <tr>
                    <th className="py-2.5 px-3">Mo</th>
                    <th className="py-2.5 px-3 text-right">EMI</th>
                    <th className="py-2.5 px-3 text-right">Principal</th>
                    <th className="py-2.5 px-3 text-right">Interest</th>
                    <th className="py-2.5 px-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-card-border/60 tabular-nums">
                  {result.amortization.map((row) => (
                    <tr key={row.month} className="hover:bg-[var(--bg)]">
                      <td className="py-2 px-3 font-medium text-text-muted">{row.month}</td>
                      <td className="py-2 px-3 text-right font-semibold text-text-primary">
                        {formatCurrency(row.emi)}
                      </td>
                      <td className="py-2 px-3 text-right text-positive">
                        {formatCurrency(row.principal)}
                      </td>
                      <td className="py-2 px-3 text-right text-negative">
                        {formatCurrency(row.interest)}
                      </td>
                      <td className="py-2 px-3 text-right font-medium text-text-secondary">
                        {formatCurrency(row.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: Prepayment Savings */}
        {activeTab === 'prepayment' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-card-border bg-[var(--bg)] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary">
                  Extra Monthly Prepayment (₹)
                </span>
                <Badge variant="primary">Simulated</Badge>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={simPrepay || ''}
                    onChange={(e) => setSimPrepay(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="e.g. 2000"
                    className="input-field py-2 pl-7 text-xs font-bold tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onApplyExtraPrepayment(simPrepay)}
                  className="btn-primary py-2 px-3.5 text-xs"
                >
                  Apply
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(5000, Math.round(result.emi * 2))}
                step={Math.max(100, Math.round(result.emi / 20 / 100) * 100)}
                value={simPrepay}
                onChange={(e) => setSimPrepay(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer"
              />
            </div>

            {result.isZeroInterest ? (
              <div className="rounded-2xl border border-card-border p-4 text-xs text-text-secondary">
                This is a <strong>0% No-Cost EMI</strong> — extra payments shorten tenure by{' '}
                <strong>{prepayPreview.prepayment.monthsSaved} month(s)</strong> (new tenure:{' '}
                <strong>{formatTenure(prepayPreview.prepayment.newTenureMonths)}</strong>), though there is
                no interest component to save.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl border border-positive/25 bg-positive/[0.05] p-4">
                  <p className="text-[11px] font-semibold uppercase text-positive">Interest Saved</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-positive">
                    {formatCurrency(prepayPreview.prepayment.interestSaved)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    New interest: {formatCurrency(prepayPreview.prepayment.newTotalInterest)}
                  </p>
                </div>

                <div className="rounded-2xl border border-primary/25 bg-primary/[0.05] p-4">
                  <p className="text-[11px] font-semibold uppercase text-primary">Time Saved</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-primary">
                    {formatTenure(prepayPreview.prepayment.monthsSaved)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    Finish in {formatTenure(prepayPreview.prepayment.newTenureMonths)}
                  </p>
                </div>
              </div>
            )}

            {simPrepay > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-card-border bg-[var(--bg)] p-3 text-[11px] text-text-secondary">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Paying <strong>{formatCurrency(result.emi + simPrepay)}/mo</strong> instead of{' '}
                  <strong>{formatCurrency(result.emi)}/mo</strong> reduces principal directly every month.
                  Check your lender&apos;s prepayment terms before making lump-sum prepayments.
                </span>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Principal vs Interest & Balance Decay Charts (Lazy-loaded in Drawer) */}
        {activeTab === 'breakdown' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-card-border p-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-primary">
                Principal vs Interest Share
              </h3>
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <div className="h-44 w-44 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={72}
                        paddingAngle={2.5}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {pieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        {...PREMIUM_CHART_TOOLTIP}
                        formatter={(v: number) => formatCurrency(v)}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-full space-y-2.5 text-xs">
                  <div className="flex items-center justify-between rounded-xl bg-[var(--bg)] p-2.5">
                    <span className="flex items-center gap-2 font-medium text-text-secondary">
                      <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Principal
                    </span>
                    <span className="font-bold tabular-nums text-text-primary">
                      {formatCurrency(result.principal)} (
                      {formatPercent((result.principal / result.totalRepayment) * 100, 1)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-[var(--bg)] p-2.5">
                    <span className="flex items-center gap-2 font-medium text-text-secondary">
                      <span className="h-2.5 w-2.5 rounded-full bg-negative" /> Total Interest
                    </span>
                    <span className="font-bold tabular-nums text-negative">
                      {formatCurrency(result.totalInterest)} (
                      {formatPercent((result.totalInterest / result.totalRepayment) * 100, 1)})
                    </span>
                  </div>
                  {result.processingFee > 0 && (
                    <div className="flex items-center justify-between rounded-xl border border-card-border p-2.5">
                      <span className="text-text-secondary">
                        Processing Fee ({result.processingFeePercent}%)
                      </span>
                      <span className="font-semibold tabular-nums text-text-primary">
                        {formatCurrency(result.processingFee)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-card-border p-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-primary">
                Outstanding Balance Trajectory
              </h3>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={result.yearlyTrend}>
                    <defs>
                      <linearGradient id="loanBalGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#159B72" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#159B72" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 4" stroke="var(--card-border)" vertical={false} />
                    <XAxis dataKey="periodLabel" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                      tickFormatter={(v: number) =>
                        v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`
                      }
                    />
                    <RechartsTooltip
                      {...PREMIUM_CHART_TOOLTIP}
                      formatter={(v: number) => formatCurrency(v)}
                    />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: '11px' }} />
                    <Area
                      type="monotone"
                      dataKey="balance"
                      name="Remaining Balance"
                      stroke="#159B72"
                      fill="url(#loanBalGrad)"
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: Compare Loans */}
        {activeTab === 'compare' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-card-border bg-[var(--bg)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-text-primary">Option B (Compare Offer)</p>
                {savedLoans.length > 0 && (
                  <select
                    aria-label="Load saved loan into Option B"
                    defaultValue=""
                    onChange={(e) => {
                      const found = savedLoans.find((l) => l.id === e.target.value);
                      if (!found) return;
                      setCompAmount(String(found.principal));
                      setCompRate(String(found.interest_rate));
                      setCompMonths(String(found.tenure_months));
                    }}
                    className="rounded-lg border border-card-border bg-[var(--card)] px-2 py-1 text-[11px] text-text-secondary"
                  >
                    <option value="">Load saved loan...</option>
                    {savedLoans.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.interest_rate}%)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-semibold uppercase text-text-muted">Amount (₹)</label>
                  <input
                    type="number"
                    min={1}
                    value={compAmount}
                    onChange={(e) => setCompAmount(e.target.value)}
                    className="input-field mt-1 py-1.5 text-xs font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-text-muted">Rate (% p.a.)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={compRate}
                    onChange={(e) => setCompRate(e.target.value)}
                    className="input-field mt-1 py-1.5 text-xs font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-text-muted">Months</label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={compMonths}
                    onChange={(e) => setCompMonths(e.target.value)}
                    className="input-field mt-1 py-1.5 text-xs font-semibold tabular-nums"
                  />
                </div>
              </div>
            </div>

            {compareOptionB ? (
              <div className="overflow-hidden rounded-2xl border border-card-border">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-background-secondary text-[10px] uppercase text-text-muted">
                    <tr>
                      <th className="py-2.5 px-3">Metric</th>
                      <th className="py-2.5 px-3 text-right">Current Loan</th>
                      <th className="py-2.5 px-3 text-right">Option B</th>
                      <th className="py-2.5 px-3 text-right">Difference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border/60 tabular-nums">
                    {[
                      {
                        label: 'Monthly EMI',
                        a: result.emi,
                        b: compareOptionB.emi,
                      },
                      {
                        label: 'Total Interest',
                        a: result.totalInterest,
                        b: compareOptionB.totalInterest,
                      },
                      {
                        label: 'Total Repayment',
                        a: result.totalRepayment,
                        b: compareOptionB.totalRepayment,
                      },
                    ].map((row) => {
                      const diff = Math.round((row.b - row.a) * 100) / 100;
                      return (
                        <tr key={row.label}>
                          <td className="py-2.5 px-3 font-semibold text-text-primary">{row.label}</td>
                          <td className="py-2.5 px-3 text-right text-text-secondary">
                            {formatCurrency(row.a)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-text-primary">
                            {formatCurrency(row.b)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-bold ${
                              diff < 0 ? 'text-positive' : diff > 0 ? 'text-negative' : 'text-text-muted'
                            }`}
                          >
                            {diff === 0 ? 'Same' : `${diff > 0 ? '+' : '−'}${formatCurrency(Math.abs(diff))}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-center text-xs text-text-muted py-4">
                Enter valid Option B values to compare offers side by side.
              </p>
            )}
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
}
