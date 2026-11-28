import { useLayoutEffect, useRef, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { formatAmountInput, toAsciiDigits } from '../../lib/format';

interface AmountInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Raw ASCII digits, without separators (e.g. "1500000"). */
  value: string;
  /** Receives the next raw ASCII digit string, without separators. */
  onChange: (digits: string) => void;
}

const DIGIT = /[0-9۰-۹٠-٩]/;

/** How many digits appear in a snippet of (possibly formatted) text. */
function countDigits(text: string): number {
  let count = 0;
  for (const char of text) if (DIGIT.test(char)) count += 1;
  return count;
}

/** Index just after the n-th digit in `text`. */
function caretAfterDigit(text: string, n: number): number {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (DIGIT.test(text[i])) {
      seen += 1;
      if (seen === n) return i + 1;
    }
  }
  return text.length;
}

/**
 * Text input for monetary amounts. The user types digits (Persian or ASCII) and the
 * field shows Persian digits grouped with thousands separators, e.g. ۱,۵۰۰,۰۰۰.
 * The caret is kept next to the digit the user was editing instead of jumping to
 * the end, so correcting a middle digit behaves normally.
 */
export function AmountInput({ value, onChange, ...props }: AmountInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  /** Digit index the caret should sit after once the formatted value renders. */
  const pendingCaret = useRef<number | null>(null);
  const display = formatAmountInput(value);

  useLayoutEffect(() => {
    const input = ref.current;
    if (!input || pendingCaret.current === null) return;
    const position = caretAfterDigit(display, pendingCaret.current);
    pendingCaret.current = null;
    input.setSelectionRange(position, position);
  }, [display]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const caret = input.selectionStart ?? input.value.length;
    const digitsBefore = countDigits(input.value.slice(0, caret));
    const digits = toAsciiDigits(input.value).replace(/\D/g, '');
    pendingCaret.current = Math.min(digitsBefore, digits.length);
    onChange(digits);
  };

  return (
    <input
      {...props}
      ref={ref}
      type="text"
      inputMode="numeric"
      value={display}
      onChange={handleChange}
    />
  );
}
