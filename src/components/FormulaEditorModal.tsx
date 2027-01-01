import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Check,
  AlertCircle,
  Delete,
  Eraser,
  Keyboard,
  Sigma,
  Code2,
  Pencil,
  Brackets,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  evaluateExpression,
  formatScientificUnicode,
  isReservedMathSymbol,
  parseScientificInput,
  renameVariableInExpression,
  sanitizeVariableIdentifier,
  solveEquation,
  validateExpression,
} from '../lib/mathEngine';
import {
  expressionToLatex,
  formatExpressionDisplay,
  formatVariableDisplay,
  hasChemicalNotationVariables,
  isChemicalVariableIdentifier,
  latexToExpression,
  latexToUnit,
  unitToLatex,
  variableToLatex,
} from '../lib/latexMathBridge';
import {
  MathLiveField,
  type MathLiveFieldHandle,
} from './MathLiveField';
import { KatexVar } from './KatexMath';
import { ScientificNumberInput } from './ScientificNumberInput';
import {
  BLUEPRINT_LIMITS,
  type CustomFormula,
  type FormulaVariable,
} from '../types/calculator';

interface FormulaEditorModalProps {
  isOpen: boolean;
  editingFormula: CustomFormula | null;
  initialExpression?: string;
  defaultCategoryId?: string;
  onClose: () => void;
  onSaved?: (formulaId: string) => void;
}

type OpTab = 'dasar' | 'pangkat' | 'trigonometri' | 'logaritma';

interface OpButton {
  label: string;
  insert: string;
  latexInsert: string;
  wrapPrefix?: string;
  wrapSuffix?: string;
  cursorOffset: number;
  hint: string;
}

const QUICK_VARIABLE_PRESETS = ['x', 'y', 'z', 'a', 'b', 'n', 'r', 't', 'm', 'v'];

const BASIC_OPERATORS: OpButton[] = [
  { label: '=', insert: ' = ', latexInsert: '=', cursorOffset: 0, hint: 'Tanda sama dengan (persamaan lengkap, mis. F = m * a)' },
  { label: '+', insert: ' + ', latexInsert: '+', cursorOffset: 0, hint: 'Tambah' },
  { label: '−', insert: ' - ', latexInsert: '-', cursorOffset: 0, hint: 'Kurang' },
  { label: '×', insert: ' * ', latexInsert: '\\cdot', cursorOffset: 0, hint: 'Kali' },
  { label: '÷', insert: ' / ', latexInsert: '\\frac{#@}{#?}', cursorOffset: 0, hint: 'Bagi / Pecahan' },
  { label: '^', insert: '^', latexInsert: '^{#?}', cursorOffset: 0, hint: 'Pangkat' },
  { label: '( )', insert: '()', latexInsert: '\\left(#0\\right)', wrapPrefix: '(', wrapSuffix: ')', cursorOffset: 1, hint: 'Kurung (atau bungkus teks terpilih)' },
  { label: 'mod', insert: ' mod ', latexInsert: '\\operatorname{mod}', cursorOffset: 0, hint: 'Sisa bagi (modulo)' },
];

