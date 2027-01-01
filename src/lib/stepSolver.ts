import { create, all, type MathNode, type OperatorNode } from 'mathjs';
import type { AngleUnit } from '../types/calculator';
import {
  expressionToLatex,
  formatExpressionDisplay,
  formatVariableDisplay,
  variableToLatex,
} from './latexMathBridge';
import {
  evaluateExpression,
  extractVariablesFromNode,
  formatNumericResult,
  formatScientificPartsLatex,
  formatScientificPartsUnicode,
  formatScientificUnicode,
  normalizeToBakuParts,
  solveEquation,
  toUnicodeSuperscript,
  validateExpression,
  type EvaluationResult,
  type NotationMode,
  type ScientificParts,
} from './mathEngine';

const math = create(all, {
  number: 'number',
  precision: 14,
});

export interface SolutionStep {
  title: string;
  expression: string;
  latex: string;
  note?: string;
}

export interface SolveWithStepsResult extends EvaluationResult {
  steps: SolutionStep[];
  allSolutions?: number[];
  allFormatted?: string[];
  solverMethod?: 'direct' | 'linear' | 'quadratic' | 'inverse' | 'numeric';
}

interface Poly2 {
  a: number;
  b: number;
  c: number;
}

function makeConstNode(num: number): MathNode {
  if (num < 0) {
    return new math.ParenthesisNode(
      new math.OperatorNode('-', 'unaryMinus', [new math.ConstantNode(Math.abs(num))])
    );
  }
  return new math.ConstantNode(num);
}

function extractNumericValue(node: MathNode): number | null {
  if (node.type === 'ConstantNode') {
    const val = (node as unknown as { value: unknown }).value;
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }
  if (node.type === 'ParenthesisNode') {
    return extractNumericValue((node as unknown as { content: MathNode }).content);
  }
  if (node.type === 'OperatorNode') {
    const opNode = node as unknown as { fn: string; args: MathNode[] };
    if (opNode.fn === 'unaryMinus' && opNode.args.length === 1) {
      const inner = extractNumericValue(opNode.args[0]);
      return inner !== null ? -inner : null;
    }
    if (opNode.fn === 'unaryPlus' && opNode.args.length === 1) {
      return extractNumericValue(opNode.args[0]);
    }
  }
  return null;
}

