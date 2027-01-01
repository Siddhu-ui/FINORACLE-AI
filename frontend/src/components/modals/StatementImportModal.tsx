import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Lock,
  PiggyBank,
  Search,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { transactionService } from '@/services/api';
import { Badge, Modal } from '@/components/ui';
import { formatCurrency, formatDate } from '@/utils';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type StatementImportResponse,
  type StatementParseResult,
  type TransactionFormData,
} from '@/types';

interface StatementImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: StatementImportResponse, parsed: StatementParseResult) => void;
  initialFile?: File | null;
}

export function StatementImportModal({
  isOpen,
  onClose,
  onImported,
  initialFile = null,
}: StatementImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);

  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [parsed, setParsed] = useState<StatementParseResult | null>(null);
  const [editableTxns, setEditableTxns] = useState<TransactionFormData[]>([]);
  const [editableLimits, setEditableLimits] = useState<Record<string, number>>({});

  // Options
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [createBudget, setCreateBudget] = useState(true);
  const [activeTab, setActiveTab] = useState<'summary' | 'transactions'>('summary');
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'expense' | 'income'>('all');

  useEffect(() => {
    if (!isOpen) {
      setSelectedFile(null);
      setPassword('');
      setNeedsPassword(false);
      setError(null);
      setParsed(null);
      setEditableTxns([]);
      setEditableLimits({});
      setActiveTab('summary');
      setTxSearch('');
      setTxTypeFilter('all');
      return;
    }
    if (initialFile) {
      void runParse(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialFile]);

  async function runParse(file: File, pdfPassword?: string) {
    setSelectedFile(file);
    setParsing(true);
    setError(null);
    setNeedsPassword(false);
    try {
      const result = await transactionService.parseStatement(file, pdfPassword);
      setParsed(result);
      setEditableTxns(result.transactions);
      const limitsMap: Record<string, number> = {};
      result.recommended_budget.categories.forEach((c) => {
        limitsMap[c.category] = c.limit_amount;
      });
      setEditableLimits(limitsMap);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse statement file.';
      setError(msg);
      if (msg.toLowerCase().includes('password')) {
        setNeedsPassword(true);
      }
      setParsed(null);
    } finally {
      setParsing(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void runParse(file);
    e.target.value = '';
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void runParse(file);
    }
  }

  function updateTxCategory(index: number, newCategory: string) {
    setEditableTxns((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], category: newCategory };
      return next;
    });
  }

  // Live recalculated totals whenever user edits categories
  const liveStats = useMemo(() => {
    const totalIncome = editableTxns
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalExpenses = editableTxns
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);
    const netBalance = totalIncome - totalExpenses;
    const months = parsed?.months_covered || 1;
    const avgMonthlyIncome = totalIncome / months;
    const avgMonthlyExpenses = totalExpenses / months;

    const catMap: Record<string, { total: number; count: number }> = {};
    editableTxns.forEach((t) => {
      if (t.type !== 'expense') return;
      if (!catMap[t.category]) catMap[t.category] = { total: 0, count: 0 };
      catMap[t.category].total += t.amount;
      catMap[t.category].count += 1;
    });

    const categories = Object.entries(catMap)
      .sort((a, b) => b[1].total - a[1].total)
      .map(([category, info]) => {
        const avgMonthly = Math.round((info.total / months) * 100) / 100;
        const limit =
          editableLimits[category] !== undefined
            ? editableLimits[category]
            : Math.max(50, Math.round(avgMonthly / 50) * 50);
        return {
          category,
          total_spent: Math.round(info.total * 100) / 100,
          avg_monthly_spent: avgMonthly,
          percentage: totalExpenses > 0 ? Math.round((info.total / totalExpenses) * 1000) / 10 : 0,
          transaction_count: info.count,
          limit_amount: limit,
        };
      });

    const totalBudgetLimit = categories.reduce((sum, c) => sum + c.limit_amount, 0);

    return {
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      netBalance: Math.round(netBalance * 100) / 100,
      avgMonthlyIncome: Math.round(avgMonthlyIncome * 100) / 100,
      avgMonthlyExpenses: Math.round(avgMonthlyExpenses * 100) / 100,
      categories,
      totalBudgetLimit: Math.round(totalBudgetLimit * 100) / 100,
      projectedSavings: Math.round(Math.max(0, avgMonthlyIncome - totalBudgetLimit) * 100) / 100,
    };
  }, [editableTxns, editableLimits, parsed]);

  const filteredTxns = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return editableTxns
      .map((tx, idx) => ({ tx, idx }))
      .filter(({ tx }) => {
        if (txTypeFilter !== 'all' && tx.type !== txTypeFilter) return false;
        if (!q) return true;
        return (
          tx.description.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q) ||
          tx.date.includes(q)
        );
      });
  }, [editableTxns, txSearch, txTypeFilter]);

  async function handleConfirmImport() {
    if (!parsed || editableTxns.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const budgetPayload = createBudget
        ? {
            name: parsed.recommended_budget.name,
            month: parsed.recommended_budget.month,
            planned_income: liveStats.avgMonthlyIncome,
            total_limit: liveStats.totalBudgetLimit,
            categories: liveStats.categories.map((c) => ({
              category: c.category,
              limit_amount: c.limit_amount,
            })),
          }
        : null;

      const res = await transactionService.importStatement({
        transactions: editableTxns,
        replace_existing: replaceExisting,
        clear_sample_data: true,
        create_budget: createBudget,
        budget: budgetPayload,
        update_income_baseline: true,
      });
      onImported(res, parsed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save imported transactions.');
    } finally {
      setImporting(false);
    }
  }

  const formatBadgeLabel =
    parsed?.source_format === 'google_pay_pdf'
      ? 'Google Pay Statement PDF'
      : parsed?.source_format === 'csv_statement'
        ? 'CSV Statement'
        : 'Bank / UPI Statement PDF';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import Statement PDF & Calculate Budget"
      size="xl"
    >
      <div className="space-y-5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.csv,application/pdf,text/csv"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Dropzone when no parsed statement yet */}
        {!parsed && !parsing && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-primary/35 hover:border-primary bg-primary/[0.03] hover:bg-primary/[0.06] rounded-2xl p-8 text-center cursor-pointer transition-all"
          >
            <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-text-primary">
              Upload Google Pay or Bank Statement PDF
            </h3>
            <p className="text-xs text-text-secondary max-w-md mx-auto mt-1.5 leading-relaxed">
              Drop your Google Pay transaction statement PDF here (or click to browse). FinOracle AI
              extracts every inflow and outflow, excludes self-transfers automatically, calculates exact
              totals, and generates your monthly budget.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card border border-card-border text-[11px] font-medium text-text-secondary">
                <FileText className="w-3.5 h-3.5 text-primary" /> Google Pay PDF
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card border border-card-border text-[11px] font-medium text-text-secondary">
                <FileText className="w-3.5 h-3.5 text-primary" /> Bank / UPI PDF
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card border border-card-border text-[11px] font-medium text-text-secondary">
                <FileSpreadsheet className="w-3.5 h-3.5 text-text-muted" /> CSV Supported
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="btn-primary text-xs inline-flex items-center gap-2 mt-5 px-5 py-2.5"
            >
              <Upload className="w-4 h-4" />
              <span>Select Statement PDF</span>
            </button>
          </div>
        )}

        {/* Parsing Spinner */}
        {parsing && (
          <div className="py-12 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
            <p className="text-sm font-semibold text-text-primary">
              Reading {selectedFile?.name || 'statement'}...
            </p>
            <p className="text-xs text-text-secondary">
              Extracting transactions, categorizing merchants, calculating totals & building your monthly budget.
            </p>
          </div>
        )}

        {/* Password prompt for protected PDFs */}
        {needsPassword && selectedFile && !parsing && (
          <div className="p-4 rounded-xl bg-card border border-card-border space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
              <Lock className="w-4 h-4 text-primary" />
              <span>Password-Protected PDF Statement</span>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter statement PDF password"
                className="input-field text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => runParse(selectedFile, password)}
                className="btn-primary text-xs px-4"
              >
                Unlock & Parse
              </button>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="p-3.5 rounded-xl bg-negative/10 border border-negative/25 text-negative text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Parsed Analysis & Budget Preview */}
        {parsed && !parsing && (
          <div className="space-y-5">
            {/* File & Period Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-primary/[0.06] border border-primary/20">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-positive shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-text-primary truncate">
                      {selectedFile?.name || 'Statement Parsed'}
                    </span>
                    <Badge variant="primary">{formatBadgeLabel}</Badge>
                  </div>
                  <p className="text-[11px] text-text-secondary mt-0.5">
                    Period: <strong>{parsed.statement_period}</strong> ({parsed.months_covered}{' '}
                    {parsed.months_covered === 1 ? 'month' : 'months'}) ·{' '}
                    <strong>{editableTxns.length}</strong> transactions extracted
                    {parsed.summary.self_transfers_skipped > 0 && (
                      <>
                        {' '}
                        · {parsed.summary.self_transfers_skipped} self-transfer(s) excluded (
                        {formatCurrency(parsed.summary.self_transfers_total)})
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary text-xs py-1.5 px-3 shrink-0"
              >
                Choose Another File
              </button>
            </div>

            {/* Exact Calculated Totals Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-card border border-card-border">
                <div className="flex items-center justify-between text-[11px] text-text-muted uppercase font-medium">
                  <span>Total Received</span>
                  <TrendingUp className="w-3.5 h-3.5 text-positive" />
                </div>
                <p className="text-lg font-bold text-positive mt-1 tabular-nums">
                  {formatCurrency(liveStats.totalIncome)}
                </p>
                <p className="text-[11px] text-text-muted mt-0.5">
                  {parsed.summary.income_count} inflows · {formatCurrency(liveStats.avgMonthlyIncome)}/mo
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-card border border-card-border">
                <div className="flex items-center justify-between text-[11px] text-text-muted uppercase font-medium">
                  <span>Total Spent</span>
                  <TrendingDown className="w-3.5 h-3.5 text-negative" />
                </div>
                <p className="text-lg font-bold text-negative mt-1 tabular-nums">
                  {formatCurrency(liveStats.totalExpenses)}
                </p>
                <p className="text-[11px] text-text-muted mt-0.5">
                  {parsed.summary.expense_count} outflows · {formatCurrency(liveStats.avgMonthlyExpenses)}/mo
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-card border border-card-border">
                <div className="flex items-center justify-between text-[11px] text-text-muted uppercase font-medium">
                  <span>Final Net Balance</span>
                  <Layers className="w-3.5 h-3.5 text-primary" />
                </div>
                <p
                  className={`text-lg font-bold mt-1 tabular-nums ${
                    liveStats.netBalance >= 0 ? 'text-positive' : 'text-negative'
                  }`}
                >
                  {liveStats.netBalance >= 0 ? '+' : ''}
                  {formatCurrency(liveStats.netBalance)}
                </p>
                <p className="text-[11px] text-text-muted mt-0.5">
                  {liveStats.netBalance >= 0 ? 'Net surplus' : 'Net deficit'} across statement
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-card border border-card-border">
                <div className="flex items-center justify-between text-[11px] text-text-muted uppercase font-medium">
                  <span>Suggested Budget</span>
                  <PiggyBank className="w-3.5 h-3.5 text-primary" />
                </div>
                <p className="text-lg font-bold text-primary mt-1 tabular-nums">
                  {formatCurrency(liveStats.totalBudgetLimit)}/mo
                </p>
                <p className="text-[11px] text-text-muted mt-0.5">
                  {liveStats.categories.length} expense categories
                </p>
              </div>
            </div>

            {/* GPay Header Cross-Check Note */}
            {(parsed.summary.reported_sent !== null || parsed.summary.reported_received !== null) && (
              <div className="flex items-center gap-2 text-[11px] text-text-secondary bg-card border border-card-border rounded-lg px-3 py-2">
                <Calculator className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>
                  Statement header check — Reported Sent:{' '}
                  <strong>
                    {parsed.summary.reported_sent !== null
                      ? formatCurrency(parsed.summary.reported_sent)
                      : '—'}
                  </strong>{' '}
                  (Parsed: <strong>{formatCurrency(liveStats.totalExpenses)}</strong>) · Reported Received:{' '}
                  <strong>
                    {parsed.summary.reported_received !== null
                      ? formatCurrency(parsed.summary.reported_received)
                      : '—'}
                  </strong>{' '}
                  (Parsed: <strong>{formatCurrency(liveStats.totalIncome)}</strong>)
                </span>
              </div>
            )}

            {/* Tabs: Budget & Breakdown vs Parsed Transactions */}
            <div className="flex items-center gap-1.5 border-b border-card-border pb-2">
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === 'summary'
                    ? 'bg-primary text-white'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Calculated Budget & Category Breakdown ({liveStats.categories.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('transactions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === 'transactions'
                    ? 'bg-primary text-white'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Parsed Transactions ({editableTxns.length})
              </button>
            </div>

            {activeTab === 'summary' ? (
              <div className="space-y-4">
                {/* Monthly Breakdown Pills */}
                {parsed.monthly_breakdown.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {parsed.monthly_breakdown.map((m) => (
                      <div
                        key={m.month}
                        className="p-3 rounded-xl bg-card border border-card-border text-xs flex items-center justify-between"
                      >
                        <div>
                          <p className="font-bold text-text-primary">{m.month}</p>
                          <p className="text-[11px] text-text-muted">{m.transaction_count} txns</p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="text-positive font-semibold">+{formatCurrency(m.income)}</p>
                          <p className="text-negative font-semibold">-{formatCurrency(m.expenses)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Category Expense & Editable Monthly Budget Table */}
                <div className="border border-card-border rounded-xl overflow-hidden">
                  <div className="overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-background-secondary/60 sticky top-0">
                        <tr className="border-b border-card-border text-[10px] uppercase text-text-muted">
                          <th className="py-2.5 px-3">Category</th>
                          <th className="py-2.5 px-3 text-right">Statement Total</th>
                          <th className="py-2.5 px-3 text-right">Monthly Avg</th>
                          <th className="py-2.5 px-3 text-right">Share</th>
                          <th className="py-2.5 px-3 text-right">Monthly Budget Cap (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-card-border/60">
                        {liveStats.categories.map((cat) => (
                          <tr key={cat.category} className="hover:bg-card-hover">
                            <td className="py-2 px-3 font-semibold text-text-primary">
                              {cat.category}
                              <span className="text-[10px] text-text-muted font-normal ml-1.5">
                                ({cat.transaction_count})
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-text-primary">
                              {formatCurrency(cat.total_spent)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-text-secondary">
                              {formatCurrency(cat.avg_monthly_spent)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-text-muted">
                              {cat.percentage}%
                            </td>
                            <td className="py-2 px-3 text-right">
                              <input
                                type="number"
                                min="0"
                                step="50"
                                value={cat.limit_amount}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  setEditableLimits((prev) => ({
                                    ...prev,
                                    [cat.category]: isNaN(v) ? 0 : Math.max(0, v),
                                  }));
                                }}
                                className="w-24 text-right input-field py-1 px-2 text-xs font-semibold tabular-nums ml-auto"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-background-secondary/40 border-t border-card-border font-bold">
                        <tr>
                          <td className="py-2.5 px-3 text-text-primary">Total</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-negative">
                            {formatCurrency(liveStats.totalExpenses)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-text-primary">
                            {formatCurrency(liveStats.avgMonthlyExpenses)}/mo
                          </td>
                          <td className="py-2.5 px-3 text-right text-text-muted">100%</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                            {formatCurrency(liveStats.totalBudgetLimit)}/mo
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Filter parsed transactions by merchant, category, or date..."
                      className="input-field pl-8 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1 bg-card border border-card-border rounded-lg p-0.5 text-xs">
                    {(['all', 'expense', 'income'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTxTypeFilter(t)}
                        className={`px-2.5 py-1 rounded-md capitalize font-medium ${
                          txTypeFilter === t ? 'bg-primary text-white' : 'text-text-secondary'
                        }`}
                      >
                        {t === 'all' ? 'All' : t === 'expense' ? 'Outflows' : 'Inflows'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-64 overflow-y-auto divide-y divide-card-border border border-card-border rounded-xl">
                  {filteredTxns.slice(0, 150).map(({ tx, idx }) => {
                    const cats = tx.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                    return (
                      <div
                        key={idx}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-card-hover"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                              tx.type === 'income'
                                ? 'bg-positive/10 text-positive'
                                : 'bg-negative/10 text-negative'
                            }`}
                          >
                            {tx.type === 'income' ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-text-primary truncate">{tx.description}</p>
                            <p className="text-[10px] text-text-muted">
                              {formatDate(tx.date, 'short')}
                              {tx.notes ? ` · ${tx.notes}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <select
                            value={tx.category}
                            onChange={(e) => updateTxCategory(idx, e.target.value)}
                            className="text-[11px] bg-card border border-card-border rounded-md px-1.5 py-1 text-text-secondary"
                          >
                            {cats.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                            {!cats.includes(tx.category as never) && (
                              <option value={tx.category}>{tx.category}</option>
                            )}
                          </select>
                          <span
                            className={`font-bold tabular-nums min-w-[72px] text-right ${
                              tx.type === 'income' ? 'text-positive' : 'text-negative'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {formatCurrency(tx.amount)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {filteredTxns.length > 150 && (
                    <div className="px-3 py-2 text-center text-[11px] text-text-muted">
                      Showing first 150 of {filteredTxns.length} matching transactions — all{' '}
                      {editableTxns.length} transactions will be imported.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Import Options */}
            <div className="p-3.5 rounded-xl bg-card border border-card-border space-y-2 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="mt-0.5 rounded border-card-border text-primary focus:ring-primary"
                />
                <span className="text-text-primary font-medium">
                  Replace existing transactions with this statement{' '}
                  <span className="text-text-muted font-normal">
                    (recommended — prevents double-counting if you re-upload; even when unchecked, duplicate UPI entries are automatically skipped)
                  </span>
                </span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createBudget}
                  onChange={(e) => setCreateBudget(e.target.checked)}
                  className="rounded border-card-border text-primary focus:ring-primary"
                />
                <span className="text-text-primary font-medium">
                  Auto-create monthly budget ({formatCurrency(liveStats.totalBudgetLimit)}/mo across{' '}
                  {liveStats.categories.length} categories)
                </span>
              </label>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-card-border">
              <button
                type="button"
                onClick={onClose}
                disabled={importing}
                className="btn-secondary text-xs px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || editableTxns.length === 0}
                className="btn-primary text-xs px-5 py-2 flex items-center gap-2"
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {importing
                    ? 'Importing & Calculating...'
                    : createBudget
                      ? `Import ${editableTxns.length} Transactions & Apply Budget`
                      : `Import ${editableTxns.length} Transactions`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
