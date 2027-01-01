import { create, all, type MathNode } from 'mathjs';

const mathParser = create(all, {
  number: 'number',
  precision: 14,
});

const GREEK_TO_LATEX: Record<string, string> = {
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  epsilon: '\\epsilon',
  zeta: '\\zeta',
  eta: '\\eta',
  theta: '\\theta',
  iota: '\\iota',
  kappa: '\\kappa',
  lambda: '\\lambda',
  mu: '\\mu',
  nu: '\\nu',
  xi: '\\xi',
  rho: '\\rho',
  sigma: '\\sigma',
  tau: '\\tau',
  upsilon: '\\upsilon',
  phi: '\\phi',
  chi: '\\chi',
  psi: '\\psi',
  omega: '\\omega',
  Gamma: '\\Gamma',
  Delta: '\\Delta',
  Theta: '\\Theta',
  Lambda: '\\Lambda',
  Xi: '\\Xi',
  Pi: '\\Pi',
  Sigma: '\\Sigma',
  Upsilon: '\\Upsilon',
  Phi: '\\Phi',
  Psi: '\\Psi',
  Omega: '\\Omega',
};

const LATEX_GREEK_TO_IDENT: Record<string, string> = Object.fromEntries(
  Object.entries(GREEK_TO_LATEX).map(([ident, cmd]) => [cmd.slice(1), ident])
);
LATEX_GREEK_TO_IDENT.varepsilon = 'epsilon';
LATEX_GREEK_TO_IDENT.vartheta = 'theta';
LATEX_GREEK_TO_IDENT.varphi = 'phi';
LATEX_GREEK_TO_IDENT.varrho = 'rho';
LATEX_GREEK_TO_IDENT.varsigma = 'sigma';

const KNOWN_MATHJS_FUNCTIONS = [
  'factorial',
  'nthRoot',
  'atan2',
  'asinh',
  'acosh',
  'atanh',
  'log10',
  'log2',
  'round',
  'floor',
  'sqrt',
  'cbrt',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'ceil',
  'sign',
  'mean',
  'std',
  'sin',
  'cos',
  'tan',
  'csc',
  'sec',
  'cot',
  'exp',
  'abs',
  'pow',
  'mod',
  'min',
  'max',
  'log',
  'ln',
];

const KNOWN_CONSTANTS = ['Infinity', 'Ans', 'phi', 'tau', 'pi'];

const LATEX_FN_MAP: Record<string, string> = {
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  csc: 'csc',
  sec: 'sec',
  cot: 'cot',
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  asin: 'asin',
  acos: 'acos',
  atan: 'atan',
  sinh: 'sinh',
  cosh: 'cosh',
  tanh: 'tanh',
  asinh: 'asinh',
  acosh: 'acosh',
  atanh: 'atanh',
  ln: 'ln',
  log: 'log',
  log10: 'log10',
  log2: 'log2',
  exp: 'exp',
  sqrt: 'sqrt',
  cbrt: 'cbrt',
  abs: 'abs',
  floor: 'floor',
  ceil: 'ceil',
  round: 'round',
  min: 'min',
  max: 'max',
  factorial: 'factorial',
  nthRoot: 'nthRoot',
};

const CHEM_SUPERSCRIPT_DIGITS: Record<string, string> = {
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
};

const CHEM_SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
};

const CHEM_SUPERSCRIPT_TO_ASCII: Record<string, string> = {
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
  '⁺': '+',
  '⁻': '-',
};

const CHEM_SUBSCRIPT_TO_ASCII: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
};

const NON_ION_RESERVED_ATOMS = new Set([
  'sin', 'cos', 'tan', 'csc', 'sec', 'cot',
  'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'ln', 'log', 'log10', 'log2', 'exp',
  'sqrt', 'cbrt', 'nthRoot', 'abs', 'pow', 'mod',
  'round', 'ceil', 'floor', 'sign', 'factorial', 'gamma',
  'min', 'max', 'mean', 'median', 'std',
  'Infinity', 'NaN', 'true', 'false', 'Ans',
]);

interface ChemicalIdentifierMeta {
  isConc: boolean;
  species: string;
  chargeDigits: string;
  chargeSign: '+' | '-' | null;
}

function parseChemicalIdentifierMeta(name: string): ChemicalIdentifierMeta | null {
  let isConc = false;
  let body = name;
  if (body.startsWith('conc_') && body.length > 5) {
    isConc = true;
    body = body.slice(5);
  }

  let chargeDigits = '';
  let chargeSign: '+' | '-' | null = null;
  const chargeMatch = body.match(/^(.+)_(\d*)(plus|minus)$/);
  if (chargeMatch) {
    body = chargeMatch[1];
    chargeDigits = chargeMatch[2] || '';
    chargeSign = chargeMatch[3] === 'plus' ? '+' : '-';
  }

  if (!isConc && chargeSign === null) {
    return null;
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(body)) {
    return null;
  }

  return {
    isConc,
    species: body,
    chargeDigits,
    chargeSign,
  };
}

function formatSpeciesLatex(species: string): string {
  // Format segments like "H_3O" -> "\mathrm{H}_{3}\mathrm{O}", "SO_4" -> "\mathrm{SO}_{4}", "H" -> "H"
  if (!species.includes('_') && species.length === 1) {
    return species;
  }
  if (!species.includes('_')) {
    return `\\mathrm{${species}}`;
  }
  const parts = species.split('_');
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    const match = part.match(/^(\d+)([a-zA-Z]*)$/);
    if (i > 0 && match) {
      out += `_{${match[1]}}`;
      if (match[2]) {
        out += match[2].length === 1 ? match[2] : `\\mathrm{${match[2]}}`;
      }
    } else if (i > 0) {
      out += `_{${part}}`;
    } else {
      out += part.length === 1 ? part : `\\mathrm{${part}}`;
    }
  }
  return out;
}

function formatSpeciesUnicode(species: string): string {
  const parts = species.split('_');
  if (parts.length === 1) return species;
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    const match = part.match(/^(\d+)([a-zA-Z]*)$/);
    if (match) {
      const subDigits = match[1]
        .split('')
        .map((d) => CHEM_SUBSCRIPT_DIGITS[d] ?? d)
        .join('');
      out += subDigits + (match[2] || '');
    } else {
      out += `_${part}`;
    }
  }
  return out;
}

/**
 * Formats an internal variable identifier into user-friendly Unicode notation
 * for chemical ions and concentrations (e.g. `conc_H_plus` -> `[H⁺]`, `OH_minus` -> `OH⁻`).
 * Leaves ordinary identifiers (e.g. `x`, `v_0`, `Ek`) unchanged.
 */
export function formatVariableDisplay(name: string): string {
  const meta = parseChemicalIdentifierMeta(name);
  if (!meta) return name;

  const baseText = formatSpeciesUnicode(meta.species);
  const chargeText = meta.chargeSign
    ? meta.chargeDigits
        .split('')
        .map((d) => CHEM_SUPERSCRIPT_DIGITS[d] ?? d)
        .join('') + (meta.chargeSign === '+' ? '⁺' : '⁻')
    : '';
  const combined = `${baseText}${chargeText}`;
  return meta.isConc ? `[${combined}]` : combined;
}

/**
 * Formats an expression string so internal chemical/ion variable identifiers display
 * cleanly (e.g. `pH = -log(conc_H_plus)` -> `pH = -log([H⁺])`).
 */
export function formatExpressionDisplay(rawExpression: string): string {
  if (!rawExpression) return rawExpression;
  return rawExpression.replace(
    /\b(conc_[a-zA-Z][a-zA-Z0-9_]*|[a-zA-Z][a-zA-Z0-9_]*_\d*(?:plus|minus))\b/g,
    (token) => formatVariableDisplay(token)
  );
}