function nodeToCleanExpr(node: MathNode): string {
  return node
    .toString()
    .replace(/\s*\^\s*/g, '^')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeExprToLatex(expr: string, mode: NotationMode = 'auto'): string {
  try {
    return expressionToLatex(expr, { notationMode: mode });
  } catch {
    return expr;
  }
}

function formatNumTex(num: number, mode: NotationMode = 'auto'): string {
  const f = formatNumericResult(num, mode);
  if (f.includes('e')) {
    const [mantissa, exp] = f.split('e');
    return `${mantissa} \\times 10^{${exp}}`;
  }
  return f;
}

function formatNumDisplay(num: number, mode: NotationMode = 'auto'): string {
  return formatScientificUnicode(formatNumericResult(num, mode));
}

function wrapNegativeTex(num: number, mode: NotationMode = 'auto'): string {
  const f = formatNumTex(num, mode);
  return num < 0 || f.includes('\\times 10') ? `\\left(${f}\\right)` : f;
}

function wrapNegativeExpr(num: number, mode: NotationMode = 'auto'): string {
  const f = formatNumDisplay(num, mode);
  return num < 0 || f.includes('× 10') ? `(${f})` : f;
}

// ============================================================================
// Baku Praktis Scientific Notation Algebraic Helpers (Opsi 1 & 2)
// ============================================================================

interface SciVal {
  m: number;
  e: number;
}

function cleanSciFloat(num: number): number {
  if (!Number.isFinite(num) || num === 0 || Math.abs(num) < 1e-300) return 0;
  return Number(num.toPrecision(10));
}

function toBakuSci(num: number): SciVal {
  if (!Number.isFinite(num) || num === 0 || Math.abs(num) < 1e-300) {
    return { m: 0, e: 0 };
  }
  const expStr = Number(num.toPrecision(10)).toExponential();
  const match = expStr.match(/^(-?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/);
  if (!match) return { m: cleanSciFloat(num), e: 0 };
  return { m: Number(match[1]), e: Number(match[2]) };
}

function normalizeSci(m: number, e: number): { m: number; e: number; changed: boolean } {
  const cm = cleanSciFloat(m);
  if (cm === 0) return { m: 0, e: 0, changed: e !== 0 };
  const abs = Math.abs(cm);
  if (abs >= 1 && abs < 10) {
    return { m: cm, e, changed: false };
  }
  const shifted = toBakuSci(cm);
  return { m: shifted.m, e: e + shifted.e, changed: true };
}

function formatSciPairTex(m: number, e: number, forcePower = false): string {
  const cm = cleanSciFloat(m);
  if (cm === 0) return '0';
  if (!forcePower && e === 0) return String(cm);
  return `${cm} \\times 10^{${e}}`;
}

function formatSciPairExpr(m: number, e: number, forcePower = false): string {
  const cm = cleanSciFloat(m);
  if (cm === 0) return '0';
  if (!forcePower && e === 0) return String(cm);
  return `${cm} × 10${toUnicodeSuperscript(e)}`;
}

function wrapSciPairTex(m: number, e: number, forcePower = false): string {
  const tex = formatSciPairTex(m, e, forcePower);
  return m < 0 || tex.includes('\\times 10') ? `\\left(${tex}\\right)` : tex;
}

function wrapSciPairExpr(m: number, e: number, forcePower = false): string {
  const expr = formatSciPairExpr(m, e, forcePower);
  return m < 0 || expr.includes('× 10') ? `(${expr})` : expr;
}

function formatExpOpTex(e1: number, op: '+' | '-', e2: number): string {
  if (op === '+') {
    return e2 < 0 ? `${e1} - ${Math.abs(e2)}` : `${e1} + ${e2}`;
  }
  return e2 < 0 ? `${e1} - \\left(${e2}\\right)` : `${e1} - ${e2}`;
}

function formatExpOpExpr(e1: number, op: '+' | '-', e2: number): string {
  if (op === '+') {
    return e2 < 0 ? `${e1} - ${Math.abs(e2)}` : `${e1} + ${e2}`;
  }
  return e2 < 0 ? `${e1} - (${e2})` : `${e1} - ${e2}`;
}

interface SciBreakdown {
  title: string;
  expr: string;
  latex: string;
  value: number;
  note?: string;
}

function describeSciPower(base: number, exp: number): SciBreakdown | null {
  if (!Number.isFinite(base) || !Number.isFinite(exp) || !Number.isInteger(exp)) return null;
  if (base === 0 || Math.abs(exp) > 20 || exp === 1 || exp === 0) return null;
  const sb = toBakuSci(base);
  if (sb.e === 0) return null;

  const rawM = cleanSciFloat(Math.pow(sb.m, exp));
  const rawE = sb.e * exp;
  if (!Number.isFinite(rawM)) return null;
  const norm = normalizeSci(rawM, rawE);
  const value = Number(`${norm.m}e${norm.e}`);
  if (!Number.isFinite(value)) return null;

  const lhsTex = `{\\left(${formatSciPairTex(sb.m, sb.e)}\\right)}^{${exp}}`;
  const lhsExpr = `(${formatSciPairExpr(sb.m, sb.e)})^${exp}`;
  const midTex = `${wrapNegativeTex(sb.m, 'auto')}^{${exp}} \\times 10^{${sb.e} \\cdot ${exp < 0 ? `\\left(${exp}\\right)` : exp}}`;
  const midExpr = `${wrapNegativeExpr(sb.m, 'auto')}^${exp} × 10${toUnicodeSuperscript(`${sb.e}·${exp}`)}`;
  const rawTex = formatSciPairTex(rawM, rawE, true);
  const rawExpr = formatSciPairExpr(rawM, rawE, true);
  const finalTex = formatSciPairTex(norm.m, norm.e);
  const finalExpr = formatSciPairExpr(norm.m, norm.e);

  const normSuffixTex = norm.changed ? ` = ${rawTex} = ${finalTex}` : ` = ${finalTex}`;
  const normSuffixExpr = norm.changed ? ` = ${rawExpr} = ${finalExpr}` : ` = ${finalExpr}`;

  return {
    title: 'Hitung perpangkatan notasi ilmiah',
    expr: `${lhsExpr} = ${midExpr}${normSuffixExpr}`,
    latex: `${lhsTex} = ${midTex}${normSuffixTex}`,
    value,
    note: norm.changed
      ? `Disesuaikan ke bentuk baku (1 ≤ |a| < 10): ${rawExpr} = ${finalExpr}.`
      : undefined,
  };
}

function describeSciSqrt(val: number): SciBreakdown | null {
  if (!Number.isFinite(val) || val <= 0) return null;
  const sv = toBakuSci(val);
  if (sv.e === 0) return null;

  let adjM = sv.m;
  let adjE = sv.e;
  let adjusted = false;
  if (Math.abs(adjE % 2) === 1) {
    adjM = cleanSciFloat(adjM * 10);
    adjE = adjE - 1;
    adjusted = true;
  }

  const rootM = cleanSciFloat(Math.sqrt(adjM));
  const halfE = adjE / 2;
  const norm = normalizeSci(rootM, halfE);
  const value = Number(`${norm.m}e${norm.e}`);
  if (!Number.isFinite(value)) return null;

  const origTex = formatSciPairTex(sv.m, sv.e);
  const origExpr = formatSciPairExpr(sv.m, sv.e);
  const adjPartTex = adjusted ? ` = \\sqrt{${formatSciPairTex(adjM, adjE, true)}}` : '';
  const adjPartExpr = adjusted ? ` = √(${formatSciPairExpr(adjM, adjE, true)})` : '';
  const splitTex = `\\sqrt{${adjM}} \\times 10^{\\frac{${adjE}}{2}}`;
  const splitExpr = `√${adjM} × 10^(${adjE}/2)`;
  const rawTex = formatSciPairTex(rootM, halfE, true);
  const rawExpr = formatSciPairExpr(rootM, halfE, true);
  const finalTex = formatSciPairTex(norm.m, norm.e);
  const finalExpr = formatSciPairExpr(norm.m, norm.e);
  const tailTex = norm.changed ? ` = ${rawTex} = ${finalTex}` : ` = ${finalTex}`;
  const tailExpr = norm.changed ? ` = ${rawExpr} = ${finalExpr}` : ` = ${finalExpr}`;

  return {
    title: 'Tarik akar kuadrat notasi ilmiah',
    expr: `√(${origExpr})${adjPartExpr} = ${splitExpr}${tailExpr}`,
    latex: `\\sqrt{${origTex}}${adjPartTex} = ${splitTex}${tailTex}`,
    value,
    note: adjusted
      ? `Pangkat disesuaikan menjadi genap (${adjE}) agar mudah diakarkan.`
      : undefined,
  };
}

function describeSciMulDiv(a: number, b: number, op: '*' | '/'): SciBreakdown | null {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0 || b === 0) return null;
  const sa = toBakuSci(a);
  const sb = toBakuSci(b);
  if (sa.e === 0 && sb.e === 0) return null;

  const rawM = cleanSciFloat(op === '*' ? sa.m * sb.m : sa.m / sb.m);
  const rawE = op === '*' ? sa.e + sb.e : sa.e - sb.e;
  if (!Number.isFinite(rawM)) return null;
  const norm = normalizeSci(rawM, rawE);
  const value = Number(`${norm.m}e${norm.e}`);
  if (!Number.isFinite(value)) return null;

  const expOp: '+' | '-' = op === '*' ? '+' : '-';
  const groupTex =
    op === '*'
      ? `\\left(${sa.m} \\cdot ${sb.m < 0 ? `\\left(${sb.m}\\right)` : sb.m}\\right) \\times 10^{${formatExpOpTex(sa.e, expOp, sb.e)}}`
      : `\\frac{${sa.m}}{${sb.m}} \\times 10^{${formatExpOpTex(sa.e, expOp, sb.e)}}`;
  const groupExpr =
    op === '*'
      ? `(${sa.m} · ${sb.m < 0 ? `(${sb.m})` : sb.m}) × 10^(${formatExpOpExpr(sa.e, expOp, sb.e)})`
      : `(${sa.m} / ${sb.m < 0 ? `(${sb.m})` : sb.m}) × 10^(${formatExpOpExpr(sa.e, expOp, sb.e)})`;

  const lhsTex =
    op === '*'
      ? `${wrapSciPairTex(sa.m, sa.e)} \\cdot ${wrapSciPairTex(sb.m, sb.e)}`
      : `\\frac{${formatSciPairTex(sa.m, sa.e)}}{${formatSciPairTex(sb.m, sb.e)}}`;
  const lhsExpr =
    op === '*'
      ? `${wrapSciPairExpr(sa.m, sa.e)} · ${wrapSciPairExpr(sb.m, sb.e)}`
      : `${wrapSciPairExpr(sa.m, sa.e)} / ${wrapSciPairExpr(sb.m, sb.e)}`;

  const rawTex = formatSciPairTex(rawM, rawE, true);
  const rawExpr = formatSciPairExpr(rawM, rawE, true);
  const finalTex = formatSciPairTex(norm.m, norm.e);
  const finalExpr = formatSciPairExpr(norm.m, norm.e);
  const suffixTex = norm.changed ? ` = ${rawTex} = ${finalTex}` : ` = ${finalTex}`;
  const suffixExpr = norm.changed ? ` = ${rawExpr} = ${finalExpr}` : ` = ${finalExpr}`;

  return {
    title:
      op === '*'
        ? 'Kalikan mantisa dan jumlahkan pangkat 10'
        : 'Bagi mantisa dan kurangkan pangkat 10',
    expr: `${lhsExpr} = ${groupExpr}${suffixExpr}`,
    latex: `${lhsTex} = ${groupTex}${suffixTex}`,
    value,
    note: norm.changed
      ? `Disesuaikan ke bentuk baku (1 ≤ |a| < 10): ${rawExpr} = ${finalExpr}.`
      : undefined,
  };
}

function describeSciAddSub(a: number, b: number, op: '+' | '-'): SciBreakdown | null {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0 || b === 0) return null;
  const sa = toBakuSci(a);
  const sb = toBakuSci(b);
  if (sa.e === 0 && sb.e === 0) return null;
  if (Math.abs(sa.e - sb.e) > 10) return null;

  const targetExp = Math.max(sa.e, sb.e);
  const m1 = cleanSciFloat(sa.m * Math.pow(10, sa.e - targetExp));
  const m2 = cleanSciFloat(sb.m * Math.pow(10, sb.e - targetExp));
  const rawM = cleanSciFloat(op === '+' ? m1 + m2 : m1 - m2);
  const norm = normalizeSci(rawM, targetExp);
  const value = Number(`${norm.m}e${norm.e}`);
  if (!Number.isFinite(value)) return null;

  const lhsTex = `${wrapSciPairTex(sa.m, sa.e)} ${op} ${wrapSciPairTex(sb.m, sb.e)}`;
  const lhsExpr = `${wrapSciPairExpr(sa.m, sa.e)} ${op} ${wrapSciPairExpr(sb.m, sb.e)}`;
  const m2Disp = m2 < 0 ? `\\left(${m2}\\right)` : String(m2);
  const m2DispExpr = m2 < 0 ? `(${m2})` : String(m2);
  const groupTex = `\\left(${m1} ${op} ${m2Disp}\\right) \\times 10^{${targetExp}}`;
  const groupExpr = `(${m1} ${op} ${m2DispExpr}) × 10^${targetExp}`;
  const rawTex = formatSciPairTex(rawM, targetExp, true);
  const rawExpr = formatSciPairExpr(rawM, targetExp, true);
  const finalTex = formatSciPairTex(norm.m, norm.e);
  const finalExpr = formatSciPairExpr(norm.m, norm.e);

  const sameExp = sa.e === sb.e;
  const suffixTex =
    rawM === 0
      ? ' = 0'
      : norm.changed
        ? ` = ${rawTex} = ${finalTex}`
        : ` = ${finalTex}`;
  const suffixExpr =
    rawM === 0
      ? ' = 0'
      : norm.changed
        ? ` = ${rawExpr} = ${finalExpr}`
        : ` = ${finalExpr}`;

  return {
    title: sameExp
      ? 'Jumlahkan/kurangkan mantisa pada pangkat 10 yang sama'
      : `Samakan pangkat menjadi 10^${targetExp}`,
    expr: `${lhsExpr} = ${groupExpr}${suffixExpr}`,
    latex: `${lhsTex} = ${groupTex}${suffixTex}`,
    value,
    note:
      norm.changed && rawM !== 0
        ? `Disesuaikan ke bentuk baku (1 ≤ |a| < 10): ${rawExpr} = ${finalExpr}.`
        : undefined,
  };
}

function findAndReduceFirstSciNode(
  node: MathNode,
  cat: ReductionCategory
): { next: MathNode; breakdown: SciBreakdown } | null {
  let matched: SciBreakdown | null = null;

  const walk = (cur: MathNode): MathNode => {
    if (matched) return cur;

    if (cur.type === 'ParenthesisNode') {
      const inner = walk((cur as unknown as { content: MathNode }).content);
      if (matched) {
        const innerVal = extractNumericValue(inner);
        if (innerVal !== null && innerVal >= 0) {
          return new math.ConstantNode(innerVal);
        }
        return new math.ParenthesisNode(inner);
      }
      return cur;
    }

    if (cur.type === 'FunctionNode' && cat === 'fn') {
      const fnNode = cur as unknown as { fn: MathNode; args: MathNode[] };
      const newArgs = fnNode.args.map(walk);
      if (matched) return new math.FunctionNode(fnNode.fn, newArgs);
      const fnName =
        fnNode.fn.type === 'SymbolNode'
          ? (fnNode.fn as unknown as { name: string }).name
          : '';
      if (fnName === 'sqrt' && fnNode.args.length === 1) {
        const val = extractNumericValue(fnNode.args[0]);
        if (val !== null) {
          const bd = describeSciSqrt(val);
          if (bd) {
            matched = bd;
            return makeConstNode(bd.value);
          }
        }
      }
      return cur;
    }

    if (cur.type === 'OperatorNode') {
      const opNode = cur as unknown as {
        op: OperatorNode['op'];
        fn: OperatorNode['fn'];
        args: MathNode[];
      };
      const newArgs = opNode.args.map(walk);
      if (matched) return new math.OperatorNode(opNode.op, opNode.fn, newArgs);

      if (opNode.args.length === 2 && classifyNodeCategory(cur) === cat) {
        const a = extractNumericValue(opNode.args[0]);
        const b = extractNumericValue(opNode.args[1]);
        if (a !== null && b !== null) {
          let bd: SciBreakdown | null = null;
          if (opNode.op === '^') bd = describeSciPower(a, b);
          else if (opNode.op === '*' || opNode.op === '/') bd = describeSciMulDiv(a, b, opNode.op);
          else if (opNode.op === '+' || opNode.op === '-') bd = describeSciAddSub(a, b, opNode.op);
          if (bd) {
            matched = bd;
            return makeConstNode(bd.value);
          }
        }
      }
      return cur;
    }

    return cur;
  };

  let next = walk(node);
  if (!matched) return null;

  const topVal = extractNumericValue(next);
  if (topVal !== null && next.type === 'ParenthesisNode') {
    next =
      topVal < 0
        ? new math.OperatorNode('-', 'unaryMinus', [new math.ConstantNode(Math.abs(topVal))])
        : new math.ConstantNode(topVal);
  }
  return { next, breakdown: matched };
}

