import { useEffect, useMemo, useState } from 'react';
import { FlaskConical, Pin, Plus, Search } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { formatExpressionDisplay } from '../lib/latexMathBridge';
import type { CustomFormula } from '../types/calculator';
import { FormulaRunner } from './FormulaRunner';
import { KatexFormula } from './KatexMath';

interface CustomFormulaWorkspaceProps {
  selectedFormulaId: string | null;
  onSelectFormula: (formulaId: string) => void;
  injectedFormulaInputs?: Record<string, string>;
  onOpenCreateFormula: (prefillExpression?: string, defaultCategoryId?: string) => void;
  onOpenEditFormula: (formula: CustomFormula) => void;
}

export function CustomFormulaWorkspace({
  selectedFormulaId,
  onSelectFormula,
  injectedFormulaInputs,
  onOpenCreateFormula,
  onOpenEditFormula,
}: CustomFormulaWorkspaceProps) {
  const { categories, formulas } = useFirebase();
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const filteredFormulas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return formulas
      .filter((f) => {
        if (categoryFilter !== 'all' && f.categoryId !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          f.name.toLowerCase().includes(q) ||
          f.expression.toLowerCase().includes(q) ||
          formatExpressionDisplay(f.expression).toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
  }, [formulas, categoryFilter, searchQuery]);

  const activeFormula = useMemo(() => {
    if (selectedFormulaId) {
      const match = formulas.find((f) => f.id === selectedFormulaId);
      if (match) return match;
    }
    return filteredFormulas[0] ?? formulas[0] ?? null;
  }, [selectedFormulaId, formulas, filteredFormulas]);

  useEffect(() => {
    if (!selectedFormulaId && activeFormula) {
      onSelectFormula(activeFormula.id);
    }
  }, [selectedFormulaId, activeFormula, onSelectFormula]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Left Rail: Formula Selector & Category Filter */}
      <aside className="lg:col-span-4 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Pilih Rumus
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenCreateFormula(
                '',
                categoryFilter !== 'all' ? categoryFilter : categories[0]?.id
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Rumus</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Cari rumus..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            aria-label="Filter kategori rumus"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] text-base sm:text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value="all">Semua Kategori ({formulas.length})</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        {/* Mobile Quick Select */}
        <div className="lg:hidden">
          <select
            aria-label="Pilih rumus aktif"
            value={activeFormula?.id ?? ''}
            onChange={(e) => onSelectFormula(e.target.value)}
            className="w-full px-3.5 py-3 rounded-lg border border-sky-500/50 bg-sky-50/50 dark:bg-sky-950/20 text-base font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
          >
            {filteredFormulas.length === 0 && <option value="">Tidak ada rumus</option>}
            {filteredFormulas.map((f) => (
              <option key={f.id} value={f.id}>
                {f.isPinned ? '★ ' : ''}
                {f.name}
              </option>
            ))}
          </select>
        </div>

        {/* Desktop Master List */}
        <div className="hidden lg:block max-h-[520px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
          {filteredFormulas.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada rumus yang cocok.
            </div>
          ) : (
            filteredFormulas.map((f) => {
              const isSelected = activeFormula?.id === f.id;
              const catName = categoryNameById.get(f.categoryId) ?? 'Tanpa Kategori';
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onSelectFormula(f.id)}
                  className={`w-full px-4 py-3 text-left transition-colors cursor-pointer space-y-1 ${
                    isSelected
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'bg-white dark:bg-[#0F141F] hover:bg-slate-50 dark:hover:bg-[#131A29]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-semibold truncate ${
                        isSelected
                          ? 'text-sky-700 dark:text-sky-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {f.name}
                    </span>
                    {f.isPinned && (
                      <Pin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0">{catName}</span>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="truncate min-w-0 text-slate-600 dark:text-slate-300">
                      <KatexFormula
                        expression={f.expression}
                        className="katex-inline-tight inline-block whitespace-nowrap"
                        ariaLabel={formatExpressionDisplay(f.expression)}
                      />
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Workspace: Dedicated Formula Runner */}
      <section className="lg:col-span-8 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6">
        {activeFormula ? (
          <FormulaRunner
            formula={activeFormula}
            initialInputs={injectedFormulaInputs}
            onEditFormula={onOpenEditFormula}
          />
        ) : (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Belum ada rumus kustom tersimpan. Buat rumus pertama Anda untuk langsung mengisi
              angka dan mendapatkan hasil otomatis.
            </p>
            <button
              type="button"
              onClick={() => onOpenCreateFormula('', categories[0]?.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Rumus Pertama</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