const OPERATION_GROUPS: Record<OpTab, OpButton[]> = {
  dasar: [
    { label: 'π', insert: 'pi', latexInsert: '\\pi', cursorOffset: 0, hint: 'Konstanta Pi (3.14159...)' },
    { label: 'e', insert: 'e', latexInsert: 'e', cursorOffset: 0, hint: 'Bilangan Euler (2.71828...)' },
    { label: 'φ', insert: 'phi', latexInsert: '\\phi', cursorOffset: 0, hint: 'Rasio Emas (1.61803...)' },
    { label: '|x|', insert: 'abs()', latexInsert: '\\left|#0\\right|', wrapPrefix: 'abs(', wrapSuffix: ')', cursorOffset: 1, hint: 'Nilai mutlak' },
    { label: 'round', insert: 'round()', latexInsert: '\\operatorname{round}\\left(#0\\right)', wrapPrefix: 'round(', wrapSuffix: ')', cursorOffset: 1, hint: 'Pembulatan terdekat' },
    { label: 'floor', insert: 'floor()', latexInsert: '\\operatorname{floor}\\left(#0\\right)', wrapPrefix: 'floor(', wrapSuffix: ')', cursorOffset: 1, hint: 'Pembulatan ke bawah' },
    { label: 'ceil', insert: 'ceil()', latexInsert: '\\operatorname{ceil}\\left(#0\\right)', wrapPrefix: 'ceil(', wrapSuffix: ')', cursorOffset: 1, hint: 'Pembulatan ke atas' },
    { label: 'min(a,b)', insert: 'min(, )', latexInsert: '\\operatorname{min}\\left(#0, #?\\right)', cursorOffset: 3, hint: 'Nilai terkecil' },
    { label: 'max(a,b)', insert: 'max(, )', latexInsert: '\\operatorname{max}\\left(#0, #?\\right)', cursorOffset: 3, hint: 'Nilai terbesar' },
  ],
  pangkat: [
    { label: 'x²', insert: '^2', latexInsert: '^{2}', cursorOffset: 0, hint: 'Kuadrat' },
    { label: 'x³', insert: '^3', latexInsert: '^{3}', cursorOffset: 0, hint: 'Kubik' },
    { label: 'xʸ', insert: '^', latexInsert: '^{#?}', cursorOffset: 0, hint: 'Pangkat bebas' },
    { label: '√(x)', insert: 'sqrt()', latexInsert: '\\sqrt{#0}', wrapPrefix: 'sqrt(', wrapSuffix: ')', cursorOffset: 1, hint: 'Akar kuadrat' },
    { label: '∛(x)', insert: 'cbrt()', latexInsert: '\\sqrt[3]{#0}', wrapPrefix: 'cbrt(', wrapSuffix: ')', cursorOffset: 1, hint: 'Akar pangkat tiga' },
    { label: 'ⁿ√(x)', insert: 'nthRoot(, )', latexInsert: '\\sqrt[#?]{#0}', cursorOffset: 3, hint: 'Akar pangkat n: nthRoot(x, n)' },
    { label: '1/x', insert: '1 / ()', latexInsert: '\\frac{1}{#0}', wrapPrefix: '1 / (', wrapSuffix: ')', cursorOffset: 1, hint: 'Kebalikan (1 per x)' },
    { label: 'n!', insert: 'factorial()', latexInsert: '{#0}!', wrapPrefix: 'factorial(', wrapSuffix: ')', cursorOffset: 1, hint: 'Faktorial' },
  ],
  trigonometri: [
    { label: 'sin(x)', insert: 'sin()', latexInsert: '\\sin\\left(#0\\right)', wrapPrefix: 'sin(', wrapSuffix: ')', cursorOffset: 1, hint: 'Sinus' },
    { label: 'cos(x)', insert: 'cos()', latexInsert: '\\cos\\left(#0\\right)', wrapPrefix: 'cos(', wrapSuffix: ')', cursorOffset: 1, hint: 'Kosinus' },
    { label: 'tan(x)', insert: 'tan()', latexInsert: '\\tan\\left(#0\\right)', wrapPrefix: 'tan(', wrapSuffix: ')', cursorOffset: 1, hint: 'Tangen' },
    { label: 'asin(x)', insert: 'asin()', latexInsert: '\\arcsin\\left(#0\\right)', wrapPrefix: 'asin(', wrapSuffix: ')', cursorOffset: 1, hint: 'Arc sinus' },
    { label: 'acos(x)', insert: 'acos()', latexInsert: '\\arccos\\left(#0\\right)', wrapPrefix: 'acos(', wrapSuffix: ')', cursorOffset: 1, hint: 'Arc kosinus' },
    { label: 'atan(x)', insert: 'atan()', latexInsert: '\\arctan\\left(#0\\right)', wrapPrefix: 'atan(', wrapSuffix: ')', cursorOffset: 1, hint: 'Arc tangen' },
    { label: 'sinh(x)', insert: 'sinh()', latexInsert: '\\sinh\\left(#0\\right)', wrapPrefix: 'sinh(', wrapSuffix: ')', cursorOffset: 1, hint: 'Sinus hiperbolik' },
    { label: 'cosh(x)', insert: 'cosh()', latexInsert: '\\cosh\\left(#0\\right)', wrapPrefix: 'cosh(', wrapSuffix: ')', cursorOffset: 1, hint: 'Kosinus hiperbolik' },
  ],
  logaritma: [
    { label: 'ln(x)', insert: 'ln()', latexInsert: '\\ln\\left(#0\\right)', wrapPrefix: 'ln(', wrapSuffix: ')', cursorOffset: 1, hint: 'Logaritma natural (basis e)' },
    { label: 'log(x)', insert: 'log()', latexInsert: '\\log\\left(#0\\right)', wrapPrefix: 'log(', wrapSuffix: ')', cursorOffset: 1, hint: 'Logaritma basis 10' },
    { label: 'log2(x)', insert: 'log2()', latexInsert: '\\log_{2}\\left(#0\\right)', wrapPrefix: 'log2(', wrapSuffix: ')', cursorOffset: 1, hint: 'Logaritma basis 2' },
    { label: 'logₙ(x)', insert: 'log(, )', latexInsert: '\\log_{#?}\\left(#0\\right)', cursorOffset: 3, hint: 'Logaritma basis bebas: log(x, basis)' },
    { label: 'eˣ', insert: 'exp()', latexInsert: 'e^{#0}', wrapPrefix: 'exp(', wrapSuffix: ')', cursorOffset: 1, hint: 'Eksponensial e^x' },
    { label: '10ˣ', insert: '10^()', latexInsert: '10^{#0}', wrapPrefix: '10^(', wrapSuffix: ')', cursorOffset: 1, hint: 'Sepuluh pangkat x' },
  ],
};