function buildSubstitutedDisplay(
  node: MathNode,
  scope: Record<string, number>,
  scientificDisplay?: Record<string, ScientificParts>,
  notationMode: NotationMode = 'auto'
): { expr: string; latex: string; hasNonBakuInput: boolean; normalizedBaku?: Record<string, ScientificParts> } {
  const placeholders: Array<{ key: string; parts: ScientificParts }> = [];
  let hasNonBakuInput = false;
  const normalizedBaku: Record<string, ScientificParts> = {};

  const cloned = node.transform((child, _path, parent) => {
    if (child.type !== 'SymbolNode') return child;
    const name = (child as unknown as { name: string }).name;
    const isFnCall =
      parent &&
      parent.type === 'FunctionNode' &&
      (parent as unknown as { fn: MathNode }).fn === child;
    if (isFnCall || !(name in scope)) return child;

    const sci = scientificDisplay?.[name];
    if (sci && sci.exp !== 0) {
      const norm = normalizeToBakuParts(sci);
      if (norm.changed) {
        hasNonBakuInput = true;
      }
      normalizedBaku[name] = { mantissa: norm.mantissa, exp: norm.exp };
      const key = `SCISLOT${placeholders.length}Z`;
      placeholders.push({ key, parts: sci });
      const sym = new math.SymbolNode(key);
      const isNegative = sci.mantissa.trim().startsWith('-');
      const needsParen =
        isNegative ||
        (parent &&
          parent.type === 'OperatorNode' &&
          (['^', '*'].includes((parent as unknown as { op: string }).op) ||
            (parent as unknown as { fn: string }).fn === 'unaryMinus'));
      return needsParen ? new math.ParenthesisNode(sym) : sym;
    }

    if (notationMode === 'scientific') {
      const val = scope[name];
      const abs = Math.abs(val);
      if (Number.isFinite(val) && (abs >= 10 || (abs > 0 && abs < 1))) {
        const sv = toBakuSci(val);
        if (sv.e !== 0) {
          const parts: ScientificParts = { mantissa: String(sv.m), exp: sv.e };
          normalizedBaku[name] = parts;
          const key = `SCISLOT${placeholders.length}Z`;
          placeholders.push({ key, parts });
          const sym = new math.SymbolNode(key);
          const needsParen =
            sv.m < 0 ||
            (parent &&
              parent.type === 'OperatorNode' &&
              (['^', '*'].includes((parent as unknown as { op: string }).op) ||
                (parent as unknown as { fn: string }).fn === 'unaryMinus'));
          return needsParen ? new math.ParenthesisNode(sym) : sym;
        }
      }
    }

    return makeConstNode(scope[name]);
  });

  let expr = formatScientificUnicode(nodeToCleanExpr(cloned));
  let latex = safeExprToLatex(nodeToCleanExpr(cloned), notationMode);

  for (const { key, parts } of placeholders) {
    const texRep = formatScientificPartsLatex(parts);
    const exprRep = formatScientificPartsUnicode(parts);
    latex = latex.replace(new RegExp(`\\\\mathit\\{${key}\\}`, 'g'), texRep);
    latex = latex.replace(new RegExp(`\\b${key}\\b`, 'g'), texRep);
    expr = expr.replace(new RegExp(`\\b${key}\\b`, 'g'), exprRep);
  }

  return {
    expr,
    latex,
    hasNonBakuInput,
    normalizedBaku: hasNonBakuInput ? normalizedBaku : undefined,
  };
}

function countVarOccurrences(node: MathNode, targetVar: string): number {
  let count = 0;
  node.traverse((child, _path, parent) => {
    if (child.type === 'SymbolNode') {
      const name = (child as unknown as { name: string }).name;
      const isFnCall =
        parent &&
        parent.type === 'FunctionNode' &&
        (parent as unknown as { fn: MathNode }).fn === child;
      if (!isFnCall && name === targetVar) {
        count++;
      }
    }
  });
  return count;
}

function substituteVariablesIntoNode(
  node: MathNode,
  scope: Record<string, number>
): MathNode {
  return node.transform((child, _path, parent) => {
    if (child.type === 'SymbolNode') {
      const name = (child as unknown as { name: string }).name;
      const isFnCall =
        parent &&
        parent.type === 'FunctionNode' &&
        (parent as unknown as { fn: MathNode }).fn === child;
      if (!isFnCall && Object.prototype.hasOwnProperty.call(scope, name)) {
        return makeConstNode(scope[name]);
      }
    }
    return child;
  });
}

function simplifyConstantSubtrees(
  node: MathNode,
  targetVar: string,
  scope: Record<string, number>,
  angleUnit: AngleUnit
): MathNode {
  if (countVarOccurrences(node, targetVar) === 0) {
    const res = evaluateExpression(nodeToCleanExpr(node), scope, angleUnit);
    if (res.ok && typeof res.value === 'number') {
      return makeConstNode(res.value);
    }
    return node;
  }

  if (node.type === 'ParenthesisNode') {
    const inner = simplifyConstantSubtrees(
      (node as unknown as { content: MathNode }).content,
      targetVar,
      scope,
      angleUnit
    );
    if (inner.type === 'ConstantNode') return inner;
    return new math.ParenthesisNode(inner);
  }

  if (node.type === 'OperatorNode') {
    const opNode = node as unknown as {
      op: OperatorNode['op'];
      fn: OperatorNode['fn'];
      args: MathNode[];
    };
    const newArgs = opNode.args.map((a) =>
      simplifyConstantSubtrees(a, targetVar, scope, angleUnit)
    );
    return new math.OperatorNode(opNode.op, opNode.fn, newArgs);
  }

  if (node.type === 'FunctionNode') {
    const fnNode = node as unknown as { fn: MathNode; args: MathNode[] };
    const newArgs = fnNode.args.map((a) =>
      simplifyConstantSubtrees(a, targetVar, scope, angleUnit)
    );
    return new math.FunctionNode(fnNode.fn, newArgs);
  }

  return node;
}

function unwrapOuterParens(node: MathNode): MathNode {
  let cur = node;
  while (cur.type === 'ParenthesisNode') {
    cur = (cur as unknown as { content: MathNode }).content;
  }
  return cur;
}

type ReductionCategory = 'fn' | 'pow' | 'muldiv' | 'addsub';

function classifyNodeCategory(node: MathNode): ReductionCategory | null {
  if (node.type === 'FunctionNode') {
    const fnNode = node as unknown as { args: MathNode[] };
    if (fnNode.args.every((a) => extractNumericValue(a) !== null)) {
      return 'fn';
    }
  }
  if (node.type === 'OperatorNode') {
    const opNode = node as unknown as { op: string; fn: string; args: MathNode[] };
    if (opNode.args.length === 2 && opNode.args.every((a) => extractNumericValue(a) !== null)) {
      if (opNode.op === '^') return 'pow';
      if (opNode.op === '*' || opNode.op === '/' || opNode.op === 'mod') return 'muldiv';
      if (opNode.op === '+' || opNode.op === '-') return 'addsub';
    }
  }
  return null;
}

function findHighestPriorityCategory(node: MathNode): ReductionCategory | null {
  const priority: Record<ReductionCategory, number> = {
    fn: 4,
    pow: 3,
    muldiv: 2,
    addsub: 1,
  };
  let best: ReductionCategory | null = null;
  let bestScore = 0;

  node.traverse((child) => {
    const cat = classifyNodeCategory(child);
    if (cat && priority[cat] > bestScore) {
      best = cat;
      bestScore = priority[cat];
    }
  });

  return best;
}

