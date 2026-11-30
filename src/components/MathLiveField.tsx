import {
  forwardRef,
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
  onChange: (nextLatex: string) => void;
  onKeyboardVisibilityChange?: (visible: boolean) => void;
}

export const MathLiveField = forwardRef<MathLiveFieldHandle, MathLiveFieldProps>(
  function MathLiveField(
    {
      id,
      value,
      placeholder,
      ariaLabel = 'Editor rumus matematika visual',
      onChange,
      onKeyboardVisibilityChange,
    },
    ref
  ) {
    const mfRef = useRef<MathfieldElement | null>(null);
    const lastSyncedLatexRef = useRef<string>(value);
    const onChangeRef = useRef(onChange);
    const onKeyboardVisibilityChangeRef = useRef(onKeyboardVisibilityChange);
    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
      onChangeRef.current = onChange;
    }, [onChange]);

    useEffect(() => {
      onKeyboardVisibilityChangeRef.current = onKeyboardVisibilityChange;
    }, [onKeyboardVisibilityChange]);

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
        try {
          window.mathVirtualKeyboard?.hide();
          onKeyboardVisibilityChangeRef.current?.(false);
        } catch {
          // Ignore cleanup errors
        }
      };
    }, [ariaLabel]);

    useEffect(() => {
      const mf = mfRef.current;
      if (!mf) return;
      if (value !== lastSyncedLatexRef.current && mf.getValue('latex') !== value) {
        mf.setValue(value, { silenceNotifications: true });
        lastSyncedLatexRef.current = value;
      }
    }, [value]);

    useImperativeHandle(
      ref,
      () => ({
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
      }),
      []
    );

    const isEmpty = value.trim() === '';

    return (
      <div
        className={`relative rounded-lg border bg-white dark:bg-[#0F141F] transition-colors ${
          isFocused
            ? 'border-sky-500 ring-2 ring-sky-500/40'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {isEmpty && placeholder && !isFocused && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3.5 right-3.5 flex items-center text-sm text-slate-400 dark:text-slate-500 truncate"
          >
            {placeholder}
          </div>
        )}
        <math-field id={id} ref={mfRef} />
      </div>
    );
  }
);
