import { useEffect, useMemo, useState } from 'react';
import type { Category, Expense } from '../db/types';
import { formatAmountInput, formatNumber, parseDigits } from '../lib/format';
import { formatJalaliDate, formatMonthName, monthLength, nextMonth, toPersianDigits } from '../lib/jalaali';
import { isMovableExpense, moveExpenses } from '../services/expenses';
import { AmountInput } from './ui/AmountInput';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { CopyAmountButton } from './ui/CopyAmountButton';

interface MoveToNextMonthDialogProps {
  open: boolean;
  /** Expenses of the month being left; fixed and loan rows are filtered out here. */
  expenses: Expense[];
  categories: Category[];
  year: number;
  month: number;
  /** preselect a single expense opened from its detail view */
  initialSelectedIds?: string[];
  onClose: () => void;
  onMoved: (target: { year: number; month: number }, count: number) => void;
}

interface RowState {
  amount: string;
  day: number;
}

/**
 * Move the month's daily expenses — every one of them, editable one by one — to the next
 * month. Recurring expenses and loan installments stay put: their month is owned by the
 * template/installment, not by the expense row.
 */
export function MoveToNextMonthDialog({
  open,
  expenses,
  categories,
  year,
  month,
  initialSelectedIds,
  onClose,
  onMoved,
}: MoveToNextMonthDialogProps) {
  const target = nextMonth(year, month);
  const targetDays = monthLength(target.year, target.month);
  const movable = useMemo(() => expenses.filter(isMovableExpense), [expenses]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial = initialSelectedIds?.length
      ? new Set(movable.filter((e) => initialSelectedIds.includes(e.id)).map((e) => e.id))
      : new Set(movable.map((e) => e.id));
    setSelected(initial);
    setRows(Object.fromEntries(movable.map((e) => [
      e.id,
      { amount: String(e.amount), day: Math.min(e.day, targetDays) },
    ])));
    setError('');
    setBusy(false);
  }, [open, initialSelectedIds, movable, targetDays]);

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'نامشخص';

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = movable.length > 0 && selected.size === movable.length;
  const selectedSum = movable
    .filter((e) => selected.has(e.id))
    .reduce((sum, e) => sum + parseDigits(rows[e.id]?.amount ?? String(e.amount)), 0);

  const confirm = async () => {
    if (busy || selected.size === 0) return;
    const updates = movable
      .filter((e) => selected.has(e.id))
      .map((e) => ({
        id: e.id,
        amount: parseDigits(rows[e.id]?.amount ?? String(e.amount)),
        day: rows[e.id]?.day ?? e.day,
      }));
    if (updates.some((u) => u.amount <= 0)) {
      setError('مبلغ هر آیتم انتخاب‌شده باید بزرگ‌تر از صفر باشد.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const moved = await moveExpenses(target.year, target.month, updates);
      onMoved(target, moved);
    } catch {
      setError('انتقال انجام نشد. دوباره تلاش کنید.');
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`انتقال به ${formatMonthName(target.year, target.month)}`}>
      <p className="move-expenses__hint">
        هزینه‌های انتخاب‌شده از این ماه به ماه بعد منتقل می‌شوند؛ حذف نمی‌شوند. هزینه‌های
        ثابت و اقساط وام منتقل نمی‌شوند. مبلغ و روز هر آیتم را می‌توانید همین‌جا به‌روزرسانی
        کنید.
      </p>

      {movable.length === 0 ? (
        <p className="muted">هزینه‌ای برای انتقال نیست.</p>
      ) : (
        <>
          <label className="move-expenses__all">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(movable.map((e) => e.id)))}
            />
            <span>انتخاب همه ({formatNumber(movable.length)} مورد)</span>
          </label>

          <div className="move-expenses__list">
            {movable.map((e) => {
              const row = rows[e.id] ?? { amount: String(e.amount), day: Math.min(e.day, targetDays) };
              const checked = selected.has(e.id);
              return (
                <div className={`move-expense${checked ? '' : ' move-expense--off'}`} key={e.id}>
                  <label className="move-expense__head">
                    <input type="checkbox" checked={checked} onChange={() => toggle(e.id)} />
                    <span className="move-expense__title">{e.title}</span>
                    <span className="move-expense__meta">
                      {categoryName(e.categoryId)} · {formatJalaliDate(e.year, e.month, e.day)}
                    </span>
                  </label>
                  <div className="move-expense__fields">
                    <AmountInput
                      className="input amount-input"
                      value={row.amount}
                      onChange={(amount) => setRows((prev) => ({ ...prev, [e.id]: { ...row, amount } }))}
                      aria-label={`مبلغ ${e.title}`}
                    />
                    <select
                      className="select move-expense__day"
                      value={row.day}
                      onChange={(event) => setRows((prev) => ({ ...prev, [e.id]: { ...row, day: Number(event.target.value) } }))}
                      aria-label={`روز ${e.title}`}
                    >
                      {Array.from({ length: targetDays }, (_, i) => i + 1).map((day) => (
                        <option key={day} value={day}>
                          روز {toPersianDigits(day)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {error && (
        <div className="badge" style={{ background: 'var(--danger-soft)', color: 'var(--danger-soft-text)', marginTop: 10 }}>
          {error}
        </div>
      )}

      <div className="move-expenses__summary">
        <span>{formatNumber(selected.size)} مورد انتخاب شده</span>
        <span>
          مجموع {formatAmountInput(String(selectedSum))} ریال
          {selectedSum > 0 && <CopyAmountButton amount={selectedSum} />}
        </span>
      </div>

      <div className="modal__actions">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          انصراف
        </Button>
        <Button onClick={confirm} disabled={busy || selected.size === 0}>
          {busy ? 'در حال انتقال…' : `انتقال ${formatNumber(selected.size)} مورد`}
        </Button>
      </div>
    </Modal>
  );
}
