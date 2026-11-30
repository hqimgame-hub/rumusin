import { useState } from 'react';
import { LogOut, Moon, Sun, Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { ScientificCalculator } from './components/ScientificCalculator';
import { CustomFormulaWorkspace } from './components/CustomFormulaWorkspace';
import { FormulaLibrary } from './components/FormulaLibrary';
import { HistoryView } from './components/HistoryView';
import { FormulaEditorModal } from './components/FormulaEditorModal';
import { AdminDashboard } from './components/AdminDashboard';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import type {
  AppView,
  CalculationHistoryItem,
  CustomFormula,
} from './types/calculator';

function KalibraWorkspace() {
  const {
    user,
    isEmailVerified,
    isAdmin,
    authReady,
    dataLoading,
    theme,
    setTheme,
    signOutUser,
    formulas,
  } = useFirebase();

  const [activeView, setActiveView] = useState<AppView>('calculator');
  const [sciExpression, setSciExpression] = useState('');
  const [selectedFormulaId, setSelectedFormulaId] = useState<string | null>(null);
  const [injectedFormulaInputs, setInjectedFormulaInputs] = useState<
    Record<string, string> | undefined
  >(undefined);

  // Formula Editor Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingFormula, setEditingFormula] = useState<CustomFormula | null>(null);
  const [prefillExpression, setPrefillExpression] = useState('');
  const [defaultCategoryId, setDefaultCategoryId] = useState('');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#07090E] text-slate-700 dark:text-slate-300 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
          <span>Memeriksa sesi akun...</span>
        </div>
      </div>
    );
  }

  if (!user || !isEmailVerified) {
    return <AuthGate />;
  }

  const handleOpenCreateFormula = (expr = '', catId = '') => {
    setEditingFormula(null);
    setPrefillExpression(expr);
    setDefaultCategoryId(catId);
    setEditorOpen(true);
  };

  const handleOpenEditFormula = (formula: CustomFormula) => {
    setEditingFormula(formula);
    setPrefillExpression('');
    setDefaultCategoryId(formula.categoryId);
    setEditorOpen(true);
  };

  const handleUseFormulaFromLibrary = (formulaId: string) => {
    setSelectedFormulaId(formulaId);
    setInjectedFormulaInputs(undefined);
    setActiveView('runner');
  };

  const handleReloadHistoryItem = (item: CalculationHistoryItem) => {
    if (item.sourceType === 'formula' && item.formulaId) {
      const stillExists = formulas.some((f) => f.id === item.formulaId);
      if (stillExists) {
        const mapped: Record<string, string> = {};
        for (const inp of item.inputs || []) {
          mapped[inp.name] = inp.value;
        }
        setSelectedFormulaId(item.formulaId);
        setInjectedFormulaInputs(mapped);
        setActiveView('runner');
        return;
      }
    }

    setSciExpression(item.expression);
    setActiveView('calculator');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Three-Zone Top Bar (Clean 2-row wrap on mobile so all tabs stay readable, 1-row 3-zone on desktop) */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 md:py-0 md:h-16 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 gap-y-2 md:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('calculator')}
            className="text-xl md:text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Rumusin
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navigasi utama"
            className="order-3 md:order-2 w-full md:w-auto flex items-center gap-5 sm:gap-7 text-sm font-medium overflow-x-auto border-t md:border-t-0 border-slate-200 dark:border-slate-800 -mx-4 px-4 md:mx-0 md:px-0"
          >
            {(
              [
                { id: 'calculator', label: 'Kalkulator' },
                { id: 'runner', label: 'Rumus Kustom' },
                { id: 'library', label: 'Pustaka' },
                { id: 'history', label: 'Riwayat' },
                ...(isAdmin ? ([{ id: 'admin', label: 'Admin' }] as const) : []),
              ] as const
            ).map((nav) => {
              const active = activeView === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveView(nav.id)}
                  className={`py-3 md:py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-sky-600 dark:border-sky-400 text-sky-600 dark:text-sky-400'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme + Account Controls */}
          <div className="order-2 md:order-3 flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              className="p-2.5 md:p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F141F] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="hidden md:flex items-center gap-2.5 pl-2 text-sm text-slate-600 dark:text-slate-300">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Profil Pengguna'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                />
              )}
              <span className="max-w-[140px] truncate font-medium">
                {user.displayName || user.email}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void signOutUser()}
              title="Keluar dari akun"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {dataLoading && formulas.length === 0 ? (
          <div className="py-16 flex items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
            <span>Menyinkronkan rumus dan riwayat dari cloud...</span>
          </div>
        ) : (
          <>
            {activeView === 'calculator' && (
              <ScientificCalculator
                expression={sciExpression}
                onExpressionChange={setSciExpression}
                onOpenCreateFormula={(expr) => handleOpenCreateFormula(expr)}
                onOpenRunnerTab={() => setActiveView('runner')}
                onOpenHistoryTab={() => setActiveView('history')}
              />
            )}

            {activeView === 'runner' && (
              <CustomFormulaWorkspace
                selectedFormulaId={selectedFormulaId}
                onSelectFormula={(id) => {
                  setSelectedFormulaId(id);
                  setInjectedFormulaInputs(undefined);
                }}
                injectedFormulaInputs={injectedFormulaInputs}
                onOpenCreateFormula={handleOpenCreateFormula}
                onOpenEditFormula={handleOpenEditFormula}
              />
            )}

            {activeView === 'library' && (
              <FormulaLibrary
                onUseFormula={handleUseFormulaFromLibrary}
                onOpenCreateFormula={handleOpenCreateFormula}
                onOpenEditFormula={handleOpenEditFormula}
              />
            )}

            {activeView === 'history' && (
              <HistoryView onReloadHistoryItem={handleReloadHistoryItem} />
            )}

            {activeView === 'admin' && isAdmin && <AdminDashboard />}
            {activeView === 'admin' && !isAdmin && (
              <ScientificCalculator
                expression={sciExpression}
                onExpressionChange={setSciExpression}
                onOpenCreateFormula={(expr) => handleOpenCreateFormula(expr)}
                onOpenRunnerTab={() => setActiveView('runner')}
                onOpenHistoryTab={() => setActiveView('history')}
              />
            )}
          </>
        )}
      </main>

      <footer className="w-full border-t border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-[#0B0F19]/60 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Rumusin · Kalkulator Saintifik &amp; Rumus Kustom</span>
          <span>
            Dikembangkan oleh{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              MIDStudio
            </span>
          </span>
        </div>
      </footer>

      <FormulaEditorModal
        isOpen={editorOpen}
        editingFormula={editingFormula}
        initialExpression={prefillExpression}
        defaultCategoryId={defaultCategoryId}
        onClose={() => setEditorOpen(false)}
        onSaved={(formulaId) => {
          setSelectedFormulaId(formulaId);
          setInjectedFormulaInputs(undefined);
          if (!editingFormula && activeView === 'calculator') {
            setActiveView('runner');
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <KalibraWorkspace />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
