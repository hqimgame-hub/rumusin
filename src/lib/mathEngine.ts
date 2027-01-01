import { create, all, type MathNode } from 'mathjs';
import type { AngleUnit } from '../types/calculator';
import {
  normalizeChemicalNotation,
  tryParseChemicalIdentifierInput,
} from './latexMathBridge';

const math = create(all, {
  number: 'number',
  precision: 14,
});

const BUILTIN_CONSTANTS = new Set([
  'pi',
  'e',
  'phi',
  'tau',
  'i',
  'Infinity',
  'NaN',
  'true',
  'false',
  'Ans',
]);

const BUILTIN_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'csc',
  'sec',
  'cot',
  'ln',
  'log',
  'log10',
  'log2',
  'exp',
  'sqrt',
  'cbrt',
  'nthRoot',
  'abs',
  'pow',
  'mod',
  'round',
  'ceil',
  'floor',
  'sign',
  'factorial',
  'gamma',
  'min',
  'max',
  'mean',
  'median',
  'std',
]);

export function isReservedMathSymbol(name: string): boolean {
  return BUILTIN_CONSTANTS.has(name) || BUILTIN_FUNCTIONS.has(name);
}

export function sanitizeVariableIdentifier(raw: string): string {
  const chemIdent = tryParseChemicalIdentifierInput(raw);
  if (chemIdent) {
    return chemIdent.slice(0, 40);
  }
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleaned) return '';
  if (/^[0-9]/.test(cleaned)) return `v_${cleaned}`;
  return cleaned.slice(0, 40);
}

export interface ExpressionParseOptions {
  chemistryMode?: boolean;
}

/**
 * Normalizes friendly unicode operators (and chemical ion/concentration notation when `chemistryMode` is true)
 * into standard mathjs expression syntax.
 */
export function normalizeExpression(raw: string, options?: ExpressionParseOptions): string {
  const base = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\(/g, 'sqrt(')
    .replace(/√([0-9a-zA-Z_]+)/g, 'sqrt($1)')
    .trim();
  return normalizeChemicalNotation(base, options?.chemistryMode ?? false);
}

export interface ExpressionValidationResult {
  valid: boolean;
  isEquation: boolean;
  lhs?: string;
  rhs?: string;
  normalized: string;
  variables: string[];
  error?: string;
}

/**
 * Parses an expression and extracts all unbound variable symbols in order of appearance.
 */
export function extractVariablesFromNode(node: MathNode): string[] {
  const vars: string[] = [];
  const seen = new Set<string>();

  node.traverse((child, _path, parent) => {
    if (child.type === 'SymbolNode') {
      const symbolName = (child as unknown as { name: string }).name;
      const isFunctionCall =
        parent &&
        parent.type === 'FunctionNode' &&
        (parent as unknown as { fn: MathNode }).fn === child;

      if (
        !isFunctionCall &&
        !BUILTIN_CONSTANTS.has(symbolName) &&
        !BUILTIN_FUNCTIONS.has(symbolName) &&
        !seen.has(symbolName)
      ) {
        seen.add(symbolName);
        vars.push(symbolName);
      }
    }
  });

  return vars;
}

function splitEquationSides(normalized: string): {
  isEquation: boolean;
  lhs: string;
  rhs: string;
  error?: string;
} {
  if (!normalized.includes('=')) {
    return { isEquation: false, lhs: '', rhs: normalized };
  }

  const parts = normalized.split('=');
  if (parts.length !== 2) {
    return {
      isEquation: true,
      lhs: '',
      rhs: '',
      error: 'Persamaan hanya boleh memiliki satu tanda "=". Contoh: F = m * a',
    };
  }

  const lhs = parts[0].trim();
  const rhs = parts[1].trim();
  if (!lhs || !rhs) {
    return {
      isEquation: true,
      lhs,
      rhs,
      error: 'Kedua sisi tanda "=" harus diisi. Contoh: F = m * a',
    };
  }

  return { isEquation: true, lhs, rhs };
}

