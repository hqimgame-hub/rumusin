import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import 'mathlive/static.css';

// Fonts are bundled via mathlive/fonts.css and mathlive/static.css;
// disable runtime directory fetches to prevent 404 requests.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'math-field': React.DetailedHTMLProps<
        React.HTMLAttributes<MathfieldElement>,
        MathfieldElement
      >;
    }
  }
}

export interface MathLiveFieldHandle {
  insertLatex: (latexSnippet: string) => void;
  backspace: () => void;
  clear: () => void;
  toggleKeyboard: () => void;
  showKeyboard: () => void;
  hideKeyboard: () => void;
  focus: () => void;
}

interface MathLiveFieldProps {
  id?: string;
  value: string;
  placeholder?: string;
  ariaLabel?: string;
  size?: 'default' | 'compact';
  hideKeyboardOnUnmount?: boolean;
  onChange: (nextLatex: string) => void;
  onFocusField?: (handle: MathLiveFieldHandle) => void;
  onKeyboardVisibilityChange?: (visible: boolean) => void;
}

export const MathLiveField = forwardRef<MathLiveFieldHandle, MathLiveFieldProps>(
  function MathLiveField(
    {
      id,
      value,
      placeholder,
      ariaLabel = 'Editor rumus matematika visual',
      size = 'default',
      hideKeyboardOnUnmount = false,
      onChange,
      onFocusField,
      onKeyboardVisibilityChange,
    },
    ref
  ) {
    const mfRef = useRef<MathfieldElement | null>(null);
    const lastSyncedLatexRef = useRef<string>(value);
    const onChangeRef = useRef(onChange);
    const onFocusFieldRef = useRef(onFocusField);
    const onKeyboardVisibilityChangeRef = useRef(onKeyboardVisibilityChange);
    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
      onChangeRef.current = onChange;
    }, [onChange]);

    useEffect(() => {
      onFocusFieldRef.current = onFocusField;
    }, [onFocusField]);

    useEffect(() => {
      onKeyboardVisibilityChangeRef.current = onKeyboardVisibilityChange;
    }, [onKeyboardVisibilityChange]);

    const buildHandle = (): MathLiveFieldHandle => ({
      insertLatex: (latexSnippet: string) => {
        const mf = mfRef.current;
        if (!mf) return;
        mf.focus();
        mf.insert(latexSnippet, {
          focus: true,
          feedback: false,
          selectionMode: 'placeholder',
        });
        const nextLatex = mf.getValue('latex');
        lastSyncedLatexRef.current = nextLatex;
        onChangeRef.current(nextLatex);
      },
      backspace: () => {
        const mf = mfRef.current;
        if (!mf) return;
        mf.focus();
        mf.executeCommand('deleteBackward');
        const nextLatex = mf.getValue('latex');
        lastSyncedLatexRef.current = nextLatex;
        onChangeRef.current(nextLatex);
      },
      clear: () => {
        const mf = mfRef.current;
        if (!mf) return;
        mf.setValue('', { silenceNotifications: true });
        lastSyncedLatexRef.current = '';
        onChangeRef.current('');
        mf.focus();
      },
      toggleKeyboard: () => {
        const mf = mfRef.current;
        if (mf) {
          mf.mathVirtualKeyboardPolicy = 'sandboxed';
        }
        const vkbd = window.mathVirtualKeyboard;
        if (!vkbd) return;
        if (vkbd.visible) {
          vkbd.hide();
        } else {
          mf?.focus();
          vkbd.show({ animate: true });
        }
        onKeyboardVisibilityChangeRef.current?.(Boolean(vkbd.visible));
      },
      showKeyboard: () => {
        const mf = mfRef.current;
        if (mf) {
          mf.mathVirtualKeyboardPolicy = 'sandboxed';
        }
        const vkbd = window.mathVirtualKeyboard;
        if (!vkbd) return;
        mf?.focus();
        vkbd.show({ animate: true });
        onKeyboardVisibilityChangeRef.current?.(Boolean(vkbd.visible));
      },
      hideKeyboard: () => {
        const vkbd = window.mathVirtualKeyboard;
        if (!vkbd) return;
        vkbd.hide();
        onKeyboardVisibilityChangeRef.current?.(false);
      },
      focus: () => {
        mfRef.current?.focus();
      },
    });

    const handleInstanceRef = useRef<MathLiveFieldHandle>(buildHandle());

    useEffect(() => {
      const mf = mfRef.current;
      if (!mf) return;

      // Must set 'sandboxed' BEFORE reading window.mathVirtualKeyboard so MathLive
      // mounts the real local VirtualKeyboard even inside an iframe preview.
      mf.mathVirtualKeyboardPolicy = 'sandboxed';
      mf.smartFence = true;
      mf.smartSuperscript = true;
      mf.smartMode = false;
      mf.defaultMode = 'math';
      mf.removeExtraneousParentheses = false;
      mf.setAttribute('aria-label', ariaLabel);
      mf.setAttribute('data-size', size);

      const vkbd = window.mathVirtualKeyboard;
      try {
        if (vkbd) {
          vkbd.layouts = ['numeric', 'symbols', 'alphabetic', 'greek'];
        }
      } catch {
        // Ignore if virtual keyboard configuration is restricted
      }

      if (mf.getValue('latex') !== value) {
        mf.setValue(value, { silenceNotifications: true });
        lastSyncedLatexRef.current = value;
      }

      const handleInput = () => {
        const nextLatex = mf.getValue('latex');
        lastSyncedLatexRef.current = nextLatex;
        onChangeRef.current(nextLatex);
      };

      const handleFocus = () => {
        setIsFocused(true);
        onFocusFieldRef.current?.(handleInstanceRef.current);
        if (window.matchMedia?.('(pointer: coarse)').matches) {
          window.mathVirtualKeyboard?.show({ animate: true });
        }
      };
      const handleBlur = () => setIsFocused(false);

      mf.addEventListener('input', handleInput);
      mf.addEventListener('focus', handleFocus);
      mf.addEventListener('blur', handleBlur);

      const handleVkbdToggle = () => {
        onKeyboardVisibilityChangeRef.current?.(
          Boolean(window.mathVirtualKeyboard?.visible)
        );
      };
      vkbd?.addEventListener('virtual-keyboard-toggle', handleVkbdToggle);

      return () => {
        mf.removeEventListener('input', handleInput);
        mf.removeEventListener('focus', handleFocus);
        mf.removeEventListener('blur', handleBlur);
        vkbd?.removeEventListener('virtual-keyboard-toggle', handleVkbdToggle);
        if (hideKeyboardOnUnmount) {
          try {
            window.mathVirtualKeyboard?.hide();
            onKeyboardVisibilityChangeRef.current?.(false);
          } catch {
            // Ignore cleanup errors
          }
        }
      };
    }, [ariaLabel, size, hideKeyboardOnUnmount]);

    useEffect(() => {
      const mf = mfRef.current;
      if (!mf) return;
      if (value !== lastSyncedLatexRef.current && mf.getValue('latex') !== value) {
        mf.setValue(value, { silenceNotifications: true });
        lastSyncedLatexRef.current = value;
      }
    }, [value]);

    useImperativeHandle(ref, () => handleInstanceRef.current, []);

    const isEmpty = value.trim() === '';

    return (
      <div
        className={`relative rounded-lg border transition-colors ${
          size === 'compact'
            ? 'bg-white dark:bg-[#07090E]'
            : 'bg-white dark:bg-[#0F141F]'
        } ${
          isFocused
            ? 'border-sky-500 ring-2 ring-sky-500/40'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {isEmpty && placeholder && !isFocused && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 flex items-center text-slate-400 dark:text-slate-500 truncate ${
              size === 'compact'
                ? 'left-3 right-3 text-xs sm:text-sm'
                : 'left-3.5 right-3.5 text-sm'
            }`}
          >
            {placeholder}
          </div>
        )}
        <math-field id={id} ref={mfRef} />
      </div>
    );
  }
);