function reduceCategoryOnce(
  node: MathNode,
  targetCategory: ReductionCategory,
  angleUnit: AngleUnit
): { node: MathNode; changed: boolean } {
  let changed = false;

  const walk = (cur: MathNode): MathNode => {
    if (cur.type === 'ParenthesisNode') {
      const inner = walk((cur as unknown as { content: MathNode }).content);
      const innerVal = extractNumericValue(inner);
      if (innerVal !== null && innerVal >= 0) {
        return new math.ConstantNode(innerVal);
      }
      return new math.ParenthesisNode(inner);
    }

    if (cur.type === 'FunctionNode') {
      const fnNode = cur as unknown as { fn: MathNode; args: MathNode[] };
      const newArgs = fnNode.args.map(walk);
      const updated = new math.FunctionNode(fnNode.fn, newArgs);
      if (classifyNodeCategory(updated) === targetCategory) {
        const res = evaluateExpression(nodeToCleanExpr(updated), {}, angleUnit);
        if (res.ok && typeof res.value === 'number') {
          changed = true;
          return makeConstNode(res.value);
        }
      }
      return updated;
    }

    if (cur.type === 'OperatorNode') {
      const opNode = cur as unknown as {
        op: OperatorNode['op'];
        fn: OperatorNode['fn'];
        args: MathNode[];
      };
      const newArgs = opNode.args.map(walk);
      const updated = new math.OperatorNode(opNode.op, opNode.fn, newArgs);
      if (classifyNodeCategory(updated) === targetCategory) {
        const res = evaluateExpression(nodeToCleanExpr(updated), {}, angleUnit);
        if (res.ok && typeof res.value === 'number') {
          changed = true;
          return makeConstNode(res.value);
        }
      }
      return updated;
    }

    return cur;
  };

  let next = walk(node);
  const topVal = extractNumericValue(next);
  if (topVal !== null && next.type === 'ParenthesisNode') {
    next = topVal < 0
      ? new math.OperatorNode('-', 'unaryMinus', [new math.ConstantNode(Math.abs(topVal))])
      : new math.ConstantNode(topVal);
  }

  return { node: next, changed };
}

function describeCategoryTitle(cat: ReductionCategory): string {
  switch (cat) {
    case 'fn':
      return 'Hitung nilai fungsi matematika';
    case 'pow':
      return 'Hitung operasi perpangkatan';
    case 'muldiv':
      return 'Hitung perkalian dan pembagian';
    case 'addsub':
      return 'Hitung penjumlahan dan pengurangan';
  }
}

function buildDirectEvaluationSteps(
  rawEquationOrExpr: string,
  lhsVar: string | undefined,
  rhsExpr: string,
  scope: Record<string, number>,
  angleUnit: AngleUnit,
  finalResult: EvaluationResult,
  scientificDisplay?: Record<string, ScientificParts>,
  notationMode: NotationMode = 'auto'
): SolutionStep[] {
  const steps: SolutionStep[] = [];
  const prefixExpr = lhsVar ? `${formatVariableDisplay(lhsVar)} = ` : '';
  const prefixTex = lhsVar ? `${variableToLatex(lhsVar)} = ` : '';
  const finalFormatted =
    finalResult.ok && typeof finalResult.value === 'number'
      ? formatNumericResult(finalResult.value, notationMode)
      : finalResult.formatted;

  const pushUniqueStep = (title: string, exprBody: string, note?: string, customLatex?: string) => {
    const displayBody = formatScientificUnicode(exprBody);
    const fullExpr = `${prefixExpr}${formatExpressionDisplay(displayBody)}`.trim();
    const last = steps[steps.length - 1];
    if (last && last.expression === fullExpr && !customLatex) return;
    steps.push({
      title,
      expression: fullExpr,
      latex: `${prefixTex}${customLatex ?? safeExprToLatex(exprBody, notationMode)}`,
      note,
    });
  };

  // Step 1: Original formula
  pushUniqueStep(
    lhsVar ? 'Persamaan rumus awal' : 'Ekspresi awal',
    lhsVar ? rhsExpr : rawEquationOrExpr
  );

  try {
    const parsed = math.parse(rhsExpr);
    const hasVars = extractVariablesFromNode(parsed).length > 0;
    let working = substituteVariablesIntoNode(parsed, scope);

    if (hasVars) {
      const subDisplay = buildSubstitutedDisplay(parsed, scope, scientificDisplay, notationMode);
      pushUniqueStep('Substitusi nilai variabel yang diketahui', subDisplay.expr, undefined, subDisplay.latex);

      if (notationMode === 'scientific' && subDisplay.hasNonBakuInput && subDisplay.normalizedBaku) {
        const bakuDisplay = buildSubstitutedDisplay(parsed, scope, subDisplay.normalizedBaku, notationMode);
        pushUniqueStep(
          'Ubah ke bentuk baku (1 ≤ |a| < 10)',
          bakuDisplay.expr,
          'Setiap faktor dinormalisasi agar nilai mantisa berada di antara 1 dan 10.',
          bakuDisplay.latex
        );
      }
    }

    for (let iter = 0; iter < 16; iter++) {
      const cat = findHighestPriorityCategory(working);
      if (!cat) break;

      if (notationMode === 'scientific') {
        const sciStep = findAndReduceFirstSciNode(working, cat);
        if (sciStep) {
          const isFinal = findHighestPriorityCategory(sciStep.next) === null;
          working = sciStep.next;
          if (isFinal) {
            steps.push({
              title: sciStep.breakdown.title,
              expression: `${prefixExpr}${sciStep.breakdown.expr}`.trim(),
              latex: `${prefixTex}${sciStep.breakdown.latex}`,
              note: sciStep.breakdown.note,
            });
            break;
          }
          // Emit focused rule step + updated full expression
          steps.push({
            title: sciStep.breakdown.title,
            expression: sciStep.breakdown.expr,
            latex: sciStep.breakdown.latex,
            note: sciStep.breakdown.note,
          });
          pushUniqueStep('Bentuk ekspresi setelah disederhanakan', nodeToCleanExpr(working));
          continue;
        }
      }

      const { node: next, changed } = reduceCategoryOnce(working, cat, angleUnit);
      if (!changed) break;
      working = next;
      const isFinal = findHighestPriorityCategory(working) === null;
      if (isFinal && finalResult.ok) {
        pushUniqueStep(
          'Hasil akhir perhitungan',
          finalFormatted,
          undefined,
          formatNumTex(finalResult.value ?? Number(finalFormatted), notationMode)
        );
        break;
      }
      pushUniqueStep(
        isFinal ? 'Hasil akhir perhitungan' : describeCategoryTitle(cat),
        nodeToCleanExpr(working)
      );
      if (isFinal) break;
    }
  } catch {
    // Fallback to simple final step if AST step reduction fails
  }

  if (finalResult.ok && steps.length > 0) {
    const finalExpr = `${prefixExpr}${formatScientificUnicode(finalFormatted)}`.trim();
    const last = steps[steps.length - 1];
    const alreadyShowsFinal =
      last.expression === finalExpr ||
      last.expression.endsWith(`= ${formatScientificUnicode(finalFormatted)}`);
    if (!alreadyShowsFinal) {
      steps.push({
        title: 'Hasil akhir perhitungan',
        expression: finalExpr,
        latex: `${prefixTex}${formatNumTex(finalResult.value ?? Number(finalFormatted), notationMode)}`,
      });
    }
  }

  return steps;
}

// ============================================================================
// Symbolic Degree <= 2 Polynomial Solver (Linear & Quadratic ABC)
// ============================================================================

function nodeToPoly2(
  node: MathNode,
  targetVar: string,
  scope: Record<string, number>,
  angleUnit: AngleUnit
): Poly2 | null {
  if (countVarOccurrences(node, targetVar) === 0) {
    const ev = evaluateExpression(nodeToCleanExpr(node), scope, angleUnit);
    if (!ev.ok || typeof ev.value !== 'number') return null;
    return { a: 0, b: 0, c: ev.value };
  }

  if (node.type === 'ParenthesisNode') {
    return nodeToPoly2(
      (node as unknown as { content: MathNode }).content,
      targetVar,
      scope,
      angleUnit
    );
  }

  if (node.type === 'SymbolNode') {
    const name = (node as unknown as { name: string }).name;
    if (name === targetVar) {
      return { a: 0, b: 1, c: 0 };
    }
    return null;
  }

  if (node.type === 'OperatorNode') {
    const opNode = node as unknown as { op: string; fn: string; args: MathNode[] };
    if (opNode.fn === 'unaryMinus' && opNode.args.length === 1) {
      const p = nodeToPoly2(opNode.args[0], targetVar, scope, angleUnit);
      return p ? { a: -p.a, b: -p.b, c: -p.c } : null;
    }
    if (opNode.fn === 'unaryPlus' && opNode.args.length === 1) {
      return nodeToPoly2(opNode.args[0], targetVar, scope, angleUnit);
    }

    if (opNode.args.length === 2) {
      const [left, right] = opNode.args;
      if (opNode.op === '+') {
        const p = nodeToPoly2(left, targetVar, scope, angleUnit);
        const q = nodeToPoly2(right, targetVar, scope, angleUnit);
        return p && q ? { a: p.a + q.a, b: p.b + q.b, c: p.c + q.c } : null;
      }
      if (opNode.op === '-') {
        const p = nodeToPoly2(left, targetVar, scope, angleUnit);
        const q = nodeToPoly2(right, targetVar, scope, angleUnit);
        return p && q ? { a: p.a - q.a, b: p.b - q.b, c: p.c - q.c } : null;
      }
      if (opNode.op === '*') {
        const p = nodeToPoly2(left, targetVar, scope, angleUnit);
        const q = nodeToPoly2(right, targetVar, scope, angleUnit);
        if (!p || !q) return null;
        const degP = Math.abs(p.a) > 1e-300 ? 2 : Math.abs(p.b) > 1e-300 ? 1 : 0;
        const degQ = Math.abs(q.a) > 1e-300 ? 2 : Math.abs(q.b) > 1e-300 ? 1 : 0;
        if (degP + degQ > 2) return null;
        return {
          a: p.a * q.c + p.b * q.b + p.c * q.a,
          b: p.b * q.c + p.c * q.b,
          c: p.c * q.c,
        };
      }
      if (opNode.op === '/') {
        if (countVarOccurrences(right, targetVar) !== 0) return null;
        const p = nodeToPoly2(left, targetVar, scope, angleUnit);
        const q = nodeToPoly2(right, targetVar, scope, angleUnit);
        if (!p || !q || Math.abs(q.c) < 1e-300) return null;
        return {
          a: p.a / q.c,
          b: p.b / q.c,
          c: p.c / q.c,
        };
      }
      if (opNode.op === '^') {
        if (countVarOccurrences(right, targetVar) !== 0) return null;
        const expEval = evaluateExpression(nodeToCleanExpr(right), scope, angleUnit);
        if (!expEval.ok || typeof expEval.value !== 'number') return null;
        const exp = expEval.value;
        const p = nodeToPoly2(left, targetVar, scope, angleUnit);
        if (!p) return null;
        if (Math.abs(exp) < 1e-12) return { a: 0, b: 0, c: 1 };
        if (Math.abs(exp - 1) < 1e-12) return p;
        if (Math.abs(exp - 2) < 1e-12 && Math.abs(p.a) <= 1e-12) {
          return {
            a: p.b * p.b,
            b: 2 * p.b * p.c,
            c: p.c * p.c,
          };
        }
        return null;
      }
    }
  }

  return null;
}

