import { useEffect, useRef, useState } from 'react';
import {
  composeScientificString,
  extractExplicitScientificNotation,
  parseScientificParts,
} from '../lib/mathEngine';

interface ScientificNumberInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  size?: 'default' | 'compact';
}

export function ScientificNumberInput({
  value,
  onChange,
  placeholder = '0',
  ariaLabel,
  size = 'default',
}: ScientificNumberInputProps) {
  const initialExplicit = extractExplicitScientificNotation(value);
  const [sciOpen, setSciOpen] = useState<boolean>(Boolean(initialExplicit));
  const [mantissa, setMantissa] = useState<string>(initialExplicit?.mantissa ?? value);
  const [exp, setExp] = useState<string>(
    initialExplicit ? String(initialExplicit.exp) : ''
  );

  const lastEmittedRef = useRef<string>(value);
  const mantissaInputRef = useRef<HTMLInputElement | null>(null);
  const expInputRef = useRef<HTMLInputElement | null>(null);

  // Sync only when value changes externally (e.g. Reset default, History load, formula switch)
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;

    const explicit = extractExplicitScientificNotation(value);
    if (explicit) {
      setSciOpen(true);
      setMantissa(explicit.mantissa);
      setExp(String(explicit.exp));
    } else {
      setSciOpen(false);
      setMantissa(value);
      setExp('');
    }
  }, [value]);

  const emitValue = (next: string) => {
    lastEmittedRef.current = next;
    onChange(next);
  };

  const handleToggleSci = () => {
    if (!sciOpen) {
      const parts = parseScientificParts(value);
      if (parts) {
        setMantissa(parts.mantissa);
        setExp(parts.exp === 0 ? '' : String(parts.exp));
        setSciOpen(true);
        requestAnimationFrame(() => {
          if (parts.exp === 0) {
            expInputRef.current?.focus();
          } else {
            mantissaInputRef.current?.focus();
          }
        });
      } else {
        setMantissa(value.trim());
        setExp('');
        setSciOpen(true);
        requestAnimationFrame(() => {
          if (value.trim()) {
            expInputRef.current?.focus();
          } else {
            mantissaInputRef.current?.focus();
          }
        });
      }
      return;
    }

    const composed = composeScientificString(mantissa, exp);
    setSciOpen(false);
    emitValue(composed);
  };

  const handleMantissaChange = (nextMantissa: string) => {
    setMantissa(nextMantissa);
    // Allow pasting full scientific notation like "9.11e-31" or "3×10^8" into the mantissa box
    const explicit = extractExplicitScientificNotation(nextMantissa);
    if (explicit) {
      setMantissa(explicit.mantissa);
      setExp(String(explicit.exp));
      emitValue(composeScientificString(explicit.mantissa, String(explicit.exp)));
      return;
    }
    emitValue(composeScientificString(nextMantissa, exp));
  };

  const handleExpChange = (nextExp: string) => {
    // Allow optional leading minus/plus and digits only
    const cleaned = nextExp.replace(/−/g, '-').replace(/[^0-9+-]/g, '');
    setExp(cleaned);
    emitValue(composeScientificString(mantissa, cleaned));
  };

  const isCompact = size === 'compact';
  const inputPad = isCompact ? 'px-2.5 py-2 text-sm' : 'px-3.5 py-2.5 text-base sm:text-sm';
  const toggleClasses = isCompact
    ? 'px-1.5 py-1 text-[11px] rounded'
    : 'px-2 py-1 text-xs rounded-md';

  if (sciOpen) {
    return (
      <div className="flex items-center gap-1.5 w-full min-w-0">
        <input
          ref={mantissaInputRef}
          type="text"
          inputMode="decimal"
          value={mantissa}
          onChange={(e) => handleMantissaChange(e.target.value)}
          placeholder="1"
          aria-label={ariaLabel ? `${ariaLabel} (mantisa)` : 'Mantisa'}
          className={`flex-1 min-w-0 ${inputPad} rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500`}
        />
        <span
          aria-hidden="true"
          className="font-mono text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap"
        >
          ×10^
        </span>
        <input
          ref={expInputRef}
          type="text"
          inputMode="text"
          value={exp}
          onChange={(e) => handleExpChange(e.target.value)}
          placeholder="n"
          aria-label={ariaLabel ? `${ariaLabel} (pangkat 10)` : 'Pangkat 10'}
          className={`${
            isCompact ? 'w-12 px-1.5 py-2 text-sm' : 'w-16 px-2 py-2.5 text-base sm:text-sm'
          } rounded-lg border border-sky-500/50 bg-sky-50/40 dark:bg-sky-950/30 font-mono text-center text-sky-700 dark:text-sky-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 shrink-0`}
        />
        <button
          type="button"
          onClick={handleToggleSci}
          aria-pressed={true}
          title="Matikan mode pengali 10 pangkat"
          aria-label={
            ariaLabel
              ? `Matikan pengali 10 pangkat untuk ${ariaLabel}`
              : 'Matikan pengali 10 pangkat'
          }
          className={`${toggleClasses} font-mono font-semibold border border-sky-500 bg-sky-600 text-white hover:bg-sky-700 transition-colors cursor-pointer shrink-0`}
        >
          ×10ⁿ
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex items-center w-full min-w-0">
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => emitValue(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`w-full ${inputPad} ${
          isCompact ? 'pr-12' : 'pr-14'
        } rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500`}
      />
      <button
        type="button"
        onClick={handleToggleSci}
        aria-pressed={false}
        title="Aktifkan pengali 10 pangkat (mis. 9.11 × 10⁻³¹ atau 3 × 10⁸)"
        aria-label={
          ariaLabel
            ? `Aktifkan pengali 10 pangkat untuk ${ariaLabel}`
            : 'Aktifkan pengali 10 pangkat'
        }
        className={`absolute right-1.5 ${toggleClasses} font-mono font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F141F] text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer`}
      >
        ×10ⁿ
      </button>
    </div>
  );
}