export function validateExpression(
  rawExpression: string,
  options?: ExpressionParseOptions
): ExpressionValidationResult {
  const normalized = normalizeExpression(rawExpression, options);
  if (!normalized) {
    return {
      valid: false,
      isEquation: false,
      normalized: '',
      variables: [],
      error: 'Ekspresi matematika masih kosong.',
    };
  }

  const eq = splitEquationSides(normalized);
  if (eq.error) {
    return {
      valid: false,
      isEquation: true,
      normalized,
      variables: [],
      error: eq.error,
    };
  }

  try {
    if (eq.isEquation) {
      const lhsNode = math.parse(eq.lhs);
      const rhsNode = math.parse(eq.rhs);
      const lhsVars = extractVariablesFromNode(lhsNode);
      const rhsVars = extractVariablesFromNode(rhsNode);
      const merged = Array.from(new Set([...lhsVars, ...rhsVars]));

      if (merged.length === 0) {
        return {
          valid: false,
          isEquation: true,
          lhs: eq.lhs,
          rhs: eq.rhs,
          normalized: `${eq.lhs} = ${eq.rhs}`,
          variables: [],
          error: 'Persamaan rumus memerlukan minimal satu variabel (misal: F = m * a).',
        };
      }

      return {
        valid: true,
        isEquation: true,
        lhs: eq.lhs,
        rhs: eq.rhs,
        normalized: `${eq.lhs} = ${eq.rhs}`,
        variables: merged,
      };
    }

    const parsed = math.parse(normalized);
    const variables = extractVariablesFromNode(parsed);
    return {
      valid: true,
      isEquation: false,
      normalized,
      variables,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sintaks ekspresi tidak valid.';
    return {
      valid: false,
      isEquation: eq.isEquation,
      normalized,
      variables: [],
      error: translateMathError(message),
    };
  }
}

function translateMathError(msg: string): string {
  if (msg.includes('Unexpected end of expression')) {
    return 'Ekspresi belum lengkap (periksa tanda kurung atau operator).';
  }
  if (msg.includes('Parenthesis ) expected')) {
    return 'Tanda kurung tutup ")" kurang.';
  }
  if (msg.includes('Value expected')) {
    return 'Diperlukan nilai atau variabel setelah operator.';
  }
  if (msg.includes('Undefined symbol')) {
    const sym = msg.replace('Undefined symbol ', '').trim();
    return `Simbol atau variabel "${sym}" belum memiliki nilai.`;
  }
  if (msg.includes('Undefined function')) {
    const fn = msg.replace('Undefined function ', '').trim();
    return `Fungsi "${fn}" tidak dikenali.`;
  }
  return msg;
}

function createEvaluationScope(
  variables: Record<string, number>,
  angleUnit: AngleUnit,
  lastAnswer?: number
): Record<string, unknown> {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  return {
    ...variables,
    pi: Math.PI,
    e: Math.E,
    phi: (1 + Math.sqrt(5)) / 2,
    tau: Math.PI * 2,
    Ans: typeof lastAnswer === 'number' && Number.isFinite(lastAnswer) ? lastAnswer : 0,

    ln: (x: number) => Math.log(x),
    log: (x: number, base?: number) =>
      typeof base === 'number' ? Math.log(x) / Math.log(base) : Math.log10(x),
    log10: (x: number) => Math.log10(x),
    log2: (x: number) => Math.log2(x),

    sqrt: (x: number) => Math.sqrt(x),
    cbrt: (x: number) => Math.cbrt(x),
    exp: (x: number) => Math.exp(x),
    abs: (x: number) => Math.abs(x),
    pow: (a: number, b: number) => Math.pow(a, b),
    mod: (a: number, b: number) => ((a % b) + b) % b,

    sin: (x: number) => {
      const r = Math.sin(angleUnit === 'deg' ? toRad(x) : x);
      return Math.abs(r) < 1e-15 ? 0 : r;
    },
    cos: (x: number) => {
      const r = Math.cos(angleUnit === 'deg' ? toRad(x) : x);
      return Math.abs(r) < 1e-15 ? 0 : r;
    },
    tan: (x: number) => {
      const r = Math.tan(angleUnit === 'deg' ? toRad(x) : x);
      return Math.abs(r) < 1e-15 ? 0 : r;
    },
    asin: (x: number) => (angleUnit === 'deg' ? toDeg(Math.asin(x)) : Math.asin(x)),
    acos: (x: number) => (angleUnit === 'deg' ? toDeg(Math.acos(x)) : Math.acos(x)),
    atan: (x: number) => (angleUnit === 'deg' ? toDeg(Math.atan(x)) : Math.atan(x)),
    atan2: (y: number, x: number) =>
      angleUnit === 'deg' ? toDeg(Math.atan2(y, x)) : Math.atan2(y, x),
    csc: (x: number) => 1 / Math.sin(angleUnit === 'deg' ? toRad(x) : x),
    sec: (x: number) => 1 / Math.cos(angleUnit === 'deg' ? toRad(x) : x),
    cot: (x: number) => 1 / Math.tan(angleUnit === 'deg' ? toRad(x) : x),

    sinh: (x: number) => Math.sinh(x),
    cosh: (x: number) => Math.cosh(x),
    tanh: (x: number) => Math.tanh(x),
    asinh: (x: number) => Math.asinh(x),
    acosh: (x: number) => Math.acosh(x),
    atanh: (x: number) => Math.atanh(x),
  };
}

export interface EvaluationResult {
  ok: boolean;
  value?: number;
  formatted: string;
  error?: string;
}

export interface ScientificParts {
  mantissa: string;
  exp: number;
}

const SUPERSCRIPT_DIGITS_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
  '+': '',
};

