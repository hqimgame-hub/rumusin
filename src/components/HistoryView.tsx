import { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { formatExpressionDisplay } from '../lib/latexMathBridge';
import { formatScientificUnicode } from '../lib/mathEngine';
import { KatexFormula, KatexVar } from './KatexMath';
import type { CalculationHistoryItem } from '../types/calculator';

interface HistoryViewProps {
  onReloadHistoryItem: (item: CalculationHistoryItem) => void;
}

function formatTimestamp(item: CalculationHistoryItem): string {
  if (!item.createdAt || typeof item.createdAt.toDate !== 'function') {
    return 'Baru saja';
  }
  const date = item.createdAt.toDate();
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function HistoryView({ onReloadHistoryItem }: HistoryViewProps) {
  const { history, deleteHistoryEntry, clearAllHistory } = useFirebase();
  const [filterType, setFilterType] = useState<'all' | 'scientific' | 'formula'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (filterType !== 'all' && item.sourceType !== filterType) return false;
      if (!q) return true;
      return (
        item.expression.toLowerCase().includes(q) ||
        item.formulaName.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.result.toLowerCase().includes(q)
      );
    });
  }, [history, filterType, searchQuery]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto"
            role="group"
            aria-label="Filter tipe riwayat"
          >
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'scientific', label: 'Saintifik' },
                { id: 'formula', label: 'Rumus Kustom' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filterType === tab.id
                    ? 'bg-white dark:bg-[#161E2E] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Cari ekspresi atau hasil..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />
          </div>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            {confirmClearAll ? (
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-sm">
                <span className="text-rose-700 dark:text-rose-300">
                  Hapus semua riwayat?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void clearAllHistory();
                    setConfirmClearAll(false);
                  }}
                  className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                >
                  Ya, Hapus
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Bersihkan Riwayat</span>
              </button>
            )}
          </div>
        )}
      </div>

      {filteredHistory.length === 0 ? (
        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {history.length === 0
              ? 'Belum ada riwayat perhitungan tersimpan. Setiap perhitungan yang Anda simpan akan disinkronkan secara otomatis di seluruh perangkat.'
              : 'Tidak ada catatan riwayat yang cocok dengan filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {filteredHistory.map((item) => (
            <div
              key={item.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#131A29]/60 transition-colors"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {item.sourceType === 'formula'
                      ? item.formulaName || 'Rumus Kustom'
                      : 'Kalkulator Saintifik'}
                  </span>
                  {item.categoryName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{item.categoryName}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono uppercase">{item.angleUnit}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimestamp(item)}</span>
                </div>

                <div className="math-scroll-container text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  <KatexFormula
                    expression={item.expression}
                    className="inline-block whitespace-nowrap"
                    ariaLabel={formatExpressionDisplay(item.expression)}
                  />
                </div>

                {item.inputs && item.inputs.length > 0 && (
                  <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                    {item.inputs.map((inp, idx) => (
                      <span key={`${inp.name}-${idx}`} className="inline-flex items-baseline gap-1">
                        <KatexVar name={inp.name} className="text-slate-700 dark:text-slate-300" />
                        <span className="font-mono">
                          = {formatScientificUnicode(inp.value)}
                          {inp.unit ? ` ${inp.unit}` : ''}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                <div className="text-left sm:text-right">
                  <span className="text-lg sm:text-xl font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                    {item.result.includes('=') ? item.result : `= ${item.result}`}
                  </span>
                  {item.resultUnit && (
                    <span className="text-xs sm:text-sm font-mono text-slate-500 dark:text-slate-400 ml-1.5">
                      {item.resultUnit}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onReloadHistoryItem(item)}
                    title="Gunakan kembali di kalkulator"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Muat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.id, item.result)}
                    title="Salin hasil"
                    className="p-2.5 sm:p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteHistoryEntry(item.id)}
                    title="Hapus catatan"
                    className="p-2.5 sm:p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
