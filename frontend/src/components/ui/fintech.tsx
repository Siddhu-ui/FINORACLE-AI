import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { cn, formatCurrency } from '@/utils';

/* ==========================================================================
   FinOracle AI — Premium Fintech Design System Components
   Visual anchor: Emerald-gradient virtual banking card + Frosted white cards
   ========================================================================== */

export const PREMIUM_CHART_TOOLTIP = {
  contentStyle: {
    backgroundColor: 'var(--card)',
    border: '1px solid var(--card-border)',
    borderRadius: '12px',
    fontSize: '12px',
    color: 'var(--text-primary)',
    boxShadow: '0 10px 28px rgba(15, 23, 42, 0.12)',
    padding: '8px 12px',
  },
  labelStyle: {
    color: 'var(--text-secondary)',
    fontWeight: 600,
    marginBottom: '4px',
  },
  itemStyle: {
    padding: '1px 0',
  },
  cursor: { fill: 'rgba(21, 155, 114, 0.06)' },
};

/**
 * Smoothly animated financial currency value that respects reduced-motion preferences
 * and masks cleanly when balance privacy mode is active.
 */
interface AnimatedCurrencyProps {
  value: number;
  signed?: boolean;
  masked?: boolean;
  className?: string;
}

export function AnimatedCurrency({
  value,
  signed = false,
  masked = false,
  className,
}: AnimatedCurrencyProps) {
  const reduceMotion = useReducedMotion();
  const [displayed, setDisplayed] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (reduceMotion || masked) {
      prevRef.current = value;
      setDisplayed(value);
      return;
    }
    const startVal = prevRef.current;
    const endVal = value;
    if (Math.abs(endVal - startVal) < 0.01) {
      setDisplayed(endVal);
      return;
    }

    const duration = 360;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / duration);
      // Ease-out cubic for crisp fintech settle
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplayed(startVal + (endVal - startVal) * eased);
      if (elapsed < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = endVal;
        setDisplayed(endVal);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, reduceMotion, masked]);

  if (masked) {
    return <span className={cn('tabular-nums', className)}>₹•••••</span>;
  }

  const rounded = Math.round(displayed * 100) / 100;
  const prefix = signed && rounded >= 0 ? '+' : '';
  return <span className={cn('tabular-nums', className)}>{prefix}{formatCurrency(rounded)}</span>;
}

/**
 * Primary Emerald-Gradient Virtual Banking Card (Apple Wallet / Revolut / CRED inspired).
 * Use selectively for the #1 hero metric on a page (Net Cash Flow, Budget Wallet, Total Goal Corpus, EMI).
 */
export interface EmeraldWalletMetric {
  label: string;
  value: string;
}

interface EmeraldWalletCardProps {
  label: string;
  statusLabel?: string;
  statusTone?: 'positive' | 'negative' | 'warning' | 'neutral';
  amount: number;
  signedAmount?: boolean;
  subtitle?: string;
  metrics?: EmeraldWalletMetric[];
  actionLabel?: string;
  onAction?: () => void;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
  className?: string;
  children?: React.ReactNode;
}