const SUPERSCRIPT_TO_ASCII_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁻': '-',
  '⁺': '+',
};

export function toUnicodeSuperscript(exp: number | string): string {
  return String(exp)
    .replace(/^\+/, '')
    .split('')
    .map((ch) => SUPERSCRIPT_DIGITS_MAP[ch] ?? ch)
    .join('');
}

function normalizeDecimalAndSuperscripts(raw: string): string {
  return raw
    .trim()
    .replace(/−/g, '-')
    .replace(/,/g, '.')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (seq) => {
      const ascii = seq
        .split('')
        .map((c) => SUPERSCRIPT_TO_ASCII_MAP[c] ?? c)
        .join('');
      return `^${ascii}`;
    });
}

function cleanMantissaText(mantissa: string): string {
  const normalized = mantissa.trim().replace(/−/g, '-').replace(/,/g, '.');
  const num = Number(normalized);
  if (!Number.isFinite(num)) return normalized;
  return String(num);
}

/**
 * Extracts explicit scientific notation parts (`3e8`, `9.11e-31`, `3*10^8`, `3×10^8`, `10^-3`, `3×10⁸`)
 * ONLY when the user explicitly wrote a power-of-10 notation. Returns null for plain numbers like `5` or `300000000`.
 */
export function extractExplicitScientificNotation(raw: string): ScientificParts | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const s = normalizeDecimalAndSuperscripts(trimmed);

  // 1. E-notation: 3e8, -9.11E-31, .5e+4
  const eMatch = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))[eE]([+-]?\d+)$/);
  if (eMatch) {
    const mantissaNum = Number(eMatch[1]);
    const exp = parseInt(eMatch[2], 10);
    if (Number.isFinite(mantissaNum) && Number.isInteger(exp)) {
      return { mantissa: eMatch[1].replace(/^\+/, ''), exp };
    }
    return null;
  }

  // 2. Explicit multiplier: 3 * 10^8, 9.11×10^(-31), 3x10^{8}, 3·10^-4
  const mulMatch = s.match(
    /^([+-]?(?:\d+\.?\d*|\.\d+))\s*[*×xX·]\s*10\s*\^\s*(?:\(\s*([+-]?\d+)\s*\)|\{\s*([+-]?\d+)\s*\}|([+-]?\d+))$/
  );
  if (mulMatch) {
    const mantissaNum = Number(mulMatch[1]);
    const expStr = mulMatch[2] ?? mulMatch[3] ?? mulMatch[4];
    const exp = parseInt(expStr, 10);
    if (Number.isFinite(mantissaNum) && Number.isInteger(exp)) {
      return { mantissa: mulMatch[1].replace(/^\+/, ''), exp };
    }
    return null;
  }

  // 3. Standalone power of 10: 10^8, -10^-31, 10^{23}
  const powOnlyMatch = s.match(
    /^([+-])?\s*10\s*\^\s*(?:\(\s*([+-]?\d+)\s*\)|\{\s*([+-]?\d+)\s*\}|([+-]?\d+))$/
  );
  if (powOnlyMatch) {
    const sign = powOnlyMatch[1] === '-' ? '-' : '';
    const expStr = powOnlyMatch[2] ?? powOnlyMatch[3] ?? powOnlyMatch[4];
    const exp = parseInt(expStr, 10);
    if (Number.isInteger(exp)) {
      return { mantissa: `${sign}1`, exp };
    }
  }

  return null;
}

