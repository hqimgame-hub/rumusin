import type { AngleUnit, CustomFormula } from '../types/calculator';

export interface SmartSuggestion {
  id: string;
  label: string;
  insert: string;
  cursorBack: number;
  kind: 'function' | 'constant' | 'variable' | 'operator' | 'value';
  hint: string;
  replacePrefixLength: number;
}

export interface SmartSuggestionResult {
  contextLabel: string;
  suggestions: SmartSuggestion[];
}

interface CatalogEntry {
  name: string;
  label: string;
  insert: string;
  cursorBack: number;
  kind: 'function' | 'constant';
  hint: string;
}

const MATH_CATALOG: CatalogEntry[] = [
  { name: 'sin', label: 'sin(x)', insert: 'sin()', cursorBack: 1, kind: 'function', hint: 'Sinus' },
  { name: 'cos', label: 'cos(x)', insert: 'cos()', cursorBack: 1, kind: 'function', hint: 'Kosinus' },
  { name: 'tan', label: 'tan(x)', insert: 'tan()', cursorBack: 1, kind: 'function', hint: 'Tangen' },
  { name: 'asin', label: 'asin(x)', insert: 'asin()', cursorBack: 1, kind: 'function', hint: 'Arc sinus' },
  { name: 'acos', label: 'acos(x)', insert: 'acos()', cursorBack: 1, kind: 'function', hint: 'Arc kosinus' },
  { name: 'atan', label: 'atan(x)', insert: 'atan()', cursorBack: 1, kind: 'function', hint: 'Arc tangen' },
  { name: 'sinh', label: 'sinh(x)', insert: 'sinh()', cursorBack: 1, kind: 'function', hint: 'Sinus hiperbolik' },
  { name: 'cosh', label: 'cosh(x)', insert: 'cosh()', cursorBack: 1, kind: 'function', hint: 'Kosinus hiperbolik' },
  { name: 'tanh', label: 'tanh(x)', insert: 'tanh()', cursorBack: 1, kind: 'function', hint: 'Tangen hiperbolik' },
  { name: 'sqrt', label: 'sqrt(x)', insert: 'sqrt()', cursorBack: 1, kind: 'function', hint: 'Akar kuadrat' },
  { name: 'cbrt', label: 'cbrt(x)', insert: 'cbrt()', cursorBack: 1, kind: 'function', hint: 'Akar pangkat tiga' },
  { name: 'ln', label: 'ln(x)', insert: 'ln()', cursorBack: 1, kind: 'function', hint: 'Logaritma natural' },
  { name: 'log', label: 'log(x)', insert: 'log()', cursorBack: 1, kind: 'function', hint: 'Logaritma basis 10' },
  { name: 'log2', label: 'log2(x)', insert: 'log2()', cursorBack: 1, kind: 'function', hint: 'Logaritma basis 2' },
  { name: 'exp', label: 'exp(x)', insert: 'exp()', cursorBack: 1, kind: 'function', hint: 'Eksponensial e^x' },
  { name: 'abs', label: 'abs(x)', insert: 'abs()', cursorBack: 1, kind: 'function', hint: 'Nilai mutlak' },
  { name: 'factorial', label: 'factorial(n)', insert: 'factorial()', cursorBack: 1, kind: 'function', hint: 'Faktorial n!' },
  { name: 'round', label: 'round(x)', insert: 'round()', cursorBack: 1, kind: 'function', hint: 'Pembulatan' },
  { name: 'floor', label: 'floor(x)', insert: 'floor()', cursorBack: 1, kind: 'function', hint: 'Bulat ke bawah' },
  { name: 'ceil', label: 'ceil(x)', insert: 'ceil()', cursorBack: 1, kind: 'function', hint: 'Bulat ke atas' },
  { name: 'mod', label: 'mod', insert: ' mod ', cursorBack: 0, kind: 'function', hint: 'Sisa bagi' },
  { name: 'pi', label: 'π (pi)', insert: 'pi', cursorBack: 0, kind: 'constant', hint: '3.14159265...' },
  { name: 'e', label: 'e', insert: 'e', cursorBack: 0, kind: 'constant', hint: '2.71828182...' },
  { name: 'phi', label: 'φ (phi)', insert: 'phi', cursorBack: 0, kind: 'constant', hint: 'Rasio emas 1.618...' },
  { name: 'tau', label: 'τ (tau)', insert: 'tau', cursorBack: 0, kind: 'constant', hint: '2π' },
];

