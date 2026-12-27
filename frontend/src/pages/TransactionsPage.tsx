import React, { Suspense, lazy, memo, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Edit2,
  FileText,
  Loader2,
  PiggyBank,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { budgetService, transactionService } from '@/services/api';
import {
  aiApi,
  type BatchClassifyItemResult,
  type ClassifierEvaluationReport,
} from '@/services/aiApi';
import { Badge, Card, ConfirmDialog, EmptyState } from '@/components/ui';
import { EmeraldWalletCard, FrostedCard } from '@/components/ui/fintech';
import { formatCurrency, formatDate, getToday } from '@/utils';
import { getCategoryMeta } from '@/utils/categoryTheme';
import type {
  Budget,
  PaginatedResponse,
  StatementImportResponse,
  StatementParseResult,
  Transaction,
} from '@/types';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/types';
import { SampleLedgerBanner } from '@/components/ai/SampleLedgerBanner';

const AddTransactionModal = lazy(() =>
  import('@/components/modals/AddTransactionModal').then((m) => ({ default: m.AddTransactionModal }))
);
const StatementImportModal = lazy(() =>
  import('@/components/modals/StatementImportModal').then((m) => ({ default: m.StatementImportModal }))
);

const ALL_FILTER_CATEGORIES = Array.from(new Set([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]));

function pct(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`;
}

const MlEvaluationCard = memo(function MlEvaluationCard() {
  const [report, setReport] = useState<ClassifierEvaluationReport | null>(() =>
    aiApi.getCachedClassifierEvaluation()
  );
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [showMatrix, setShowMatrix] = useState(false);

  useEffect(() => {
    if (!open || report) return;
    let active = true;
    setFailed(false);
    aiApi
      .getClassifierEvaluation()
      .then((result) => {
        if (active) setReport(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [open, report]);

  return (
    <Card className="p-0 overflow-hidden border-card-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-card-hover transition-colors"
      >
        <span className="flex items-center gap-2 text-xs font-bold text-text-primary">
          <BarChart3 className="w-4 h-4 text-primary" />
          ML Model Evaluation (TF-IDF + Logistic Regression vs Rule Baseline)
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {report && (
            <Badge variant="positive">
              Macro-F1 {pct(report.ml_model.macro_f1)} vs {pct(report.baseline_model.macro_f1)}
            </Badge>
          )}
          {open ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-1 space-y-4 border-t border-card-border/60">
          {!report ? (
            <p className="text-xs text-text-secondary pt-3">
              {failed ? 'Evaluation unavailable. Reopen to retry.' : 'Loading evaluation...'}
            </p>
          ) : (
            <>
              <p className="text-[11px] text-text-secondary pt-3">
                Evaluated on a held-out split of the <strong>{report.dataset.name}</strong> benchmark (
                {report.dataset.total_samples} Indian transaction narrations, {report.dataset.num_categories} categories;
                source: <code className="font-mono">{report.dataset.source}</code>). This is seed benchmark data, never
                your personal ledger.
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-card-border text-text-muted uppercase text-[10px]">
                      <th className="py-2 pr-3">Model</th>
                      <th className="py-2 px-2">Accuracy</th>
                      <th className="py-2 px-2">Precision</th>
                      <th className="py-2 px-2">Recall</th>
                      <th className="py-2 px-2">Macro-F1</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border/60">
                    <tr className="font-semibold text-text-primary">
                      <td className="py-2.5 pr-3">{report.ml_model.name}</td>
                      <td className="py-2.5 px-2 text-primary">{pct(report.ml_model.accuracy)}</td>
                      <td className="py-2.5 px-2">{pct(report.ml_model.macro_precision)}</td>
                      <td className="py-2.5 px-2">{pct(report.ml_model.macro_recall)}</td>
                      <td className="py-2.5 px-2 text-primary">{pct(report.ml_model.macro_f1)}</td>
                    </tr>
                    <tr className="text-text-secondary">
                      <td className="py-2.5 pr-3">{report.baseline_model.name}</td>
                      <td className="py-2.5 px-2">{pct(report.baseline_model.accuracy)}</td>
                      <td className="py-2.5 px-2">{pct(report.baseline_model.macro_precision)}</td>
                      <td className="py-2.5 px-2">{pct(report.baseline_model.macro_recall)}</td>
                      <td className="py-2.5 px-2">{pct(report.baseline_model.macro_f1)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-text-secondary">
                5-fold CV Macro-F1: {pct(report.ml_model.cv_5fold_macro_f1_mean)} ±{' '}
                {pct(report.ml_model.cv_5fold_macro_f1_std)} · Improvement over baseline:{' '}
                <strong className="text-primary">
                  +{(report.improvement_over_baseline.macro_f1_delta * 100).toFixed(1)} pts
                </strong>{' '}
                Macro-F1
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-card-border text-text-muted uppercase text-[10px]">
                      <th className="py-1.5 pr-3">Category</th>
                      <th className="py-1.5 px-2">Precision</th>
                      <th className="py-1.5 px-2">Recall</th>
                      <th className="py-1.5 px-2">F1</th>
                      <th className="py-1.5 px-2">Support</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border/50">
                    {report.ml_model.per_class.map((row) => (
                      <tr key={row.category} className="text-text-primary">
                        <td className="py-1.5 pr-3 font-medium capitalize">{row.category}</td>
                        <td className="py-1.5 px-2">{pct(row.precision)}</td>
                        <td className="py-1.5 px-2">{pct(row.recall)}</td>
                        <td className="py-1.5 px-2">{pct(row.f1)}</td>
                        <td className="py-1.5 px-2 text-text-muted">{row.support}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowMatrix((v) => !v)}
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  {showMatrix ? 'Hide Confusion Matrix' : 'View Confusion Matrix'}
                  {showMatrix ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {showMatrix && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="text-[10px] border-collapse">
                      <thead>
                        <tr>
                          <th className="p-1.5 text-left text-text-muted">Actual \ Pred</th>
                          {report.dataset.categories.map((cat) => (
                            <th key={cat} className="p-1.5 text-center font-medium text-text-secondary capitalize">
                              {cat.slice(0, 5)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {report.ml_model.confusion_matrix.map((row, r) => (
                          <tr key={report.dataset.categories[r]} className="border-t border-card-border">
                            <td className="p-1.5 font-semibold text-text-primary capitalize">
                              {report.dataset.categories[r]}
                            </td>
                            {row.map((val, c) => (
                              <td
                                key={c}
                                className={`p-1.5 text-center font-mono ${
                                  r === c && val > 0
                                    ? 'bg-primary/15 text-primary font-bold'
                                    : val > 0
                                      ? 'bg-amber-100 text-amber-800 font-semibold'
                                      : 'text-text-muted'
                                }`}
                              >
                                {val}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
});

interface TransactionRowProps {
  tx: Transaction;
  pred?: BatchClassifyItemResult;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  onRequestCorrection: (payload: {
    tx: Transaction;
    newCategory: string;
    predicted?: string;
    confidence?: number;
  }) => void;
}

const TransactionRow = memo(function TransactionRow({
  tx,
  pred,
  onEdit,
  onDelete,
  onRequestCorrection,
}: TransactionRowProps) {
  const differs = Boolean(
    pred && pred.display_category.toLowerCase() !== tx.category.toLowerCase()
  );

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-card-hover transition-colors">
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            tx.type === 'income' ? 'bg-positive/10 text-positive' : 'bg-negative/10 text-negative'
          }`}
        >
          {tx.type === 'income' ? (
            <ArrowUpRight className="w-4 h-4" />
          ) : (
            <ArrowDownRight className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-xs sm:text-sm font-semibold text-text-primary truncate">
            {tx.description}
          </p>
          <div className="text-[11px] text-text-muted flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: getCategoryMeta(tx.category).color }}
                aria-hidden="true"
              />
              {tx.category}
            </span>
            <span>•</span>
            <span>{formatDate(tx.date, 'short')}</span>
            {tx.payment_method && (
              <>
                <span>•</span>
                <span>{tx.payment_method}</span>
              </>
            )}
            {tx.is_sample && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-[9px] font-bold uppercase text-amber-800">
                Sample
              </span>
            )}
            {pred && (
              <span
                className="inline-flex items-center gap-1.5 ml-1"
                title={`Predicted by ${pred.model} (${pred.source}); alternatives: ${pred.top_alternatives
                  .map((a) => `${a.display_category} ${Math.round(a.confidence * 100)}%`)
                  .join(', ')}`}
              >
                <Badge variant={differs ? 'warning' : 'positive'}>
                  ML: {pred.display_category} · {Math.round(pred.confidence * 100)}%
                </Badge>
                {differs && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestCorrection({
                        tx,
                        newCategory: pred.display_category,
                        predicted: pred.display_category,
                        confidence: pred.confidence,
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    <Check className="w-3 h-3" /> Apply
                  </button>
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-12 sm:pl-3">
        {pred && (
          <select
            aria-label={`Correct category for ${tx.description}`}
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              onRequestCorrection({
                tx,
                newCategory: e.target.value,
                predicted: pred.display_category,
                confidence: pred.confidence,
              });
              e.target.value = '';
            }}
            className="text-[11px] bg-[var(--bg)] border border-card-border rounded-lg px-2 py-1 text-text-secondary"
          >
            <option value="">Correct...</option>
            {ALL_FILTER_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        <span
          className={`text-xs sm:text-sm font-bold tabular-nums ${
            tx.type === 'income' ? 'text-positive' : 'text-negative'
          }`}
        >
          {tx.type === 'income' ? '+' : '-'}
          {formatCurrency(tx.amount)}
        </span>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onEdit(tx)}
            className="p-1.5 rounded-lg hover:bg-card text-text-muted hover:text-text-primary transition-colors"
            title="Edit transaction"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onDelete(tx)}
            className="p-1.5 rounded-lg hover:bg-negative/10 text-text-muted hover:text-negative transition-colors"
            title="Delete transaction"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
});

const EMPTY_PAGE: PaginatedResponse<Transaction> = {
  data: [],
  total: 0,
  page: 1,
  per_page: 15,
  total_pages: 0,
};

export default function TransactionsPage() {
  const navigate = useNavigate();

  // Filters
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [page, setPage] = useState(1);

  const activeFilterKey = `${page}|${typeFilter}|${categoryFilter}|${query}`;
  const initialCached = useMemo(
    () => transactionService.getCachedList({ page: 1, per_page: 15 }),
    []
  );

  const [transactions, setTransactions] = useState<PaginatedResponse<Transaction>>(
    initialCached ?? EMPTY_PAGE
  );
  // Tracks which exact filter key the displayed data & summary totals belong to (prevents stale totals)
  const [loadedFilterKey, setLoadedFilterKey] = useState<string>(
    initialCached ? '1|||' : ''
  );
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [activeBudget, setActiveBudget] = useState<Budget | null>(
    () => budgetService.getCachedList()?.[0] ?? null
  );

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTxn, setEditingTxn] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Statement PDF Import
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [bannerRefreshKey, setBannerRefreshKey] = useState(0);
  const [importBanner, setImportBanner] = useState<{
    result: StatementImportResponse;
    period: string;
  } | null>(null);

  // AI Classification & Feedback Loop state
  const [aiPredictions, setAiPredictions] = useState<Record<string, BatchClassifyItemResult>>({});
  const [classifying, setClassifying] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [pendingCorrection, setPendingCorrection] = useState<{
    tx: Transaction;
    newCategory: string;
    predicted?: string;
    confidence?: number;
  } | null>(null);

  const latestReqRef = useRef(0);
  const txAbortRef = useRef<AbortController | null>(null);
  const mlRunRef = useRef(0);
  const mlAbortRef = useRef<AbortController | null>(null);
  const autoTimerRef = useRef<number | undefined>(undefined);

  // 250ms debounce for search input (never triggers premature empty-state flashes)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Load budget once on mount / ledger reset / import — never on filter changes
  useEffect(() => {
    let active = true;
    const cachedBudgets = budgetService.getCachedList();
    if (cachedBudgets) {
      setActiveBudget(cachedBudgets[0] ?? null);
    }
    budgetService
      .list()
      .then((budgets) => {
        if (active) setActiveBudget(budgets[0] ?? null);
      })
      .catch(() => {
        if (active) setActiveBudget(null);
      });
    return () => {
      active = false;
    };
  }, [bannerRefreshKey]);

  const hydrateCachedPredictions = useCallback((rows: Transaction[]) => {
    const map: Record<string, BatchClassifyItemResult> = {};
    for (const tx of rows) {
      const hit = aiApi.getCachedPrediction(tx.id, tx.description, tx.category);
      if (hit) map[tx.id] = hit;
    }
    setAiPredictions(map);
    return map;
  }, []);

  const loadTransactions = useCallback(
    async (opts?: { forceFresh?: boolean }) => {
      const reqId = ++latestReqRef.current;
      // Cancel any superseded transaction or ML requests immediately
      txAbortRef.current?.abort();
      mlAbortRef.current?.abort();
      window.clearTimeout(autoTimerRef.current);
      ++mlRunRef.current;
      setClassifying(false);

      const queryParams = {
        page,
        per_page: 15,
        type: typeFilter || undefined,
        category: categoryFilter || undefined,
        search: query || undefined,
      };
      const targetKey = `${page}|${typeFilter}|${categoryFilter}|${query}`;
      const cached = opts?.forceFresh ? null : transactionService.getCachedList(queryParams);

      if (cached) {
        // Instant switch from user-scoped filter cache; silently revalidate in background
        setTransactions(cached);
        setLoadedFilterKey(targetKey);
        hydrateCachedPredictions(cached.data);
        setLoading(false);
        setRefreshing(true);
      } else {
        // Never show previous filter's totals under a newly selected filter
        setLoadedFilterKey('');
        setLoading(true);
        setRefreshing(false);
        setAiPredictions({});
      }

      const controller = new AbortController();
      txAbortRef.current = controller;

      try {
        const result = await transactionService.list(queryParams, { signal: controller.signal });
        if (reqId !== latestReqRef.current) return;
        setTransactions(result);
        setLoadedFilterKey(targetKey);
        hydrateCachedPredictions(result.data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load transactions:', err);
      } finally {
        if (reqId === latestReqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [page, typeFilter, categoryFilter, query, hydrateCachedPredictions]
  );

  useEffect(() => {
    void loadTransactions();
    return () => {
      txAbortRef.current?.abort();
      mlAbortRef.current?.abort();
      window.clearTimeout(autoTimerRef.current);
    };
  }, [loadTransactions]);

  const runAiClassification = useCallback(
    async (forceAll = false) => {
      if (transactions.data.length === 0) return;
      window.clearTimeout(autoTimerRef.current);

      // Avoid reclassifying unchanged transactions unless explicitly requested via button
      const toClassify = forceAll
        ? transactions.data
        : transactions.data.filter(
            (tx) => !aiApi.getCachedPrediction(tx.id, tx.description, tx.category)
          );

      if (toClassify.length === 0) {
        hydrateCachedPredictions(transactions.data);
        return;
      }

      mlAbortRef.current?.abort();
      const controller = new AbortController();
      mlAbortRef.current = controller;
      const runId = ++mlRunRef.current;

      setClassifying(true);
      if (forceAll) setAiMessage(null);

      try {
        const res = await aiApi.classifyBatch(
          toClassify.map((t) => ({
            id: t.id,
            description: t.description,
            category: t.category,
          })),
          { signal: controller.signal }
        );
        if (runId !== mlRunRef.current) return;

        aiApi.cachePredictions(
          toClassify.map((t) => ({ id: t.id, description: t.description, category: t.category })),
          res.predictions
        );

        setAiPredictions((prev) => {
          const next = { ...prev };
          res.predictions.forEach((p) => {
            if (p.id) next[p.id] = p;
          });
          return next;
        });

        setAiMessage(
          `Classified ${res.predictions.length} transaction(s) with TF-IDF + Logistic Regression (${res.user_corrections_applied} saved correction(s) applied).`
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (runId !== mlRunRef.current) return;
        setAiMessage(
          err instanceof Error
            ? `AI classification unavailable: ${err.message}`
            : 'AI classification unavailable.'
        );
      } finally {
        if (runId === mlRunRef.current) setClassifying(false);
      }
    },
    [transactions.data, hydrateCachedPredictions]
  );

  // Non-blocking background ML classification for unclassified rows on the active page only
  useEffect(() => {
    if (loading || loadedFilterKey !== activeFilterKey || transactions.data.length === 0) return;
    const hasUnclassified = transactions.data.some(
      (tx) => !aiApi.getCachedPrediction(tx.id, tx.description, tx.category)
    );
    if (!hasUnclassified) return;
    autoTimerRef.current = window.setTimeout(() => {
      void runAiClassification(false);
    }, 300);
    return () => window.clearTimeout(autoTimerRef.current);
  }, [transactions.data, loading, loadedFilterKey, activeFilterKey, runAiClassification]);

  async function handleConfirmCorrection() {
    if (!pendingCorrection) return;
    const { tx, newCategory, predicted, confidence } = pendingCorrection;
    try {
      await aiApi.correctCategory({
        transaction_id: tx.id,
        corrected_category: newCategory,
        predicted_category: predicted,
        confidence,
        confirmed: true,
      });
      setPendingCorrection(null);
      setAiMessage(
        `Saved correction for "${tx.description}" → ${newCategory}. Future classifications will prioritize your feedback.`
      );
      await loadTransactions({ forceFresh: true });
    } catch {
      await transactionService.update(tx.id, { category: newCategory });
      setPendingCorrection(null);
      await loadTransactions({ forceFresh: true });
    }
  }

  const openAdd = useCallback(() => {
    setEditingTxn(null);
    setModalOpen(true);
  }, []);

  const openEdit = useCallback((txn: Transaction) => {
    setEditingTxn(txn);
    setModalOpen(true);
  }, []);

  const onDeleteRequest = useCallback((txn: Transaction) => {
    setDeleteTarget(txn);
  }, []);

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    try {
      await transactionService.delete(deleteTarget.id);
      setDeleteTarget(null);
      await loadTransactions({ forceFresh: true });
    } catch (err) {
      console.error('Delete error:', err);
    }
  }

  async function onResetLedgerConfirm() {
    setResetting(true);
    try {
      await transactionService.resetAll(true);
      setResetDialogOpen(false);
      setImportBanner(null);
      setAiMessage(null);
      setAiPredictions({});
      setPage(1);
      setBannerRefreshKey((k) => k + 1);
      await loadTransactions({ forceFresh: true });
    } catch (err) {
      console.error('Reset ledger error:', err);
    } finally {
      setResetting(false);
    }
  }

  async function exportCSV() {
    const Papa = (await import('papaparse')).default;
    const csvData = transactions.data.map((t) => ({
      Date: t.date,
      Type: t.type,
      Category: t.category,
      Description: t.description,
      Amount: t.amount,
      'Payment Method': t.payment_method || '',
    }));
    const csv = Papa.unparse(csvData);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions_${getToday()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleStatementImported(result: StatementImportResponse, parsed: StatementParseResult) {
    setImportBanner({ result, period: parsed.statement_period });
    setPage(1);
    setBannerRefreshKey((k) => k + 1);
    void loadTransactions({ forceFresh: true });
  }

  // Only show summary totals that strictly match the active filter key (zero stale filter bleed)
  const summaryMatchesFilter = loadedFilterKey === activeFilterKey;
  const totalInflows =
    transactions.summary?.total_income ??
    transactions.data.filter((t) => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);

  const totalOutflows =
    transactions.summary?.total_expenses ??
    transactions.data.filter((t) => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);

  const netBalance = transactions.summary?.net_balance ?? totalInflows - totalOutflows;
  const incomeCount =
    transactions.summary?.income_count ?? transactions.data.filter((t) => t.type === 'income').length;
  const expenseCount =
    transactions.summary?.expense_count ?? transactions.data.filter((t) => t.type === 'expense').length;
  const isFiltered = Boolean(query || typeFilter || categoryFilter);
  const scopeLabel = isFiltered ? 'Filtered' : `All ${transactions.total}`;

  return (
    <div className="space-y-6 min-w-0 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-card-border/60">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-text-primary tracking-tight">
            Transactions Ledger
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
            Verified inflow & outflow ledger with Scikit-learn AI auto-classification and user feedback overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runAiClassification(true)}
            disabled={classifying || transactions.data.length === 0}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
          >
            {classifying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-primary" />
            )}
            <span>AI Auto-Classify Page</span>
          </button>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="btn-primary text-xs flex items-center gap-1.5 py-2 px-3.5 shadow-sm"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Import Statement PDF</span>
          </button>

          <button
            onClick={() => void exportCSV()}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
            disabled={transactions.data.length === 0}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={openAdd}
            className="btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
          >
            <Plus className="w-4 h-4" />
            <span>Add Transaction</span>
          </button>

          {summaryMatchesFilter && transactions.total > 0 && (
            <button
              type="button"
              onClick={() => setResetDialogOpen(true)}
              className="text-xs flex items-center gap-1.5 py-2 px-3 rounded-xl border border-negative/30 text-negative bg-negative/[0.06] hover:bg-negative/15 font-medium transition-colors"
              title="Clear all transactions & budgets to start fresh or re-upload a statement"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Ledger</span>
            </button>
          )}
        </div>
      </div>

      <SampleLedgerBanner
        key={bannerRefreshKey}
        onUploadStatement={() => setImportModalOpen(true)}
        onChanged={() => {
          setBannerRefreshKey((k) => k + 1);
          setPage(1);
          void loadTransactions({ forceFresh: true });
        }}
      />

      {/* Post-import calculated summary banner */}
      {importBanner && (
        <div className="rounded-2xl border border-positive/30 bg-positive/[0.06] px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-positive shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-bold text-text-primary">
                Statement PDF Imported & Calculated ({importBanner.period})
              </p>
              <p className="text-text-secondary mt-0.5">
                Imported <strong>{importBanner.result.imported_count}</strong> new transaction(s)
                {(importBanner.result.duplicates_skipped ?? 0) > 0 && (
                  <> ({importBanner.result.duplicates_skipped} duplicate(s) skipped)</>
                )}
                {' '}· Total Received:{' '}
                <strong className="text-positive">
                  {formatCurrency(importBanner.result.summary.total_income)}
                </strong>{' '}
                · Total Spent:{' '}
                <strong className="text-negative">
                  {formatCurrency(importBanner.result.summary.total_expenses)}
                </strong>{' '}
                · Final Net:{' '}
                <strong
                  className={
                    importBanner.result.summary.net_balance >= 0 ? 'text-positive' : 'text-negative'
                  }
                >
                  {importBanner.result.summary.net_balance >= 0 ? '+' : ''}
                  {formatCurrency(importBanner.result.summary.net_balance)}
                </strong>
                {importBanner.result.budget && (
                  <>
                    {' '}
                    · Monthly Budget Set:{' '}
                    <strong className="text-primary">
                      {formatCurrency(importBanner.result.budget.total_limit)}/mo
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="btn-primary text-xs py-1.5 px-3"
            >
              View Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigate('/budgets')}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              View Budget
            </button>
          </div>
        </div>
      )}

      {/* ML classification status (non-blocking localized banner) */}
      {(aiMessage || classifying) && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-card border border-card-border border-l-4 border-l-primary text-xs text-text-primary">
          {classifying ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
          )}
          <span>{classifying ? 'Running TF-IDF + Logistic Regression on unclassified rows...' : aiMessage}</span>
        </div>
      )}

      {/* Collapsible ML Model Evaluation (lazy-fetched on expand only) */}
      <MlEvaluationCard />

      {/* Final Calculated Summary Strip — Emerald Ledger Card + Frosted Monthly Budget Card */}
      {!summaryMatchesFilter ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="skeleton h-[196px] rounded-2xl lg:col-span-8" />
          <div className="skeleton h-[196px] rounded-2xl lg:col-span-4" />
        </div>
      ) : transactions.total > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <EmeraldWalletCard
            label={`Final calculated net (${scopeLabel})`}
            statusLabel={netBalance >= 0 ? 'Net Surplus' : 'Net Deficit'}
            statusTone={netBalance >= 0 ? 'positive' : 'negative'}
            amount={netBalance}
            signedAmount
            subtitle={`${incomeCount} inflow(s) · ${expenseCount} expense(s) across ${transactions.total} record(s)`}
            metrics={[
              { label: `Received (${scopeLabel})`, value: formatCurrency(totalInflows) },
              { label: `Expenses (${scopeLabel})`, value: formatCurrency(totalOutflows) },
            ]}
            className="lg:col-span-8"
          />

          <FrostedCard
            interactive
            onClick={() => navigate('/budgets')}
            className="flex flex-col justify-between lg:col-span-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                  Monthly Budget Plan
                </p>
                <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <PiggyBank className="w-4 h-4" />
                </div>
              </div>
              <p className="mt-2.5 text-2xl font-bold text-primary tabular-nums">
                {activeBudget ? `${formatCurrency(activeBudget.total_limit)}/mo` : 'Not set'}
              </p>
              <p className="text-xs text-text-secondary mt-1.5">
                {activeBudget
                  ? `${activeBudget.categories.length} category caps configured`
                  : 'Import a Statement PDF or open Budgets to configure caps.'}
              </p>
            </div>
            <div className="mt-4 border-t border-card-border pt-3 text-xs font-semibold text-primary">
              {activeBudget ? 'Open Budget Management →' : 'Create Budget →'}
            </div>
          </FrostedCard>
        </div>
      ) : null}

      {/* Filter Bar */}
      <Card className="p-3.5 border-card-border">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search by title, merchant, or notes..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="input-field pl-9 text-xs"
            />
            {refreshing && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-primary" />
            )}
          </div>

          <div className="flex items-center gap-1.5 bg-card border border-card-border rounded-xl p-1 text-xs">
            {[
              { id: '', label: 'All' },
              { id: 'income', label: 'Inflows' },
              { id: 'expense', label: 'Outflows' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setTypeFilter(t.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                  typeFilter === t.id
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="w-full sm:w-48">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="select-field text-xs"
            >
              <option value="">All Categories</option>
              {ALL_FILTER_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {/* Transaction List */}
      {loading ? (
        <Card className="p-5">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 py-2">
                <div className="skeleton w-9 h-9 rounded-xl shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-44" />
                  <div className="skeleton h-2.5 w-28" />
                </div>
                <div className="skeleton h-4 w-20 shrink-0" />
              </div>
            ))}
          </div>
        </Card>
      ) : transactions.data.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={query || typeFilter || categoryFilter ? 'No matching records found' : 'No transactions recorded yet'}
          description={
            query || typeFilter || categoryFilter
              ? 'Try adjusting your search query or filters to find specific entries.'
              : 'Import your Google Pay or bank statement PDF to automatically calculate expenses, totals, and your monthly budget.'
          }
          action={
            query || typeFilter || categoryFilter
              ? { label: 'Record Transaction', onClick: openAdd }
              : { label: 'Import Statement PDF', onClick: () => setImportModalOpen(true) }
          }
        />
      ) : (
        <Card className="p-0 overflow-hidden border-card-border">
          <div className="divide-y divide-card-border/60">
            {transactions.data.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                pred={aiPredictions[tx.id]}
                onEdit={openEdit}
                onDelete={onDeleteRequest}
                onRequestCorrection={setPendingCorrection}
              />
            ))}
          </div>

          {transactions.total_pages > 1 && (
            <div className="flex items-center justify-between px-5 py-3 border-t border-card-border/60 bg-background-secondary/30">
              <p className="text-xs text-text-muted">
                Showing {(page - 1) * 15 + 1}–{Math.min(page * 15, transactions.total)} of{' '}
                {transactions.total} records
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="p-1.5 rounded-lg hover:bg-card text-text-muted disabled:opacity-30"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs text-text-secondary px-2">
                  Page {page} of {transactions.total_pages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(transactions.total_pages, p + 1))}
                  disabled={page === transactions.total_pages}
                  className="p-1.5 rounded-lg hover:bg-card text-text-muted disabled:opacity-30"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Lazy-loaded Modals (zero bundle/render cost when closed) */}
      {importModalOpen && (
        <Suspense fallback={null}>
          <StatementImportModal
            isOpen={importModalOpen}
            onClose={() => setImportModalOpen(false)}
            onImported={handleStatementImported}
          />
        </Suspense>
      )}

      {modalOpen && (
        <Suspense fallback={null}>
          <AddTransactionModal
            isOpen={modalOpen}
            onClose={() => setModalOpen(false)}
            onSaved={() => void loadTransactions({ forceFresh: true })}
            initialTransaction={editingTxn}
          />
        </Suspense>
      )}

      {/* Explicit User Confirmation Dialog for AI Category Correction */}
      <ConfirmDialog
        open={!!pendingCorrection}
        title="Confirm Category Update & ML Feedback"
        description={
          pendingCorrection
            ? `Update "${pendingCorrection.tx.description}" from "${pendingCorrection.tx.category}" to "${pendingCorrection.newCategory}"? This correction will also be saved to your personal ML feedback overrides.`
            : ''
        }
        confirmLabel="Confirm & Save Feedback"
        onConfirm={handleConfirmCorrection}
        onClose={() => setPendingCorrection(null)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Transaction"
        description={`Are you sure you want to delete "${deleteTarget?.description}" (${deleteTarget ? formatCurrency(deleteTarget.amount) : ''})? This will update your dashboard and budget figures immediately.`}
        confirmLabel="Delete Record"
        danger
        onConfirm={onDeleteConfirm}
        onClose={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={resetDialogOpen}
        title="Reset Transactions Ledger?"
        description={`This will clear all ${transactions.total} recorded transaction(s) and their generated budgets so you can start clean or re-upload your Statement PDF without duplicates.`}
        confirmLabel="Reset All Data"
        danger
        loading={resetting}
        onConfirm={onResetLedgerConfirm}
        onClose={() => setResetDialogOpen(false)}
      />
    </div>
  );
}
