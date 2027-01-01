import React, { useCallback, useEffect, useState } from 'react';
import { Database, FileText, Loader2, Trash2 } from 'lucide-react';
import { sampleDataService, type SampleDataStatus } from '@/services/api';

interface SampleLedgerBannerProps {
  /** Called after sample data is loaded or cleared so the host page can refetch. */
  onChanged?: () => void;
  /** Opens the Statement PDF import modal so users can calculate their own real statement. */
  onUploadStatement?: () => void;
  className?: string;
}

/**
 * Empty-state banner (0 transactions) prompting the user to upload their Statement PDF
 * (with an optional clearly-tagged sample Indian ledger loader), plus a "Sample data active"
 * notice with quick Upload Statement PDF and Clear buttons whenever sample rows exist.
 * Sample rows are flagged in SQLite (`is_sample = 1`) and never mixed with real data silently.
 */
export function SampleLedgerBanner({
  onChanged,
  onUploadStatement,
  className = '',
}: SampleLedgerBannerProps) {
  const [status, setStatus] = useState<SampleDataStatus | null>(() => sampleDataService.getCachedStatus());
  const [busy, setBusy] = useState<'load' | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await sampleDataService.status());
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function run(kind: 'load' | 'clear') {
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'load') await sampleDataService.load();
      else await sampleDataService.clear();
      await refresh();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample data request failed.');
    } finally {
      setBusy(null);
    }
  }

  if (!status) return null;

  if (status.total_count === 0) {
    return (
      <div
        className={`rounded-2xl border border-primary/25 bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-text-primary">
              Upload your Google Pay / Bank Statement PDF to calculate expenses & budget
            </p>
            <p className="text-xs text-text-secondary mt-0.5 max-w-2xl">
              Import your statement PDF to automatically extract all inflows & outflows, view your full
              expense dashboard, and generate a monthly budget—or try with clearly-tagged sample data.
            </p>
            {error && <p className="text-xs text-negative mt-1">{error}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onUploadStatement && (
            <button
              type="button"
              onClick={onUploadStatement}
              className="btn-primary text-xs flex items-center justify-center gap-2 py-2.5 px-4"
            >
              <FileText className="w-4 h-4" />
              <span>Import Statement PDF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => run('load')}
            disabled={busy !== null}
            className={`${onUploadStatement ? 'btn-secondary' : 'btn-primary'} text-xs flex items-center justify-center gap-2 py-2.5 px-4`}
          >
            {busy === 'load' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
            <span>Load Sample Data</span>
          </button>
        </div>
      </div>
    );
  }

  if (status.sample_count > 0) {
    return (
      <div
        className={`rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-[10px] font-bold uppercase tracking-wide text-amber-800 shrink-0">
            Sample data
          </span>
          <p className="text-xs text-text-primary">
            {status.sample_count} demo transaction(s) are loaded. Upload your own Statement PDF to replace
            demo figures and calculate your real expenses & budget.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {error && <span className="text-xs text-negative">{error}</span>}
          {onUploadStatement && (
            <button
              type="button"
              onClick={onUploadStatement}
              className="btn-primary text-xs flex items-center gap-1.5 py-1.5 px-3"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Upload Statement PDF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => run('clear')}
            disabled={busy !== null}
            className="btn-secondary text-xs flex items-center gap-1.5 py-1.5 px-3"
          >
            {busy === 'clear' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            <span>Clear Sample Data</span>
          </button>
        </div>
      </div>
    );
  }

  return null;
}
