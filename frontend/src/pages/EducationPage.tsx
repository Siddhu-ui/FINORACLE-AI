import React, { Suspense, lazy, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  Coins,
  ExternalLink,
  Flame,
  GraduationCap,
  Loader2,
  MessageSquareText,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '@/components/ui';
import { FrostedCard } from '@/components/ui/fintech';
import { aiApi, type RagQueryResponse } from '@/services/aiApi';
import type { LearnCalculatorId } from '@/components/education/FinanceCalculatorDrawer';

const FinanceCalculatorDrawer = lazy(
  () => import('@/components/education/FinanceCalculatorDrawer')
);

type LearnTab = 'calculators' | 'concepts' | 'ask';

interface AcademyModule {
  id: string;
  title: string;
  tag: string;
  authority: string;
  summary: string;
  keyPoints: string[];
  indianExample: string;
  ragPrompt: string;
}

const ACADEMY_MODULES: AcademyModule[] = [
  {
    id: 'mutual-funds-sip',
    title: 'Mutual Funds & Systematic Investment Plans (SIP)',
    tag: 'Core Investing',
    authority: 'SEBI & AMFI',
    summary:
      'Mutual funds pool investor capital into SEBI-regulated diversified portfolios managed by AMCs. SIPs automate fixed monthly investments to harness rupee cost averaging.',
    keyPoints: [
      'Regulated by SEBI under Mutual Funds Regulations; overseen by independent Trustees.',
      'SIP buys more units when markets dip and fewer when markets peak, smoothing average purchase cost.',
      'Direct Plans carry lower expense ratios than Regular Plans because they omit distributor commissions.',
    ],
    indianExample:
      'A ₹10,000/month SIP in a diversified Nifty 50 index fund over 15 years at 12% annualized return invests ₹18,00,000 and grows to ~₹50,45,760.',
    ragPrompt: 'Explain mutual funds, SIP rupee cost averaging, and Direct vs Regular plans under SEBI guidelines.',
  },
  {
    id: 'nav-aum-ter-exit-load',
    title: 'NAV, AUM, Expense Ratio (TER) & Exit Load',
    tag: 'Fund Mechanics',
    authority: 'SEBI',
    summary:
      'Understanding per-unit valuation (NAV), total scheme size (AUM), ongoing annual management fees (TER), and early redemption fees (Exit Load).',
    keyPoints: [
      'NAV = (Market Value of Assets − Liabilities & Expenses) ÷ Outstanding Units. A lower NAV does not mean a fund is cheaper.',
      'AUM measures total assets managed by the scheme; SEBI caps maximum TER slabs inversely with AUM.',
      'Exit Load (typically 1% for equity redemptions within 12 months) discourages short-term churn.',
    ],
    indianExample:
      'A 1% difference in Total Expense Ratio (0.2% Direct Index vs 1.2% Regular Active) can compound into several lakhs of difference over 20 years.',
    ragPrompt: 'Explain NAV, AUM, Total Expense Ratio (TER), and Exit Load in Indian mutual funds.',
  },
  {
    id: 'fund-categories-elss',
    title: 'Equity, Debt, Index & ELSS Funds',
    tag: 'Asset Classes',
    authority: 'AMFI & SEBI',
    summary:
      'Matching SEBI mutual fund categories—Equity, Debt, Passive Index, and Tax-Saving ELSS—to goal horizons and SEBI Riskometer levels.',
    keyPoints: [
      'Equity Funds (≥65% domestic equities) suit 5+ year wealth goals; Debt Funds suit short/medium horizons and liquidity.',
      'Index Funds passively track benchmarks like Nifty 50 or Sensex at minimal TER.',
      'ELSS offers Section 80C tax deduction up to ₹1,50,000 (Old Tax Regime) with a 3-year lock-in per installment.',
    ],
    indianExample:
      'Park a 6-month emergency fund in Liquid/Overnight Debt funds or Sweep-in FDs, while using Nifty 50 Index or Flexi-Cap SIPs for 10-year goals.',
    ragPrompt: 'Compare Equity, Debt, Index, and ELSS mutual funds in India including lock-in and Riskometer.',
  },
  {
    id: 'inflation-compounding',
    title: 'Inflation & Power of Compound Interest',
    tag: 'Wealth Math',
    authority: 'NCFE',
    summary:
      'Why inflation steadily erodes idle cash purchasing power and how early compounding accelerates long-term wealth.',
    keyPoints: [
      'Real return = Nominal Return adjusted for inflation and taxes.',
      'At 6% annual inflation, ₹50,000/month expenses become ~₹89,542/month in 10 years.',
      'Rule of 72 estimates doubling time: 72 ÷ annual return rate (e.g., 72 ÷ 12 = 6 years).',
    ],
    indianExample:
      'Starting a ₹5,000 SIP at age 25 instead of age 35 adds 10 extra compounding years—often more than doubling final retirement corpus.',
    ragPrompt: 'How does inflation impact purchasing power and how does compound interest work according to NCFE?',
  },
  {
    id: 'indian-taxation',
    title: 'Mutual Fund Taxation (STCG, LTCG, 80C & Tax Regimes)',
    tag: 'Tax Planning',
    authority: 'Income Tax Department',
    summary:
      'Capital gains rules for equity vs debt funds, Section 80C deductions, and comparing Old vs New Tax Regimes.',
    keyPoints: [
      'Equity funds held ≤12 months incur STCG (Section 111A); >12 months incur LTCG (Section 112A) above the ₹1,25,000 annual exemption.',
      'Specified Debt funds acquired on/after 1 April 2023 (Section 50AA) are taxed at applicable slab rates.',
      'Compare Old Regime (80C, 80D, HRA) vs New Regime (Section 115BAC lower slabs) every financial year.',
    ],
    indianExample:
      'Redeeming long-term equity gains up to ₹1,25,000 in a financial year remains exempt under Section 112A.',
    ragPrompt: 'Explain Indian mutual fund STCG, LTCG taxation, debt fund Section 50AA, and Old vs New Tax Regime.',
  },
  {
    id: 'diversification-retirement',
    title: 'Diversification, Emergency Reserves & NPS',
    tag: 'Risk Management',
    authority: 'RBI & PFRDA',
    summary:
      'Protecting downside risk with 3–6 month liquid buffers, spreading exposure across asset classes, and using PFRDA-regulated NPS for retirement.',
    keyPoints: [
      'RBI guidelines recommend 3–6 months of mandatory living expenses in liquid reserves before aggressive investing.',
      'Diversify across Equity, Debt, and Gold so single-sector drawdowns do not derail financial goals.',
      'NPS Tier I offers low-cost Active or Lifecycle allocation plus Section 80CCD(1B) / 80CCD(2) retirement benefits.',
    ],
    indianExample:
      'Keep total loan EMIs under 35%–40% of net take-home pay and maintain a 6-month liquid reserve before increasing small-cap equity exposure.',
    ragPrompt: 'Explain diversification, RBI emergency fund guidelines, and PFRDA National Pension System (NPS).',
  },
];

interface GlossyCalculatorCard {
  id: LearnCalculatorId | 'emi';
  title: string;
  description: string;
  icon: React.ElementType;
  gradientClass: string;
  shadowClass: string;
  glowClass: string;
}

const CALCULATOR_CARDS: GlossyCalculatorCard[] = [
  {
    id: 'sip',
    title: 'SIP Calculator',
    description: 'Project systematic monthly wealth growth with optional step-up.',
    icon: Coins,
    gradientClass: 'from-[#0B6E4F] via-[#159B72] to-[#0A4D3B] border-emerald-400/25',
    shadowClass: 'shadow-[0_12px_30px_rgba(13,122,89,0.22)] hover:shadow-[0_16px_36px_rgba(13,122,89,0.30)]',
    glowClass: 'bg-emerald-300/20',
  },
  {
    id: 'emergency',
    title: 'Emergency Fund',
    description: 'Size your 3–12 month liquid safety buffer and build timeline.',
    icon: ShieldCheck,
    gradientClass: 'from-[#1E3A8A] via-[#2563EB] to-[#1D4ED8] border-blue-400/25',
    shadowClass: 'shadow-[0_12px_30px_rgba(37,99,235,0.22)] hover:shadow-[0_16px_36px_rgba(37,99,235,0.30)]',
    glowClass: 'bg-blue-300/20',
  },
  {
    id: 'rule72',
    title: 'Rule of 72',
    description: 'Estimate how fast compounding doubles your invested money.',
    icon: TrendingUp,
    gradientClass: 'from-[#4C1D95] via-[#6D28D9] to-[#5B21B6] border-violet-400/25',
    shadowClass: 'shadow-[0_12px_30px_rgba(109,40,217,0.22)] hover:shadow-[0_16px_36px_rgba(109,40,217,0.30)]',
    glowClass: 'bg-violet-300/20',
  },
  {
    id: 'emi',
    title: 'EMI Calculator',
    description: 'Compute exact monthly installments, 0% EMIs, and schedules.',
    icon: Calculator,
    gradientClass: 'from-[#92400E] via-[#D97706] to-[#B45309] border-amber-300/25',
    shadowClass: 'shadow-[0_12px_30px_rgba(217,119,6,0.22)] hover:shadow-[0_16px_36px_rgba(217,119,6,0.30)]',
    glowClass: 'bg-amber-200/20',
  },
  {
    id: 'inflation',
    title: 'Inflation Calculator',
    description: 'Measure future cost of living and cash purchasing power.',
    icon: Flame,
    gradientClass: 'from-[#9F1239] via-[#E15258] to-[#BE123C] border-rose-300/25',
    shadowClass: 'shadow-[0_12px_30px_rgba(225,82,88,0.22)] hover:shadow-[0_16px_36px_rgba(225,82,88,0.30)]',
    glowClass: 'bg-rose-200/20',
  },
  {
    id: 'goal',
    title: 'Goal Planner',
    description: 'Plan monthly savings for any target and sync to Goal Guardian.',
    icon: Target,
    gradientClass: 'from-[#115E59] via-[#0D9488] to-[#0F766E] border-teal-300/25',
    shadowClass: 'shadow-[0_12px_30px_rgba(13,148,136,0.22)] hover:shadow-[0_16px_36px_rgba(13,148,136,0.30)]',
    glowClass: 'bg-teal-200/20',
  },
];

const QUICK_RAG_PROMPTS = [
  'How does SIP rupee cost averaging work?',
  'What is expense ratio and exit load?',
  'RBI guidelines on emergency funds',
  'How are ELSS mutual funds taxed?',
];

export default function EducationPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<LearnTab>('calculators');
  const [activeCalculator, setActiveCalculator] = useState<LearnCalculatorId | null>(null);

  // Concepts & Live RAG state
  const [openModuleId, setOpenModuleId] = useState<string>('mutual-funds-sip');
  const [ragQuestion, setRagQuestion] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragResponse, setRagResponse] = useState<RagQueryResponse | null>(null);
  const [ragError, setRagError] = useState<string | null>(null);

  function handleOpenCard(id: LearnCalculatorId | 'emi') {
    if (id === 'emi') {
      navigate('/loans');
      return;
    }
    setActiveCalculator(id);
  }

  async function askAcademyRag(question: string) {
    const q = question.trim();
    if (!q || ragLoading) return;
    setActiveTab('ask');
    setRagQuestion(q);
    setRagLoading(true);
    setRagError(null);
    try {
      const res = await aiApi.queryRag(q, 4);
      setRagResponse(res);
    } catch (err) {
      setRagError(err instanceof Error ? err.message : 'Unable to query verified RAG knowledge base.');
    } finally {
      setRagLoading(false);
    }
  }

  return (
    <div className="space-y-6 min-w-0 w-full">
      {/* Header + 3 Clean Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-card-border/60">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-text-primary tracking-tight">
            Learn Finance
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
            One-click financial calculators, bite-sized Indian money concepts, and verified SEBI/RBI/AMFI answers.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Learn Finance sections"
          className="inline-flex items-center rounded-xl border border-card-border bg-[var(--card)] p-1 text-xs self-start md:self-auto"
        >
          {(
            [
              { id: 'calculators', label: 'Calculators', icon: Calculator },
              { id: 'concepts', label: 'Learn Concepts', icon: GraduationCap },
              { id: 'ask', label: 'Ask FinOracle', icon: MessageSquareText },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <tab.icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CALCULATORS (Immediately accessible glossy interactive cards) */}
      {activeTab === 'calculators' && (
        <section aria-label="Financial calculators" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CALCULATOR_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleOpenCard(card.id)}
                className={`group relative flex min-h-[192px] flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-5 text-left text-white transition-all duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${card.gradientClass} ${card.shadowClass}`}
              >
                {/* Glass highlight hairline */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
                />
                {/* Subtle geometric background pattern */}
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-8 -top-8 h-44 w-44 text-white/[0.09] transition-transform duration-300 group-hover:scale-105"
                  viewBox="0 0 200 200"
                  fill="none"
                >
                  <circle cx="120" cy="80" r="76" stroke="currentColor" strokeWidth="1.25" />
                  <circle cx="120" cy="80" r="50" stroke="currentColor" strokeWidth="1" />
                  <path d="M16 168 L184 26" stroke="currentColor" strokeWidth="0.9" strokeDasharray="4 6" />
                </svg>
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -bottom-14 -left-10 h-36 w-36 rounded-full blur-2xl ${card.glowClass}`}
                />

                {/* Minimalist Icon */}
                <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm border border-white/20">
                  <Icon className="h-5 w-5 text-white" aria-hidden="true" />
                </div>

                {/* Title + One-line description */}
                <div className="relative z-10 my-3">
                  <h2 className="text-base font-bold tracking-tight text-white">{card.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-white/85 line-clamp-2">
                    {card.description}
                  </p>
                </div>

                {/* Open Calculator Action */}
                <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-3 text-xs font-semibold text-white">
                  <span>Open Calculator</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* TAB 2: LEARN CONCEPTS (Preserved SEBI / AMFI / RBI / NCFE / PFRDA Modules) */}
      {activeTab === 'concepts' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-primary" />
              Indian Personal Finance Curriculum ({ACADEMY_MODULES.length} Modules)
            </h2>
            <span className="text-xs text-text-muted">
              Expand any topic for ₹ examples or verify directly with Ask FinOracle
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {ACADEMY_MODULES.map((mod) => {
              const isOpen = openModuleId === mod.id;
              return (
                <FrostedCard key={mod.id} className="p-5 space-y-3">
                  <button
                    type="button"
                    onClick={() => setOpenModuleId(isOpen ? '' : mod.id)}
                    aria-expanded={isOpen}
                    className="w-full text-left flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="positive">{mod.tag}</Badge>
                        <span className="text-[11px] font-medium text-text-muted">
                          Source: {mod.authority}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-text-primary">{mod.title}</h3>
                      <p className="text-xs text-text-secondary leading-relaxed">{mod.summary}</p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-text-muted shrink-0 mt-1" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-text-muted shrink-0 mt-1" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="pt-3 border-t border-card-border space-y-3">
                      <ul className="list-disc pl-4 text-xs text-text-primary space-y-1.5">
                        {mod.keyPoints.map((pt, idx) => (
                          <li key={idx}>{pt}</li>
                        ))}
                      </ul>
                      <div className="p-3 rounded-xl bg-[var(--bg)] border border-card-border text-xs text-text-secondary">
                        <strong className="text-text-primary">Indian Example: </strong>
                        {mod.indianExample}
                      </div>
                      <button
                        type="button"
                        onClick={() => void askAcademyRag(mod.ragPrompt)}
                        className="btn-secondary text-xs py-2 px-3.5 inline-flex items-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-primary" />
                        <span>Verify with Ask FinOracle RAG</span>
                      </button>
                    </div>
                  )}
                </FrostedCard>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: ASK FINORACLE (Preserved Verified RAG Q&A Assistant) */}
      {activeTab === 'ask' && (
        <FrostedCard className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                Ask FinOracle — Verified Indian Finance RAG
              </h2>
              <p className="text-xs text-text-secondary mt-0.5">
                Answers are grounded strictly in indexed SEBI, AMFI, RBI, NCFE, PFRDA, and Income Tax documents with clickable citations.
              </p>
            </div>
            <Badge variant="positive">Verified Citations</Badge>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_RAG_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void askAcademyRag(q)}
                className="rounded-xl border border-card-border bg-[var(--bg)] px-3 py-1.5 text-[11px] font-medium text-text-secondary transition-colors hover:border-primary/50 hover:text-primary"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askAcademyRag(ragQuestion);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ragQuestion}
                onChange={(e) => setRagQuestion(e.target.value)}
                placeholder="Ask about SIP, NAV, Expense Ratio, Exit Load, ELSS, Inflation, LTCG/STCG, or NPS..."
                className="input-field pl-9 text-xs py-2.5"
              />
            </div>
            <button
              type="submit"
              disabled={ragLoading || !ragQuestion.trim()}
              className="btn-primary text-xs px-5 py-2.5 flex items-center justify-center gap-2"
            >
              {ragLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <BookOpen className="w-4 h-4" />
              )}
              <span>Retrieve Verified Answer</span>
            </button>
          </form>

          {ragError && (
            <p className="text-xs text-negative bg-negative/5 p-3 rounded-xl border border-negative/25">
              {ragError}
            </p>
          )}

          {ragResponse && (
            <div className="space-y-3 pt-2">
              {ragResponse.provider_error && (
                <div className="p-3 rounded-xl bg-warning/10 border border-warning/30 text-xs text-text-primary">
                  <strong>LLM Provider Notice:</strong> {ragResponse.provider_error}
                </div>
              )}
              {(ragResponse.answer || ragResponse.retrieved_excerpts_summary) && (
                <div className="p-4 rounded-xl bg-[var(--bg)] border border-card-border text-xs text-text-primary leading-relaxed whitespace-pre-wrap">
                  {ragResponse.answer || ragResponse.retrieved_excerpts_summary}
                </div>
              )}
              {ragResponse.citations.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {ragResponse.citations.map((cit) => (
                    <div
                      key={cit.chunk_id}
                      className="p-3.5 rounded-xl bg-[var(--card)] border border-card-border space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-text-primary">{cit.organization}</span>
                        <span className="text-[10px] font-mono text-primary">
                          {(cit.similarity * 100).toFixed(0)}% match
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-text-secondary">
                        {cit.source_title} · {cit.section}
                      </p>
                      <p className="text-[11px] text-text-muted line-clamp-3">{cit.chunk_text}</p>
                      {cit.url && (
                        <a
                          href={cit.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline pt-1"
                        >
                          Open Official Source <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </FrostedCard>
      )}

      {/* Lazy-Loaded Interactive Calculator Drawer */}
      <Suspense fallback={null}>
        <FinanceCalculatorDrawer
          calculator={activeCalculator}
          onClose={() => setActiveCalculator(null)}
          onOpenGoalsPage={() => navigate('/goals')}
        />
      </Suspense>
    </div>
  );
}