export function EmeraldWalletCard({
  label,
  statusLabel,
  statusTone = 'neutral',
  amount,
  signedAmount = false,
  subtitle,
  metrics = [],
  actionLabel,
  onAction,
  hideBalances = false,
  onToggleHideBalances,
  className,
  children,
}: EmeraldWalletCardProps) {
  const statusPillClass =
    statusTone === 'positive'
      ? 'bg-emerald-300/20 text-emerald-50 border-emerald-200/30'
      : statusTone === 'negative'
        ? 'bg-rose-400/25 text-rose-50 border-rose-200/35'
        : statusTone === 'warning'
          ? 'bg-amber-300/25 text-amber-50 border-amber-200/35'
          : 'bg-white/15 text-white/90 border-white/20';

  return (
    <div
      onClick={onAction}
      className={cn(
        'group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-emerald-400/25',
        'bg-gradient-to-br from-[#0B6E4F] via-[#159B72] to-[#0A4D3B] p-5 text-white',
        'shadow-[0_12px_32px_rgba(13,122,89,0.22)] transition-all duration-200',
        onAction && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_16px_38px_rgba(13,122,89,0.28)]',
        className
      )}
    >
      {/* Subtle geometric vector detailing + ambient light */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-12 h-56 w-56 text-white/[0.08]"
        viewBox="0 0 220 220"
        fill="none"
      >
        <circle cx="130" cy="90" r="88" stroke="currentColor" strokeWidth="1.25" />
        <circle cx="130" cy="90" r="62" stroke="currentColor" strokeWidth="1" />
        <circle cx="130" cy="90" r="36" stroke="currentColor" strokeWidth="1" />
        <path d="M12 180 L208 24" stroke="currentColor" strokeWidth="0.9" strokeDasharray="4 6" />
      </svg>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-full bg-emerald-300/15 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
      />

      {/* Top Row */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-100/90">
            {label}
          </p>
          {statusLabel && (
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide',
                statusPillClass
              )}
            >
              {statusLabel}
            </span>
          )}
        </div>

        {onToggleHideBalances && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleHideBalances();
            }}
            aria-label={hideBalances ? 'Show balances' : 'Hide balances'}
            title={hideBalances ? 'Show balances' : 'Hide balances'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/12 text-emerald-50 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            {hideBalances ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Primary Hero Value */}
      <div className="relative z-10 my-3.5">
        <p className="text-3xl font-bold tracking-tight text-white sm:text-[34px]">
          <AnimatedCurrency value={amount} signed={signedAmount} masked={hideBalances} />
        </p>
        {subtitle && <p className="mt-1 text-xs text-emerald-50/80">{subtitle}</p>}
        {children}
      </div>

      {/* Bottom Split Metrics + Action */}
      {(metrics.length > 0 || actionLabel) && (
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-3 border-t border-white/15 pt-3.5">
          <div className="flex flex-wrap items-center gap-4 sm:gap-5">
            {metrics.map((m, idx) => (
              <React.Fragment key={m.label}>
                {idx > 0 && <div className="h-6 w-px bg-white/15" aria-hidden="true" />}
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-100/75">
                    {m.label}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-white">
                    {hideBalances ? '₹•••••' : m.value}
                  </p>
                </div>
              </React.Fragment>
            ))}
          </div>

          {actionLabel && onAction && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAction();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-all hover:bg-white/25 group-hover:translate-x-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Clean Frosted-White Secondary Financial Card (subtle border, soft light/dark depth, gentle hover lift).
 */
interface FrostedCardProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}

export function FrostedCard({
  children,
  className,
  interactive = false,
  onClick,
}: FrostedCardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'relative min-w-0 rounded-2xl border border-[var(--card-border)] bg-[var(--card)]/95 p-5 shadow-[var(--shadow-soft)]',
        'transition-all duration-200',
        (interactive || onClick) &&
          'cursor-pointer hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_10px_28px_rgba(15,23,42,0.08)]',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Compact Financial Metric tile (secondary KPI inside a FrostedCard).
 */
interface FinancialMetricProps {
  label: string;
  value: React.ReactNode;
  subtitle?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  valueClassName?: string;
  footer?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

export function FinancialMetricCard({
  label,
  value,
  subtitle,
  badge,
  icon,
  valueClassName,
  footer,
  onClick,
  className,
}: FinancialMetricProps) {
  return (
    <FrostedCard
      onClick={onClick}
      interactive={Boolean(onClick)}
      className={cn('flex flex-col justify-between', className)}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
            {label}
          </p>
          {badge || icon}
        </div>
        <div className={cn('mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-text-primary', valueClassName)}>
          {value}
        </div>
        {subtitle && (
          <p className="mt-1.5 text-xs leading-snug text-text-secondary">{subtitle}</p>
        )}
      </div>
      {footer && (
        <div className="mt-4 border-t border-card-border pt-3 text-xs">{footer}</div>
      )}
    </FrostedCard>
  );
}

/**
 * Polished Recharts Container with consistent header, subtitle, action slot, and surface depth.
 */
interface ChartContainerProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function ChartContainer({
  title,
  subtitle,
  action,
  children,
  className,
}: ChartContainerProps) {
  return (
    <FrostedCard className={cn('p-5', className)}>
      <div className="mb-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </FrostedCard>
  );
}

/**
 * Animated micro-interaction button respecting reduced motion.
 */
interface PremiumButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function PremiumButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...rest
}: PremiumButtonProps) {
  const reduceMotion = useReducedMotion();
  const base =
    variant === 'primary'
      ? 'btn-primary'
      : variant === 'secondary'
        ? 'btn-secondary'
        : variant === 'danger'
          ? 'btn-danger'
          : 'btn-ghost';
  const sizing = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm';

  return (
    <motion.button
      whileTap={reduceMotion || rest.disabled ? undefined : { scale: 0.98 }}
      className={cn(base, sizing, 'inline-flex items-center justify-center gap-1.5', className)}
      {...(rest as React.ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
}

/**
 * Exact-dimension matched skeletons preventing layout shifts on Dashboard & Budgets.
 */
export function DashboardLayoutSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <div className="skeleton h-[228px] rounded-2xl md:col-span-2 xl:col-span-5" />
        <div className="skeleton h-[228px] rounded-2xl md:col-span-1 xl:col-span-3" />
        <div className="skeleton h-[228px] rounded-2xl md:col-span-1 xl:col-span-4" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="skeleton h-[286px] rounded-2xl" />
        <div className="skeleton h-[286px] rounded-2xl" />
      </div>
    </div>
  );
}

export function BudgetLayoutSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <div className="skeleton h-[220px] rounded-2xl md:col-span-2 xl:col-span-6" />
        <div className="skeleton h-[220px] rounded-2xl md:col-span-1 xl:col-span-3" />
        <div className="skeleton h-[220px] rounded-2xl md:col-span-1 xl:col-span-3" />
      </div>
      <div className="skeleton h-14 rounded-2xl" />
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-[132px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