function estimateLatexVisibleLength(tex: string): number {
  return tex
    .replace(/\\left|\\right|\\mathit|\\mathrm|\\operatorname|\\quad/g, '')
    .replace(/\\times|\\cdot|\\pm|\\approx/g, 'x')
    .replace(/\\[a-zA-Z]+/g, 'x')
    .replace(/[{}^_\s]/g, '').length;
}

/**
 * Splits a LaTeX string strictly at top-level '=' operators (outside braces
 * and \left...\right groups).
 */
export function splitLatexTopLevelEquals(latex: string): string[] {
  const parts: string[] = [];
  let braceDepth = 0;
  let lrDepth = 0;
  let start = 0;

  for (let i = 0; i < latex.length; i++) {
    const ch = latex[i];
    if (ch === '\\') {
      if (latex.startsWith('\\left', i) && !/[a-zA-Z]/.test(latex[i + 5] || '')) {
        lrDepth++;
        i += 4;
        continue;
      }
      if (latex.startsWith('\\right', i) && !/[a-zA-Z]/.test(latex[i + 6] || '')) {
        lrDepth = Math.max(0, lrDepth - 1);
        i += 5;
        continue;
      }
      // Skip escaped symbol or command name
      i++;
      while (i < latex.length && /[a-zA-Z]/.test(latex[i])) i++;
      i--;
      continue;
    }
    if (ch === '{') {
      braceDepth++;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (ch === '=' && braceDepth === 0 && lrDepth === 0) {
      const seg = latex.slice(start, i).trim();
      if (seg) parts.push(seg);
      start = i + 1;
    }
  }

  const tail = latex.slice(start).trim();
  if (tail) parts.push(tail);
  return parts.length > 0 ? parts : [latex];
}

function buildDisplayLines(latex: string, multiline: boolean): { tex: string; indent: boolean }[] {
  if (!multiline) return [{ tex: latex, indent: false }];
  const parts = splitLatexTopLevelEquals(latex);
  if (parts.length <= 1) return [{ tex: latex, indent: false }];

  // Keep short 2-part equations (e.g. "E = m c^2" or "x = 3") on one line
  if (parts.length === 2) {
    const totalLen = estimateLatexVisibleLength(parts[0]) + estimateLatexVisibleLength(parts[1]) + 2;
    if (totalLen <= 42) {
      return [{ tex: latex, indent: false }];
    }
    return [
      { tex: parts[0], indent: false },
      { tex: `= ${parts[1]}`, indent: true },
    ];
  }

  // Chained equations (A = B = C = D): pair short LHS with first RHS, then break each '='
  const lhsLen = estimateLatexVisibleLength(parts[0]);
  if (lhsLen <= 10) {
    return [
      { tex: `${parts[0]} = ${parts[1]}`, indent: false },
      ...parts.slice(2).map((p) => ({ tex: `= ${p}`, indent: true })),
    ];
  }

  return [
    { tex: parts[0], indent: false },
    ...parts.slice(1).map((p) => ({ tex: `= ${p}`, indent: true })),
  ];
}

function SingleReadOnlyMath({ latex }: { latex: string }) {
  const mfRef = useRef<MathfieldElement | null>(null);

  useEffect(() => {
    const mf = mfRef.current;
    if (!mf) return;
    mf.readOnly = true;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.setAttribute('data-display', 'true');
    if (mf.getValue('latex') !== latex) {
      mf.setValue(latex, { silenceNotifications: true });
    }
  }, [latex]);

  return <math-field ref={mfRef} read-only />;
}

interface MathLatexDisplayProps {
  latex: string;
  ariaLabel?: string;
  multiline?: boolean;
}

export function MathLatexDisplay({
  latex,
  ariaLabel,
  multiline = false,
}: MathLatexDisplayProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const hasMoreRight = el.scrollWidth > el.clientWidth + 2 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setCanScrollRight(hasMoreRight);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Check after initial render and after MathLive upgrades/paints
    const t1 = window.setTimeout(checkOverflow, 60);
    const t2 = window.setTimeout(checkOverflow, 250);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(checkOverflow);
      ro.observe(el);
    }
    window.addEventListener('resize', checkOverflow);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro?.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [latex, multiline, checkOverflow]);

  const lines = buildDisplayLines(latex, multiline);

  return (
    <div className="relative min-w-0 w-full" aria-label={ariaLabel} role="math">
      <div
        ref={scrollRef}
        onScroll={checkOverflow}
        className="math-scroll-container min-w-0 w-full pb-0.5"
      >
        <div className="flex flex-col items-start gap-1 w-max min-w-full">
          {lines.map((line, idx) => (
            <div
              key={`${idx}-${line.tex.slice(0, 16)}`}
              className={line.indent ? 'pl-3 sm:pl-4' : undefined}
            >
              <SingleReadOnlyMath latex={line.tex} />
            </div>
          ))}
        </div>
      </div>
      {canScrollRight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-white dark:from-[#07090E] to-transparent"
        />
      )}
    </div>
  );
}