function formatPolyTerms(
  a: number,
  b: number,
  c: number,
  varName: string,
  notationMode: NotationMode = 'auto'
): { expr: string; latex: string } {
  const varTex = variableToLatex(varName);
  const exprParts: string[] = [];
  const texParts: string[] = [];

  const pushTerm = (coef: number, exprSuffix: string, texSuffix: string) => {
    if (coef === 0 || Math.abs(coef) < 1e-300) return;
    const isNeg = coef < 0;
    const absVal = Math.abs(coef);
    const isOne = Math.abs(absVal - 1) <= 1e-12 && exprSuffix !== '';
    const coefExpr = isOne ? '' : formatNumDisplay(absVal, notationMode);
    const coefTex = isOne ? '' : formatNumTex(absVal, notationMode);
    const sign = exprParts.length === 0 ? (isNeg ? '-' : '') : isNeg ? ' - ' : ' + ';
    const mulExpr = coefExpr && exprSuffix ? ' * ' : '';
    const displayCoefTex = coefTex && coefTex.includes('\\times 10') && texSuffix ? `\\left(${coefTex}\\right)` : coefTex;
    exprParts.push(`${sign}${coefExpr}${mulExpr}${exprSuffix}`);
    texParts.push(`${sign}${displayCoefTex}${texSuffix}`);
  };

  pushTerm(a, `${varName}^2`, `${varTex}^{2}`);
  pushTerm(b, varName, varTex);
  pushTerm(c, '', '');

  if (exprParts.length === 0) {
    return { expr: '0', latex: '0' };
  }
  return { expr: exprParts.join(''), latex: texParts.join('') };
}

function pickPreferredSolution(roots: number[], preferredSeed?: number): number {
  const seed =
    typeof preferredSeed === 'number' && Number.isFinite(preferredSeed)
      ? preferredSeed
      : 1;
  const pool =
    seed >= 0 && roots.some((r) => r >= 0)
      ? roots.filter((r) => r >= 0)
      : roots;
  const sorted = [...pool].sort((r1, r2) => Math.abs(r1 - seed) - Math.abs(r2 - seed));
  return sorted[0];
}

function trySolvePoly2(
  rawEquation: string,
  lhsStr: string,
  rhsStr: string,
  lhsNode: MathNode,
  rhsNode: MathNode,
  targetVar: string,
  scope: Record<string, number>,
  angleUnit: AngleUnit,
  preferredSeed?: number,
  scientificDisplay?: Record<string, ScientificParts>,
  notationMode: NotationMode = 'auto'
): SolveWithStepsResult | null {
  const lhsPoly = nodeToPoly2(lhsNode, targetVar, scope, angleUnit);
  const rhsPoly = nodeToPoly2(rhsNode, targetVar, scope, angleUnit);
  if (!lhsPoly || !rhsPoly) return null;

  const diffA = lhsPoly.a - rhsPoly.a;
  const diffB = lhsPoly.b - rhsPoly.b;
  const diffC = lhsPoly.c - rhsPoly.c;

  const scale = Math.max(Math.abs(diffA), Math.abs(diffB), Math.abs(diffC));
  if (scale === 0) {
    return null;
  }
  const eps = 1e-12 * scale;
  const isZeroA = Math.abs(diffA) <= eps;
  const isZeroB = Math.abs(diffB) <= eps;

  if (isZeroA && isZeroB) {
    return null;
  }

  const varTex = variableToLatex(targetVar);
  const hasExplicitSci =
    notationMode === 'scientific' ||
    Boolean(scientificDisplay && Object.keys(scientificDisplay).length > 0);
  const subLhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(lhsNode, scope, scientificDisplay, notationMode)
    : (() => {
        const subLhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(lhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subLhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr, notationMode), hasNonBakuInput: false };
      })();
  const subRhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(rhsNode, scope, scientificDisplay, notationMode)
    : (() => {
        const subRhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(rhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subRhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr, notationMode), hasNonBakuInput: false };
      })();

  const subEqExpr = `${subLhsDisp.expr} = ${subRhsDisp.expr}`;
  const steps: SolutionStep[] = [
    {
      title: 'Persamaan awal',
      expression: formatExpressionDisplay(rawEquation),
      latex: expressionToLatex(rawEquation, { notationMode }),
    },
  ];
  if (Object.keys(scope).length > 0 && subEqExpr !== rawEquation) {
    steps.push({
      title: 'Substitusi nilai variabel yang diketahui',
      expression: formatExpressionDisplay(subEqExpr),
      latex: `${subLhsDisp.latex} = ${subRhsDisp.latex}`,
    });
  }

  // Case 1: Linear equation (B*x + C = 0)
  if (isZeroA) {
    const bVal = diffB < 0 ? -diffB : diffB;
    const rhsConst = diffB < 0 ? diffC : -diffC; // bVal * x = rhsConst
    const root = rhsConst / bVal;

    const lhsLinear = formatPolyTerms(0, bVal, 0, targetVar, notationMode);
    steps.push({
      title: `Sederhanakan ke bentuk linear (${formatVariableDisplay(targetVar)} di ruas kiri)`,
      expression: `${lhsLinear.expr} = ${formatNumDisplay(rhsConst, notationMode)}`,
      latex: `${lhsLinear.latex} = ${formatNumTex(rhsConst, notationMode)}`,
    });

    if (Math.abs(bVal - 1) > 1e-12) {
      const divBd = notationMode === 'scientific' ? describeSciMulDiv(rhsConst, bVal, '/') : null;
      steps.push({
        title: `Bagi kedua ruas dengan ${formatNumDisplay(bVal, notationMode)}`,
        expression: `${formatVariableDisplay(targetVar)} = ${formatNumDisplay(rhsConst, notationMode)} / ${wrapNegativeExpr(bVal, notationMode)}`,
        latex: divBd
          ? `${varTex} = ${divBd.latex}`
          : `${varTex} = \\frac{${formatNumTex(rhsConst, notationMode)}}{${formatNumTex(bVal, notationMode)}}`,
        note: divBd?.note,
      });
    }

    steps.push({
      title: `Nilai ${formatVariableDisplay(targetVar)}`,
      expression: `${formatVariableDisplay(targetVar)} = ${formatNumDisplay(root, notationMode)}`,
      latex: `${varTex} = ${formatNumTex(root, notationMode)}`,
    });

    const formattedRoot = formatNumericResult(root, notationMode);
    return {
      ok: true,
      value: root,
      formatted: formattedRoot,
      steps,
      allSolutions: [root],
      allFormatted: [formattedRoot],
      solverMethod: 'linear',
    };
  }

  // Case 2: Quadratic equation (A*x^2 + B*x + C = 0)
  const signFlip = diffA < 0 ? -1 : 1;
  const A = diffA * signFlip;
  const B = diffB * signFlip;
  const C = diffC * signFlip;

  const quadStd = formatPolyTerms(A, B, C, targetVar, notationMode);
  steps.push({
    title: 'Susun ke bentuk baku persamaan kuadrat (Ax² + Bx + C = 0)',
    expression: `${formatExpressionDisplay(quadStd.expr)} = 0`,
    latex: `${quadStd.latex} = 0`,
    note: `Diperoleh koefisien A = ${formatNumDisplay(A, notationMode)}, B = ${formatNumDisplay(B, notationMode)}, C = ${formatNumDisplay(C, notationMode)}`,
  });

  const bSq = B * B;
  const fourAC = 4 * A * C;
  let D = bSq - fourAC;
  const dScale = Math.max(bSq, Math.abs(fourAC));
  if (dScale > 0 && Math.abs(D) <= 1e-12 * dScale) {
    D = 0;
  }

  const fourAcTex =
    fourAC >= 0
      ? `- ${formatNumTex(fourAC, notationMode)}`
      : `+ ${formatNumTex(Math.abs(fourAC), notationMode)}`;
  const fourAcExpr =
    fourAC >= 0
      ? `- ${formatNumDisplay(fourAC, notationMode)}`
      : `+ ${formatNumDisplay(Math.abs(fourAC), notationMode)}`;

  let discNote = 'Karena D > 0, terdapat dua akar real yang berbeda.';
  if (D < 0) {
    discNote = 'Karena D < 0, persamaan kuadrat tidak memiliki solusi bilangan real.';
  } else if (D === 0) {
    discNote = 'Karena D = 0, persamaan memiliki tepat satu akar kembar real.';
  }

  steps.push({
    title: 'Hitung nilai diskriminan (D = B² − 4AC)',
    expression: `D = ${wrapNegativeExpr(B, notationMode)}^2 - 4 * ${wrapNegativeExpr(A, notationMode)} * ${wrapNegativeExpr(C, notationMode)} = ${formatNumDisplay(bSq, notationMode)} ${fourAcExpr} = ${formatNumDisplay(D, notationMode)}`,
    latex: `D = ${wrapNegativeTex(B, notationMode)}^{2} - 4 \\cdot ${wrapNegativeTex(A, notationMode)} \\cdot ${wrapNegativeTex(C, notationMode)} = ${formatNumTex(bSq, notationMode)} ${fourAcTex} = ${formatNumTex(D, notationMode)}`,
    note: discNote,
  });

  if (D < 0) {
    return {
      ok: false,
      formatted: '—',
      error: `Tidak ada solusi real untuk "${formatVariableDisplay(targetVar)}" (diskriminan D = ${formatNumDisplay(D, notationMode)} < 0).`,
      steps,
      solverMethod: 'quadratic',
    };
  }

  const twoA = 2 * A;
  const negB = -B;

  if (D === 0) {
    const root = negB / twoA;
    steps.push({
      title: 'Substitusi ke rumus ABC (D = 0)',
      expression: `${formatVariableDisplay(targetVar)} = ${formatNumDisplay(negB, notationMode)} / ${formatNumDisplay(twoA, notationMode)}`,
      latex: `${varTex} = \\frac{-${wrapNegativeTex(B, notationMode)}}{2 \\cdot ${wrapNegativeTex(A, notationMode)}} = \\frac{${formatNumTex(negB, notationMode)}}{${formatNumTex(twoA, notationMode)}}`,
    });
    steps.push({
      title: `Akar persamaan ${formatVariableDisplay(targetVar)}`,
      expression: `${formatVariableDisplay(targetVar)} = ${formatNumDisplay(root, notationMode)}`,
      latex: `${varTex} = ${formatNumTex(root, notationMode)}`,
    });

    const formattedRoot = formatNumericResult(root, notationMode);
    return {
      ok: true,
      value: root,
      formatted: formattedRoot,
      steps,
      allSolutions: [root],
      allFormatted: [formattedRoot],
      solverMethod: 'quadratic',
    };
  }

  const sqrtD = Math.sqrt(D);
  const x1 = (negB + sqrtD) / twoA;
  const x2 = (negB - sqrtD) / twoA;

  steps.push({
    title: 'Substitusi ke rumus kuadrat (rumus ABC)',
    expression: `${formatVariableDisplay(targetVar)} = (${formatNumDisplay(negB, notationMode)} ± sqrt(${formatNumDisplay(D, notationMode)})) / ${formatNumDisplay(twoA, notationMode)}`,
    latex: `${varTex} = \\frac{-${wrapNegativeTex(B, notationMode)} \\pm \\sqrt{${formatNumTex(D, notationMode)}}}{2 \\cdot ${wrapNegativeTex(A, notationMode)}} = \\frac{${formatNumTex(negB, notationMode)} \\pm ${formatNumTex(sqrtD, notationMode)}}{${formatNumTex(twoA, notationMode)}}`,
  });

  const best = pickPreferredSolution([x1, x2], preferredSeed);
  const f1 = formatNumericResult(x1, notationMode);
  const f2 = formatNumericResult(x2, notationMode);

  steps.push({
    title: `Hitung kedua akar (${formatVariableDisplay(targetVar)}₁ dan ${formatVariableDisplay(targetVar)}₂)`,
    expression: `${formatVariableDisplay(targetVar)}₁ = ${formatScientificUnicode(f1)},  ${formatVariableDisplay(targetVar)}₂ = ${formatScientificUnicode(f2)}`,
    latex: `${varTex}_{1} = ${formatNumTex(x1, notationMode)}, \\quad ${varTex}_{2} = ${formatNumTex(x2, notationMode)}`,
    note:
      best >= 0 && (x1 < 0 || x2 < 0)
        ? `Nilai non-negatif ${formatVariableDisplay(targetVar)} = ${formatNumDisplay(best, notationMode)} dipilih sebagai hasil utama.`
        : undefined,
  });

  return {
    ok: true,
    value: best,
    formatted: formatNumericResult(best, notationMode),
    steps,
    allSolutions: [x1, x2],
    allFormatted: [f1, f2],
    solverMethod: 'quadratic',
  };
}

