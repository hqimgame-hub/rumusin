import { useMemo, useState } from 'react';
import {
  Copy,
  FolderPlus,
  Pencil,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { formatExpressionDisplay } from '../lib/latexMathBridge';
import { KatexFormula } from './KatexMath';
import { BLUEPRINT_LIMITS, type CustomFormula, type FormulaCategory } from '../types/calculator';

interface FormulaLibraryProps {
  onUseFormula: (formulaId: string) => void;
  onOpenCreateFormula: (prefillExpression?: string, defaultCategoryId?: string) => void;
  onOpenEditFormula: (formula: CustomFormula) => void;
}

export function FormulaLibrary({
  onUseFormula,
  onOpenCreateFormula,
  onOpenEditFormula,
}: FormulaLibraryProps) {
  const {
    categories,
    formulas,
    createCategory,
    updateCategory,
    deleteCategory,
    createFormula,
    togglePinFormula,
    deleteFormula,
    resetToStarterData,
  } = useFirebase();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Category creation / editing state
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [editingCat, setEditingCat] = useState<FormulaCategory | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);
  const [confirmDeleteFormulaId, setConfirmDeleteFormulaId] = useState<string | null>(null);
  const [confirmResetStarter, setConfirmResetStarter] = useState(false);
  const [resettingStarter, setResettingStarter] = useState(false);

  const formulaCountByCat = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of formulas) {
      counts.set(f.categoryId, (counts.get(f.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [formulas]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, FormulaCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const filteredFormulas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return formulas
      .filter((f) => {
        if (selectedCategoryId !== 'all' && f.categoryId !== selectedCategoryId) {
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
  }, [formulas, selectedCategoryId, searchQuery]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const id = await createCategory(newCatName, newCatDesc);
    setNewCatName('');
    setNewCatDesc('');
    setShowAddCategory(false);
    setSelectedCategoryId(id);
  };

  const handleStartEditCategory = (cat: FormulaCategory) => {
    setEditingCat(cat);
    setEditCatName(cat.name);
    setEditCatDesc(cat.description);
    setConfirmDeleteCatId(null);
  };

  const handleSaveEditCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editCatName.trim()) return;
    await updateCategory(editingCat.id, editCatName, editCatDesc);
    setEditingCat(null);
  };

  const handleDuplicateFormula = async (f: CustomFormula) => {
    await createFormula({
      categoryId: f.categoryId,
      name: `${f.name} (Salinan)`.slice(0, BLUEPRINT_LIMITS.FORMULA_NAME_MAX),
      expression: f.expression,
      description: f.description,
      resultUnit: f.resultUnit,
      variables: f.variables,
      isPinned: false,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Category Sidebar */}
      <aside className="lg:col-span-4 xl:col-span-3 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Kategori Rumus
          </h2>
          <button
            type="button"
            onClick={() => setShowAddCategory((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Tambah</span>
          </button>
        </div>

        {showAddCategory && (
          <form
            onSubmit={(e) => void handleAddCategory(e)}
            className="p-3 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <input
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.CATEGORY_NAME_MAX}
              placeholder="Nama kategori"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.CATEGORY_DESC_MAX}
              placeholder="Deskripsi singkat (opsional)"
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCategory(false)}
                className="px-3 py-1.5 text-sm text-slate-600 dark:text-slate-400 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`w-full px-3 py-2 rounded-lg text-left text-sm flex items-center justify-between transition-colors cursor-pointer ${
              selectedCategoryId === 'all'
                ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <span className="truncate">Semua Rumus</span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formulas.length}
            </span>
          </button>

          {categories.map((cat) => {
            const count = formulaCountByCat.get(cat.id) ?? 0;
            const isSelected = selectedCategoryId === cat.id;
            const isEditing = editingCat?.id === cat.id;
            const isConfirmingDelete = confirmDeleteCatId === cat.id;

            if (isEditing) {
              return (
                <form
                  key={cat.id}
                  onSubmit={(e) => void handleSaveEditCategory(e)}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.CATEGORY_NAME_MAX}
                    value={editCatName}
                    onChange={(e) => setEditCatName(e.target.value)}
                    className="w-full px-2.5 py-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.CATEGORY_DESC_MAX}
                    placeholder="Deskripsi"
                    value={editCatDesc}
                    onChange={(e) => setEditCatDesc(e.target.value)}
                    className="w-full px-2.5 py-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingCat(null)}
                      className="p-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Batal edit"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="submit"
                      className="p-2 text-sky-600 dark:text-sky-400 hover:text-sky-700 cursor-pointer"
                      aria-label="Simpan kategori"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div key={cat.id} className="group space-y-1">
                <div
                  className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className="flex-1 text-left text-sm truncate cursor-pointer"
                  >
                    {cat.name}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums mr-1">
                      {count}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEditCategory(cat)}
                      aria-label={`Edit kategori ${cat.name}`}
                      className="p-2 sm:p-1.5 rounded opacity-75 hover:opacity-100 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteCatId(isConfirmingDelete ? null : cat.id)
                      }
                      aria-label={`Hapus kategori ${cat.name}`}
                      className="p-2 sm:p-1.5 rounded opacity-75 hover:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isConfirmingDelete && (
                  <div className="mx-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-sm space-y-2">
                    <p className="text-rose-800 dark:text-rose-200">
                      Hapus kategori ini beserta {count} rumus di dalamnya?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCatId(null)}
                        className="px-2 py-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void deleteCategory(cat.id);
                          if (selectedCategoryId === cat.id) {
                            setSelectedCategoryId('all');
                          }
                          setConfirmDeleteCatId(null);
                        }}
                        className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
          {confirmResetStarter ? (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 text-sm space-y-2.5">
              <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                Hapus semua kategori &amp; rumus saat ini, lalu muat ulang kategori awal{' '}
                <strong>Fisika</strong> &amp; <strong>Matematika</strong>?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={resettingStarter}
                  onClick={() => setConfirmResetStarter(false)}
                  className="px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={resettingStarter}
                  onClick={() => {
                    setResettingStarter(true);
                    void resetToStarterData().finally(() => {
                      setResettingStarter(false);
                      setConfirmResetStarter(false);
                      setSelectedCategoryId('all');
                    });
                  }}
                  className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {resettingStarter ? 'Memproses...' : 'Ya, Reset'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetStarter(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset ke Rumus Awal</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Formulas Grid */}
      <section className="lg:col-span-8 xl:col-span-9 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Cari nama rumus, ekspresi, atau deskripsi..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenCreateFormula(
                '',
                selectedCategoryId !== 'all' ? selectedCategoryId : categories[0]?.id
              )
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Rumus Baru</span>
          </button>
        </div>

        {selectedCategoryId !== 'all' && categoryMap.get(selectedCategoryId)?.description && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {categoryMap.get(selectedCategoryId)?.description}
          </p>
        )}

        {filteredFormulas.length === 0 ? (
          <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {searchQuery
                ? 'Tidak ada rumus yang sesuai dengan pencarian Anda.'
                : 'Belum ada rumus kustom tersimpan pada kategori ini.'}
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenCreateFormula(
                  '',
                  selectedCategoryId !== 'all' ? selectedCategoryId : categories[0]?.id
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Rumus</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredFormulas.map((formula) => {
              const cat = categoryMap.get(formula.categoryId);
              const isConfirmingDelete = confirmDeleteFormulaId === formula.id;
              return (
                <article
                  key={formula.id}
                  className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
                          <span>{cat?.name ?? 'Tanpa Kategori'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formula.variables.length} variabel
                          </span>
                          {formula.resultUnit && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{formula.resultUnit}</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-base sm:text-lg font-display font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
                          {formula.name}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void togglePinFormula(formula.id, !formula.isPinned)
                        }
                        title={formula.isPinned ? 'Lepas sematan' : 'Sematkan rumus'}
                        className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                          formula.isPinned
                            ? 'border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                            : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="math-scroll-container px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 text-sm sm:text-base text-slate-800 dark:text-slate-100">
                      <KatexFormula
                        expression={formula.expression}
                        className="inline-block whitespace-nowrap"
                        ariaLabel={formatExpressionDisplay(formula.expression)}
                      />
                    </div>

                    {formula.description && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {formula.description}
                      </p>
                    )}
                  </div>

                  {isConfirmingDelete ? (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-sm">
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        Hapus rumus ini?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFormulaId(null)}
                          className="px-3 py-1.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void deleteFormula(formula.id);
                            setConfirmDeleteFormulaId(null);
                          }}
                          className="px-3.5 py-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onUseFormula(formula.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Hitung</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenEditFormula(formula)}
                          title="Edit rumus"
                          className="p-2.5 sm:p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateFormula(formula)}
                          title="Duplikat rumus"
                          className="p-2.5 sm:p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFormulaId(formula.id)}
                          title="Hapus rumus"
                          className="p-2.5 sm:p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
