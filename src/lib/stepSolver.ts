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
  solveEquation,
  validateExpression,
  type EvaluationResult,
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

function safeExprToLatex(expr: string): string {
  try {
    return expressionToLatex(expr);
  } catch {
    return expr;
  }
}

function formatNumTex(num: number): string {
  const f = formatNumericResult(num);
  if (f.includes('e')) {
    const [mantissa, exp] = f.split('e');
    return `${mantissa} \\times 10^{${exp}}`;
  }
  return f;
}

function formatNumDisplay(num: number): string {
  return formatScientificUnicode(formatNumericResult(num));
}

function wrapNegativeTex(num: number): string {
  const f = formatNumTex(num);
  return num < 0 || f.includes('\\times 10') ? `\\left(${f}\\right)` : f;
}

function wrapNegativeExpr(num: number): string {
  const f = formatNumDisplay(num);
  return num < 0 || f.includes('× 10') ? `(${f})` : f;
}

function buildSubstitutedDisplay(
  node: MathNode,
  scope: Record<string, number>,
  scientificDisplay?: Record<string, ScientificParts>
): { expr: string; latex: string } {
  const placeholders: Array<{ key: string; parts: ScientificParts }> = [];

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

    return makeConstNode(scope[name]);
  });

  let expr = formatScientificUnicode(nodeToCleanExpr(cloned));
  let latex = safeExprToLatex(nodeToCleanExpr(cloned));

  for (const { key, parts } of placeholders) {
    const texRep = formatScientificPartsLatex(parts);
    const exprRep = formatScientificPartsUnicode(parts);
    latex = latex.replace(new RegExp(`\\\\mathit\\{${key}\\}`, 'g'), texRep);
    latex = latex.replace(new RegExp(`\\b${key}\\b`, 'g'), texRep);
    expr = expr.replace(new RegExp(`\\b${key}\\b`, 'g'), exprRep);
  }

  return { expr, latex };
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
  scientificDisplay?: Record<string, ScientificParts>
): SolutionStep[] {
  const steps: SolutionStep[] = [];
  const prefixExpr = lhsVar ? `${formatVariableDisplay(lhsVar)} = ` : '';
  const prefixTex = lhsVar ? `${variableToLatex(lhsVar)} = ` : '';

  const pushUniqueStep = (title: string, exprBody: string, note?: string, customLatex?: string) => {
    const displayBody = formatScientificUnicode(exprBody);
    const fullExpr = `${prefixExpr}${formatExpressionDisplay(displayBody)}`.trim();
    const last = steps[steps.length - 1];
    if (last && last.expression === fullExpr) return;
    steps.push({
      title,
      expression: fullExpr,
      latex: `${prefixTex}${customLatex ?? safeExprToLatex(exprBody)}`,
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
      const subDisplay = buildSubstitutedDisplay(parsed, scope, scientificDisplay);
      pushUniqueStep('Substitusi nilai variabel yang diketahui', subDisplay.expr, undefined, subDisplay.latex);
    }

    for (let iter = 0; iter < 12; iter++) {
      const cat = findHighestPriorityCategory(working);
      if (!cat) break;
      const { node: next, changed } = reduceCategoryOnce(working, cat, angleUnit);
      if (!changed) break;
      working = next;
      const isFinal = findHighestPriorityCategory(working) === null;
      if (isFinal && finalResult.ok) {
        pushUniqueStep(
          'Hasil akhir perhitungan',
          finalResult.formatted,
          undefined,
          formatNumTex(finalResult.value ?? Number(finalResult.formatted))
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
    const finalExpr = `${prefixExpr}${formatScientificUnicode(finalResult.formatted)}`.trim();
    const last = steps[steps.length - 1];
    if (last.expression !== finalExpr) {
      steps.push({
        title: 'Hasil akhir perhitungan',
        expression: finalExpr,
        latex: `${prefixTex}${formatNumTex(finalResult.value ?? Number(finalResult.formatted))}`,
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
  varName: string
): { expr: string; latex: string } {
  const varTex = variableToLatex(varName);
  const exprParts: string[] = [];
  const texParts: string[] = [];

  const pushTerm = (coef: number, exprSuffix: string, texSuffix: string) => {
    if (coef === 0 || Math.abs(coef) < 1e-300) return;
    const isNeg = coef < 0;
    const absVal = Math.abs(coef);
    const isOne = Math.abs(absVal - 1) <= 1e-12 && exprSuffix !== '';
    const coefExpr = isOne ? '' : formatNumDisplay(absVal);
    const coefTex = isOne ? '' : formatNumTex(absVal);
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
  scientificDisplay?: Record<string, ScientificParts>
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
  const hasExplicitSci = Boolean(scientificDisplay && Object.keys(scientificDisplay).length > 0);
  const subLhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(lhsNode, scope, scientificDisplay)
    : (() => {
        const subLhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(lhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subLhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr) };
      })();
  const subRhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(rhsNode, scope, scientificDisplay)
    : (() => {
        const subRhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(rhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subRhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr) };
      })();

  const subEqExpr = `${subLhsDisp.expr} = ${subRhsDisp.expr}`;
  const steps: SolutionStep[] = [
    {
      title: 'Persamaan awal',
      expression: formatExpressionDisplay(rawEquation),
      latex: expressionToLatex(rawEquation),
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

    const lhsLinear = formatPolyTerms(0, bVal, 0, targetVar);
    steps.push({
      title: `Sederhanakan ke bentuk linear (${formatVariableDisplay(targetVar)} di ruas kiri)`,
      expression: `${lhsLinear.expr} = ${formatNumericResult(rhsConst)}`,
      latex: `${lhsLinear.latex} = ${formatNumTex(rhsConst)}`,
    });

    if (Math.abs(bVal - 1) > 1e-12) {
      steps.push({
        title: `Bagi kedua ruas dengan ${formatNumericResult(bVal)}`,
        expression: `${formatVariableDisplay(targetVar)} = ${formatNumericResult(rhsConst)} / ${wrapNegativeExpr(bVal)}`,
        latex: `${varTex} = \\frac{${formatNumTex(rhsConst)}}{${formatNumTex(bVal)}}`,
      });
    }

    steps.push({
      title: `Nilai ${formatVariableDisplay(targetVar)}`,
      expression: `${formatVariableDisplay(targetVar)} = ${formatNumericResult(root)}`,
      latex: `${varTex} = ${formatNumTex(root)}`,
    });

    return {
      ok: true,
      value: root,
      formatted: formatNumericResult(root),
      steps,
      allSolutions: [root],
      allFormatted: [formatNumericResult(root)],
      solverMethod: 'linear',
    };
  }

  // Case 2: Quadratic equation (A*x^2 + B*x + C = 0)
  const signFlip = diffA < 0 ? -1 : 1;
  const A = diffA * signFlip;
  const B = diffB * signFlip;
  const C = diffC * signFlip;

  const quadStd = formatPolyTerms(A, B, C, targetVar);
  steps.push({
    title: 'Susun ke bentuk baku persamaan kuadrat (Ax² + Bx + C = 0)',
    expression: `${formatExpressionDisplay(quadStd.expr)} = 0`,
    latex: `${quadStd.latex} = 0`,
    note: `Diperoleh koefisien A = ${formatNumDisplay(A)}, B = ${formatNumDisplay(B)}, C = ${formatNumDisplay(C)}`,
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
      ? `- ${formatNumTex(fourAC)}`
      : `+ ${formatNumTex(Math.abs(fourAC))}`;
  const fourAcExpr =
    fourAC >= 0
      ? `- ${formatNumDisplay(fourAC)}`
      : `+ ${formatNumDisplay(Math.abs(fourAC))}`;

  let discNote = 'Karena D > 0, terdapat dua akar real yang berbeda.';
  if (D < 0) {
    discNote = 'Karena D < 0, persamaan kuadrat tidak memiliki solusi bilangan real.';
  } else if (D === 0) {
    discNote = 'Karena D = 0, persamaan memiliki tepat satu akar kembar real.';
  }

  steps.push({
    title: 'Hitung nilai diskriminan (D = B² − 4AC)',
    expression: `D = ${wrapNegativeExpr(B)}^2 - 4 * ${wrapNegativeExpr(A)} * ${wrapNegativeExpr(C)} = ${formatNumDisplay(bSq)} ${fourAcExpr} = ${formatNumDisplay(D)}`,
    latex: `D = ${wrapNegativeTex(B)}^{2} - 4 \\cdot ${wrapNegativeTex(A)} \\cdot ${wrapNegativeTex(C)} = ${formatNumTex(bSq)} ${fourAcTex} = ${formatNumTex(D)}`,
    note: discNote,
  });

  if (D < 0) {
    return {
      ok: false,
      formatted: '—',
      error: `Tidak ada solusi real untuk "${formatVariableDisplay(targetVar)}" (diskriminan D = ${formatNumericResult(D)} < 0).`,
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
      expression: `${formatVariableDisplay(targetVar)} = ${formatNumericResult(negB)} / ${formatNumericResult(twoA)}`,
      latex: `${varTex} = \\frac{-${wrapNegativeTex(B)}}{2 \\cdot ${wrapNegativeTex(A)}} = \\frac{${formatNumTex(negB)}}{${formatNumTex(twoA)}}`,
    });
    steps.push({
      title: `Akar persamaan ${formatVariableDisplay(targetVar)}`,
      expression: `${formatVariableDisplay(targetVar)} = ${formatNumericResult(root)}`,
      latex: `${varTex} = ${formatNumTex(root)}`,
    });

    return {
      ok: true,
      value: root,
      formatted: formatNumericResult(root),
      steps,
      allSolutions: [root],
      allFormatted: [formatNumericResult(root)],
      solverMethod: 'quadratic',
    };
  }

  const sqrtD = Math.sqrt(D);
  const x1 = (negB + sqrtD) / twoA;
  const x2 = (negB - sqrtD) / twoA;

  steps.push({
    title: 'Substitusi ke rumus kuadrat (rumus ABC)',
    expression: `${formatVariableDisplay(targetVar)} = (${formatNumericResult(negB)} ± sqrt(${formatNumericResult(D)})) / ${formatNumericResult(twoA)}`,
    latex: `${varTex} = \\frac{-${wrapNegativeTex(B)} \\pm \\sqrt{${formatNumTex(D)}}}{2 \\cdot ${wrapNegativeTex(A)}} = \\frac{${formatNumTex(negB)} \\pm ${formatNumTex(sqrtD)}}{${formatNumTex(twoA)}}`,
  });

  const best = pickPreferredSolution([x1, x2], preferredSeed);
  const f1 = formatNumericResult(x1);
  const f2 = formatNumericResult(x2);

  steps.push({
    title: `Hitung kedua akar (${formatVariableDisplay(targetVar)}₁ dan ${formatVariableDisplay(targetVar)}₂)`,
    expression: `${formatVariableDisplay(targetVar)}₁ = ${f1},  ${formatVariableDisplay(targetVar)}₂ = ${f2}`,
    latex: `${varTex}_{1} = ${formatNumTex(x1)}, \\quad ${varTex}_{2} = ${formatNumTex(x2)}`,
    note:
      best >= 0 && (x1 < 0 || x2 < 0)
        ? `Nilai non-negatif ${formatVariableDisplay(targetVar)} = ${formatNumericResult(best)} dipilih sebagai hasil utama.`
        : undefined,
  });

  return {
    ok: true,
    value: best,
    formatted: formatNumericResult(best),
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
  scientificDisplay?: Record<string, ScientificParts>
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

  const hasExplicitSci = Boolean(scientificDisplay && Object.keys(scientificDisplay).length > 0);
  const subLhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(lhsNode, scope, scientificDisplay)
    : (() => {
        const subLhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(lhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subLhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr) };
      })();
  const subRhsDisp = hasExplicitSci
    ? buildSubstitutedDisplay(rhsNode, scope, scientificDisplay)
    : (() => {
        const subRhs = simplifyConstantSubtrees(
          substituteVariablesIntoNode(rhsNode, scope),
          targetVar,
          scope,
          angleUnit
        );
        const expr = nodeToCleanExpr(subRhs);
        return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr) };
      })();

  const subEqExpr = `${subLhsDisp.expr} = ${subRhsDisp.expr}`;
  const steps: SolutionStep[] = [
    {
      title: 'Persamaan awal',
      expression: formatExpressionDisplay(rawEquation),
      latex: expressionToLatex(rawEquation),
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
  const pushStep = (title: string, lhs: MathNode, rhsNum: number, note?: string) => {
    const lhsExpr = nodeToCleanExpr(unwrapOuterParens(lhs));
    const rhsExpr = formatNumDisplay(rhsNum);
    const fullDisplay = formatExpressionDisplay(`${formatScientificUnicode(lhsExpr)} = ${rhsExpr}`);
    if (steps[steps.length - 1]?.expression === fullDisplay) return;
    steps.push({
      title,
      expression: fullDisplay,
      latex: `${safeExprToLatex(lhsExpr)} = ${formatNumTex(rhsNum)}`,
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
          workingLhs = varNode;
          workingRhs = workingRhs - cVal.value;
          pushStep(
            `Kurangkan kedua ruas dengan ${formatNumericResult(cVal.value)}`,
            workingLhs,
            workingRhs
          );
          continue;
        }

        if (opNode.op === '-') {
          if (leftHas) {
            const cVal = evaluateExpression(nodeToCleanExpr(right), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number') return null;
            workingLhs = left;
            workingRhs = workingRhs + cVal.value;
            pushStep(
              `Tambahkan kedua ruas dengan ${formatNumericResult(cVal.value)}`,
              workingLhs,
              workingRhs
            );
          } else {
            const cVal = evaluateExpression(nodeToCleanExpr(left), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number') return null;
            workingLhs = right;
            workingRhs = cVal.value - workingRhs;
            pushStep(
              `Isolasi suku pengurang (${formatNumericResult(cVal.value)} − hasil)`,
              workingLhs,
              workingRhs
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
          workingLhs = varNode;
          workingRhs = workingRhs / cVal.value;
          pushStep(
            `Bagi kedua ruas dengan ${formatNumDisplay(cVal.value)}`,
            workingLhs,
            workingRhs
          );
          continue;
        }

        if (opNode.op === '/') {
          if (leftHas) {
            const cVal = evaluateExpression(nodeToCleanExpr(right), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number') return null;
            workingLhs = left;
            workingRhs = workingRhs * cVal.value;
            pushStep(
              `Kalikan kedua ruas dengan ${formatNumDisplay(cVal.value)}`,
              workingLhs,
              workingRhs
            );
          } else {
            const cVal = evaluateExpression(nodeToCleanExpr(left), scope, angleUnit);
            if (!cVal.ok || typeof cVal.value !== 'number' || Math.abs(workingRhs) < 1e-300) {
              return null;
            }
            workingLhs = right;
            workingRhs = cVal.value / workingRhs;
            pushStep(
              `Tukar penyebut: ${nodeToCleanExpr(unwrapOuterParens(right))} = ${formatNumDisplay(cVal.value)} / ${wrapNegativeExpr(workingRhs === 0 ? 1 : cVal.value / workingRhs)}`,
              workingLhs,
              workingRhs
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
                  error: `Tidak ada solusi real karena kuadrat bernilai negatif (${formatNumericResult(workingRhs)}).`,
                  steps,
                  solverMethod: 'inverse',
                };
              }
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
              pushStep(
                'Tarik akar kuadrat kedua ruas (±√)',
                workingLhs,
                workingRhs,
                posRoot > 0
                  ? `Terdapat dua kemungkinan nilai ±${formatNumericResult(posRoot)}; nilai ${formatNumericResult(chosen)} dipilih.`
                  : undefined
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
  const finalExpr = `${varDisplay} = ${formatNumericResult(workingRhs)}`;
  const last = steps[steps.length - 1];
  if (!last || last.expression !== finalExpr) {
    steps.push({
      title: `Hasil akhir ${varDisplay}`,
      expression: finalExpr,
      latex: `${varTex} = ${formatNumTex(workingRhs)}`,
    });
  } else {
    last.title = `Hasil akhir ${varDisplay}`;
  }

  return {
    ok: true,
    value: workingRhs,
    formatted: formatNumericResult(workingRhs),
    steps,
    allSolutions: extraRoots,
    allFormatted: extraRoots?.map((r) => formatNumericResult(r)),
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
  scientificDisplay?: Record<string, ScientificParts>
): SolveWithStepsResult {
  const validation = validateExpression(rawExpression);
  if (!validation.valid) {
    return { ok: false, formatted: '—', error: validation.error, steps: [] };
  }

  if (!validation.isEquation || !validation.lhs || !validation.rhs) {
    const evalRes = evaluateExpression(rawExpression, knownVariables, angleUnit);
    const steps = buildDirectEvaluationSteps(
      validation.normalized,
      undefined,
      validation.normalized,
      knownVariables,
      angleUnit,
      evalRes,
      scientificDisplay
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
      const evalRes = evaluateExpression(rhsStr, knownVariables, angleUnit);
      const steps = buildDirectEvaluationSteps(
        validation.normalized,
        targetVar,
        rhsStr,
        knownVariables,
        angleUnit,
        evalRes,
        scientificDisplay
      );
      return { ...evalRes, steps, solverMethod: 'direct' };
    }

    if (
      rhsNode.type === 'SymbolNode' &&
      (rhsNode as unknown as { name: string }).name === targetVar &&
      !lhsVars.includes(targetVar)
    ) {
      const evalRes = evaluateExpression(lhsStr, knownVariables, angleUnit);
      const steps = buildDirectEvaluationSteps(
        validation.normalized,
        targetVar,
        lhsStr,
        knownVariables,
        angleUnit,
        evalRes,
        scientificDisplay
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
      scientificDisplay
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
      scientificDisplay
    );
    if (inverseResult) {
      return inverseResult;
    }

    // 4. Numerical fallback + verification steps for general transcendental equations
    const numericRes = solveEquation(
      rawExpression,
      knownVariables,
      targetVar,
      angleUnit,
      preferredSeed
    );

    const hasExplicitSci = Boolean(scientificDisplay && Object.keys(scientificDisplay).length > 0);
    const subLhsDisp = hasExplicitSci
      ? buildSubstitutedDisplay(lhsNode, knownVariables, scientificDisplay)
      : (() => {
          const subLhs = simplifyConstantSubtrees(
            substituteVariablesIntoNode(lhsNode, knownVariables),
            targetVar,
            knownVariables,
            angleUnit
          );
          const expr = nodeToCleanExpr(subLhs);
          return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr) };
        })();
    const subRhsDisp = hasExplicitSci
      ? buildSubstitutedDisplay(rhsNode, knownVariables, scientificDisplay)
      : (() => {
          const subRhs = simplifyConstantSubtrees(
            substituteVariablesIntoNode(rhsNode, knownVariables),
            targetVar,
            knownVariables,
            angleUnit
          );
          const expr = nodeToCleanExpr(subRhs);
          return { expr: formatScientificUnicode(expr), latex: safeExprToLatex(expr) };
        })();
    const varTex = variableToLatex(targetVar);

    const varDisplay = formatVariableDisplay(targetVar);
    const subEqExpr = `${subLhsDisp.expr} = ${subRhsDisp.expr}`;
    const steps: SolutionStep[] = [
      {
        title: 'Persamaan awal',
        expression: formatExpressionDisplay(validation.normalized),
        latex: expressionToLatex(validation.normalized),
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
        expression: `${varDisplay} = ${numericRes.formatted}`,
        latex: `${varTex} = ${formatNumTex(val)}`,
      });

      if (lhsCheck.ok && rhsCheck.ok) {
        steps.push({
          title: 'Verifikasi keseimbangan kedua ruas',
          expression: `${lhsCheck.formatted} = ${rhsCheck.formatted}`,
          latex: `${formatNumTex(lhsCheck.value!)} \\approx ${formatNumTex(rhsCheck.value!)}`,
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
