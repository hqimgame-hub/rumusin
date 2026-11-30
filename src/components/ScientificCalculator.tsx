import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Delete,
  History as HistoryIcon,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { evaluateExpression } from '../lib/mathEngine';
import {
  getSmartCursorSuggestions,
  QUICK_SHORTCUT_SYMBOLS,
  type SmartSuggestion,
} from '../lib/smartSuggestions';

type TrigMode = 'standard' | 'inverse' | 'hyperbolic';

interface ScientificCalculatorProps {
  expression: string;
  onExpressionChange: (next: string) => void;
  onOpenCreateFormula: (prefillExpression?: string) => void;
  onOpenRunnerTab: () => void;
  onOpenHistoryTab: () => void;
}

export function ScientificCalculator({
  expression,
  onExpressionChange,
  onOpenCreateFormula,
  onOpenRunnerTab,
  onOpenHistoryTab,
}: ScientificCalculatorProps) {
  const {
    angleUnit,
    setAngleUnit,
    history,
    formulas,
    addHistoryEntry,
  } = useFirebase();

  const [trigMode, setTrigMode] = useState<TrigMode>('standard');
  const [lastAnswer, setLastAnswer] = useState<number | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [commitMessage, setCommitMessage] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<number>(expression.length);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const liveEval = useMemo(() => {
    if (!expression.trim()) {
      return { ok: false, formatted: '0', error: undefined };
    }
    return evaluateExpression(expression, {}, angleUnit, lastAnswer);
  }, [expression, angleUnit, lastAnswer]);

  const smartResult = useMemo(
    () =>
      getSmartCursorSuggestions({
        expression,
        cursorPos,
        angleUnit,
        formulas,
        lastAnswer,
      }),
    [expression, cursorPos, angleUnit, formulas, lastAnswer]
  );

  const recentScientificHistory = useMemo(
    () => history.filter((item) => item.sourceType === 'scientific').slice(0, 6),
    [history]
  );

  const syncCursorFromInput = () => {
    const el = inputRef.current;
    if (el) {
      setCursorPos(el.selectionStart ?? expression.length);
    }
  };

  const insertToken = (
    token: string,
    cursorBack = 0,
    wrapPrefix?: string,
    wrapSuffix?: string
  ) => {
    const el = inputRef.current;
    if (!el) {
      const next = expression + token;
      onExpressionChange(next);
      setCursorPos(next.length - cursorBack);
      return;
    }
    const start = el.selectionStart ?? expression.length;
    const end = el.selectionEnd ?? expression.length;
    const selected = expression.slice(start, end);

    let next: string;
    let pos: number;

    if (selected && wrapPrefix && wrapSuffix) {
      const wrapped = `${wrapPrefix}${selected}${wrapSuffix}`;
      next = expression.slice(0, start) + wrapped + expression.slice(end);
      pos = start + wrapped.length;
    } else {
      next = expression.slice(0, start) + token + expression.slice(end);
      pos = start + token.length - cursorBack;
    }

    onExpressionChange(next);
    setCursorPos(pos);

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const applySmartSuggestion = (suggestion: SmartSuggestion) => {
    const el = inputRef.current;
    const end = el ? (el.selectionStart ?? cursorPos) : cursorPos;
    const replaceStart = Math.max(0, end - suggestion.replacePrefixLength);
    const selEnd = el ? (el.selectionEnd ?? end) : end;

    const next =
      expression.slice(0, replaceStart) +
      suggestion.insert +
      expression.slice(selEnd);
    const pos = replaceStart + suggestion.insert.length - suggestion.cursorBack;

    onExpressionChange(next);
    setCursorPos(pos);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const handleBackspace = () => {
    const el = inputRef.current;
    if (!el) {
      const next = expression.slice(0, -1);
      onExpressionChange(next);
      setCursorPos(next.length);
      return;
    }
    const start = el.selectionStart ?? expression.length;
    const end = el.selectionEnd ?? expression.length;
    if (start !== end) {
      const next = expression.slice(0, start) + expression.slice(end);
      onExpressionChange(next);
      setCursorPos(start);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start, start);
      });
    } else if (start > 0) {
      const next = expression.slice(0, start - 1) + expression.slice(start);
      onExpressionChange(next);
      setCursorPos(start - 1);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start - 1, start - 1);
      });
    }
  };

  const handleClear = () => {
    onExpressionChange('');
    setCursorPos(0);
    setCommitMessage(null);
    inputRef.current?.focus();
  };

  const handleEvaluateAndSave = async () => {
    if (!expression.trim() || !liveEval.ok) return;
    if (typeof liveEval.value === 'number') {
      setLastAnswer(liveEval.value);
    }
    const exprSnapshot = expression.trim();
    const resSnapshot = liveEval.formatted;
    await addHistoryEntry({
      sourceType: 'scientific',
      expression: exprSnapshot,
      result: resSnapshot,
      angleUnit,
    });
    setCommitMessage('Tersimpan ke riwayat');
    setTimeout(() => setCommitMessage(null), 1800);
  };

  const handleCopyResult = async () => {
    if (!liveEval.ok) return;
    try {
      await navigator.clipboard.writeText(liveEval.formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const trigButtons = useMemo(() => {
    if (trigMode === 'inverse') {
      return [
        { label: 'asin', insert: 'asin()', back: 1 },
        { label: 'acos', insert: 'acos()', back: 1 },
        { label: 'atan', insert: 'atan()', back: 1 },
      ];
    }
    if (trigMode === 'hyperbolic') {
      return [
        { label: 'sinh', insert: 'sinh()', back: 1 },
        { label: 'cosh', insert: 'cosh()', back: 1 },
        { label: 'tanh', insert: 'tanh()', back: 1 },
      ];
    }
    return [
      { label: 'sin', insert: 'sin()', back: 1 },
      { label: 'cos', insert: 'cos()', back: 1 },
      { label: 'tan', insert: 'tan()', back: 1 },
    ];
  }, [trigMode]);

  const keyBtnClass =
    'min-h-[46px] sm:min-h-[48px] px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800/80 active:scale-[0.98] text-base font-medium text-slate-800 dark:text-slate-200 transition-all cursor-pointer flex items-center justify-center select-none';

  const fnBtnClass =
    'min-h-[44px] sm:min-h-[46px] px-1.5 sm:px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.98] font-mono text-sm font-medium text-slate-700 dark:text-slate-300 transition-all cursor-pointer flex items-center justify-center select-none';

  const opBtnClass =
    'min-h-[46px] sm:min-h-[48px] px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 active:scale-[0.98] font-mono text-lg font-semibold text-sky-700 dark:text-sky-400 transition-all cursor-pointer flex items-center justify-center select-none';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Main Scientific Calculator Console */}
      <section className="lg:col-span-8 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800"
              role="group"
              aria-label="Satuan sudut"
            >
              <button
                type="button"
                onClick={() => void setAngleUnit('deg')}
                className={`px-3 py-1.5 text-xs sm:text-sm font-mono font-medium rounded-md transition-colors cursor-pointer ${
                  angleUnit === 'deg'
                    ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                DEG
              </button>
              <button
                type="button"
                onClick={() => void setAngleUnit('rad')}
                className={`px-3 py-1.5 text-xs sm:text-sm font-mono font-medium rounded-md transition-colors cursor-pointer ${
                  angleUnit === 'rad'
                    ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                RAD
              </button>
            </div>

            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800"
              role="group"
              aria-label="Mode fungsi trigonometri"
            >
              {(
                [
                  { id: 'standard', label: 'Standar' },
                  { id: 'inverse', label: 'Invers' },
                  { id: 'hyperbolic', label: 'Hiperbolik' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTrigMode(m.id)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    trigMode === m.id
                      ? 'bg-white dark:bg-[#161E2E] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenCreateFormula(expression)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Jadikan Rumus</span>
          </button>
        </div>

        {/* Display Console */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">
              {angleUnit.toUpperCase()}
              {typeof lastAnswer === 'number' && (
                <>
                  {' '}
                  ·{' '}
                  <button
                    type="button"
                    onClick={() => insertToken('Ans')}
                    className="hover:text-sky-600 dark:hover:text-sky-400 underline-offset-2 hover:underline cursor-pointer"
                  >
                    Ans = {lastAnswer}
                  </button>
                </>
              )}
            </span>
            {commitMessage && (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {commitMessage}
              </span>
            )}
          </div>

          <textarea
            ref={inputRef}
            rows={2}
            value={expression}
            onChange={(e) => {
              onExpressionChange(e.target.value);
              setCursorPos(e.target.selectionStart ?? e.target.value.length);
            }}
            onClick={syncCursorFromInput}
            onKeyUp={syncCursorFromInput}
            onSelect={syncCursorFromInput}
            onKeyDown={(e) => {
              if (
                e.key === 'Tab' &&
                smartResult.suggestions.length > 0 &&
                smartResult.suggestions[0].replacePrefixLength > 0
              ) {
                e.preventDefault();
                applySmartSuggestion(smartResult.suggestions[0]);
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleEvaluateAndSave();
              }
            }}
            placeholder="Ketik ekspresi saintifik, misal: sin(45) * sqrt(2) + log(1000)"
            aria-label="Ekspresi kalkulator saintifik"
            className="w-full resize-none bg-transparent font-mono text-lg sm:text-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none leading-relaxed"
          />

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {expression.trim() !== '' && !liveEval.ok && liveEval.error ? (
                <p className="text-sm text-amber-600 dark:text-amber-400 truncate">
                  {liveEval.error}
                </p>
              ) : (
                <div className="flex items-baseline gap-2 overflow-x-auto">
                  <span className="font-mono text-lg text-slate-400 dark:text-slate-500 select-none">
                    =
                  </span>
                  <span className="font-mono text-2xl sm:text-3xl font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                    {liveEval.formatted}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!liveEval.ok}
              onClick={() => void handleCopyResult()}
              aria-label="Salin hasil"
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Smart Keypad Cursor-Aware Suggestions */}
        <div
          aria-label="Smart Keypad"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#07090E]/80 px-3.5 py-2.5 flex flex-wrap items-center gap-2 min-h-[46px]"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
            <Wand2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>{smartResult.contextLabel}</span>
          </span>

          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            {smartResult.suggestions.map((item, index) => (
              <button
                key={item.id}
                type="button"
                title={item.hint}
                onClick={() => applySmartSuggestion(item)}
                className={`px-3 py-1.5 rounded-md border font-mono text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${
                  item.kind === 'variable'
                    ? 'border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                    : index === 0 && item.replacePrefixLength > 0
                      ? 'border-sky-500 bg-white dark:bg-[#0F141F] text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.label}
                {index === 0 && item.replacePrefixLength > 0 && (
                  <span className="ml-1.5 text-xs text-slate-400 dark:text-slate-500">
                    Tab
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Quick-Access Shortcut Bar (sin, cos, tan, log, ln, sqrt) */}
        <div
          aria-label="Baris akses cepat simbol matematika"
          className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2"
        >
          {QUICK_SHORTCUT_SYMBOLS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              title={`${sc.hint} — klik atau sorot ekspresi untuk membungkus`}
              onClick={() =>
                insertToken(sc.insert, sc.cursorBack, sc.wrapPrefix, sc.wrapSuffix)
              }
              className="min-h-[42px] px-2.5 py-2 rounded-lg border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/25 hover:bg-sky-100/80 dark:hover:bg-sky-950/50 font-mono text-sm font-semibold text-sky-700 dark:text-sky-300 transition-colors cursor-pointer flex items-center justify-center whitespace-nowrap"
            >
              {sc.label}
            </button>
          ))}
        </div>

        {/* Scientific Keypad */}
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
          {trigButtons.map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => insertToken(btn.insert, btn.back)}
              className={fnBtnClass}
            >
              {btn.label}
            </button>
          ))}
          <button type="button" onClick={() => insertToken('ln()', 1)} className={fnBtnClass}>
            ln
          </button>
          <button type="button" onClick={() => insertToken('log()', 1)} className={fnBtnClass}>
            log
          </button>

          <button type="button" onClick={() => insertToken('^2')} className={fnBtnClass}>
            x²
          </button>
          <button type="button" onClick={() => insertToken('^')} className={fnBtnClass}>
            xʸ
          </button>
          <button type="button" onClick={() => insertToken('sqrt()', 1)} className={fnBtnClass}>
            √x
          </button>
          <button type="button" onClick={() => insertToken('cbrt()', 1)} className={fnBtnClass}>
            ∛x
          </button>
          <button
            type="button"
            onClick={() => insertToken('factorial()', 1)}
            className={fnBtnClass}
          >
            n!
          </button>

          <button type="button" onClick={() => insertToken('pi')} className={fnBtnClass}>
            π
          </button>
          <button type="button" onClick={() => insertToken('e')} className={fnBtnClass}>
            e
          </button>
          <button type="button" onClick={() => insertToken('(')} className={fnBtnClass}>
            (
          </button>
          <button type="button" onClick={() => insertToken(')')} className={fnBtnClass}>
            )
          </button>
          <button type="button" onClick={() => insertToken(' mod ')} className={fnBtnClass}>
            mod
          </button>

          <button type="button" onClick={() => insertToken('7')} className={keyBtnClass}>
            7
          </button>
          <button type="button" onClick={() => insertToken('8')} className={keyBtnClass}>
            8
          </button>
          <button type="button" onClick={() => insertToken('9')} className={keyBtnClass}>
            9
          </button>
          <button type="button" onClick={() => insertToken(' / ')} className={opBtnClass}>
            ÷
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Hapus satu karakter"
            className="min-h-[46px] sm:min-h-[48px] px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer flex items-center justify-center"
          >
            <Delete className="w-4 h-4" />
          </button>

          <button type="button" onClick={() => insertToken('4')} className={keyBtnClass}>
            4
          </button>
          <button type="button" onClick={() => insertToken('5')} className={keyBtnClass}>
            5
          </button>
          <button type="button" onClick={() => insertToken('6')} className={keyBtnClass}>
            6
          </button>
          <button type="button" onClick={() => insertToken(' * ')} className={opBtnClass}>
            ×
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="min-h-[46px] sm:min-h-[48px] px-2 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-sm font-semibold text-rose-700 dark:text-rose-300 transition-colors cursor-pointer flex items-center justify-center"
          >
            AC
          </button>

          <button type="button" onClick={() => insertToken('1')} className={keyBtnClass}>
            1
          </button>
          <button type="button" onClick={() => insertToken('2')} className={keyBtnClass}>
            2
          </button>
          <button type="button" onClick={() => insertToken('3')} className={keyBtnClass}>
            3
          </button>
          <button type="button" onClick={() => insertToken(' - ')} className={opBtnClass}>
            −
          </button>
          <button type="button" onClick={() => insertToken('1/(')} className={fnBtnClass}>
            1/x
          </button>

          <button type="button" onClick={() => insertToken('0')} className={keyBtnClass}>
            0
          </button>
          <button type="button" onClick={() => insertToken('.')} className={keyBtnClass}>
            .
          </button>
          <button type="button" onClick={() => insertToken('Ans')} className={fnBtnClass}>
            Ans
          </button>
          <button type="button" onClick={() => insertToken(' + ')} className={opBtnClass}>
            +
          </button>
          <button
            type="button"
            disabled={!expression.trim() || !liveEval.ok}
            onClick={() => void handleEvaluateAndSave()}
            title="Hitung dan simpan ke riwayat (Enter)"
            className="min-h-[46px] sm:min-h-[48px] px-2 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 active:scale-[0.98] font-mono text-xl font-bold text-white transition-all cursor-pointer flex items-center justify-center"
          >
            =
          </button>
        </div>
      </section>

      {/* Right Rail (Desktop Quick Recall + Link to Dedicated Formula Runner) */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Butuh Rumus Berparameter?
            </h2>
            <span className="font-mono text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              {formulas.length} rumus
            </span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Gunakan ruang kerja khusus Rumus Kustom untuk memasukkan angka variabel dan
            mendapatkan hasil otomatis tanpa perlu menggulir layar.
          </p>
          <button
            type="button"
            onClick={onOpenRunnerTab}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-[#07090E] hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <span>Buka Pengisi Rumus Kustom</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HistoryIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Ekspresi Terakhir
              </h2>
            </div>
            {recentScientificHistory.length > 0 && (
              <button
                type="button"
                onClick={onOpenHistoryTab}
                className="text-sm text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Lihat semua
              </button>
            )}
          </div>

          {recentScientificHistory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-2 leading-relaxed">
              Tekan <code className="font-mono">=</code> atau <code className="font-mono">Enter</code>{' '}
              untuk menyimpan hasil perhitungan saintifik di sini.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {recentScientificHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onExpressionChange(item.expression);
                    setCursorPos(item.expression.length);
                  }}
                  className="w-full px-3.5 py-3 text-left bg-white dark:bg-[#0F141F] hover:bg-slate-50 dark:hover:bg-[#131A29] transition-colors cursor-pointer space-y-0.5"
                >
                  <div className="font-mono text-xs sm:text-sm text-slate-600 dark:text-slate-400 truncate">
                    {item.expression}
                  </div>
                  <div className="font-mono text-base font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                    = {item.result}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
