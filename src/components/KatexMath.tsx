import { useEffect, useMemo, useRef } from 'react';
import katex from 'katex';
import { expressionToLatex, variableToLatex } from '../lib/latexMathBridge';

interface KatexMathProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Lightweight static LaTeX renderer powered by KaTeX.
 * Uses direct DOM rendering with `trust: false` (no raw innerHTML string injection).
 */
export function KatexMath({
  latex,
  displayMode = false,
  className = '',
  ariaLabel,
}: KatexMathProps) {
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!latex) {
      el.textContent = '';
      return;
    }
    try {
      katex.render(latex, el, {
        displayMode,
        throwOnError: false,
        trust: false,
        strict: 'ignore',
        output: 'htmlAndMathml',
      });
    } catch {
      el.textContent = latex;
    }
  }, [latex, displayMode]);

  return (
    <span
      ref={containerRef}
      className={className}
      aria-label={ariaLabel}
      role={ariaLabel ? 'math' : undefined}
    />
  );
}

interface KatexFormulaProps {
  expression: string;
  displayMode?: boolean;
  notationMode?: 'auto' | 'scientific';
  className?: string;
  ariaLabel?: string;
}

export function KatexFormula({
  expression,
  displayMode = false,
  notationMode = 'auto',
  className = '',
  ariaLabel,
}: KatexFormulaProps) {
  const latex = useMemo(
    () => expressionToLatex(expression, { notationMode }),
    [expression, notationMode]
  );

  return (
    <KatexMath
      latex={latex}
      displayMode={displayMode}
      className={className}
      ariaLabel={ariaLabel ?? expression}
    />
  );
}

interface KatexVarProps {
  name: string;
  className?: string;
}

export function KatexVar({ name, className = '' }: KatexVarProps) {
  const latex = useMemo(() => variableToLatex(name), [name]);

  return (
    <KatexMath
      latex={latex}
      displayMode={false}
      className={`katex-inline-tight inline-block align-baseline ${className}`}
    />
  );
}
