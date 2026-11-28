import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { copyText } from '../../lib/clipboard';
import { formatNumber } from '../../lib/format';
import { CheckIcon, CopyIcon } from './Icons';

interface CopyAmountButtonProps {
  amount: number;
  /** Text placed on the clipboard; defaults to the formatted Persian amount. */
  text?: string;
  className?: string;
}

/**
 * Small icon that copies an amount next to the text it belongs to. It is a span rather
 * than a button because amounts are often rendered inside a row that is itself a button
 * (the expense list); clicks are stopped so the row does not open.
 */
export function CopyAmountButton({ amount, text, className = '' }: CopyAmountButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async (event: MouseEvent | KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const ok = await copyText(text ?? formatNumber(amount));
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <span
      role="button"
      tabIndex={0}
      className={`copy-amount-btn${copied ? ' copy-amount-btn--copied' : ''}${className ? ` ${className}` : ''}`}
      aria-label={copied ? 'کپی شد' : 'کپی مبلغ'}
      title={copied ? 'کپی شد' : 'کپی مبلغ'}
      onClick={copy}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') void copy(event);
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </span>
  );
}