function collectUserVariables(formulas: CustomFormula[]): { name: string; label: string }[] {
  const seen = new Set<string>();
  const result: { name: string; label: string }[] = [];

  for (const formula of formulas) {
    for (const v of formula.variables || []) {
      if (v.name && !seen.has(v.name)) {
        seen.add(v.name);
        result.push({ name: v.name, label: v.label || v.name });
      }
    }
  }
  return result;
}

function getUnclosedParenCount(beforeCursor: string): number {
  let count = 0;
  for (const ch of beforeCursor) {
    if (ch === '(') count++;
    else if (ch === ')') count = Math.max(0, count - 1);
  }
  return count;
}

function getActiveEnclosingFunction(beforeCursor: string): string | null {
  let depth = 0;
  for (let i = beforeCursor.length - 1; i >= 0; i--) {
    const ch = beforeCursor[i];
    if (ch === ')') {
      depth++;
    } else if (ch === '(') {
      if (depth === 0) {
        const prefix = beforeCursor.slice(0, i);
        const match = prefix.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*$/);
        return match ? match[1] : '(';
      }
      depth--;
    }
  }
  return null;
}

export function getSmartCursorSuggestions(params: {
  expression: string;
  cursorPos: number;
  angleUnit: AngleUnit;
  formulas: CustomFormula[];
  lastAnswer?: number;
}): SmartSuggestionResult {
  const { expression, cursorPos, angleUnit, formulas, lastAnswer } = params;
  const safePos = Math.max(0, Math.min(cursorPos, expression.length));
  const before = expression.slice(0, safePos);
  const trimmedBefore = before.trimEnd();
  const userVars = collectUserVariables(formulas);

  // 1. Check if user is mid-identifier (typing letters/symbols right before cursor)
  const partialMatch = before.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/);
  if (partialMatch) {
    const prefix = partialMatch[1];
    const lowerPrefix = prefix.toLowerCase();
    const suggestions: SmartSuggestion[] = [];

    // Match catalog functions & constants
    for (const item of MATH_CATALOG) {
      if (item.name.toLowerCase().startsWith(lowerPrefix)) {
        suggestions.push({
          id: `cat-${item.name}`,
          label: item.label,
          insert: item.insert,
          cursorBack: item.cursorBack,
          kind: item.kind,
          hint: item.hint,
          replacePrefixLength: prefix.length,
        });
      }
    }

    if (typeof lastAnswer === 'number' && 'ans'.startsWith(lowerPrefix)) {
      suggestions.push({
        id: 'const-ans',
        label: 'Ans',
        insert: 'Ans',
        cursorBack: 0,
        kind: 'constant',
        hint: `Jawaban terakhir (${lastAnswer})`,
        replacePrefixLength: prefix.length,
      });
    }

    // Match user formula variables
    for (const v of userVars) {
      if (v.name.toLowerCase().startsWith(lowerPrefix) && v.name !== prefix) {
        suggestions.push({
          id: `var-${v.name}`,
          label: v.name,
          insert: v.name,
          cursorBack: 0,
          kind: 'variable',
          hint: `Variabel: ${v.label}`,
          replacePrefixLength: prefix.length,
        });
      }
    }

    // If prefix is already a complete constant/number-like symbol or has operator context
    if (suggestions.length > 0) {
      return {
        contextLabel: `Lengkapi "${prefix}"`,
        suggestions: suggestions.slice(0, 7),
      };
    }
  }

  // 2. Check if cursor is immediately inside a function argument: e.g. sin(|) or log(|)
  const enclosingFn = getActiveEnclosingFunction(before);
  const isAtArgStart = trimmedBefore === '' || /[+\-*/^(,]$/.test(trimmedBefore);

  if (enclosingFn && isAtArgStart) {
    const lowerFn = enclosingFn.toLowerCase();
    if (['sin', 'cos', 'tan', 'csc', 'sec', 'cot'].includes(lowerFn)) {
      const trigValues: SmartSuggestion[] =
        angleUnit === 'deg'
          ? [
              { id: 'deg-30', label: '30°', insert: '30', cursorBack: 0, kind: 'value', hint: 'Sudut 30 derajat', replacePrefixLength: 0 },
              { id: 'deg-45', label: '45°', insert: '45', cursorBack: 0, kind: 'value', hint: 'Sudut 45 derajat', replacePrefixLength: 0 },
              { id: 'deg-60', label: '60°', insert: '60', cursorBack: 0, kind: 'value', hint: 'Sudut 60 derajat', replacePrefixLength: 0 },
              { id: 'deg-90', label: '90°', insert: '90', cursorBack: 0, kind: 'value', hint: 'Sudut 90 derajat', replacePrefixLength: 0 },
            ]
          : [
              { id: 'rad-pi6', label: 'π/6', insert: 'pi / 6', cursorBack: 0, kind: 'value', hint: '30° dalam radian', replacePrefixLength: 0 },
              { id: 'rad-pi4', label: 'π/4', insert: 'pi / 4', cursorBack: 0, kind: 'value', hint: '45° dalam radian', replacePrefixLength: 0 },
              { id: 'rad-pi3', label: 'π/3', insert: 'pi / 3', cursorBack: 0, kind: 'value', hint: '60° dalam radian', replacePrefixLength: 0 },
              { id: 'rad-pi2', label: 'π/2', insert: 'pi / 2', cursorBack: 0, kind: 'value', hint: '90° dalam radian', replacePrefixLength: 0 },
            ];

      if (typeof lastAnswer === 'number') {
        trigValues.push({
          id: 'fn-ans',
          label: 'Ans',
          insert: 'Ans',
          cursorBack: 0,
          kind: 'constant',
          hint: `Jawaban terakhir (${lastAnswer})`,
          replacePrefixLength: 0,
        });
      }

      for (const v of userVars.slice(0, 2)) {
        trigValues.push({
          id: `fn-var-${v.name}`,
          label: v.name,
          insert: v.name,
          cursorBack: 0,
          kind: 'variable',
          hint: `Variabel: ${v.label}`,
          replacePrefixLength: 0,
        });
      }

      return {
        contextLabel: `Argumen ${enclosingFn}(${angleUnit.toUpperCase()})`,
        suggestions: trigValues.slice(0, 7),
      };
    }

    if (['ln', 'log', 'log2', 'sqrt', 'cbrt', 'exp', 'abs'].includes(lowerFn)) {
      const argSuggestions: SmartSuggestion[] = [
        { id: 'arg-e', label: 'e', insert: 'e', cursorBack: 0, kind: 'constant', hint: 'Bilangan Euler', replacePrefixLength: 0 },
        { id: 'arg-pi', label: 'π', insert: 'pi', cursorBack: 0, kind: 'constant', hint: 'Konstanta Pi', replacePrefixLength: 0 },
        { id: 'arg-10', label: '10', insert: '10', cursorBack: 0, kind: 'value', hint: 'Nilai 10', replacePrefixLength: 0 },
        { id: 'arg-2', label: '2', insert: '2', cursorBack: 0, kind: 'value', hint: 'Nilai 2', replacePrefixLength: 0 },
      ];
      if (typeof lastAnswer === 'number') {
        argSuggestions.unshift({
          id: 'arg-ans',
          label: 'Ans',
          insert: 'Ans',
          cursorBack: 0,
          kind: 'constant',
          hint: `Jawaban terakhir (${lastAnswer})`,
          replacePrefixLength: 0,
        });
      }
      for (const v of userVars.slice(0, 3)) {
        argSuggestions.push({
          id: `arg-var-${v.name}`,
          label: v.name,
          insert: v.name,
          cursorBack: 0,
          kind: 'variable',
          hint: `Variabel: ${v.label}`,
          replacePrefixLength: 0,
        });
      }
      return {
        contextLabel: `Isi untuk ${enclosingFn}()`,
        suggestions: argSuggestions.slice(0, 7),
      };
    }
  }

  // 3. After a complete value, closing paren, or variable -> suggest continuation operators & closing paren
  const endsWithValue = /[0-9a-zA-Z_)]$/.test(trimmedBefore);
  if (endsWithValue) {
    const unclosed = getUnclosedParenCount(before);
    const nextOps: SmartSuggestion[] = [];

    if (unclosed > 0) {
      nextOps.push({
        id: 'op-close-paren',
        label: ')',
        insert: ')',
        cursorBack: 0,
        kind: 'operator',
        hint: `Tutup kurung (${unclosed} terbuka)`,
        replacePrefixLength: 0,
      });
    }

    nextOps.push(
      { id: 'op-pow2', label: 'x²', insert: '^2', cursorBack: 0, kind: 'operator', hint: 'Kuadrat', replacePrefixLength: 0 },
      { id: 'op-pow', label: '^', insert: '^', cursorBack: 0, kind: 'operator', hint: 'Pangkat', replacePrefixLength: 0 },
      { id: 'op-mul', label: '×', insert: ' * ', cursorBack: 0, kind: 'operator', hint: 'Kali', replacePrefixLength: 0 },
      { id: 'op-div', label: '÷', insert: ' / ', cursorBack: 0, kind: 'operator', hint: 'Bagi', replacePrefixLength: 0 },
      { id: 'op-add', label: '+', insert: ' + ', cursorBack: 0, kind: 'operator', hint: 'Tambah', replacePrefixLength: 0 },
      { id: 'op-sub', label: '−', insert: ' - ', cursorBack: 0, kind: 'operator', hint: 'Kurang', replacePrefixLength: 0 }
    );

    return {
      contextLabel: unclosed > 0 ? `Lanjutan (${unclosed} kurung terbuka)` : 'Operasi lanjutan',
      suggestions: nextOps.slice(0, 7),
    };
  }

  // 4. Default start / after operator: suggest constants, functions & user variables (for building formulas)
  const startSuggestions: SmartSuggestion[] = [];
  if (typeof lastAnswer === 'number') {
    startSuggestions.push({
      id: 'start-ans',
      label: 'Ans',
      insert: 'Ans',
      cursorBack: 0,
      kind: 'constant',
      hint: `Jawaban terakhir (${lastAnswer})`,
      replacePrefixLength: 0,
    });
  }

  startSuggestions.push(
    { id: 'start-pi', label: 'π', insert: 'pi', cursorBack: 0, kind: 'constant', hint: 'Konstanta Pi', replacePrefixLength: 0 },
    { id: 'start-e', label: 'e', insert: 'e', cursorBack: 0, kind: 'constant', hint: 'Konstanta Euler', replacePrefixLength: 0 },
    { id: 'start-abs', label: 'abs(x)', insert: 'abs()', cursorBack: 1, kind: 'function', hint: 'Nilai mutlak', replacePrefixLength: 0 },
    { id: 'start-exp', label: 'exp(x)', insert: 'exp()', cursorBack: 1, kind: 'function', hint: 'Eksponensial', replacePrefixLength: 0 }
  );

  for (const v of userVars.slice(0, 3)) {
    startSuggestions.push({
      id: `start-var-${v.name}`,
      label: v.name,
      insert: v.name,
      cursorBack: 0,
      kind: 'variable',
      hint: `Variabel rumus: ${v.label}`,
      replacePrefixLength: 0,
    });
  }

  return {
    contextLabel: 'Saran pintar',
    suggestions: startSuggestions.slice(0, 7),
  };
}

export const QUICK_SHORTCUT_SYMBOLS = [
  { label: 'sin', insert: 'sin()', wrapPrefix: 'sin(', wrapSuffix: ')', cursorBack: 1, hint: 'Sinus' },
  { label: 'cos', insert: 'cos()', wrapPrefix: 'cos(', wrapSuffix: ')', cursorBack: 1, hint: 'Kosinus' },
  { label: 'tan', insert: 'tan()', wrapPrefix: 'tan(', wrapSuffix: ')', cursorBack: 1, hint: 'Tangen' },
  { label: 'log', insert: 'log()', wrapPrefix: 'log(', wrapSuffix: ')', cursorBack: 1, hint: 'Logaritma basis 10' },
  { label: 'ln', insert: 'ln()', wrapPrefix: 'ln(', wrapSuffix: ')', cursorBack: 1, hint: 'Logaritma natural' },
  { label: 'sqrt', insert: 'sqrt()', wrapPrefix: 'sqrt(', wrapSuffix: ')', cursorBack: 1, hint: 'Akar kuadrat (√)' },
] as const;