/**
 * Parses any user numeric input including plain numbers, Indonesian decimal commas,
 * e-notation (`3e8`, `9.11e-31`), and explicit `×10^` forms (`3*10^8`, `9.11×10^-31`, `3×10⁸`).
 */
export function parseScientificInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const explicit = extractExplicitScientificNotation(trimmed);
  if (explicit) {
    const combined = Number(`${cleanMantissaText(explicit.mantissa)}e${explicit.exp}`);
    return Number.isFinite(combined) ? combined : null;
  }

  const normalized = trimmed.replace(/−/g, '-').replace(/,/g, '.');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return null;
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses or decomposes a numeric string into `{ mantissa, exp }` for the `×10ⁿ` input controls.
 * For example: `'300000000'` -> `{ mantissa: '3', exp: 8 }`, `'0.001'` -> `{ mantissa: '1', exp: -3 }`.
 */
export function parseScientificParts(raw: string): ScientificParts | null {
  const explicit = extractExplicitScientificNotation(raw);
  if (explicit) return explicit;

  const num = parseScientificInput(raw);
  if (num === null) return null;
  if (num === 0) return { mantissa: '0', exp: 0 };

  const expStr = Number(num.toPrecision(12)).toExponential();
  const match = expStr.match(/^(-?\d+(?:\.\d+)?)e([+-]?\d+)$/);
  if (!match) return null;
  return {
    mantissa: match[1],
    exp: parseInt(match[2], 10),
  };
}

/**
 * Builds a canonical numeric string from mantissa and integer exponent inputs.
 * Example: `('9.11', '-31')` -> `'9.11e-31'`, `('3', '0')` -> `'3'`.
 */
export function composeScientificString(mantissaRaw: string, expRaw: string): string {
  const mantissa = mantissaRaw.trim().replace(/−/g, '-').replace(/,/g, '.');
  if (!mantissa) return '';
  const expTrim = expRaw.trim().replace(/−/g, '-');
  if (!expTrim || expTrim === '-' || expTrim === '+') return mantissa;
  const expNum = parseInt(expTrim, 10);
  if (!Number.isInteger(expNum) || expNum === 0) return mantissa;
  return `${mantissa}e${expNum}`;
}

export type NotationMode = 'auto' | 'scientific';

/**
 * Normalizes a ScientificParts value into standard scientific form (baku: 1 <= |a| < 10)
 * with an integer exponent, returning whether normalization changed it.
 */