export function FormulaEditorModal({
  isOpen,
  editingFormula,
  initialExpression = '',
  defaultCategoryId = '',
  onClose,
  onSaved,
}: FormulaEditorModalProps) {
  const {
    categories,
    createCategory,
    createFormula,
    updateFormula,
    angleUnit,
  } = useFirebase();

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [expression, setExpression] = useState('');
  const [description, setDescription] = useState('');
  const [resultUnit, setResultUnit] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [varConfigs, setVarConfigs] = useState<Record<string, FormulaVariable>>({});

  // Visual builder states
  const [customVarName, setCustomVarName] = useState('');
  const [customVarLabel, setCustomVarLabel] = useState('');
  const [customVarError, setCustomVarError] = useState<string | null>(null);
  const [registeredVars, setRegisteredVars] = useState<string[]>([]);
  const [activeOpTab, setActiveOpTab] = useState<OpTab>('dasar');
  const [previewTargetVar, setPreviewTargetVar] = useState('');
  const [editingSymbolName, setEditingSymbolName] = useState<string | null>(null);
  const [editingSymbolDraft, setEditingSymbolDraft] = useState('');
  const [editingSymbolError, setEditingSymbolError] = useState<string | null>(null);

  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'visual' | 'text'>('visual');
  const [chemistryMode, setChemistryMode] = useState(false);
  const [latexValue, setLatexValue] = useState('');
  const [resultUnitLatex, setResultUnitLatex] = useState('');
  const [varUnitLatexMap, setVarUnitLatexMap] = useState<Record<string, string>>({});
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const exprInputRef = useRef<HTMLTextAreaElement | null>(null);
  const mathFieldRef = useRef<MathLiveFieldHandle | null>(null);
  const resultUnitFieldRef = useRef<MathLiveFieldHandle | null>(null);
  const activeMathFieldRef = useRef<MathLiveFieldHandle | null>(null);
  const chemistryModeRef = useRef(false);

  const updateChemistryMode = (next: boolean) => {
    chemistryModeRef.current = next;
    setChemistryMode(next);
  };

  useEffect(() => {
    if (!isOpen) {
      window.mathVirtualKeyboard?.hide();
      activeMathFieldRef.current = null;
      setKeyboardOpen(false);
      return;
    }
    activeMathFieldRef.current = null;
    setFormError(null);
    setCustomVarError(null);
    setCustomVarName('');
    setCustomVarLabel('');
    setEditingSymbolName(null);
    setEditingSymbolDraft('');
    setEditingSymbolError(null);
    setShowNewCategory(false);
    setNewCategoryName('');
    setEditorMode('visual');
    setKeyboardOpen(false);

    if (editingFormula) {
      setName(editingFormula.name);
      setCategoryId(editingFormula.categoryId);
      setExpression(editingFormula.expression);
      setLatexValue(expressionToLatex(editingFormula.expression));
      updateChemistryMode(hasChemicalNotationVariables(editingFormula.expression));
      setDescription(editingFormula.description);
      setResultUnit(editingFormula.resultUnit);
      setResultUnitLatex(unitToLatex(editingFormula.resultUnit));
      setIsPinned(editingFormula.isPinned);

      const map: Record<string, FormulaVariable> = {};
      const unitTexMap: Record<string, string> = {};
      const names: string[] = [];
      for (const v of editingFormula.variables || []) {
        map[v.name] = { ...v };
        unitTexMap[v.name] = unitToLatex(v.unit || '');
        names.push(v.name);
      }
      setVarConfigs(map);
      setVarUnitLatexMap(unitTexMap);
      setRegisteredVars(names);
    } else {
      setName('');
      setCategoryId(defaultCategoryId || categories[0]?.id || '');
      setExpression(initialExpression);
      setLatexValue(expressionToLatex(initialExpression));
      updateChemistryMode(hasChemicalNotationVariables(initialExpression));
      setDescription('');
      setResultUnit('');
      setResultUnitLatex('');
      setIsPinned(false);
      setVarConfigs({});
      setVarUnitLatexMap({});
      setRegisteredVars([]);
    }
  }, [isOpen, editingFormula, initialExpression, defaultCategoryId, categories]);

  const validation = useMemo(
    () => validateExpression(expression, { chemistryMode }),
    [expression, chemistryMode]
  );

  // Combined variable buttons: detected in expression + registered manually by user
  const paletteVariables = useMemo(() => {
    const merged = new Set<string>([...validation.variables, ...registeredVars]);
    return Array.from(merged);
  }, [validation.variables, registeredVars]);

  const detectedVariables: FormulaVariable[] = useMemo(() => {
    return validation.variables.slice(0, BLUEPRINT_LIMITS.VARIABLES_MAX).map((varName) => {
      const existing = varConfigs[varName];
      return {
        name: varName,
        label: existing?.label ?? formatVariableDisplay(varName),
        unit: existing?.unit ?? '',
        defaultValue: existing?.defaultValue ?? '1',
      };
    });
  }, [validation.variables, varConfigs]);

  const activePreviewTarget = useMemo(() => {
    if (!validation.isEquation || detectedVariables.length === 0) return '';
    if (detectedVariables.some((v) => v.name === previewTargetVar)) {
      return previewTargetVar;
    }
    return detectedVariables[0].name;
  }, [validation.isEquation, detectedVariables, previewTargetVar]);

  const previewEvaluation = useMemo(() => {
    if (!validation.valid) return null;
    const scope: Record<string, number> = {};
    const target = activePreviewTarget;
    const inputsToRead =
      validation.isEquation && target
        ? detectedVariables.filter((v) => v.name !== target)
        : detectedVariables;

    for (const v of inputsToRead) {
      const parsed = parseScientificInput(v.defaultValue);
      if (parsed === null || v.defaultValue.trim() === '') {
        return {
          ok: false,
          formatted: '—',
          error: `Isi nilai contoh untuk "${formatVariableDisplay(v.name)}".`,
        };
      }
      scope[v.name] = parsed;
    }

    if (validation.isEquation && target) {
      const targetMeta = detectedVariables.find((v) => v.name === target);
      const seed =
        targetMeta && targetMeta.defaultValue.trim() !== ''
          ? parseScientificInput(targetMeta.defaultValue) ?? undefined
          : undefined;
      return solveEquation(validation.normalized, scope, target, angleUnit, seed);
    }

    return evaluateExpression(validation.normalized, scope, angleUnit);
  }, [validation.valid, validation.isEquation, validation.normalized, detectedVariables, activePreviewTarget, angleUnit]);

  const handleMathLiveChange = (nextLatex: string) => {
    setLatexValue(nextLatex);
    setExpression(latexToExpression(nextLatex, { chemistryMode: chemistryModeRef.current }));
  };

  const handleToggleChemistryMode = () => {
    const nextMode = !chemistryModeRef.current;
    updateChemistryMode(nextMode);
    if (editorMode === 'visual' && latexValue.trim() !== '') {
      setExpression(latexToExpression(latexValue, { chemistryMode: nextMode }));
    }
  };

  const handleToggleExpressionKeyboard = () => {
    if (keyboardOpen) {
      window.mathVirtualKeyboard?.hide();
      setKeyboardOpen(false);
      return;
    }
    activeMathFieldRef.current = mathFieldRef.current;
    mathFieldRef.current?.showKeyboard();
  };

  const handleSwitchEditorMode = (nextMode: 'visual' | 'text') => {
    if (nextMode === editorMode) return;
    if (nextMode === 'text') {
      window.mathVirtualKeyboard?.hide();
      setKeyboardOpen(false);
      setEditorMode('text');
      requestAnimationFrame(() => exprInputRef.current?.focus());
    } else {
      setLatexValue(expressionToLatex(expression));
      setEditorMode('visual');
      requestAnimationFrame(() => mathFieldRef.current?.focus());
    }
  };

  const insertToken = (
    token: string,
    cursorOffset = 0,
    wrapPrefix?: string,
    wrapSuffix?: string
  ) => {
    const el = exprInputRef.current;
    if (!el) {
      setExpression((prev) => prev + token);
      return;
    }
    const start = el.selectionStart ?? expression.length;
    const end = el.selectionEnd ?? expression.length;
    const selected = expression.slice(start, end);

    let next: string;
    let nextCursorPos: number;

    if (selected && wrapPrefix && wrapSuffix) {
      const wrapped = `${wrapPrefix}${selected}${wrapSuffix}`;
      next = expression.slice(0, start) + wrapped + expression.slice(end);
      nextCursorPos = start + wrapped.length;
    } else {
      next = expression.slice(0, start) + token + expression.slice(end);
      nextCursorPos = start + token.length - cursorOffset;
    }

    setExpression(next);

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursorPos, nextCursorPos);
    });
  };

  const handleInsertOpButton = (op: OpButton) => {
    if (editorMode === 'visual') {
      mathFieldRef.current?.insertLatex(op.latexInsert);
      return;
    }
    insertToken(op.insert, op.cursorOffset, op.wrapPrefix, op.wrapSuffix);
  };

  const handleBackspaceExpression = () => {
    if (editorMode === 'visual') {
      mathFieldRef.current?.backspace();
      return;
    }
    const el = exprInputRef.current;
    if (!el) {
      setExpression((prev) => prev.slice(0, -1));
      return;
    }
    const start = el.selectionStart ?? expression.length;
    const end = el.selectionEnd ?? expression.length;
    if (start !== end) {
      const next = expression.slice(0, start) + expression.slice(end);
      setExpression(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start, start);
      });
    } else if (start > 0) {
      const next = expression.slice(0, start - 1) + expression.slice(start);
      setExpression(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start - 1, start - 1);
      });
    }
  };

  const handleClearExpression = () => {
    if (editorMode === 'visual') {
      mathFieldRef.current?.clear();
      return;
    }
    setExpression('');
    setLatexValue('');
    exprInputRef.current?.focus();
  };

  const handleInsertVariable = (varName: string) => {
    if (editorMode === 'visual') {
      mathFieldRef.current?.insertLatex(variableToLatex(varName));
      return;
    }
    const el = exprInputRef.current;
    const pos = el?.selectionStart ?? expression.length;
    const prevChar = pos > 0 ? expression[pos - 1] : '';
    const needsSpace = prevChar !== '' && /[a-zA-Z0-9_)]/.test(prevChar);
    const token = needsSpace ? ` * ${varName}` : varName;
    insertToken(token, 0);
  };

  const handleAddCustomVariable = () => {
    setCustomVarError(null);
    const identifier = sanitizeVariableIdentifier(customVarName);
    if (!identifier) {
      setCustomVarError('Masukkan nama variabel (huruf/angka, mis. massa atau x1).');
      return;
    }
    if (isReservedMathSymbol(identifier)) {
      setCustomVarError(`"${identifier}" sudah dipakai fungsi/konstanta bawaan.`);
      return;
    }
    if (paletteVariables.length >= BLUEPRINT_LIMITS.VARIABLES_MAX && !paletteVariables.includes(identifier)) {
      setCustomVarError(`Maksimal ${BLUEPRINT_LIMITS.VARIABLES_MAX} variabel per rumus.`);
      return;
    }

    if (isChemicalVariableIdentifier(identifier) && !chemistryModeRef.current) {
      updateChemistryMode(true);
    }

    const labelClean = customVarLabel.trim() || formatVariableDisplay(identifier);
    setRegisteredVars((prev) => (prev.includes(identifier) ? prev : [...prev, identifier]));
    setVarConfigs((prev) => ({
      ...prev,
      [identifier]: {
        name: identifier,
        label: prev[identifier]?.label && prev[identifier]?.label !== identifier ? prev[identifier].label : labelClean,
        unit: prev[identifier]?.unit ?? '',
        defaultValue: prev[identifier]?.defaultValue ?? '1',
      },
    }));

    handleInsertVariable(identifier);
    setCustomVarName('');
    setCustomVarLabel('');
  };

  const handleVariableChange = (
    varName: string,
    field: keyof Omit<FormulaVariable, 'name'>,
    value: string
  ) => {
    setVarConfigs((prev) => ({
      ...prev,
      [varName]: {
        name: varName,
        label: prev[varName]?.label ?? varName,
        unit: prev[varName]?.unit ?? '',
        defaultValue: prev[varName]?.defaultValue ?? '1',
        [field]: value,
      },
    }));
  };

  const handleStartRenameSymbol = (varName: string) => {
    setEditingSymbolName(varName);
    setEditingSymbolDraft(formatVariableDisplay(varName));
    setEditingSymbolError(null);
  };

  const handleCancelRenameSymbol = () => {
    setEditingSymbolName(null);
    setEditingSymbolDraft('');
    setEditingSymbolError(null);
  };

  const handleConfirmRenameSymbol = (oldName: string) => {
    const res = renameVariableInExpression(expression, oldName, editingSymbolDraft, {
      chemistryMode: chemistryModeRef.current,
    });
    if (!res.ok || !res.expression || !res.newName) {
      setEditingSymbolError(res.error || 'Gagal mengganti simbol variabel.');
      return;
    }

    const newName = res.newName;
    if (newName === oldName) {
      handleCancelRenameSymbol();
      return;
    }

    if (isChemicalVariableIdentifier(newName) && !chemistryModeRef.current) {
      updateChemistryMode(true);
    }

    setExpression(res.expression);
    setLatexValue(expressionToLatex(res.expression));

    setVarConfigs((prev) => {
      const existing = prev[oldName];
      const oldDefaultLabel = formatVariableDisplay(oldName);
      const shouldSyncLabel =
        !existing?.label || existing.label === oldName || existing.label === oldDefaultLabel;
      const next = { ...prev };
      delete next[oldName];
      next[newName] = {
        name: newName,
        label: shouldSyncLabel ? formatVariableDisplay(newName) : existing.label,
        unit: existing?.unit ?? '',
        defaultValue: existing?.defaultValue ?? '1',
      };
      return next;
    });

    setVarUnitLatexMap((prev) => {
      if (!(oldName in prev)) return prev;
      const next = { ...prev };
      next[newName] = next[oldName];
      delete next[oldName];
      return next;
    });

    setRegisteredVars((prev) => {
      const replaced = prev.map((name) => (name === oldName ? newName : name));
      return Array.from(new Set(replaced));
    });

    if (previewTargetVar === oldName) {
      setPreviewTargetVar(newName);
    }

    handleCancelRenameSymbol();
  };

  const handleQuickCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setSavingCategory(true);
    try {
      const newId = await createCategory(trimmed, '');
      setCategoryId(newId);
      setNewCategoryName('');
      setShowNewCategory(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat kategori.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Nama rumus wajib diisi.');
      return;
    }
    if (!categoryId) {
      setFormError('Pilih atau buat kategori terlebih dahulu.');
      return;
    }
    if (!validation.valid) {
      setFormError(validation.error || 'Ekspresi matematika tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        categoryId,
        name: name.trim(),
        expression: validation.normalized,
        description: description.trim(),
        resultUnit: resultUnit.trim(),
        variables: detectedVariables,
        isPinned,
      };

      if (editingFormula) {
        await updateFormula(editingFormula.id, payload);
        onSaved?.(editingFormula.id);
      } else {
        const createdId = await createFormula(payload);
        onSaved?.(createdId);
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan rumus.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseModal = () => {
    window.mathVirtualKeyboard?.hide();
    activeMathFieldRef.current = null;
    setKeyboardOpen(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="formula-editor-title"
    >
      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <h2
            id="formula-editor-title"
            className="text-lg sm:text-xl font-display font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingFormula ? 'Edit Rumus Kustom' : 'Buat Rumus Kustom Baru'}
          </h2>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Tutup editor rumus"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 transition-[padding] ${
            keyboardOpen ? 'pb-64 sm:pb-56' : ''
          }`}
        >
          {/* Nama & Kategori */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Nama Rumus
              </span>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.FORMULA_NAME_MAX}
                placeholder="Contoh: Hukum II Newton"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Kategori
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewCategory((v) => !v)}
                  className="text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  {showNewCategory ? 'Batal' : '+ Kategori Baru'}
                </button>
              </div>

              {showNewCategory ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.CATEGORY_NAME_MAX}
                    placeholder="Nama kategori baru"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="flex-1 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                  <button
                    type="button"
                    disabled={savingCategory || !newCategoryName.trim()}
                    onClick={() => void handleQuickCreateCategory()}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                >
                  {categories.length === 0 && <option value="">Belum ada kategori</option>}
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Interactive Formula Builder */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090E]/80 p-3.5 sm:p-4 space-y-4">
            {/* Expression Input Box (Primary) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="formula-expression-input"
                  className="text-sm font-semibold text-slate-800 dark:text-slate-200"
                >
                  Ekspresi Matematika
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800"
                    role="group"
                    aria-label="Mode editor rumus"
                  >
                    <button
                      type="button"
                      onClick={() => handleSwitchEditorMode('visual')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                        editorMode === 'visual'
                          ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Sigma className="w-3.5 h-3.5" />
                      <span>Visual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchEditorMode('text')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                        editorMode === 'text'
                          ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Teks</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-pressed={chemistryMode}
                    onMouseDown={(e) => {
                      if (editorMode === 'visual') e.preventDefault();
                    }}
                    onClick={handleToggleChemistryMode}
                    title={
                      chemistryMode
                        ? 'Mode Simbol Khusus aktif: [...] dibaca sebagai satu variabel utuh (mis. [pH], [Ek], [H⁺]) dan ⁺/⁻ dianggap bagian simbol'
                        : 'Aktifkan agar [...] dibaca sebagai satu variabel utuh (mis. [pH], [Ek], [H⁺]) dan ⁺/⁻ dianggap bagian simbol'
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      chemistryMode
                        ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Brackets className="w-3.5 h-3.5" />
                    <span>Simbol Khusus</span>
                  </button>

                  {editorMode === 'visual' && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleToggleExpressionKeyboard}
                      title="Buka atau tutup keyboard matematika visual MathLive"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                        keyboardOpen
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Keyboard className="w-4 h-4" />
                      <span>{keyboardOpen ? 'Tutup Keyboard' : 'Keyboard'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleBackspaceExpression}
                    title="Hapus satu karakter"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <Delete className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleClearExpression}
                    title="Kosongkan ekspresi"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Bersihkan</span>
                  </button>
                </div>
              </div>

              {editorMode === 'visual' ? (
                <div className="space-y-1.5">
                  <MathLiveField
                    id="formula-expression-input"
                    ref={mathFieldRef}
                    value={latexValue}
                    placeholder="Contoh: F = m · a  atau  Ek = ½ · m · v²"
                    onChange={handleMathLiveChange}
                    onFocusField={(handle) => {
                      activeMathFieldRef.current = handle;
                    }}
                    onKeyboardVisibilityChange={setKeyboardOpen}
                  />
                  {expression.trim() !== '' && (
                    <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      <span>Sintaks terjemahan:</span>
                      <code className="font-mono text-slate-700 dark:text-slate-300 break-all">
                        {formatExpressionDisplay(expression)}
                      </code>
                    </div>
                  )}
                </div>
              ) : (
                <textarea
                  id="formula-expression-input"
                  ref={exprInputRef}
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.FORMULA_EXPR_MAX}
                  placeholder="Contoh: F = m * a  atau  Ek = 0.5 * m * v^2"
                  value={expression}
                  onChange={(e) => setExpression(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] font-mono text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                />
              )}

              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                {chemistryMode ? (
                  <>
                    Mode <span className="font-semibold text-teal-700 dark:text-teal-300">Simbol Khusus</span> aktif: teks di dalam <span className="font-mono">[...]</span> dibaca sebagai satu variabel utuh (mis. <span className="font-mono">[pH]</span>, <span className="font-mono">[Ek]</span>, <span className="font-mono">[H⁺]</span>) dan <span className="font-mono">⁺/⁻</span> dianggap bagian simbol.
                  </>
                ) : (
                  <>
                    Ketik rumus langsung dengan tanda <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">=</span> lalu rapikan variabel di bawah, atau sisipkan variabel dari panel bantu. Semua tanda kurung <span className="font-mono">( ) [ ] &#123; &#125;</span> dianggap pengelompokan matematika.
                  </>
                )}
              </p>
            </div>

            {/* Mathematical Operations Keypad */}
            <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Operasional Matematis
                </span>

                <div
                  className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 max-w-full"
                  role="group"
                  aria-label="Kategori operasi matematika"
                >
                  {(
                    [
                      { id: 'dasar', label: 'Konstanta & Dasar' },
                      { id: 'pangkat', label: 'Pangkat & Akar' },
                      { id: 'trigonometri', label: 'Trigonometri' },
                      { id: 'logaritma', label: 'Log & Eksponen' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveOpTab(tab.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        activeOpTab === tab.id
                          ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Always-available Basic Arithmetic Operators */}
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {BASIC_OPERATORS.map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    title={op.hint}
                    onMouseDown={(e) => {
                      if (editorMode === 'visual') e.preventDefault();
                    }}
                    onClick={() => handleInsertOpButton(op)}
                    className="min-h-[42px] px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 font-mono text-base font-semibold text-sky-700 dark:text-sky-400 transition-colors cursor-pointer flex items-center justify-center"
                  >
                    {op.label}
                  </button>
                ))}
              </div>

              {/* Categorized Scientific Functions */}
              <div className="flex flex-wrap gap-1.5">
                {OPERATION_GROUPS[activeOpTab].map((fn) => (
                  <button
                    key={fn.label}
                    type="button"
                    title={fn.hint}
                    onMouseDown={(e) => {
                      if (editorMode === 'visual') e.preventDefault();
                    }}
                    onClick={() => handleInsertOpButton(fn)}
                    className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 font-mono text-xs sm:text-sm text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    {fn.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Variable Helper */}
            <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2">
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Sisipkan Variabel (Opsional)
                </span>
                <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Buat variabel baru atau klik cepat untuk disisipkan ke rumus
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={32}
                  placeholder="Simbol variabel (mis. harga, m, r)"
                  value={customVarName}
                  onChange={(e) => setCustomVarName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomVariable();
                    }
                  }}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] font-mono text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Label opsional (mis. Harga Beli)"
                  value={customVarLabel}
                  onChange={(e) => setCustomVarLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomVariable();
                    }
                  }}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={handleAddCustomVariable}
                  disabled={!customVarName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Sisipkan Variabel</span>
                </button>
              </div>

              {customVarError && (
                <p className="text-sm text-rose-600 dark:text-rose-400">{customVarError}</p>
              )}

              {/* Variable Palette (Active/Registered + Common Presets) */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {paletteVariables.length > 0 && (
                  <>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                      Dipakai:
                    </span>
                    {paletteVariables.map((v) => (
                      <button
                        key={`used-${v}`}
                        type="button"
                        onMouseDown={(e) => {
                          if (editorMode === 'visual') e.preventDefault();
                        }}
                        onClick={() => handleInsertVariable(v)}
                        title={`Sisipkan kembali variabel ${formatVariableDisplay(v)}`}
                        className="px-3 py-1.5 rounded-md border border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sm font-semibold text-sky-700 dark:text-sky-300 transition-colors cursor-pointer"
                      >
                        <KatexVar name={v} />
                      </button>
                    ))}
                  </>
                )}

                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1 mr-1">
                  Cepat:
                </span>
                {QUICK_VARIABLE_PRESETS.filter((p) => !paletteVariables.includes(p)).map((preset) => (
                  <button
                    key={`preset-${preset}`}
                    type="button"
                    onMouseDown={(e) => {
                      if (editorMode === 'visual') e.preventDefault();
                    }}
                    onClick={() => handleInsertVariable(preset)}
                    title={`Sisipkan variabel ${preset}`}
                    className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 text-sm text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    <KatexVar name={preset} />
                  </button>
                ))}
              </div>
            </div>

            {/* Live Syntax Validation */}
            {expression.trim() !== '' && (
              <div className="flex items-center gap-2 text-sm pt-2 border-t border-slate-200 dark:border-slate-800">
                {validation.valid ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <Check className="w-4 h-4 shrink-0" />
                    Sintaks valid · {detectedVariables.length} variabel terdeteksi
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {validation.error}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Detected Variables Config */}
          {detectedVariables.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <h3 className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Konfigurasi Variabel Terdeteksi
                </h3>
                <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Klik simbol untuk mengganti nama, lalu atur label, satuan, dan default
                </span>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                {detectedVariables.map((v) => {
                  const isRenaming = editingSymbolName === v.name;
                  return (
                    <div
                      key={v.name}
                      className="p-3 bg-slate-50/70 dark:bg-[#07090E]/70 space-y-2"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-center">
                        {isRenaming ? (
                          <div className="col-span-2 sm:col-span-12 flex flex-wrap items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0 inline-flex items-baseline gap-1">
                              <span>Ganti</span>
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                <KatexVar name={v.name} />
                              </span>
                              <span>→</span>
                            </span>
                            <input
                              type="text"
                              autoFocus
                              maxLength={32}
                              value={editingSymbolDraft}
                              onChange={(e) => {
                                setEditingSymbolDraft(e.target.value);
                                if (editingSymbolError) setEditingSymbolError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleConfirmRenameSymbol(v.name);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  handleCancelRenameSymbol();
                                }
                              }}
                              placeholder="Simbol baru (mis. massa, v_0, [H^+])"
                              aria-label={`Simbol baru untuk ${formatVariableDisplay(v.name)}`}
                              className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded border border-sky-500 bg-white dark:bg-[#0F141F] font-mono text-sm font-semibold text-sky-700 dark:text-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                            <button
                              type="button"
                              onClick={() => handleConfirmRenameSymbol(v.name)}
                              title="Simpan simbol baru"
                              aria-label="Simpan simbol baru"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Terapkan</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleCancelRenameSymbol}
                              title="Batal ganti simbol"
                              aria-label="Batal ganti simbol"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 text-xs font-medium shrink-0 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Batal</span>
                            </button>
                          </div>
                        ) : (
                          <div className="col-span-1 sm:col-span-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleStartRenameSymbol(v.name)}
                              disabled={!validation.valid}
                              title={
                                validation.valid
                                  ? `Klik untuk mengganti simbol "${formatVariableDisplay(v.name)}"`
                                  : 'Perbaiki sintaks rumus terlebih dahulu untuk mengganti simbol'
                              }
                              className="group inline-flex max-w-full items-center gap-1.5 px-1.5 py-1 -ml-1.5 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-60 text-sm font-semibold text-sky-600 dark:text-sky-400 cursor-pointer disabled:cursor-not-allowed transition-colors"
                            >
                              <span className="truncate"><KatexVar name={v.name} /></span>
                              <Pencil className="w-3 h-3 shrink-0 opacity-50 group-hover:opacity-100 transition-opacity" />
                            </button>
                          </div>
                        )}
                        {isRenaming && (
                          <div className="hidden sm:block sm:col-span-2 text-sm font-semibold text-sky-600 dark:text-sky-400 truncate">
                            <KatexVar name={v.name} />
                          </div>
                        )}
                        <div className="col-span-2 sm:col-span-4 sm:order-4">
                          <ScientificNumberInput
                            size="compact"
                            placeholder="Default"
                            ariaLabel={`Nilai default variabel ${formatVariableDisplay(v.name)}`}
                            value={v.defaultValue}
                            onChange={(nextVal) =>
                              handleVariableChange(v.name, 'defaultValue', nextVal)
                            }
                          />
                        </div>
                        <div className="col-span-1 sm:col-span-3 sm:order-2">
                          <input
                            type="text"
                            maxLength={80}
                            placeholder="Label (mis. Massa)"
                            value={v.label}
                            onChange={(e) => handleVariableChange(v.name, 'label', e.target.value)}
                            className="w-full px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                          />
                        </div>
                        <div className="col-span-1 sm:col-span-3 sm:order-3">
                          <MathLiveField
                            size="compact"
                            ariaLabel={`Satuan variabel ${formatVariableDisplay(v.name)}`}
                            placeholder="Satuan (m/s²)"
                            value={varUnitLatexMap[v.name] ?? unitToLatex(v.unit)}
                            onChange={(nextLatex) => {
                              setVarUnitLatexMap((prev) => ({ ...prev, [v.name]: nextLatex }));
                              const converted = latexToUnit(nextLatex).slice(0, 24);
                              handleVariableChange(v.name, 'unit', converted);
                            }}
                            onFocusField={(handle) => {
                              activeMathFieldRef.current = handle;
                            }}
                            onKeyboardVisibilityChange={setKeyboardOpen}
                          />
                        </div>
                      </div>
                      {isRenaming && editingSymbolError && (
                        <p className="text-xs text-rose-600 dark:text-rose-400">
                          {editingSymbolError}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {validation.valid && previewEvaluation && (
            <div className="px-4 py-3.5 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-slate-600 dark:text-slate-400">
                  Uji Hasil dengan Nilai Default ({angleUnit.toUpperCase()})
                </span>
                <span className="font-mono text-base font-semibold text-sky-600 dark:text-sky-400 tabular-nums inline-flex items-baseline gap-1">
                  {validation.isEquation && activePreviewTarget && (
                    <span className="inline-flex items-baseline gap-1">
                      <KatexVar name={activePreviewTarget} />
                      <span>=</span>
                    </span>
                  )}
                  <span>
                    {previewEvaluation.ok
                      ? formatScientificUnicode(previewEvaluation.formatted)
                      : previewEvaluation.error}
                    {previewEvaluation.ok &&
                      (detectedVariables.find((v) => v.name === activePreviewTarget)?.unit || resultUnit) &&
                      ` ${detectedVariables.find((v) => v.name === activePreviewTarget)?.unit || resultUnit}`}
                  </span>
                </span>
              </div>

              {validation.isEquation && detectedVariables.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mr-1">
                    Uji cari variabel:
                  </span>
                  {detectedVariables.map((v) => (
                    <button
                      key={`preview-${v.name}`}
                      type="button"
                      onClick={() => setPreviewTargetVar(v.name)}
                      className={`px-2.5 py-1 rounded text-xs sm:text-sm transition-colors cursor-pointer ${
                        v.name === activePreviewTarget
                          ? 'bg-sky-600 text-white font-semibold'
                          : 'bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <KatexVar name={v.name} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="block space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Satuan Hasil (Opsional)
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    activeMathFieldRef.current = resultUnitFieldRef.current;
                    resultUnitFieldRef.current?.toggleKeyboard();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>Keyboard Satuan</span>
                </button>
              </div>
              <MathLiveField
                ref={resultUnitFieldRef}
                size="compact"
                ariaLabel="Satuan hasil rumus"
                placeholder="Contoh: m/s², cm³, kg·m²/s²"
                value={resultUnitLatex}
                onChange={(nextLatex) => {
                  setResultUnitLatex(nextLatex);
                  setResultUnit(
                    latexToUnit(nextLatex).slice(0, BLUEPRINT_LIMITS.RESULT_UNIT_MAX)
                  );
                }}
                onFocusField={(handle) => {
                  activeMathFieldRef.current = handle;
                }}
                onKeyboardVisibilityChange={setKeyboardOpen}
              />
              {resultUnit && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tersimpan sebagai: <span className="font-mono font-medium text-slate-700 dark:text-slate-300">{resultUnit}</span>
                </p>
              )}
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Catatan Singkat (Opsional)
              </span>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.FORMULA_DESC_MAX}
                placeholder="Keterangan penggunaan rumus"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500"
            />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              Sematkan di akses cepat kalkulator
            </span>
          </label>

          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleCloseModal}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || !validation.valid || !name.trim() || !categoryId}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : editingFormula ? 'Simpan Perubahan' : 'Simpan Rumus'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