// ============================================================================
// Single-Occurrence Algebraic Isolation Solver
// ============================================================================

function trySolveSingleOccurrence(
  rawEquation: string,
  lhsNode: MathNode,
  rhsNode: MathNode,
  targetVar: string,
  scope: Record<string, number>,
  angleUnit: AngleUnit,
  preferredSeed?: number,
  scientificDisplay?: Record<string, ScientificParts>,
  notationMode: NotationMode = 'auto'
): SolveWithStepsResult | null {
  const lhsCount = countVarOccurrences(lhsNode, targetVar);
  const rhsCount = countVarOccurrences(rhsNode, targetVar);
  if (lhsCount + rhsCount !== 1) return null;

  const targetSideRaw = lhsCount === 1 ? lhsNode : rhsNode;
  const constSideRaw = lhsCount === 1 ? rhsNode : lhsNode;

  const constEval = evaluateExpression(nodeToCleanExpr(constSideRaw), scope, angleUnit);
  if (!constEval.ok || typeof constEval.value !== 'number') return null;

  let workingLhs = simplifyConstantSubtrees(
    substituteVariablesIntoNode(targetSideRaw, scope),
    targetVar,
    scope,
    angleUnit
  );
  let workingRhs = constEval.value;

  const hasExplicitSci =
    notationMode === 'scientific' ||
    Boolean(scientificDisplay && Object.keys(scientificDisplay).length > 0);
  const subLhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(lhsNode, scope, scientificDisplay, notationMode)
    : (() => {
        const subLhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(lhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subLhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr, notationMode), hasNonBakuInput: false };
      })();
  const subRhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(rhsNode, scope, scientificDisplay, notationMode)
    : (() => {
        const subRhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(rhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subRhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr, notationMode), hasNonBakuInput: false };
      })();

  const subEqExpr = `${subLhsDisp.expr} = ${subRhsDisp.expr}`;
  const steps: SolutionStep[] = [
    {
      title: 'Persamaan awal',
      expression: formatExpressionDisplay(rawEquation),
      latex: expressionToLatex(rawEquation, { notationMode }),
    },
  ];
  if (Object.keys(scope).length > 0 && subEqExpr !== rawEquation) {
    steps.push({
      title: 'Substitusi nilai variabel yang diketahui',
      expression: formatExpressionDisplay(subEqExpr),
      latex: `${subLhsDisp.latex} = ${subRhsDisp.latex}`,
    });
  }

  const varTex = variableToLatex(targetVar);
  const pushStep = (
    title: string,
    lhs: MathNode,
    rhsNum: number,
    note?: string,
    customRhsTex?: string
  ) => {
    const lhsExpr = nodeToCleanExpr(unwrapOuterParens(lhs));
    const rhsExpr = formatNumDisplay(rhsNum, notationMode);
    const fullDisplay = formatExpressionDisplay(`${formatScientificUnicode(lhsExpr)} = ${rhsExpr}`);
    if (!customRhsTex && steps[steps.length - 1]?.expression === fullDisplay) return;
    steps.push({
      title,
      expression: fullDisplay,
      latex: `${safeExprToLatex(lhsExpr, notationMode)} = ${customRhsTex ?? formatNumTex(rhsNum, notationMode)}`,
      note,
    });
  };

  if (lhsCount === 0) {
    pushStep(`Pindahkan suku berisi ${formatVariableDisplay(targetVar)} ke ruas kiri`, workingLhs, workingRhs);
  }

  let extraRoots: number[] | undefined;

  for (let guard = 0; guard < 20; guard++) {
    workingLhs = unwrapOuterParens(workingLhs);

    if (
      workingLhs.type === 'SymbolNode' &&
      (workingLhs as unknown as { name: string }).name === targetVar
    ) {
      break;
    }

    if (workingLhs.type === 'OperatorNode') {
      const opNode = workingLhs as unknown as { op: string; fn: string; args: MathNode[] };

      if (opNode.fn === 'unaryMinus' && opNode.args.length === 1) {
        workingLhs = opNode.args[0];
        workingRhs = -workingRhs;
        pushStep('Kalikan kedua ruas dengan −1', workingLhs, workingRhs);
        continue;
      }

      if (opNode.fn === 'unaryPlus' && opNode.args.length === 1) {
        workingLhs = opNode.args[0];
        continue;
      }

      if (opNode.args.length === 2) {
        const [left, right] = opNode.args;
        const leftHas = countVarOccurrences(left, targetVar) > 0;

        if (opNode.op === '+') {
          const constNode = leftHas ? right : left;
          const varNode = leftHas ? left : right;
          const cVal = evaluateExpression(nodeToCleanExpr(constNode), scope, angleUnit);
          if (!cVal.ok || typeof cVal.value !== 'number') return null;
          const prevRhs = workingRhs;
          const bd = notationMode === 'scientific' ? describeSciAddSub(prevRhs, cVal.value, '-') : null;
          workingLhs = varNode;
          workingRhs = workingRhs - cVal.value;
          pushStep(
            `Kurangkan kedua ruas dengan ${formatNumDisplay(cVal.value, notationMode)}`,
            workingLhs,
            workingRhs,
            bd?.note,
            bd?.latex
          );
          continue;
        }

        if (opNode.op === '-') {
          if (leftHas) {
            const cVal = evaluateExpression(nodeToCleanExpr(right), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number') return null;
            const prevRhs = workingRhs;
            const bd = notationMode === 'scientific' ? describeSciAddSub(prevRhs, cVal.value, '+') : null;
            workingLhs = left;
            workingRhs = workingRhs + cVal.value;
            pushStep(
              `Tambahkan kedua ruas dengan ${formatNumDisplay(cVal.value, notationMode)}`,
              workingLhs,
              workingRhs,
              bd?.note,
              bd?.latex
            );
          } else {
            const cVal = evaluateExpression(nodeToCleanExpr(left), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number') return null;
            const prevRhs = workingRhs;
            const bd = notationMode === 'scientific' ? describeSciAddSub(cVal.value, prevRhs, '-') : null;
            workingLhs = right;
            workingRhs = cVal.value - workingRhs;
            pushStep(
              `Isolasi suku pengurang (${formatNumDisplay(cVal.value, notationMode)} − hasil)`,
              workingLhs,
              workingRhs,
              bd?.note,
              bd?.latex
            );
          }
          continue;
        }

        if (opNode.op === '*') {
          const constNode = leftHas ? right : left;
          const varNode = leftHas ? left : right;
          const cVal = evaluateExpression(nodeToCleanExpr(constNode), scope, angleUnit);
          if (!cVal.ok || typeof cVal.value !== 'number' || Math.abs(cVal.value) < 1e-300) {
            return null;
          }
          const prevRhs = workingRhs;
          const bd = notationMode === 'scientific' ? describeSciMulDiv(prevRhs, cVal.value, '/') : null;
          workingLhs = varNode;
          workingRhs = workingRhs / cVal.value;
          pushStep(
            `Bagi kedua ruas dengan ${formatNumDisplay(cVal.value, notationMode)}`,
            workingLhs,
            workingRhs,
            bd?.note,
            bd?.latex
          );
          continue;
        }

        if (opNode.op === '/') {
          if (leftHas) {
            const cVal = evaluateExpression(nodeToCleanExpr(right), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number') return null;
            const prevRhs = workingRhs;
            const bd = notationMode === 'scientific' ? describeSciMulDiv(prevRhs, cVal.value, '*') : null;
            workingLhs = left;
            workingRhs = workingRhs * cVal.value;
            pushStep(
              `Kalikan kedua ruas dengan ${formatNumDisplay(cVal.value, notationMode)}`,
              workingLhs,
              workingRhs,
              bd?.note,
              bd?.latex
            );
          } else {
            const cVal = evaluateExpression(nodeToCleanExpr(left), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number' || Math.abs(workingRhs) < 1e-300) {
              return null;
            }
            const prevRhs = workingRhs;
            const bd = notationMode === 'scientific' ? describeSciMulDiv(cVal.value, prevRhs, '/') : null;
            workingLhs = right;
            workingRhs = cVal.value / workingRhs;
            pushStep(
              `Tukar penyebut: ${nodeToCleanExpr(unwrapOuterParens(right))} = ${formatNumDisplay(cVal.value, notationMode)} / ${wrapNegativeExpr(prevRhs, notationMode)}`,
              workingLhs,
              workingRhs,
              bd?.note,
              bd?.latex
            );
          }
          continue;
        }

        if (opNode.op === '^') {
          if (leftHas) {
            const expEval = evaluateExpression(nodeToCleanExpr(right), scope, angleUnit);
            if (!expEval.ok || typeof expEval.value !== 'number') return null;
            const exp = expEval.value;
            if (Math.abs(exp) < 1e-300) return null;

            if (Math.abs(exp - 2) < 1e-12) {
              if (workingRhs < 0) {
                return {
                  ok: false,
                  formatted: '—',
                  error: `Tidak ada solusi real karena kuadrat bernilai negatif (${formatNumDisplay(workingRhs, notationMode)}).`,
                  steps,
                  solverMethod: 'inverse',
                };
              }
              const bd = notationMode === 'scientific' ? describeSciSqrt(workingRhs) : null;
              const posRoot = Math.sqrt(workingRhs);
              const negRoot = -posRoot;
              const chosen =
                workingRhs === 0
                  ? 0
                  : pickPreferredSolution([posRoot, negRoot], preferredSeed);
              workingLhs = left;
              workingRhs = chosen;
              if (posRoot > 0 && unwrapOuterParens(left).type === 'SymbolNode') {
                extraRoots = [posRoot, negRoot];
              }
              const noteParts: string[] = [];
              if (bd?.note) noteParts.push(bd.note);
              if (posRoot > 0) {
                noteParts.push(
                  `Terdapat dua kemungkinan nilai ±${formatNumDisplay(posRoot, notationMode)}; nilai ${formatNumDisplay(chosen, notationMode)} dipilih.`
                );
              }
              pushStep(
                'Tarik akar kuadrat kedua ruas (±√)',
                workingLhs,
                workingRhs,
                noteParts.length > 0 ? noteParts.join(' ') : undefined,
                bd?.latex
              );
              continue;
            }

            if (workingRhs < 0 && !Number.isInteger(exp)) return null;
            const nextVal =
              workingRhs < 0 && Number.isInteger(exp) && Math.abs(exp % 2) === 1
                ? -Math.pow(-workingRhs, 1 / exp)
                : workingRhs >= 0
                  ? Math.pow(workingRhs, 1 / exp)
                  : Number.NaN;
            if (!Number.isFinite(nextVal)) return null;
            workingLhs = left;
            workingRhs = nextVal;
            pushStep(
              `Pangkatkan kedua ruas dengan 1/${formatNumericResult(exp)}`,
              workingLhs,
              workingRhs
            );
            continue;
          } else {
            const baseEval = evaluateExpression(nodeToCleanExpr(left), scope, angleUnit);
            if (!baseEval.ok || typeof baseEval.value !== 'number') return null;
            const base = baseEval.value;
            if (base <= 0 || Math.abs(base - 1) < 1e-15 || workingRhs <= 0) return null;
            workingLhs = right;
            workingRhs = Math.log(workingRhs) / Math.log(base);
            pushStep(
              `Terapkan logaritma basis ${formatNumericResult(base)} pada kedua ruas`,
              workingLhs,
              workingRhs
            );
            continue;
          }
        }
      }
    }

    if (workingLhs.type === 'FunctionNode') {
      const fnNode = workingLhs as unknown as { fn: MathNode; args: MathNode[] };
      const fnName =
        fnNode.fn.type === 'SymbolNode'
          ? (fnNode.fn as unknown as { name: string }).name
          : '';
      if (fnNode.args.length !== 1) return null;
      const arg = fnNode.args[0];

      if (fnName === 'sqrt') {
        if (workingRhs < 0) {
          return {
            ok: false,
            formatted: '—',
            error: `Akar kuadrat tidak dapat bernilai negatif (${formatNumericResult(workingRhs)}).`,
            steps,
            solverMethod: 'inverse',
          };
        }
        workingLhs = arg;
        workingRhs = workingRhs * workingRhs;
        pushStep('Kuadratkan kedua ruas untuk menghilangkan akar', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'cbrt') {
        workingLhs = arg;
        workingRhs = Math.pow(workingRhs, 3);
        pushStep('Pangkatkan tiga kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'ln') {
        workingLhs = arg;
        workingRhs = Math.exp(workingRhs);
        pushStep('Terapkan eksponensial (e^x) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'log' || fnName === 'log10') {
        workingLhs = arg;
        workingRhs = Math.pow(10, workingRhs);
        pushStep('Terapkan perpangkatan basis 10 (10^x) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'log2') {
        workingLhs = arg;
        workingRhs = Math.pow(2, workingRhs);
        pushStep('Terapkan perpangkatan basis 2 (2^x) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'exp') {
        if (workingRhs <= 0) return null;
        workingLhs = arg;
        workingRhs = Math.log(workingRhs);
        pushStep('Terapkan logaritma natural (ln) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      const toDeg = (r: number) => (r * 180) / Math.PI;
      const toRad = (d: number) => (d * Math.PI) / 180;

      if (fnName === 'sin') {
        if (workingRhs < -1 || workingRhs > 1) return null;
        workingLhs = arg;
        workingRhs = angleUnit === 'deg' ? toDeg(Math.asin(workingRhs)) : Math.asin(workingRhs);
        pushStep('Terapkan invers sinus (arcsin) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'cos') {
        if (workingRhs < -1 || workingRhs > 1) return null;
        workingLhs = arg;
        workingRhs = angleUnit === 'deg' ? toDeg(Math.acos(workingRhs)) : Math.acos(workingRhs);
        pushStep('Terapkan invers kosinus (arccos) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'tan') {
        workingLhs = arg;
        workingRhs = angleUnit === 'deg' ? toDeg(Math.atan(workingRhs)) : Math.atan(workingRhs);
        pushStep('Terapkan invers tangen (arctan) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'asin') {
        workingLhs = arg;
        workingRhs = Math.sin(angleUnit === 'deg' ? toRad(workingRhs) : workingRhs);
        pushStep('Terapkan sinus (sin) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'acos') {
        workingLhs = arg;
        workingRhs = Math.cos(angleUnit === 'deg' ? toRad(workingRhs) : workingRhs);
        pushStep('Terapkan kosinus (cos) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }

      if (fnName === 'atan') {
        workingLhs = arg;
        workingRhs = Math.tan(angleUnit === 'deg' ? toRad(workingRhs) : workingRhs);
        pushStep('Terapkan tangen (tan) pada kedua ruas', workingLhs, workingRhs);
        continue;
      }
    }

    return null;
  }

  if (
    workingLhs.type !== 'SymbolNode' ||
    (workingLhs as unknown as { name: string }).name !== targetVar ||
    !Number.isFinite(workingRhs)
  ) {
    return null;
  }

  const varDisplay = formatVariableDisplay(targetVar);
  const formattedFinal = formatNumericResult(workingRhs, notationMode);
  const finalExpr = `${varDisplay} = ${formatScientificUnicode(formattedFinal)}`;
  const last = steps[steps.length - 1];
  if (!last || last.expression !== finalExpr) {
    steps.push({
      title: `Hasil akhir ${varDisplay}`,
      expression: finalExpr,
      latex: `${varTex} = ${formatNumTex(workingRhs, notationMode)}`,
    });
  } else {
    last.title = `Hasil akhir ${varDisplay}`;
  }

  return {
    ok: true,
    value: workingRhs,
    formatted: formattedFinal,
    steps,
    allSolutions: extraRoots,
    allFormatted: extraRoots?.map((r) => formatNumericResult(r, notationMode)),
    solverMethod: 'inverse',
  };
}

// ============================================================================
// Public Entry Point
// ============================================================================

export function solveFormulaWithSteps(
  rawExpression: string,
  knownVariables: Record<string, number>,
  targetVar: string,
  angleUnit: AngleUnit = 'deg',
  preferredSeed?: number,
  scientificDisplay?: Record<string, ScientificParts>,
  notationMode: NotationMode = 'auto'
): SolveWithStepsResult {
  const validation = validateExpression(rawExpression);
  if (!validation.valid) {
    return { ok: false, formatted: '—', error: validation.error, steps: [] };
  }

  const formatEval = (res: EvaluationResult): EvaluationResult =>
    res.ok && typeof res.value === 'number'
      ? { ...res, formatted: formatNumericResult(res.value, notationMode) }
      : res;

  if (!validation.isEquation || !validation.lhs || !validation.rhs) {
    const evalRes = formatEval(evaluateExpression(rawExpression, knownVariables, angleUnit));
    const steps = buildDirectEvaluationSteps(
      validation.normalized,
      undefined,
      validation.normalized,
      knownVariables,
      angleUnit,
      evalRes,
      scientificDisplay,
      notationMode
    );
    return { ...evalRes, steps, solverMethod: 'direct' };
  }

  const lhsStr = validation.lhs;
  const rhsStr = validation.rhs;

  try {
    const lhsNode = math.parse(lhsStr);
    const rhsNode = math.parse(rhsStr);
    const lhsVars = extractVariablesFromNode(lhsNode);
    const rhsVars = extractVariablesFromNode(rhsNode);

    // 1. Direct isolated fast-path (e.g. Ek = 0.5 * m * v^2 solving for Ek)
    if (
      lhsNode.type === 'SymbolNode' &&
      (lhsNode as unknown as { name: string }).name === targetVar &&
      !rhsVars.includes(targetVar)
    ) {
      const evalRes = formatEval(evaluateExpression(rhsStr, knownVariables, angleUnit));
      const steps = buildDirectEvaluationSteps(
        validation.normalized,
        targetVar,
        rhsStr,
        knownVariables,
        angleUnit,
        evalRes,
        scientificDisplay,
        notationMode
      );
      return { ...evalRes, steps, solverMethod: 'direct' };
    }

    if (
      rhsNode.type === 'SymbolNode' &&
      (rhsNode as unknown as { name: string }).name === targetVar &&
      !lhsVars.includes(targetVar)
    ) {
      const evalRes = formatEval(evaluateExpression(lhsStr, knownVariables, angleUnit));
      const steps = buildDirectEvaluationSteps(
        validation.normalized,
        targetVar,
        lhsStr,
        knownVariables,
        angleUnit,
        evalRes,
        scientificDisplay,
        notationMode
      );
      return { ...evalRes, steps, solverMethod: 'direct' };
    }

    // 2. Symbolic linear & quadratic solver (handles a*x^2 + b*x + c = 0, GLBB, etc.)
    const polyResult = trySolvePoly2(
      validation.normalized,
      lhsStr,
      rhsStr,
      lhsNode,
      rhsNode,
      targetVar,
      knownVariables,
      angleUnit,
      preferredSeed,
      scientificDisplay,
      notationMode
    );
    if (polyResult) {
      return polyResult;
    }

    // 3. Single-occurrence algebraic isolation (trig, roots, logs, denominators)
    const inverseResult = trySolveSingleOccurrence(
      validation.normalized,
      lhsNode,
      rhsNode,
      targetVar,
      knownVariables,
      angleUnit,
      preferredSeed,
      scientificDisplay,
      notationMode
    );
    if (inverseResult) {
      return inverseResult;
    }

    // 4. Numerical fallback + verification steps for general transcendental equations
    const numericRes = formatEval(
      solveEquation(
        rawExpression,
        knownVariables,
        targetVar,
        angleUnit,
        preferredSeed
      )
    );

    const hasExplicitSci =
      notationMode === 'scientific' ||
      Boolean(scientificDisplay && Object.keys(scientificDisplay).length > 0);
    const subLhsDisp = hasExplicitSci
      ? buildSubstitutedDisplay(lhsNode, knownVariables, scientificDisplay, notationMode)
      : (() => {
          const subLhs = simplifyConstantSubtrees(
            substituteVariablesIntoNode(lhsNode, knownVariables),
            targetVar,
            knownVariables,
            angleUnit
          );
          const expr = nodeToCleanExpr(subLhs);
          return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr, notationMode) };
        })();
    const subRhsDisp = hasExplicitSci
      ? buildSubstitutedDisplay(rhsNode, knownVariables, scientificDisplay, notationMode)
      : (() => {
          const subRhs = simplifyConstantSubtrees(
            substituteVariablesIntoNode(rhsNode, knownVariables),
            targetVar,
            knownVariables,
            angleUnit
          );
          const expr = nodeToCleanExpr(subRhs);
          return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr, notationMode) };
        })();
    const varTex = variableToLatex(targetVar);

    const varDisplay = formatVariableDisplay(targetVar);
    const subEqExpr = `${subLhsDisp.expr} = ${subRhsDisp.expr}`;
    const steps: SolutionStep[] = [
      {
        title: 'Persamaan awal',
        expression: formatExpressionDisplay(validation.normalized),
        latex: expressionToLatex(validation.normalized, { notationMode }),
      },
    ];
    if (Object.keys(knownVariables).length > 0 && subEqExpr !== validation.normalized) {
      steps.push({
        title: 'Substitusi nilai variabel yang diketahui',
        expression: formatExpressionDisplay(subEqExpr),
        latex: `${subLhsDisp.latex} = ${subRhsDisp.latex}`,
      });
    }
    steps.push({
      title: `Bentuk fungsi nol f(${varDisplay}) = 0`,
      expression: formatExpressionDisplay(`(${subLhsDisp.expr}) - (${subRhsDisp.expr}) = 0`),
      latex: `\\left(${subLhsDisp.latex}\\right) - \\left(${subRhsDisp.latex}\\right) = 0`,
      note: 'Diselesaikan secara numerik dengan metode Newton-Raphson & biseksi.',
    });

    if (numericRes.ok && typeof numericRes.value === 'number') {
      const val = numericRes.value;
      const lhsCheck = evaluateExpression(lhsStr, { ...knownVariables, [targetVar]: val }, angleUnit);
      const rhsCheck = evaluateExpression(rhsStr, { ...knownVariables, [targetVar]: val }, angleUnit);

      steps.push({
        title: `Solusi numerik untuk ${varDisplay}`,
        expression: `${varDisplay} = ${formatScientificUnicode(numericRes.formatted)}`,
        latex: `${varTex} = ${formatNumTex(val, notationMode)}`,
      });

      if (lhsCheck.ok && rhsCheck.ok) {
        steps.push({
          title: 'Verifikasi keseimbangan kedua ruas',
          expression: `${formatNumDisplay(lhsCheck.value!, notationMode)} = ${formatNumDisplay(rhsCheck.value!, notationMode)}`,
          latex: `${formatNumTex(lhsCheck.value!, notationMode)} \\approx ${formatNumTex(rhsCheck.value!, notationMode)}`,
        });
      }
    }

    return { ...numericRes, steps, solverMethod: 'numeric' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menyusun langkah penyelesaian.';
    return {
      ok: false,
      formatted: '—',
      error: message,
      steps: [],
    };
  }
}