export function normalizeToBakuParts(parts: ScientificParts): {
  mantissa: string;
  exp: number;
  changed: boolean;
} {
  const m = Number(parts.mantissa.replace(',', '.'));
  if (!Number.isFinite(m) || m === 0) {
    return { mantissa: '0', exp: 0, changed: m === 0 && parts.exp !== 0 };
  }
  const abs = Math.abs(m);
  if (abs >= 1 && abs < 10) {
    const cleaned = String(Number(m.toPrecision(12)));
    return { mantissa: cleaned, exp: parts.exp, changed: false };
  }
  const expStr = Number(m.toPrecision(12)).toExponential();
  const match = expStr.match(/^(-?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/);
  if (!match) {
    return { mantissa: parts.mantissa, exp: parts.exp, changed: false };
  }
  const nextMantissa = String(Number(match[1]));
  const nextExp = parts.exp + Number(match[2]);
  return {
    mantissa: nextMantissa,
    exp: nextExp,
    changed: nextMantissa !== parts.mantissa || nextExp !== parts.exp,
  };
}

export function formatScientificPartsUnicode(parts: ScientificParts): string {
  if (parts.exp === 0) return parts.mantissa;
  return `${parts.mantissa} × 10${toUnicodeSuperscript(parts.exp)}`;
}

export function formatScientificPartsLatex(parts: ScientificParts): string {
  if (parts.exp === 0) return parts.mantissa;
  return `${parts.mantissa} \\times 10^{${parts.exp}}`;
}

/**
 * Formats exponential strings like `'8.199e-14'` into `'8.199 × 10⁻¹⁴'` for display.
 * Leaves ordinary decimal strings unchanged.
 */
export function formatScientificUnicode(formatted: string): string {
  if (!formatted) return formatted;
  return formatted.replace(
    /(-?\d+(?:\.\d+)?)[eE]([+-]?\d+)/g,
    (_full, mantissa: string, exp: string) =>
      `${mantissa} × 10${toUnicodeSuperscript(exp)}`
  );
}

export function formatNumericResult(num: number, mode: NotationMode = 'auto'): string {
  if (!Number.isFinite(num)) {
    if (Number.isNaN(num)) return 'Tak Terdefinisi';
    return num > 0 ? '∞' : '-∞';
  }

  if (num === 0 || Math.abs(num) < 1e-300) {
    return '0';
  }

  const abs = Math.abs(num);
  if (mode === 'scientific') {
    if (abs >= 1 && abs < 10) {
      return String(Number(num.toPrecision(12)));
    }
    return Number(num.toPrecision(10)).toExponential().replace('e+', 'e');
  }

  if (abs >= 1e12 || (abs > 0 && abs < 1e-6)) {
    return Number(num.toPrecision(10)).toExponential().replace('e+', 'e');
  }

  const cleaned = Number(num.toPrecision(12));
  return String(cleaned);
}

export function evaluateExpression(
  rawExpression: string,
  variables: Record<string, number> = {},
  angleUnit: AngleUnit = 'deg',
  lastAnswer?: number
): EvaluationResult {
  const normalized = normalizeExpression(rawExpression);
  if (!normalized) {
    return { ok: false, formatted: '—', error: 'Masukkan ekspresi atau nilai.' };
  }

  try {
    const compiled = math.compile(normalized);
    const scope = createEvaluationScope(variables, angleUnit, lastAnswer);
    const rawResult = compiled.evaluate(scope);

    if (typeof rawResult === 'number') {
      if (Number.isNaN(rawResult)) {
        return {
          ok: false,
          formatted: 'Error',
          error: 'Hasil tidak terdefinisi (NaN). Periksa domain fungsi.',
        };
      }
      if (!Number.isFinite(rawResult)) {
        return {
          ok: false,
          formatted: rawResult > 0 ? '∞' : '-∞',
          error: 'Pembagian dengan nol atau nilai tak hingga.',
        };
      }
      return {
        ok: true,
        value: rawResult,
        formatted: formatNumericResult(rawResult),
      };
    }

    if (typeof rawResult === 'boolean') {
      return {
        ok: true,
        formatted: rawResult ? 'Benar' : 'Salah',
      };
    }

    if (rawResult && typeof rawResult.toString === 'function') {
      return {
        ok: true,
        formatted: math.format(rawResult, { precision: 10 }),
      };
    }

    return { ok: false, formatted: '—', error: 'Tipe hasil tidak didukung.' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Kesalahan evaluasi.';
    return {
      ok: false,
      formatted: '—',
      error: translateMathError(message),
    };
  }
}

/**
 * Solves an equation `LHS = RHS` for any target variable `targetVar`,
 * given numeric values for all other variables.
 * Uses direct evaluation when `targetVar` is isolated on one side, and falls back to
 * multi-seed damped Newton-Raphson + bracketed bisection for general scientific equations.
 */
export function solveEquation(
  rawEquation: string,
  knownVariables: Record<string, number>,
  targetVar: string,
  angleUnit: AngleUnit = 'deg',
  preferredSeed?: number
): EvaluationResult {
  const validation = validateExpression(rawEquation);
  if (!validation.valid) {
    return { ok: false, formatted: '—', error: validation.error };
  }

  if (!validation.isEquation || !validation.lhs || !validation.rhs) {
    return evaluateExpression(rawEquation, knownVariables, angleUnit);
  }

  const lhsStr = validation.lhs;
  const rhsStr = validation.rhs;

  try {
    const lhsNode = math.parse(lhsStr);
    const rhsNode = math.parse(rhsStr);
    const lhsVars = extractVariablesFromNode(lhsNode);
    const rhsVars = extractVariablesFromNode(rhsNode);

    // Direct isolated fast-paths (exact evaluation, zero iteration needed)
    if (
      lhsNode.type === 'SymbolNode' &&
      (lhsNode as unknown as { name: string }).name === targetVar &&
      !rhsVars.includes(targetVar)
    ) {
      return evaluateExpression(rhsStr, knownVariables, angleUnit);
    }

    if (
      rhsNode.type === 'SymbolNode' &&
      (rhsNode as unknown as { name: string }).name === targetVar &&
      !lhsVars.includes(targetVar)
    ) {
      return evaluateExpression(lhsStr, knownVariables, angleUnit);
    }

    const lhsCompiled = math.compile(lhsStr);
    const rhsCompiled = math.compile(rhsStr);

    const evalSides = (x: number): { diff: number; scale: number } | null => {
      const scope = createEvaluationScope({ ...knownVariables, [targetVar]: x }, angleUnit);
      const l = lhsCompiled.evaluate(scope);
      const r = rhsCompiled.evaluate(scope);
      if (typeof l !== 'number' || typeof r !== 'number') return null;
      if (!Number.isFinite(l) || !Number.isFinite(r)) return null;
      const maxSide = Math.max(Math.abs(l), Math.abs(r));
      return {
        diff: l - r,
        scale: maxSide > 0 ? maxSide : 1,
      };
    };

    const seed =
      typeof preferredSeed === 'number' && Number.isFinite(preferredSeed)
        ? preferredSeed
        : 1;

    const candidates: number[] = [];
    const addCandidate = (val: number) => {
      if (!Number.isFinite(val)) return;
      if (!candidates.some((c) => Math.abs(c - val) <= 1e-7 * Math.max(1, Math.abs(val)))) {
        candidates.push(val);
      }
    };

    // 1. Multi-seed damped Newton-Raphson
    const seeds = [seed, 1, 10, 0.1, 100, 0.01, 45, 0, -1, -10];
    for (const s of seeds) {
      let x = s;
      for (let iter = 0; iter < 50; iter++) {
        const cur = evalSides(x);
        if (!cur) break;
        if (Math.abs(cur.diff) <= 1e-11 * cur.scale) {
          addCandidate(x);
          break;
        }

        const h = 1e-6 * Math.max(1, Math.abs(x));
        const plus = evalSides(x + h);
        const minus = evalSides(x - h);
        let deriv: number | null = null;
        if (plus && minus) {
          deriv = (plus.diff - minus.diff) / (2 * h);
        } else if (plus) {
          deriv = (plus.diff - cur.diff) / h;
        } else if (minus) {
          deriv = (cur.diff - minus.diff) / h;
        }

        if (deriv === null || !Number.isFinite(deriv) || Math.abs(deriv) < 1e-300) {
          break;
        }

        const rawStep = cur.diff / deriv;
        let alpha = 1;
        let accepted = false;
        while (alpha >= 1 / 256) {
          const nextX = x - alpha * rawStep;
          const nextEval = evalSides(nextX);
          if (nextEval && Math.abs(nextEval.diff) < Math.abs(cur.diff) * 1.5) {
            x = nextX;
            accepted = true;
            break;
          }
          alpha *= 0.5;
        }
        if (!accepted) break;
      }
    }

    // 2. Bracketed scan + bisection for robustness (trig, roots, non-monotonic curves)
    const scanGrid = [
      -1e6, -1e4, -1e3, -100, -50, -20, -10, -5, -2, -1, -0.5, -0.1, -1e-3, -1e-6,
      0,
      1e-6, 1e-4, 1e-3, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 75, 90,
      100, 150, 200, 500, 1e3, 1e4, 1e5, 1e6, 1e8,
    ];
    if (Number.isFinite(seed) && seed !== 0) {
      scanGrid.push(seed * 0.5, seed * 0.9, seed, seed * 1.1, seed * 2);
    }
    const sortedGrid = Array.from(new Set(scanGrid)).sort((a, b) => a - b);

    for (let i = 0; i < sortedGrid.length - 1; i++) {
      const a = sortedGrid[i];
      const b = sortedGrid[i + 1];
      const fa = evalSides(a);
      const fb = evalSides(b);
      if (!fa || !fb) continue;

      if (Math.abs(fa.diff) <= 1e-10 * fa.scale) {
        addCandidate(a);
        continue;
      }

      if ((fa.diff < 0 && fb.diff > 0) || (fa.diff > 0 && fb.diff < 0)) {
        let lo = a;
        let hi = b;
        let fLo = fa.diff;
        for (let iter = 0; iter < 64; iter++) {
          const mid = 0.5 * (lo + hi);
          const fm = evalSides(mid);
          if (!fm) break;
          if (Math.abs(fm.diff) <= 1e-11 * fm.scale || Math.abs(hi - lo) <= 1e-12 * Math.max(1, Math.abs(mid))) {
            if (Math.abs(fm.diff) <= 1e-5 * fm.scale) {
              addCandidate(mid);
            }
            break;
          }
          if ((fLo < 0 && fm.diff < 0) || (fLo > 0 && fm.diff > 0)) {
            lo = mid;
            fLo = fm.diff;
          } else {
            hi = mid;
          }
        }
      }
    }

    if (candidates.length === 0) {
      return {
        ok: false,
        formatted: '—',
        error: `Tidak ada solusi real untuk "${targetVar}" dengan nilai masukan saat ini.`,
      };
    }

    // Prefer non-negative physical solution if seed >= 0, and closest to seed
    const pool =
      seed >= 0 && candidates.some((c) => c >= 0)
        ? candidates.filter((c) => c >= 0)
        : candidates;

    pool.sort((x1, x2) => Math.abs(x1 - seed) - Math.abs(x2 - seed));
    const best = pool[0];

    return {
      ok: true,
      value: best,
      formatted: formatNumericResult(best),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menyelesaikan persamaan.';
    return {
      ok: false,
      formatted: '—',
      error: translateMathError(message),
    };
  }
}

export interface RenameVariableResult {
  ok: boolean;
  expression?: string;
  newName?: string;
  error?: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Safely renames a variable identifier inside a normalized/raw formula expression
 * without touching function names, reserved constants, or substrings inside other identifiers.
 */
export function renameVariableInExpression(
  rawExpression: string,
  oldName: string,
  newRawName: string,
  options?: ExpressionParseOptions
): RenameVariableResult {
  const newName = sanitizeVariableIdentifier(newRawName);
  if (!newName) {
    return {
      ok: false,
      error: 'Nama simbol variabel tidak valid (gunakan huruf, angka, atau simbol khusus seperti [Ek], [pH], [H^+]).',
    };
  }
  if (isReservedMathSymbol(newName)) {
    return {
      ok: false,
      error: `"${newName}" sudah dipakai fungsi atau konstanta bawaan.`,
    };
  }
  if (newName === oldName) {
    return { ok: true, expression: rawExpression, newName };
  }

  const currentValidation = validateExpression(rawExpression, options);
  if (!currentValidation.valid) {
    return {
      ok: false,
      error: 'Perbaiki sintaks rumus terlebih dahulu sebelum mengganti simbol variabel.',
    };
  }
  if (!currentValidation.variables.includes(oldName)) {
    return {
      ok: false,
      error: `Variabel "${oldName}" tidak ditemukan di dalam rumus.`,
    };
  }
  if (currentValidation.variables.includes(newName)) {
    return {
      ok: false,
      error: `Simbol "${newName}" sudah digunakan di rumus ini.`,
    };
  }

  const source = currentValidation.normalized;
  const pattern = new RegExp(`(?<![a-zA-Z0-9_])${escapeRegExp(oldName)}(?![a-zA-Z0-9_])(?!\\s*\\()`, 'g');
  const nextExpr = source.replace(pattern, newName);

  const nextValidation = validateExpression(nextExpr);
  if (
    !nextValidation.valid ||
    nextValidation.variables.includes(oldName) ||
    !nextValidation.variables.includes(newName)
  ) {
    // Fallback to AST-based rename when boundary replacement encounters an unusual syntax form
    const transformSide = (side: string): string => {
      const parsed = math.parse(side);
      const transformed = parsed.transform((node, _path, parent) => {
        if (
          node.type === 'SymbolNode' &&
          (node as unknown as { name: string }).name === oldName &&
          !(parent && parent.type === 'FunctionNode' && (parent as unknown as { fn: MathNode }).fn === node)
        ) {
          return new math.SymbolNode(newName);
        }
        return node;
      });
      return transformed.toString();
    };

    const astExpr = currentValidation.isEquation
      ? `${transformSide(currentValidation.lhs!)} = ${transformSide(currentValidation.rhs!)}`
      : transformSide(currentValidation.rhs!);

    const astCheck = validateExpression(astExpr);
    if (!astCheck.valid) {
      return {
        ok: false,
        error: astCheck.error || 'Gagal mengganti simbol variabel di dalam rumus.',
      };
    }
    return { ok: true, expression: astCheck.normalized, newName };
  }

  return { ok: true, expression: nextExpr, newName };
}

export const SYNTAX_SNIPPETS = [
  { label: 'sin(x)', insert: 'sin()', cursorOffset: 1, hint: 'Sinus' },
  { label: 'cos(x)', insert: 'cos()', cursorOffset: 1, hint: 'Kosinus' },
  { label: 'tan(x)', insert: 'tan()', cursorOffset: 1, hint: 'Tangen' },
  { label: 'sqrt(x)', insert: 'sqrt()', cursorOffset: 1, hint: 'Akar kuadrat' },
  { label: 'x^y', insert: '^', cursorOffset: 0, hint: 'Pangkat' },
  { label: 'ln(x)', insert: 'ln()', cursorOffset: 1, hint: 'Logaritma natural' },
  { label: 'log(x)', insert: 'log()', cursorOffset: 1, hint: 'Logaritma basis 10' },
  { label: 'exp(x)', insert: 'exp()', cursorOffset: 1, hint: 'Eksponensial e^x' },
  { label: 'abs(x)', insert: 'abs()', cursorOffset: 1, hint: 'Nilai mutlak' },
  { label: 'pi', insert: 'pi', cursorOffset: 0, hint: 'Konstanta π (3.14159...)' },
  { label: 'e', insert: 'e', cursorOffset: 0, hint: 'Konstanta Euler (2.71828...)' },
  { label: 'factorial(n)', insert: 'factorial()', cursorOffset: 1, hint: 'Faktorial n!' },
] as const;