function normalizeUnicodeScriptsForSpecies(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (CHEM_SUBSCRIPT_TO_ASCII[ch]) {
      let digits = '';
      while (i < raw.length && CHEM_SUBSCRIPT_TO_ASCII[raw[i]]) {
        digits += CHEM_SUBSCRIPT_TO_ASCII[raw[i]];
        i++;
      }
      i--;
      out += `_${digits}`;
      continue;
    }
    if (CHEM_SUPERSCRIPT_TO_ASCII[ch]) {
      let sup = '';
      while (i < raw.length && CHEM_SUPERSCRIPT_TO_ASCII[raw[i]]) {
        sup += CHEM_SUPERSCRIPT_TO_ASCII[raw[i]];
        i++;
      }
      i--;
      out += `^{${sup}}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function parseIonChargeRaw(raw: string): { digits: string; sign: 'plus' | 'minus' } | null {
  let s = raw.trim();
  // Unwrap simple LaTeX text/font wrappers around charge symbols
  for (let pass = 0; pass < 3; pass++) {
    const m = s.match(/^\\(?:mathrm|text|mathit|textbf|textit|operatorname)\{([^{}]*)\}$/);
    if (m) {
      s = m[1].trim();
      continue;
    }
    if (s.startsWith('{') && s.endsWith('}')) {
      s = s.slice(1, -1).trim();
      continue;
    }
    break;
  }
  s = normalizeUnicodeScriptsForSpecies(s)
    .replace(/\^\{\s*([^{}]*)\s*\}/g, '$1')
    .replace(/\s+/g, '');

  const match = s.match(/^(\d*)([+\-−])$/);
  if (!match) return null;
  const digits = match[1] || '';
  const sign = match[2] === '+' ? 'plus' : 'minus';
  return { digits, sign };
}

function insertSubscriptUnderscores(species: string): string {
  // Turn inline element digits like "SO4" -> "SO_4", "H3O" -> "H_3O" without doubling existing underscores
  return species.replace(/([a-zA-Z])(\d+)/g, '$1_$2').replace(/_+/g, '_').replace(/_$/, '');
}

/**
 * Parses a plain text or MathLive-like chemical ion / concentration input into
 * a valid ASCII mathjs identifier (e.g. `[H^+]` -> `conc_H_plus`, `OH⁻` -> `OH_minus`).
 * Returns `null` if input is not a chemical bracket or ion charge token.
 */
export function tryParseChemicalIdentifierInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isBracketed =
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('\\left[') && trimmed.endsWith('\\right]'));

  if (isBracketed) {
    const inner = trimmed.startsWith('\\left[')
      ? trimmed.slice(6, -7)
      : trimmed.slice(1, -1);
    return tryParseChemicalBracketLatex(inner);
  }

  // Unbracketed ion charge like H^+, H^{+}, OH^-, Ca^{2+}, H⁺, OH⁻
  const normalized = normalizeUnicodeScriptsForSpecies(trimmed).replace(/\s+/g, '');
  const m = normalized.match(/^([a-zA-Z][a-zA-Z0-9_]*)\^(?:\{(\d*)([+\-−])\}|(\d*)([+\-−]))$/);
  if (!m) return null;
  const base = insertSubscriptUnderscores(m[1]);
  if (NON_ION_RESERVED_ATOMS.has(base)) return null;
  const digits = m[2] ?? m[4] ?? '';
  const signChar = m[3] ?? m[5];
  const sign = signChar === '+' ? 'plus' : 'minus';
  return `${base}_${digits}${sign}`;
}

/**
 * Returns true if an internal variable identifier uses chemical concentration/ion encoding
 * (e.g. `conc_H_plus`, `conc_HA`, `OH_minus`).
 */
export function isChemicalVariableIdentifier(name: string): boolean {
  return parseChemicalIdentifierMeta(name) !== null;
}

/**
 * Returns true if an expression string contains any encoded chemical variable identifier.
 */
export function hasChemicalNotationVariables(rawExpression: string): boolean {
  if (!rawExpression) return false;
  const matches = rawExpression.match(
    /\b(conc_[a-zA-Z][a-zA-Z0-9_]*|[a-zA-Z][a-zA-Z0-9_]*_\d*(?:plus|minus))\b/g
  );
  if (!matches) return false;
  return matches.some((token) => parseChemicalIdentifierMeta(token) !== null);
}

/**
 * Preprocesses plain-text expressions for bracket handling and (when `chemistryMode` is enabled)
 * chemical concentration brackets (`[H^+]`, `[OH^-]`, `[HA]`) and ion charges (`H^+`, `OH⁻`).
 * When `chemistryMode` is false (default), ALL `[...]` brackets strictly become parentheses `(...)`.
 */
export function normalizeChemicalNotation(raw: string, chemistryMode = false): string {
  if (!raw) return raw;

  let out = raw;
  for (let i = 0; i < 6 && /\[[^[\]]+\]/.test(out); i++) {
    out = out.replace(/\[([^\[\]]+)\]/g, (_full, inner: string) => {
      if (chemistryMode) {
        const chem = tryParseChemicalBracketLatex(inner);
        if (chem) return chem;
      }
      return `(${inner})`;
    });
  }

  if (!chemistryMode) {
    return out;
  }

  // Convert unbracketed ion charges only in Chemistry Notation mode: H^+, H^{+}, OH^-, Ca^{2+}, H⁺, OH⁻
  // Do NOT match `x^+2` or `x^+y` (thanks to `(?!\w)` when unbraced) or `x^{-2}` (sign before digits).
  out = out.replace(
    /(?<![a-zA-Z0-9_(])([a-zA-Z][a-zA-Z0-9_]*)(?:\^\{(\d*)([+\-−])\}|\^(\d*)([+\-−])(?![a-zA-Z0-9_])|([⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻]))/g,
    (full, base: string, bDigits?: string, bSign?: string, uDigits?: string, uSign?: string, supDigits?: string, supSign?: string) => {
      if (NON_ION_RESERVED_ATOMS.has(base)) return full;
      const digits =
        bDigits !== undefined
          ? bDigits
          : uDigits !== undefined
            ? uDigits
            : (supDigits || '')
                .split('')
                .map((d) => CHEM_SUPERSCRIPT_TO_ASCII[d] ?? d)
                .join('');
      const rawSign = bSign ?? uSign ?? (supSign === '⁺' ? '+' : '-');
      const sign = rawSign === '+' ? 'plus' : 'minus';
      return `${insertSubscriptUnderscores(base)}_${digits}${sign}`;
    }
  );

  return out;
}

function symbolToLatex(name: string): string {
  const chemMeta = parseChemicalIdentifierMeta(name);
  if (chemMeta) {
    const baseTex = formatSpeciesLatex(chemMeta.species);
    const chargeTex = chemMeta.chargeSign
      ? `^{${chemMeta.chargeDigits}${chemMeta.chargeSign}}`
      : '';
    const inner = `${baseTex}${chargeTex}`;
    return chemMeta.isConc ? `\\left[${inner}\\right]` : inner;
  }

  if (name === 'pi') return '\\pi';
  if (name === 'phi') return '\\phi';
  if (name === 'tau') return '\\tau';
  if (GREEK_TO_LATEX[name]) return GREEK_TO_LATEX[name];

  // Handle subscripted identifiers like v_0, x_1, E_k
  const subIdx = name.indexOf('_');
  if (subIdx > 0 && subIdx < name.length - 1) {
    const base = name.slice(0, subIdx);
    const sub = name.slice(subIdx + 1);
    const baseTex =
      base.length === 1
        ? base
        : GREEK_TO_LATEX[base] ?? `\\mathit{${base}}`;
    return `${baseTex}_{${sub.replace(/_/g, '')}}`;
  }

  if (name.length === 1) return name;
  return `\\mathit{${name}}`;
}

function getOperatorPrecedence(node: MathNode): number {
  if (node.type !== 'OperatorNode') return 100;
  const op = (node as unknown as { op: string; fn: string }).op;
  const fn = (node as unknown as { fn: string }).fn;
  if (op === '+' || op === '-') {
    return fn === 'unaryMinus' || fn === 'unaryPlus' ? 30 : 10;
  }
  if (op === '*' || op === '/' || op === 'mod') return 20;
  if (op === '^') return 40;
  return 100;
}

function astToLatex(
  node: MathNode,
  parentPrec = 0,
  notationMode: 'auto' | 'scientific' = 'auto',
  preservePlainNumber = false
): string {
  switch (node.type) {
    case 'ParenthesisNode': {
      const content = (node as unknown as { content: MathNode }).content;
      return `\\left(${astToLatex(content, 0, notationMode, preservePlainNumber)}\\right)`;
    }
    case 'ConstantNode': {
      const val = (node as unknown as { value: unknown }).value;
      if (typeof val === 'number' && Number.isFinite(val)) {
        const abs = Math.abs(val);
        const shouldSci =
          !preservePlainNumber &&
          (notationMode === 'scientific'
            ? abs >= 10 || (abs > 0 && abs < 1)
            : abs >= 1e12 || (abs > 0 && abs < 1e-6));
        const str = shouldSci
          ? Number(val.toPrecision(10)).toExponential().replace('e+', 'e')
          : String(val);
        const sciMatch = str.match(/^(-?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/);
        if (sciMatch) {
          const exp = sciMatch[2].replace(/^\+/, '');
          const tex = `${sciMatch[1]} \\times 10^{${exp}}`;
          return parentPrec >= 20 ? `\\left(${tex}\\right)` : tex;
        }
        return str;
      }
      return String(val);
    }
    case 'SymbolNode': {
      const name = (node as unknown as { name: string }).name;
      return symbolToLatex(name);
    }
    case 'OperatorNode': {
      const opNode = node as unknown as {
        op: string;
        fn: string;
        args: MathNode[];
      };
      const prec = getOperatorPrecedence(node);

      if (opNode.fn === 'unaryMinus' && opNode.args.length === 1) {
        const argTex = astToLatex(opNode.args[0], 30, notationMode, preservePlainNumber);
        const res = `-${argTex}`;
        return prec < parentPrec ? `\\left(${res}\\right)` : res;
      }
      if (opNode.fn === 'unaryPlus' && opNode.args.length === 1) {
        return astToLatex(opNode.args[0], 30, notationMode, preservePlainNumber);
      }

      if (opNode.args.length === 2) {
        const [left, right] = opNode.args;

        if (opNode.op === '/') {
          return `\\frac{${astToLatex(left, 0, notationMode)}}{${astToLatex(right, 0, notationMode)}}`;
        }

        if (opNode.op === '^') {
          let baseTex = astToLatex(left, 45, notationMode);
          if (left.type === 'OperatorNode') {
            baseTex = `\\left(${astToLatex(left, 0, notationMode)}\\right)`;
          }
          const expTex = astToLatex(right, 0, notationMode, true);
          return `{${baseTex}}^{${expTex}}`;
        }

        if (opNode.op === 'mod') {
          const res = `${astToLatex(left, 20, notationMode)} \\operatorname{mod} ${astToLatex(right, 21, notationMode)}`;
          return prec < parentPrec ? `\\left(${res}\\right)` : res;
        }

        if (opNode.op === '*') {
          const res = `${astToLatex(left, 20, notationMode)} \\cdot ${astToLatex(right, 20, notationMode)}`;
          return prec < parentPrec ? `\\left(${res}\\right)` : res;
        }

        if (opNode.op === '+') {
          const res = `${astToLatex(left, 10, notationMode)} + ${astToLatex(right, 10, notationMode)}`;
          return prec < parentPrec ? `\\left(${res}\\right)` : res;
        }

        if (opNode.op === '-') {
          const res = `${astToLatex(left, 10, notationMode)} - ${astToLatex(right, 15, notationMode)}`;
          return prec < parentPrec ? `\\left(${res}\\right)` : res;
        }
      }
      return node.toString();
    }
    case 'FunctionNode': {
      const fnNode = node as unknown as {
        fn: MathNode;
        args: MathNode[];
      };
      const fnName =
        fnNode.fn.type === 'SymbolNode'
          ? (fnNode.fn as unknown as { name: string }).name
          : fnNode.fn.toString();
      const argsTex = fnNode.args.map((a) => astToLatex(a, 0, notationMode));

      if (fnName === 'sqrt' && argsTex.length === 1) {
        return `\\sqrt{${argsTex[0]}}`;
      }
      if (fnName === 'cbrt' && argsTex.length === 1) {
        return `\\sqrt[3]{${argsTex[0]}}`;
      }
      if (fnName === 'nthRoot' && argsTex.length === 2) {
        return `\\sqrt[${argsTex[1]}]{${argsTex[0]}}`;
      }
      if (fnName === 'abs' && argsTex.length === 1) {
        return `\\left|${argsTex[0]}\\right|`;
      }
      if (fnName === 'factorial' && argsTex.length === 1) {
        const inner = fnNode.args[0];
        if (inner.type === 'OperatorNode' || inner.type === 'ParenthesisNode') {
          return `\\left(${astToLatex(inner, 0, notationMode)}\\right)!`;
        }
        return `${argsTex[0]}!`;
      }
      if (fnName === 'exp' && argsTex.length === 1) {
        return `e^{${argsTex[0]}}`;
      }
      if (fnName === 'log2' && argsTex.length === 1) {
        return `\\log_{2}\\left(${argsTex[0]}\\right)`;
      }
      if (fnName === 'log' && argsTex.length === 2) {
        return `\\log_{${argsTex[1]}}\\left(${argsTex[0]}\\right)`;
      }
      if (fnName === 'asin' && argsTex.length === 1) {
        return `\\arcsin\\left(${argsTex[0]}\\right)`;
      }
      if (fnName === 'acos' && argsTex.length === 1) {
        return `\\arccos\\left(${argsTex[0]}\\right)`;
      }
      if (fnName === 'atan' && argsTex.length === 1) {
        return `\\arctan\\left(${argsTex[0]}\\right)`;
      }
      if (
        ['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'csc', 'sec', 'cot'].includes(
          fnName
        )
      ) {
        return `\\${fnName}\\left(${argsTex.join(', ')}\\right)`;
      }
      return `\\operatorname{${fnName}}\\left(${argsTex.join(', ')}\\right)`;
    }
    default:
      return node.toString();
  }
}

export function variableToLatex(varName: string): string {
  return symbolToLatex(varName);
}

/**
 * Converts a mathjs expression or equation (`LHS = RHS`) into MathLive-compatible LaTeX.
 */
export function expressionToLatex(
  rawExpression: string,
  options?: { notationMode?: 'auto' | 'scientific' }
): string {
  const notationMode = options?.notationMode ?? 'auto';
  const trimmed = rawExpression.trim();
  if (!trimmed) return '';

  const convertSide = (side: string): string => {
    const clean = side
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/π/g, 'pi')
      .trim();
    if (!clean) return '';
    try {
      const node = mathParser.parse(clean);
      return astToLatex(node, 0, notationMode);
    } catch {
      return clean
        .replace(/\*/g, ' \\cdot ')
        .replace(/\bpi\b/g, '\\pi');
    }
  };

  if (trimmed.includes('=')) {
    const parts = trimmed.split('=');
    return parts.map((p) => convertSide(p)).join(' = ');
  }

  return convertSide(trimmed);
}

// ============================================================================
// LaTeX -> mathjs recursive parser
// ============================================================================

interface Cursor {
  src: string;
  pos: number;
}

function skipSpaces(c: Cursor): void {
  while (c.pos < c.src.length) {
    if (/\s/.test(c.src[c.pos])) {
      c.pos++;
      continue;
    }
    if (
      c.src.startsWith('\\,', c.pos) ||
      c.src.startsWith('\\:', c.pos) ||
      c.src.startsWith('\\;', c.pos) ||
      c.src.startsWith('\\!', c.pos) ||
      c.src.startsWith('\\ ', c.pos) ||
      c.src.startsWith('\\quad', c.pos) ||
      c.src.startsWith('\\qquad', c.pos)
    ) {
      if (c.src.startsWith('\\qquad', c.pos)) c.pos += 6;
      else if (c.src.startsWith('\\quad', c.pos)) c.pos += 5;
      else c.pos += 2;
      continue;
    }
    break;
  }
}

function readBracedGroup(c: Cursor): string | null {
  skipSpaces(c);
  if (c.pos >= c.src.length || c.src[c.pos] !== '{') return null;
  c.pos++; // skip '{'
  let depth = 1;
  const start = c.pos;
  while (c.pos < c.src.length && depth > 0) {
    const ch = c.src[c.pos];
    if (ch === '\\' && c.pos + 1 < c.src.length) {
      c.pos += 2;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth > 0) c.pos++;
  }
  const content = c.src.slice(start, c.pos);
  if (c.pos < c.src.length && c.src[c.pos] === '}') c.pos++;
  return content;
}

function readBracketGroup(c: Cursor): string | null {
  skipSpaces(c);
  if (c.pos >= c.src.length || c.src[c.pos] !== '[') return null;
  c.pos++;
  let depth = 1;
  const start = c.pos;
  while (c.pos < c.src.length && depth > 0) {
    const ch = c.src[c.pos];
    if (ch === '\\' && c.pos + 1 < c.src.length) {
      c.pos += 2;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    if (depth > 0) c.pos++;
  }
  const content = c.src.slice(start, c.pos);
  if (c.pos < c.src.length && c.src[c.pos] === ']') c.pos++;
  return content;
}

function readCommandName(c: Cursor): string {
  // Assumes c.src[c.pos] === '\\'
  c.pos++;
  if (c.pos >= c.src.length) return '';
  if (!/[a-zA-Z]/.test(c.src[c.pos])) {
    return c.src[c.pos++];
  }
  const start = c.pos;
  while (c.pos < c.src.length && /[a-zA-Z]/.test(c.src[c.pos])) {
    c.pos++;
  }
  return c.src.slice(start, c.pos);
}

function sanitizeIdent(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleaned) return '';
  if (/^[0-9]/.test(cleaned)) return `v_${cleaned}`;
  return cleaned;
}

function readLatexArg(c: Cursor): string | null {
  skipSpaces(c);
  if (c.pos >= c.src.length) return null;

  if (c.src[c.pos] === '{') {
    return readBracedGroup(c);
  }

  if (c.src[c.pos] === '\\') {
    const cmdStart = c.pos;
    const cmd = readCommandName(c);
    if (!cmd) return null;

    if (cmd === 'placeholder') {
      readBracketGroup(c);
      readBracedGroup(c);
      return '';
    }

    if (cmd === 'left') {
      skipSpaces(c);
      if (c.src[c.pos] === '(') {
        c.pos = cmdStart;
        const inner = readParenthesizedRaw(c);
        return inner !== null ? `\\left(${inner}\\right)` : '';
      }
      if (c.src[c.pos] === '[') {
        c.pos = cmdStart;
        const inner = readSquareBracketGroupRaw(c);
        return inner !== null ? `\\left[${inner}\\right]` : '';
      }
      if (c.src[c.pos] === '|') {
        c.pos = cmdStart;
        const inner = readPipeGroupRaw(c);
        return inner !== null ? `\\left|${inner}\\right|` : '';
      }
      return `\\${cmd}`;
    }

    if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
      const a = readLatexArg(c) ?? '';
      const b = readLatexArg(c) ?? '';
      return `\\${cmd}{${a}}{${b}}`;
    }

    if (cmd === 'sqrt') {
      const idx = readBracketGroup(c);
      const rad = readLatexArg(c) ?? '';
      return idx !== null ? `\\sqrt[${idx}]{${rad}}` : `\\sqrt{${rad}}`;
    }

    if (
      cmd === 'mathit' ||
      cmd === 'mathrm' ||
      cmd === 'text' ||
      cmd === 'textbf' ||
      cmd === 'textit' ||
      cmd === 'operatorname'
    ) {
      const grp = readBracedGroup(c);
      return grp !== null ? `\\${cmd}{${grp}}` : `\\${cmd}`;
    }

    return `\\${cmd}`;
  }

  if (c.src[c.pos] === '[') {
    const inner = readSquareBracketGroupRaw(c);
    return inner !== null ? `[${inner}]` : null;
  }

  return c.src[c.pos++];
}

function readSubscriptRaw(c: Cursor): string | null {
  const saved = c.pos;
  skipSpaces(c);
  if (c.pos >= c.src.length || c.src[c.pos] !== '_') {
    c.pos = saved;
    return null;
  }
  c.pos++;
  skipSpaces(c);
  if (c.pos >= c.src.length) return null;
  if (c.src[c.pos] === '{') {
    return readBracedGroup(c);
  }
  if (c.src[c.pos] === '\\') {
    const cmd = readCommandName(c);
    if (cmd === 'placeholder') {
      readBracketGroup(c);
      readBracedGroup(c);
      return '';
    }
    return cmd;
  }
  return c.src[c.pos++];
}

function readPowerGroup(c: Cursor): string | null {
  const saved = c.pos;
  skipSpaces(c);
  if (c.pos >= c.src.length || c.src[c.pos] !== '^') {
    c.pos = saved;
    return null;
  }
  c.pos++;
  skipSpaces(c);
  if (c.pos >= c.src.length) return '';
  if (c.src[c.pos] === '{') {
    return readBracedGroup(c);
  }
  if (c.src[c.pos] === '\\') {
    const cmdStart = c.pos;
    const cmd = readCommandName(c);
    if (cmd === 'placeholder') {
      readBracketGroup(c);
      readBracedGroup(c);
      return '';
    }
    if (cmd === 'left') {
      c.pos = cmdStart;
      return readParenthesizedRaw(c);
    }
    return `\\${cmd}`;
  }
  return c.src[c.pos++];
}

function readParenthesizedRaw(c: Cursor): string | null {
  skipSpaces(c);
  let openType: 'plain' | 'left' | null = null;
  if (c.src.startsWith('\\left(', c.pos)) {
    c.pos += 6;
    openType = 'left';
  } else if (c.src[c.pos] === '(') {
    c.pos += 1;
    openType = 'plain';
  } else {
    return null;
  }

  let depth = 1;
  const start = c.pos;
  while (c.pos < c.src.length && depth > 0) {
    if (c.src.startsWith('\\left(', c.pos)) {
      depth++;
      c.pos += 6;
      continue;
    }
    if (c.src.startsWith('\\right)', c.pos)) {
      depth--;
      if (depth === 0) {
        const inner = c.src.slice(start, c.pos);
        c.pos += 7;
        return inner;
      }
      c.pos += 7;
      continue;
    }
    if (c.src[c.pos] === '(') depth++;
    else if (c.src[c.pos] === ')') {
      depth--;
      if (depth === 0) {
        const inner = c.src.slice(start, c.pos);
        c.pos++;
        return inner;
      }
    }
    c.pos++;
  }
  const inner = c.src.slice(start, c.pos);
  if (openType === 'left' && c.src.startsWith('\\right)', c.pos)) {
    c.pos += 7;
  }
  return inner;
}

function readPipeGroupRaw(c: Cursor): string | null {
  skipSpaces(c);
  if (!c.src.startsWith('\\left|', c.pos)) return null;
  c.pos += 6;
  let depth = 1;
  const start = c.pos;
  while (c.pos < c.src.length && depth > 0) {
    if (c.src.startsWith('\\left|', c.pos)) {
      depth++;
      c.pos += 6;
      continue;
    }
    if (c.src.startsWith('\\right|', c.pos)) {
      depth--;
      if (depth === 0) {
        const inner = c.src.slice(start, c.pos);
        c.pos += 7;
        return inner;
      }
      c.pos += 7;
      continue;
    }
    c.pos++;
  }
  return c.src.slice(start, c.pos);
}

function readSquareBracketGroupRaw(c: Cursor): string | null {
  skipSpaces(c);
  let openType: 'plain' | 'left' | null = null;
  if (c.src.startsWith('\\left[', c.pos)) {
    c.pos += 6;
    openType = 'left';
  } else if (c.src[c.pos] === '[') {
    c.pos += 1;
    openType = 'plain';
  } else {
    return null;
  }

  let depth = 1;
  const start = c.pos;
  while (c.pos < c.src.length && depth > 0) {
    if (c.src.startsWith('\\left[', c.pos)) {
      depth++;
      c.pos += 6;
      continue;
    }
    if (c.src.startsWith('\\right]', c.pos)) {
      depth--;
      if (depth === 0) {
        const inner = c.src.slice(start, c.pos);
        c.pos += 7;
        return inner;
      }
      c.pos += 7;
      continue;
    }
    if (c.src[c.pos] === '[') depth++;
    else if (c.src[c.pos] === ']') {
      depth--;
      if (depth === 0) {
        const inner = c.src.slice(start, c.pos);
        c.pos++;
        return inner;
      }
    }
    c.pos++;
  }
  const inner = c.src.slice(start, c.pos);
  if (openType === 'left' && c.src.startsWith('\\right]', c.pos)) {
    c.pos += 7;
  }
  return inner;
}

/**
 * Checks whether the contents inside square brackets `[...]` or `\left[...\right]`
 * represent a chemical concentration / ion species (e.g. `H^+`, `OH^-`, `Ca^{2+}`,
 * `SO_4^{2-}`, `H_3O^+`, `H+`, `OH-`, `A`, `HA`) rather than a math grouping expression.
 */
function tryParseChemicalBracketLatex(rawInner: string): string | null {
  const s = normalizeUnicodeScriptsForSpecies(rawInner).trim();
  if (!s) return null;

  const c: Cursor = { src: s, pos: 0 };
  let species = '';
  let chargeDigits = '';
  let chargeSign: 'plus' | 'minus' | null = null;

  while (c.pos < c.src.length) {
    skipSpaces(c);
    if (c.pos >= c.src.length) break;

    const ch = c.src[c.pos];

    if (c.src.startsWith('\\placeholder', c.pos)) {
      c.pos += 12;
      readBracketGroup(c);
      readBracedGroup(c);
      continue;
    }
    if (c.src.startsWith('\\displaystyle', c.pos)) {
      c.pos += 13;
      continue;
    }
    if (c.src.startsWith('\\textstyle', c.pos)) {
      c.pos += 10;
      continue;
    }

    if (ch === '\\') {
      const cmd = readCommandName(c);
      if (
        cmd === 'mathrm' ||
        cmd === 'mathit' ||
        cmd === 'text' ||
        cmd === 'textbf' ||
        cmd === 'textit'
      ) {
        const grp = readBracedGroup(c);
        if (!grp) return null;
        // Recursively validate only letters/digits/subscripts/trailing charge
        const subParsed = tryParseChemicalBracketLatex(grp);
        if (!subParsed) return null;
        const innerBody = subParsed.slice(5);
        const subCharge = innerBody.match(/^(.+)_(\d*)(plus|minus)$/);
        if (subCharge) {
          if (chargeSign !== null) return null;
          species += subCharge[1];
          chargeDigits = subCharge[2] || '';
          chargeSign = subCharge[3] === 'plus' ? 'plus' : 'minus';
        } else {
          if (chargeSign !== null) return null;
          species += innerBody;
        }
        continue;
      }
      return null;
    }

    if (ch === '{') {
      const grp = readBracedGroup(c);
      if (grp === null) return null;
      const subParsed = tryParseChemicalBracketLatex(grp);
      if (!subParsed) return null;
      const innerBody = subParsed.slice(5);
      const subCharge = innerBody.match(/^(.+)_(\d*)(plus|minus)$/);
      if (subCharge) {
        if (chargeSign !== null) return null;
        species += subCharge[1];
        chargeDigits = subCharge[2] || '';
        chargeSign = subCharge[3] === 'plus' ? 'plus' : 'minus';
      } else {
        if (chargeSign !== null) return null;
        species += innerBody;
      }
      continue;
    }

    if (ch === '_') {
      if (!species || chargeSign !== null) return null;
      const sub = readSubscriptRaw(c);
      if (!sub) return null;
      const cleanSub = sub.replace(/\s+/g, '');
      if (!/^[a-zA-Z0-9]+$/.test(cleanSub)) return null;
      species += `_${cleanSub}`;
      continue;
    }

    if (ch === '^') {
      if (!species || chargeSign !== null) return null;
      const expRaw = readPowerGroup(c) ?? '';
      const charge = parseIonChargeRaw(expRaw);
      if (!charge) return null;
      chargeDigits = charge.digits;
      chargeSign = charge.sign;
      // Handle MathLive emitting superscript before subscript, e.g. H^{+}_{3}
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      if (chargeSign !== null) return null;
      species += ch;
      c.pos++;
      continue;
    }

    if (/[0-9]/.test(ch)) {
      if (!species || chargeSign !== null) return null;
      let digits = '';
      while (c.pos < c.src.length && /[0-9]/.test(c.src[c.pos])) {
        digits += c.src[c.pos++];
      }
      // Check if digits directly precede a trailing `+`/`-` charge (e.g. `[Ca2+]` or `[SO42-]`)
      skipSpaces(c);
      if (
        c.pos < c.src.length &&
        (c.src[c.pos] === '+' || c.src[c.pos] === '-' || c.src[c.pos] === '−')
      ) {
        const signChar = c.src[c.pos++];
        skipSpaces(c);
        if (c.pos === c.src.length) {
          chargeDigits = digits;
          chargeSign = signChar === '+' ? 'plus' : 'minus';
          continue;
        }
        return null;
      }
      species += `_${digits}`;
      continue;
    }

    // Trailing bare charge without caret (e.g. plain text `[H+]` or `[OH-]`)
    if (ch === '+' || ch === '-' || ch === '−') {
      if (!species || chargeSign !== null) return null;
      c.pos++;
      skipSpaces(c);
      if (c.pos !== c.src.length) return null;
      chargeSign = ch === '+' ? 'plus' : 'minus';
      continue;
    }

    return null;
  }

  if (!species || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(species)) return null;
  if (!chargeSign && NON_ION_RESERVED_ATOMS.has(species)) return null;

  const cleanSpecies = insertSubscriptUnderscores(species);
  const chargeSuffix = chargeSign ? `_${chargeDigits}${chargeSign}` : '';
  return `conc_${cleanSpecies}${chargeSuffix}`;
}

interface ParsedToken {
  text: string;
  kind: 'op' | 'atom' | 'open' | 'close' | 'comma';
  implicit?: boolean;
  chemAtom?: boolean;
  spaceBefore?: boolean;
}

function parseSideLatex(rawLatex: string, chemistryMode = false): string {
  const c: Cursor = { src: rawLatex, pos: 0 };
  const tokens: ParsedToken[] = [];
  const parseSub = (s: string) => parseSideLatex(s, chemistryMode);

  const pushToken = (tok: ParsedToken) => {
    const prev = tokens[tokens.length - 1];
    // Insert implicit multiplication between two adjacent value atoms / close parens
    if (
      prev &&
      (prev.kind === 'atom' || prev.kind === 'close') &&
      (tok.kind === 'atom' || tok.kind === 'open')
    ) {
      tokens.push({ text: '*', kind: 'op', implicit: true });
    }
    tokens.push(tok);
  };

  while (c.pos < c.src.length) {
    const loopStartPos = c.pos;
    skipSpaces(c);
    const hadSpace = c.pos > loopStartPos;
    if (c.pos >= c.src.length) break;

    const ch = c.src[c.pos];

    // Ignorable formatting tokens
    if (c.src.startsWith('\\displaystyle', c.pos)) {
      c.pos += 13;
      continue;
    }
    if (c.src.startsWith('\\textstyle', c.pos)) {
      c.pos += 10;
      continue;
    }
    if (c.src.startsWith('\\placeholder', c.pos)) {
      c.pos += 12;
      readBracketGroup(c);
      readBracedGroup(c);
      continue;
    }

    // Absolute value \left| ... \right|
    if (c.src.startsWith('\\left|', c.pos)) {
      const inner = readPipeGroupRaw(c) ?? '';
      pushToken({ text: `abs(${parseSub(inner)})`, kind: 'atom' });
      continue;
    }

    // \left( ... \right)
    if (c.src.startsWith('\\left(', c.pos)) {
      c.pos += 6;
      pushToken({ text: '(', kind: 'open' });
      continue;
    }
    if (c.src.startsWith('\\right)', c.pos)) {
      c.pos += 7;
      pushToken({ text: ')', kind: 'close' });
      continue;
    }

    // \left[ ... \right] or [...] — chemical concentration ONLY when chemistryMode is enabled
    if (c.src.startsWith('\\left[', c.pos) || ch === '[') {
      const isLeftBracket = c.src.startsWith('\\left[', c.pos);
      const afterOpenPos = c.pos + (isLeftBracket ? 6 : 1);
      if (chemistryMode) {
        const bracketInner = readSquareBracketGroupRaw(c);
        if (bracketInner !== null) {
          const chemIdent = tryParseChemicalBracketLatex(bracketInner);
          if (chemIdent) {
            pushToken({ text: chemIdent, kind: 'atom' });
            continue;
          }
        }
      }
      // Treat square brackets as normal grouping parentheses
      c.pos = afterOpenPos;
      pushToken({ text: '(', kind: 'open' });
      continue;
    }
    if (c.src.startsWith('\\right]', c.pos)) {
      c.pos += 7;
      pushToken({ text: ')', kind: 'close' });
      continue;
    }
    if (c.src.startsWith('\\left', c.pos)) {
      c.pos += 5;
      continue;
    }
    if (c.src.startsWith('\\right', c.pos)) {
      c.pos += 6;
      continue;
    }

    if (ch === '(') {
      c.pos++;
      pushToken({ text: '(', kind: 'open' });
      continue;
    }
    if (ch === ')' || ch === ']') {
      c.pos++;
      pushToken({ text: ')', kind: 'close' });
      continue;
    }
    if (ch === ',') {
      c.pos++;
      tokens.push({ text: ',', kind: 'comma' });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '−') {
      c.pos++;
      tokens.push({ text: ch === '+' ? '+' : '-', kind: 'op' });
      continue;
    }
    if (ch === '*' || ch === '×' || ch === '·') {
      c.pos++;
      tokens.push({ text: '*', kind: 'op' });
      continue;
    }
    if (ch === '/' || ch === '÷') {
      c.pos++;
      tokens.push({ text: '/', kind: 'op' });
      continue;
    }
    if (ch === '!') {
      c.pos++;
      const prev = tokens.pop();
      if (prev) {
        if (prev.kind === 'close') {
          let depth = 1;
          const collected: ParsedToken[] = [prev];
          while (tokens.length > 0 && depth > 0) {
            const t = tokens.pop()!;
            collected.unshift(t);
            if (t.kind === 'close') depth++;
            else if (t.kind === 'open') depth--;
          }
          const innerExpr = collected
            .slice(1, -1)
            .map((t) => t.text)
            .join(' ');
          pushToken({ text: `factorial(${innerExpr})`, kind: 'atom' });
        } else {
          pushToken({ text: `factorial(${prev.text})`, kind: 'atom' });
        }
      }
      continue;
    }

    // Power ^ (also recognizes chemical ion charges like H^+, OH^-, Ca^{2+}, SO_4^{2-})
    if (ch === '^') {
      const expRaw = readPowerGroup(c) ?? '';
      const prev = tokens[tokens.length - 1];
      const ionCharge = chemistryMode ? parseIonChargeRaw(expRaw) : null;
      if (
        ionCharge &&
        prev &&
        prev.kind === 'atom' &&
        /^[a-zA-Z][a-zA-Z0-9_]*$/.test(prev.text) &&
        !NON_ION_RESERVED_ATOMS.has(prev.text) &&
        !/_(\d*)(plus|minus)$/.test(prev.text)
      ) {
        // Merge adjacent bare letters (e.g. Ca^{2+}, OH^{-}, Fe^{3+}, SO_4^{2-})
        // only when joined by implicit multiplication without spaces.
        const mergedParts: string[] = [prev.text];
        let curTok: ParsedToken = prev;
        while (
          curTok.chemAtom &&
          !curTok.spaceBefore &&
          tokens.length >= 3 &&
          tokens[tokens.length - 2].kind === 'op' &&
          tokens[tokens.length - 2].implicit &&
          tokens[tokens.length - 3].chemAtom &&
          !NON_ION_RESERVED_ATOMS.has(tokens[tokens.length - 3].text) &&
          !/_(\d*)(plus|minus)$/.test(tokens[tokens.length - 3].text)
        ) {
          tokens.pop(); // curTok
          tokens.pop(); // implicit '*'
          curTok = tokens[tokens.length - 1];
          mergedParts.unshift(curTok.text);
        }
        const mergedText = mergedParts.join('');
        // Support MathLive emitting superscript before subscript, e.g. H^{+}_{3}
        const trailingSub = readSubscriptRaw(c);
        const baseName = trailingSub
          ? sanitizeIdent(`${mergedText}_${trailingSub}`)
          : mergedText;
        curTok.text = `${insertSubscriptUnderscores(baseName)}_${ionCharge.digits}${ionCharge.sign}`;
        curTok.chemAtom = false;
        continue;
      }

      const expParsed = expRaw ? parseSub(expRaw) : '';
      if (prev && prev.kind === 'atom' && !prev.text.startsWith('(')) {
        const needsParen = /[\s+\-*/]/.test(expParsed);
        prev.text = `${prev.text}^${needsParen ? `(${expParsed})` : expParsed}`;
      } else {
        tokens.push({ text: `^(${expParsed})`, kind: 'op' });
      }
      continue;
    }

    // Braced group {...} (e.g., {a+b}^{2})
    if (ch === '{') {
      const grp = readBracedGroup(c) ?? '';
      const parsedGrp = parseSub(grp);
      if (parsedGrp) {
        const needsParen = /[\s+\-*/]/.test(parsedGrp);
        pushToken({ text: needsParen ? `(${parsedGrp})` : parsedGrp, kind: 'atom' });
      }
      continue;
    }

    // Number literal
    if (/[0-9.]/.test(ch)) {
      const start = c.pos;
      while (c.pos < c.src.length && /[0-9.]/.test(c.src[c.pos])) {
        c.pos++;
      }
      pushToken({ text: c.src.slice(start, c.pos), kind: 'atom' });
      continue;
    }

    // LaTeX command
    if (ch === '\\') {
      const cmd = readCommandName(c);
      if (!cmd) continue;

      if (cmd === 'cdot' || cmd === 'times' || cmd === 'ast') {
        tokens.push({ text: '*', kind: 'op' });
        continue;
      }
      if (cmd === 'div') {
        tokens.push({ text: '/', kind: 'op' });
        continue;
      }
      if (cmd === 'bmod' || cmd === 'pmod') {
        tokens.push({ text: 'mod', kind: 'op' });
        continue;
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const numRaw = readLatexArg(c) ?? '';
        const denRaw = readLatexArg(c) ?? '';
        const numParsed = parseSub(numRaw);
        const denParsed = parseSub(denRaw);
        if (!numParsed || !denParsed) {
          pushToken({ text: `(${numParsed || ''} / ${denParsed || ''})`, kind: 'atom' });
          continue;
        }
        const wrapNum = /[\s+\-*/]/.test(numParsed) ? `(${numParsed})` : numParsed;
        const wrapDen = /[\s+\-*/]/.test(denParsed) ? `(${denParsed})` : denParsed;
        pushToken({ text: `(${wrapNum} / ${wrapDen})`, kind: 'atom' });
        continue;
      }

      if (cmd === 'sqrt') {
        const rootIdx = readBracketGroup(c);
        const radRaw = readLatexArg(c) ?? '';
        const radParsed = parseSub(radRaw);
        if (rootIdx !== null && rootIdx.trim() !== '') {
          const idxParsed = parseSub(rootIdx);
          if (idxParsed === '3') {
            pushToken({ text: `cbrt(${radParsed})`, kind: 'atom' });
          } else {
            pushToken({ text: `nthRoot(${radParsed}, ${idxParsed})`, kind: 'atom' });
          }
        } else {
          pushToken({ text: `sqrt(${radParsed})`, kind: 'atom' });
        }
        continue;
      }

      // Named identifier / function groups: \mathit{Ek}, \mathrm{abs}, \operatorname{mod}
      if (
        cmd === 'mathit' ||
        cmd === 'mathrm' ||
        cmd === 'text' ||
        cmd === 'textbf' ||
        cmd === 'textit' ||
        cmd === 'operatorname'
      ) {
        const grp = (readBracedGroup(c) ?? '').trim();
        if (!grp) continue;

        if ((cmd === 'operatorname' || cmd === 'mathrm') && grp === 'mod') {
          tokens.push({ text: 'mod', kind: 'op' });
          continue;
        }

        if ((cmd === 'operatorname' || cmd === 'mathrm') && LATEX_FN_MAP[grp]) {
          const sub = readSubscriptRaw(c);
          const pow = readPowerGroup(c);
          const argRaw = readParenthesizedRaw(c) ?? readBracedGroup(c);
          const mappedFn = LATEX_FN_MAP[grp];
          if (argRaw !== null) {
            const inner = parseSub(argRaw);
            const call = sub
              ? `${mappedFn}(${inner}, ${parseSub(sub)})`
              : `${mappedFn}(${inner})`;
            if (pow) {
              const p = parseSub(pow);
              pushToken({ text: `(${call})^(${p})`, kind: 'atom' });
            } else {
              pushToken({ text: call, kind: 'atom' });
            }
          } else {
            pushToken({ text: mappedFn, kind: 'atom' });
          }
          continue;
        }

        const sub = readSubscriptRaw(c);
        const fullIdent = sanitizeIdent(sub ? `${grp}_${sub}` : grp);
        if (fullIdent) {
          pushToken({ text: fullIdent, kind: 'atom' });
        }
        continue;
      }

      // Math functions: \sin, \cos, \ln, \log, \arcsin, etc.
      if (LATEX_FN_MAP[cmd]) {
        const mappedFn = LATEX_FN_MAP[cmd];
        const sub = readSubscriptRaw(c);
        const pow = readPowerGroup(c);

        // Read argument: (...) or {...} or single LaTeX/atom factor
        let argRaw = readParenthesizedRaw(c);
        if (argRaw === null) {
          const braced = readBracedGroup(c);
          if (braced !== null) argRaw = braced;
        }

        let argExpr = argRaw !== null ? parseSub(argRaw) : '';
        if (argRaw === null) {
          skipSpaces(c);
          if (c.pos < c.src.length) {
            if (c.src[c.pos] === '[') {
              const bracketInner = readSquareBracketGroupRaw(c);
              if (bracketInner !== null) {
                if (chemistryMode) {
                  const parsedBracket = parseSub(`[${bracketInner}]`);
                  argExpr =
                    parsedBracket.startsWith('(') && parsedBracket.endsWith(')')
                      ? parsedBracket.slice(1, -1)
                      : parsedBracket;
                } else {
                  argExpr = parseSub(bracketInner);
                }
              } else {
                argExpr = '';
              }
            } else if (c.src[c.pos] === '\\') {
              const nextArgLatex = readLatexArg(c);
              argExpr = nextArgLatex ? parseSub(nextArgLatex) : '';
            } else if (/[0-9.]/.test(c.src[c.pos])) {
              const start = c.pos;
              while (c.pos < c.src.length && /[0-9.]/.test(c.src[c.pos])) c.pos++;
              argExpr = c.src.slice(start, c.pos);
            } else if (/[a-zA-Z]/.test(c.src[c.pos])) {
              const letter = c.src[c.pos++];
              const argSub = readSubscriptRaw(c);
              argExpr = argSub ? sanitizeIdent(`${letter}_${argSub}`) : letter;
            }
          }
        }

        const powTrim = pow ? parseSub(pow) : '';
        if (powTrim === '-1' && (mappedFn === 'sin' || mappedFn === 'cos' || mappedFn === 'tan')) {
          pushToken({ text: `a${mappedFn}(${argExpr})`, kind: 'atom' });
          continue;
        }

        let callText: string;
        if (mappedFn === 'log' && sub) {
          const subExpr = parseSub(sub);
          callText = subExpr === '2' ? `log2(${argExpr})` : `log(${argExpr}, ${subExpr})`;
        } else {
          callText = `${mappedFn}(${argExpr})`;
        }

        if (powTrim) {
          const wrapPow = /[\s+\-*/]/.test(powTrim) ? `(${powTrim})` : powTrim;
          pushToken({ text: `(${callText})^${wrapPow}`, kind: 'atom' });
        } else {
          pushToken({ text: callText, kind: 'atom' });
        }
        continue;
      }

      // Greek symbol commands
      if (LATEX_GREEK_TO_IDENT[cmd]) {
        const sub = readSubscriptRaw(c);
        const base = LATEX_GREEK_TO_IDENT[cmd];
        const ident = sub ? sanitizeIdent(`${base}_${sub}`) : base;
        pushToken({ text: ident, kind: 'atom' });
        continue;
      }

      if (cmd === 'exponentialE') {
        pushToken({ text: 'e', kind: 'atom' });
        continue;
      }
      if (cmd === 'imaginaryI') {
        pushToken({ text: 'i', kind: 'atom' });
        continue;
      }

      // Fallback unknown command name as identifier if alphabetical
      if (/^[a-zA-Z]+$/.test(cmd)) {
        pushToken({ text: cmd, kind: 'atom' });
      }
      continue;
    }

    // Alphabetical characters
    if (/[a-zA-Z]/.test(ch)) {
      let matchedKeyword = '';
      for (const fn of KNOWN_MATHJS_FUNCTIONS) {
        if (
          c.src.startsWith(fn, c.pos) &&
          !/[a-zA-Z0-9_]/.test(c.src[c.pos + fn.length] || '')
        ) {
          matchedKeyword = fn;
          break;
        }
      }
      if (matchedKeyword) {
        c.pos += matchedKeyword.length;
        const argRaw = readParenthesizedRaw(c);
        if (argRaw !== null) {
          pushToken({ text: `${matchedKeyword}(${parseSub(argRaw)})`, kind: 'atom' });
        } else {
          pushToken({ text: matchedKeyword, kind: 'atom' });
        }
        continue;
      }

      let matchedConst = '';
      for (const k of KNOWN_CONSTANTS) {
        if (
          c.src.startsWith(k, c.pos) &&
          !/[a-zA-Z0-9_]/.test(c.src[c.pos + k.length] || '')
        ) {
          matchedConst = k;
          break;
        }
      }
      if (matchedConst) {
        c.pos += matchedConst.length;
        pushToken({ text: matchedConst, kind: 'atom' });
        continue;
      }

      const letter = c.src[c.pos++];
      const sub = readSubscriptRaw(c);
      const ident = sub ? sanitizeIdent(`${letter}_${sub}`) : letter;
      pushToken({ text: ident, kind: 'atom', chemAtom: true, spaceBefore: hadSpace });
      continue;
    }

    // Unknown symbol: advance to prevent infinite loop
    c.pos++;
  }

  // Reconstruct spaced expression string
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = tokens[i - 1];
    if (!prev) {
      out += tok.text;
      continue;
    }
    if (tok.kind === 'comma') {
      out += ', ';
      continue;
    }
    if (prev.kind === 'comma') {
      out += tok.text;
      continue;
    }
    if (prev.kind === 'open' || tok.kind === 'close') {
      out += tok.text;
      continue;
    }
    if (tok.text.startsWith('^')) {
      out += tok.text;
      continue;
    }
    if (
      prev.kind === 'op' &&
      prev.text === '-' &&
      (i === 1 ||
        tokens[i - 2]?.kind === 'op' ||
        tokens[i - 2]?.kind === 'open' ||
        tokens[i - 2]?.kind === 'comma')
    ) {
      out += tok.text;
      continue;
    }
    out += ` ${tok.text}`;
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Converts a MathLive LaTeX expression or equation (`LHS = RHS`) into clean mathjs syntax.
 * By default (`chemistryMode: false`), all brackets `() [] {}` are treated strictly as math grouping.
 */
export function latexToExpression(
  rawLatex: string,
  options?: { chemistryMode?: boolean }
): string {
  const cleaned = rawLatex.trim();
  if (!cleaned) return '';
  const chemistryMode = options?.chemistryMode ?? false;

  // Split top-level '='
  const sides: string[] = [];
  let braceDepth = 0;
  let lastSplit = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '=' && braceDepth === 0) {
      sides.push(cleaned.slice(lastSplit, i));
      lastSplit = i + 1;
    }
  }
  sides.push(cleaned.slice(lastSplit));

  if (sides.length > 1) {
    return sides.map((s) => parseSideLatex(s, chemistryMode)).join(' = ').trim();
  }

  return parseSideLatex(cleaned, chemistryMode);
}

// ============================================================================
// Unit LaTeX <-> Clean Unicode converters (for MathLive unit inputs)
// ============================================================================

const SUPERSCRIPT_CHAR_MAP: Record<string, string> = {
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
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const SUBSCRIPT_CHAR_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};

const SUPERSCRIPT_REVERSE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(SUPERSCRIPT_CHAR_MAP).map(([plain, sup]) => [sup, plain === '−' ? '-' : plain])
);

const SUBSCRIPT_REVERSE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(SUBSCRIPT_CHAR_MAP).map(([plain, sub]) => [sub, plain === '−' ? '-' : plain])
);

const UNIT_LATEX_SYMBOL_MAP: Record<string, string> = {
  Omega: 'Ω',
  omega: 'ω',
  mu: 'μ',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  Delta: 'Δ',
  theta: 'θ',
  Theta: 'Θ',
  lambda: 'λ',
  Lambda: 'Λ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  Sigma: 'Σ',
  tau: 'τ',
  phi: 'φ',
  Phi: 'Φ',
  degree: '°',
  circ: '°',
  cdot: '·',
  times: '×',
  div: '/',
  pm: '±',
  percent: '%',
  exponentialE: 'e',
};

const UNIT_UNICODE_TO_LATEX_MAP: Record<string, string> = {
  'Ω': '\\Omega',
  'ω': '\\omega',
  'μ': '\\mu',
  'α': '\\alpha',
  'β': '\\beta',
  'γ': '\\gamma',
  'δ': '\\delta',
  'Δ': '\\Delta',
  'θ': '\\theta',
  'Θ': '\\Theta',
  'λ': '\\lambda',
  'Λ': '\\Lambda',
  'π': '\\pi',
  'ρ': '\\rho',
  'σ': '\\sigma',
  'Σ': '\\Sigma',
  'τ': '\\tau',
  'φ': '\\phi',
  'Φ': '\\Phi',
  '°': '^{\\circ}',
  '·': '\\cdot ',
  '×': '\\times ',
  '±': '\\pm ',
};

function toUnicodeSuperscript(raw: string): string {
  const trimmed = raw.replace(/\s+/g, '');
  if (!trimmed) return '';
  if (trimmed === '°' || trimmed === '\\circ') return '°';
  let result = '';
  for (const ch of trimmed) {
    const mapped = SUPERSCRIPT_CHAR_MAP[ch];
    if (!mapped) {
      return `^(${trimmed})`;
    }
    result += mapped;
  }
  return result;
}

function toUnicodeSubscript(raw: string): string {
  const trimmed = raw.replace(/\s+/g, '');
  if (!trimmed) return '';
  let result = '';
  for (const ch of trimmed) {
    const mapped = SUBSCRIPT_CHAR_MAP[ch];
    if (!mapped) {
      return `_${trimmed}`;
    }
    result += mapped;
  }
  return result;
}

function parseUnitLatex(rawLatex: string): string {
  const c: Cursor = { src: rawLatex, pos: 0 };
  let out = '';

  while (c.pos < c.src.length) {
    const ch = c.src[c.pos];

    if (/\s/.test(ch)) {
      c.pos++;
      continue;
    }
    if (
      c.src.startsWith('\\,', c.pos) ||
      c.src.startsWith('\\:', c.pos) ||
      c.src.startsWith('\\;', c.pos) ||
      c.src.startsWith('\\!', c.pos)
    ) {
      c.pos += 2;
      continue;
    }
    if (c.src.startsWith('\\ ', c.pos)) {
      c.pos += 2;
      out += ' ';
      continue;
    }
    if (c.src.startsWith('\\placeholder', c.pos)) {
      c.pos += 12;
      readBracketGroup(c);
      readBracedGroup(c);
      continue;
    }
    if (c.src.startsWith('\\left(', c.pos)) {
      c.pos += 6;
      out += '(';
      continue;
    }
    if (c.src.startsWith('\\right)', c.pos)) {
      c.pos += 7;
      out += ')';
      continue;
    }
    if (c.src.startsWith('\\left', c.pos)) {
      c.pos += 5;
      continue;
    }
    if (c.src.startsWith('\\right', c.pos)) {
      c.pos += 6;
      continue;
    }

    if (ch === '^') {
      const expRaw = readPowerGroup(c) ?? '';
      const expText = parseUnitLatex(expRaw);
      out += toUnicodeSuperscript(expText);
      continue;
    }

    if (ch === '_') {
      const subRaw = readSubscriptRaw(c) ?? '';
      const subText = parseUnitLatex(subRaw);
      out += toUnicodeSubscript(subText);
      continue;
    }

    if (ch === '{') {
      const grp = readBracedGroup(c) ?? '';
      out += parseUnitLatex(grp);
      continue;
    }

    if (ch === '\\') {
      const cmd = readCommandName(c);
      if (!cmd) continue;

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const numRaw = readLatexArg(c) ?? '';
        const denRaw = readLatexArg(c) ?? '';
        const numText = parseUnitLatex(numRaw);
        const denText = parseUnitLatex(denRaw);
        const wrapNum = /[+\-·×\s]/.test(numText) ? `(${numText})` : numText;
        const wrapDen = /[+\-·×/\s]/.test(denText) ? `(${denText})` : denText;
        out += denText ? `${wrapNum}/${wrapDen}` : `${wrapNum}/`;
        continue;
      }

      if (
        cmd === 'mathrm' ||
        cmd === 'mathit' ||
        cmd === 'text' ||
        cmd === 'textbf' ||
        cmd === 'textit' ||
        cmd === 'operatorname'
      ) {
        const grp = readBracedGroup(c) ?? '';
        out += parseUnitLatex(grp);
        continue;
      }

      if (cmd === 'sqrt') {
        const idx = readBracketGroup(c);
        const rad = parseUnitLatex(readLatexArg(c) ?? '');
        out += idx ? `${toUnicodeSuperscript(parseUnitLatex(idx))}√${rad}` : `√${rad}`;
        continue;
      }

      if (UNIT_LATEX_SYMBOL_MAP[cmd]) {
        out += UNIT_LATEX_SYMBOL_MAP[cmd];
        continue;
      }

      if (/^[a-zA-Z]+$/.test(cmd)) {
        out += cmd;
      }
      continue;
    }

    if (ch === '*') {
      c.pos++;
      out += '·';
      continue;
    }

    out += ch;
    c.pos++;
  }

  return out;
}

/**
 * Converts LaTeX typed in a MathLive unit field into compact Unicode unit text (e.g. `m/s²`, `cm³`, `Ω`).
 */
export function latexToUnit(rawLatex: string): string {
  return parseUnitLatex(rawLatex.trim()).replace(/\s+/g, ' ').trim();
}

/**
 * Converts stored Unicode unit text back to MathLive-editable LaTeX.
 */
export function unitToLatex(rawUnit: string): string {
  const s = rawUnit.trim();
  if (!s) return '';

  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];

    if (SUPERSCRIPT_REVERSE_MAP[ch]) {
      let sup = '';
      while (i < s.length && SUPERSCRIPT_REVERSE_MAP[s[i]]) {
        sup += SUPERSCRIPT_REVERSE_MAP[s[i]];
        i++;
      }
      out += `^{${sup}}`;
      continue;
    }

    if (SUBSCRIPT_REVERSE_MAP[ch]) {
      let sub = '';
      while (i < s.length && SUBSCRIPT_REVERSE_MAP[s[i]]) {
        sub += SUBSCRIPT_REVERSE_MAP[s[i]];
        i++;
      }
      out += `_{${sub}}`;
      continue;
    }

    if (UNIT_UNICODE_TO_LATEX_MAP[ch]) {
      const cmd = UNIT_UNICODE_TO_LATEX_MAP[ch];
      const nextCh = s[i + 1] ?? '';
      const needsSpace = !cmd.endsWith(' ') && !cmd.endsWith('}') && /[a-zA-Z]/.test(nextCh);
      out += needsSpace ? `${cmd} ` : cmd;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}
