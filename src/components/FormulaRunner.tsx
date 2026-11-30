import { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, Copy, Check, Pencil, RotateCcw } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  evaluateExpression,
  solveEquation,
  validateExpression,
} from '../lib/mathEngine';
import type { CustomFormula, HistoryInputEntry } from '../types/calculator';

interface FormulaRunnerProps {
  formula: CustomFormula;
  initialInputs?: Record<string, string>;
  onEditFormula: (formula: CustomFormula) => void;
}

export function FormulaRunner({
  formula,
  initialInputs,
  onEditFormula,
}: FormulaRunnerProps) {
  const { categories, angleUnit, addHistoryEntry } = useFirebase();
  const [values, setValues] = useState<Record<string, string>>({});
  const [targetVar, setTargetVar] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const categoryName =
    categories.find((c) => c.id === formula.categoryId)?.name ?? 'Tanpa Kategori';

  const parsedExpr = useMemo(
    () => validateExpression(formula.expression),
    [formula.expression]
  );

  // Build ordered variable definitions merging saved metadata with parsed AST variables
  const variableFields = useMemo(() => {
    const metaMap = new Map(formula.variables.map((v) => [v.name, v]));
    const names =
      parsedExpr.variables.length > 0
        ? parsedExpr.variables
        : formula.variables.map((v) => v.name);

    return names.map((name) => {
      const meta = metaMap.get(name);
      return {
        name,
        label: meta?.label || name,
        unit: meta?.unit || '',
        defaultValue: meta?.defaultValue ?? '',
      };
    });
  }, [parsedExpr.variables, formula.variables]);

  // Determine default target variable when formula or history inputs change
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const v of variableFields) {
      if (initialInputs && initialInputs[v.name] !== undefined) {
        next[v.name] = initialInputs[v.name];
      } else {
        next[v.name] = v.defaultValue;
      }
    }
    setValues(next);

    if (parsedExpr.isEquation && variableFields.length > 0) {
      const omittedVar = initialInputs
        ? variableFields.find((v) => initialInputs[v.name] === undefined)
        : undefined;
      setTargetVar(omittedVar?.name ?? variableFields[0].name);
    } else {
      setTargetVar('');
    }
    setSavedNotice(false);
  }, [formula.id, variableFields, initialInputs, parsedExpr.isEquation]);

  const activeTargetVar = useMemo(() => {
    if (!parsedExpr.isEquation || variableFields.length === 0) return '';
    if (variableFields.some((v) => v.name === targetVar)) return targetVar;
    return variableFields[0].name;
  }, [parsedExpr.isEquation, variableFields, targetVar]);

  const targetField = useMemo(
    () => variableFields.find((v) => v.name === activeTargetVar) ?? null,
    [variableFields, activeTargetVar]
  );

  const inputFields = useMemo(() => {
    if (!parsedExpr.isEquation || !activeTargetVar) return variableFields;
    return variableFields.filter((v) => v.name !== activeTargetVar);
  }, [parsedExpr.isEquation, activeTargetVar, variableFields]);

  const evaluation = useMemo(() => {
    const scope: Record<string, number> = {};
    for (const field of inputFields) {
      const raw = (values[field.name] ?? '').trim();
      if (raw === '') {
        return {
          ok: false,
          formatted: '—',
          error: `Masukkan nilai untuk ${field.label || field.name}.`,
        };
      }
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        return {
          ok: false,
          formatted: '—',
          error: `Nilai "${field.name}" harus berupa angka valid.`,
        };
      }
      scope[field.name] = num;
    }

    if (parsedExpr.isEquation && activeTargetVar) {
      const seedRaw = targetField?.defaultValue?.trim() ?? '';
      const parsedSeed = seedRaw !== '' ? Number(seedRaw) : undefined;
      const preferredSeed =
        typeof parsedSeed === 'number' && Number.isFinite(parsedSeed)
          ? parsedSeed
          : undefined;
      return solveEquation(
        formula.expression,
        scope,
        activeTargetVar,
        angleUnit,
        preferredSeed
      );
    }

    return evaluateExpression(formula.expression, scope, angleUnit);
  }, [
    inputFields,
    values,
    parsedExpr.isEquation,
    activeTargetVar,
    targetField,
    formula.expression,
    angleUnit,
  ]);

  const handleSelectTargetVar = (nextTarget: string) => {
    if (nextTarget === activeTargetVar) return;
    // Preserve computed output into the previously solved variable for smooth switching
    if (activeTargetVar && evaluation.ok && evaluation.formatted !== '—') {
      setValues((prev) => ({
        ...prev,
        [activeTargetVar]: evaluation.formatted,
      }));
    }
    setTargetVar(nextTarget);
  };

  const handleResetDefaults = () => {
    const next: Record<string, string> = {};
    for (const v of variableFields) {
      next[v.name] = v.defaultValue;
    }
    setValues(next);
    if (parsedExpr.isEquation && variableFields.length > 0) {
      setTargetVar(variableFields[0].name);
    }
  };

  const activeResultUnit =
    parsedExpr.isEquation && targetField?.unit
      ? targetField.unit
      : formula.resultUnit;

  const handleCopy = async () => {
    if (!evaluation.ok) return;
    try {
      await navigator.clipboard.writeText(evaluation.formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveToHistory = async () => {
    if (!evaluation.ok) return;
    const inputs: HistoryInputEntry[] = inputFields.map((f) => ({
      name: f.name,
      label: f.label,
      value: values[f.name] ?? '',
      unit: f.unit,
    }));

    const resultText =
      parsedExpr.isEquation && activeTargetVar
        ? `${activeTargetVar} = ${evaluation.formatted}`
        : evaluation.formatted;

    await addHistoryEntry({
      sourceType: 'formula',
      formulaId: formula.id,
      formulaName: formula.name,
      categoryName,
      expression: formula.expression,
      inputs,
      result: resultText,
      resultUnit: activeResultUnit,
      angleUnit,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
            <span>{categoryName}</span>
            {activeResultUnit && (
              <>
                <span aria-hidden="true">·</span>
                <span>Satuan: {activeResultUnit}</span>
              </>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-display font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {formula.name}
          </h3>
          {formula.description && (
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {formula.description}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onEditFormula(formula)}
          title="Edit rumus"
          aria-label="Edit rumus"
          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-3 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 font-mono text-sm sm:text-base text-slate-800 dark:text-slate-200 overflow-x-auto">
        {formula.expression}
      </div>

      {parsedExpr.isEquation && variableFields.length > 1 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Variabel yang Dicari
            </span>
            <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Pilih variabel mana pun untuk dihitung
            </span>
          </div>

          <div
            className="flex flex-wrap gap-1.5 p-1.5 rounded-lg bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800"
            role="radiogroup"
            aria-label="Variabel yang dicari"
          >
            {variableFields.map((field) => {
              const isSelected = field.name === activeTargetVar;
              return (
                <button
                  key={field.name}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => handleSelectTargetVar(field.name)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs border border-sky-500/30'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <span className="font-mono font-semibold">{field.name}</span>
                  {field.label !== field.name && (
                    <span className="text-xs sm:text-sm opacity-80">· {field.label}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {variableFields.length > 0 ? (
        inputFields.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Parameter Masukan
              </span>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer py-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset default</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {inputFields.map((field) => (
                <label key={field.name} className="block space-y-1.5">
                  <span className="flex items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400">
                    <span className="truncate font-medium">
                      {field.label !== field.name
                        ? `${field.label} (${field.name})`
                        : field.name}
                    </span>
                    {field.unit && (
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        {field.unit}
                      </span>
                    )}
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={values[field.name] ?? ''}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                    }
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] font-mono text-base sm:text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                  />
                </label>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Persamaan satu variabel diselesaikan langsung tanpa masukan tambahan.
          </p>
        )
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Rumus konstanta tanpa variabel masukan.
        </p>
      )}

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="min-w-0">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400 block">
              {parsedExpr.isEquation && targetField
                ? `Hasil (${targetField.label !== targetField.name ? targetField.label : targetField.name})`
                : 'Hasil Perhitungan'}
            </span>
          </div>
          <div className="text-right min-w-0 ml-auto">
            {parsedExpr.isEquation && activeTargetVar && (
              <span className="text-lg sm:text-xl font-mono font-semibold text-slate-500 dark:text-slate-400 mr-2">
                {activeTargetVar} =
              </span>
            )}
            <span
              className={`text-2xl sm:text-3xl font-mono font-bold tabular-nums break-all ${
                evaluation.ok
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {evaluation.formatted}
            </span>
            {evaluation.ok && activeResultUnit && (
              <span className="text-sm font-mono text-slate-500 dark:text-slate-400 ml-1.5">
                {activeResultUnit}
              </span>
            )}
          </div>
        </div>

        {!evaluation.ok && evaluation.error && (
          <p className="text-sm text-amber-600 dark:text-amber-400">{evaluation.error}</p>
        )}

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!evaluation.ok}
            onClick={() => void handleSaveToHistory()}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            {savedNotice ? (
              <>
                <Check className="w-4 h-4" />
                <span>Tersimpan di Riwayat</span>
              </>
            ) : (
              <>
                <BookmarkCheck className="w-4 h-4" />
                <span>Simpan ke Riwayat</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!evaluation.ok}
            onClick={() => void handleCopy()}
            title="Salin hasil"
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-sm font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Disalin' : 'Salin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
