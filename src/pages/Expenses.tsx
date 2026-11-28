import { useMemo, useState } from 'react';
import type { Expense } from '../db/types';
import { useApp } from '../context/AppContext';
import { useCategories } from '../hooks/useCategories';
import { useLoanLenderIcons } from '../hooks/useLoanLenderIcons';
import { useMonthExpenses } from '../hooks/useMonthExpenses';
import { deleteExpense, isMovableExpense, updateExpense } from '../services/expenses';
import { MonthSwitcher } from '../components/MonthSwitcher';
import { ExpenseForm } from '../components/ExpenseForm';
import { MoveToNextMonthDialog } from '../components/MoveToNextMonthDialog';
import { CategoryIcon } from '../components/CategoryIcon';
import { AmountInput } from '../components/ui/AmountInput';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyAmountButton } from '../components/ui/CopyAmountButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PickerField } from '../components/ui/PickerField';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { EditIcon, RepeatIcon, TrashIcon } from '../components/ui/Icons';
import { formatJalaliDate } from '../lib/jalaali';
import { formatNumber, formatRial, parseDigits } from '../lib/format';

type TypeFilter = 'all' | 'fixed' | 'daily';
type SortBy = 'date' | 'amount' | 'category';

/** Order options of the list; the trigger stays short so three controls fit on one row. */
const SORT_OPTIONS = [
  { value: 'date', label: 'تاریخ', icon: '📅' },
  { value: 'amount', label: 'مبلغ', icon: '💵' },
  { value: 'category', label: 'دسته‌بندی', icon: '🗂️' },
];

export function Expenses() {
  const { year, month, setMonth } = useApp();
  const expenses = useMonthExpenses(year, month);
  const categories = useCategories();
  const loanLenderIcons = useLoanLenderIcons();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('category');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');

  const [detail, setDetail] = useState<Expense | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferInitial, setTransferInitial] = useState<string[] | undefined>(undefined);

  const movable = expenses.filter(isMovableExpense);

  const categoryOf = (id: string) => categories.find((c) => c.id === id);

  /**
   * An installment expense belongs to one lender, so it shows that bank's logo
   * instead of the shared «اقساط» category icon — several loans paid in the same
   * month would otherwise all look alike. Anything without a lender logo (a
   * non-installment expense, or a loan whose lender has none) keeps the category
   * icon, which is also the fallback when the logo image fails to load.
   */
  const iconOf = (expense: Expense) => {
    const category = categoryOf(expense.categoryId);
    const lenderIcon = expense.loanId ? loanLenderIcons.get(expense.loanId) : null;
    return (
      <CategoryIcon
        icon={lenderIcon || category?.icon}
        fallback={category?.icon ?? '📦'}
        alt={category?.name}
      />
    );
  };

  const filtered = useMemo(() => {
    const min = parseDigits(minAmount);
    const max = parseDigits(maxAmount);
    const q = search.trim();

    let rows = expenses;
    if (q) rows = rows.filter((e) => e.title.includes(q) || e.description.includes(q));
    if (catFilter) rows = rows.filter((e) => e.categoryId === catFilter);
    if (typeFilter === 'fixed') rows = rows.filter((e) => e.isRecurring);
    if (typeFilter === 'daily') rows = rows.filter((e) => !e.isRecurring);
    if (minAmount !== '') rows = rows.filter((e) => e.amount >= min);
    if (maxAmount !== '') rows = rows.filter((e) => e.amount <= max);
    return rows;
  }, [expenses, search, catFilter, typeFilter, minAmount, maxAmount]);

  /**
   * Category order compares the visible names, not the ids, and rows inside one category keep
   * the newest-first order, so the grouped list reads like the date list cut into sections.
   */
  const rows = useMemo(() => {
    const byDay = (a: Expense, b: Expense) => b.day - a.day || b.createdAt.localeCompare(a.createdAt);
    if (sortBy === 'amount') {
      return [...filtered].sort((a, b) => b.amount - a.amount || byDay(a, b));
    }
    if (sortBy === 'category') {
      const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? 'نامشخص';
      return [...filtered].sort((a, b) => nameOf(a.categoryId).localeCompare(nameOf(b.categoryId), 'fa') || byDay(a, b));
    }
    return [...filtered].sort(byDay);
  }, [filtered, sortBy, categories]);

  const groups = useMemo(() => {
    if (sortBy !== 'category') return [];
    const byCategory = new Map<string, {
      categoryId: string;
      name: string;
      icon: string | null;
      rows: Expense[];
      sum: number;
    }>();
    for (const expense of rows) {
      const category = categories.find((c) => c.id === expense.categoryId);
      let group = byCategory.get(expense.categoryId);
      if (!group) {
        group = {
          categoryId: expense.categoryId,
          name: category?.name ?? 'نامشخص',
          icon: category?.icon ?? null,
          rows: [],
          sum: 0,
        };
        byCategory.set(expense.categoryId, group);
      }
      group.rows.push(expense);
      group.sum += expense.amount;
    }
    return [...byCategory.values()].sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  }, [rows, sortBy, categories]);

  const filteredSum = filtered.reduce((s, e) => s + e.amount, 0);

  const renderExpenseRow = (e: Expense, withCategory: boolean) => {
    const cat = categoryOf(e.categoryId);
    return (
      <button key={e.id} type="button" className="expense-row" onClick={() => setDetail(e)}>
        <span className="expense-row__icon">{iconOf(e)}</span>
        <span className="expense-row__body">
          <span className="expense-row__title">
            {e.isRecurring && <span className="badge chip--recurring">ثابت</span>}
            <span className="expense-row__name">{e.title}</span>
          </span>
          <span className="expense-row__foot">
            <span className="expense-row__sub">
              {withCategory ? `${cat?.name ?? 'نامشخص'} · ` : ''}
              {formatJalaliDate(e.year, e.month, e.day)}
            </span>
            <span className="expense-row__amount">
              {formatRial(e.amount)}
              <CopyAmountButton amount={e.amount} />
            </span>
          </span>
        </span>
      </button>
    );
  };

  return (
    <div>
      <MonthSwitcher />

      <div className="filter-bar">
        <input
          className="input filter-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="جستجوی عنوان…"
        />
        <PickerField
          title="انتخاب دسته‌بندی"
          value={catFilter}
          options={[
            { value: '', label: 'همه دسته‌ها', icon: '🗂️' },
            ...categories.map((c) => ({ value: c.id, label: c.name, icon: c.icon })),
          ]}
          onChange={setCatFilter}
          searchPlaceholder="جستجوی دسته…"
        />
      </div>

      <SegmentedControl<TypeFilter>
        value={typeFilter}
        onChange={setTypeFilter}
        options={[
          { value: 'all', label: 'همه' },
          { value: 'fixed', label: 'ثابت' },
          { value: 'daily', label: 'روزانه' },
        ]}
      />

      <div className="filter-bar" style={{ marginTop: 8 }}>
        <AmountInput
          className="input"
          value={minAmount}
          onChange={setMinAmount}
          placeholder="حداقل مبلغ"
          style={{ flex: 1 }}
        />
        <AmountInput
          className="input"
          value={maxAmount}
          onChange={setMaxAmount}
          placeholder="حداکثر مبلغ"
          style={{ flex: 1 }}
        />
      </div>

      <div className="filter-bar filter-bar--sort">
        <span className="filter-label">مرتب‌سازی</span>
        <PickerField
          title="مرتب‌سازی هزینه‌ها"
          value={sortBy}
          options={SORT_OPTIONS}
          onChange={(value) => setSortBy(value as SortBy)}
        />
      </div>

      <div className="muted" style={{ fontSize: 12, margin: '8px 0' }}>
        {formatNumber(filtered.length)} هزینه · مجموع {formatRial(filteredSum)}
        <CopyAmountButton amount={filteredSum} />
      </div>

      {movable.length > 0 && (
        <Button
          variant="secondary"
          block
          small
          style={{ marginBottom: 10 }}
          onClick={() => {
            setTransferInitial(undefined);
            setTransferOpen(true);
          }}
        >
          <RepeatIcon width={15} height={15} />
          انتقال هزینه‌ها به ماه بعد
        </Button>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          emoji="🔍"
          title={expenses.length === 0 ? 'هزینه‌ای در این ماه ثبت نشده' : 'موردی یافت نشد'}
          subtitle={expenses.length === 0 ? 'با دکمه + هزینه ثبت کنید.' : 'فیلترها را تغییر دهید.'}
        />
      ) : sortBy === 'category' ? (
        <div className="expense-groups">
          {groups.map((group) => (
            <section className="card expense-group" key={group.categoryId}>
              <div className="expense-group__head">
                <span className="expense-group__icon">
                  <CategoryIcon icon={group.icon} fallback="📦" alt={group.name} />
                </span>
                <span className="expense-group__name">{group.name}</span>
                <span className="expense-group__meta">
                  {formatNumber(group.rows.length)} هزینه · {formatRial(group.sum)}
                  <CopyAmountButton amount={group.sum} />
                </span>
              </div>
              {group.rows.map((e) => renderExpenseRow(e, false))}
            </section>
          ))}
        </div>
      ) : (
        <div className="card">{rows.map((e) => renderExpenseRow(e, true))}</div>
      )}

      {/* Detail modal */}
      <Modal open={detail !== null} onClose={() => setDetail(null)} title="جزئیات هزینه">
        {detail && (
          <div>
            {(() => {
              const cat = categoryOf(detail.categoryId);
              return (
                <div className="expense-row expense-row--static">
                  <div className="expense-row__icon">{iconOf(detail)}</div>
                  <div className="expense-row__body">
                    <div className="expense-row__title">
                      <span className="expense-row__name">{detail.title}</span>
                    </div>
                    <div className="expense-row__foot">
                      <span className="expense-row__sub">{cat?.name ?? 'نامشخص'}</span>
                      <span className="expense-row__amount">
                        {formatRial(detail.amount)}
                        <CopyAmountButton amount={detail.amount} />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
            <p className="muted" style={{ margin: '8px 0' }}>
              تاریخ: {formatJalaliDate(detail.year, detail.month, detail.day)}
              {detail.isRecurring && ' · هزینه ثابت'}
            </p>
            {detail.description && <p style={{ margin: '8px 0' }}>{detail.description}</p>}
            {isMovableExpense(detail) && (
              <Button
                variant="secondary"
                block
                small
                style={{ marginTop: 12 }}
                onClick={() => {
                  setTransferInitial([detail.id]);
                  setDetail(null);
                  setTransferOpen(true);
                }}
              >
                <RepeatIcon width={15} height={15} />
                انتقال به ماه بعد
              </Button>
            )}
            <div className="modal__actions">
              <Button variant="danger-soft" onClick={() => setDeleting(detail)}>
                <TrashIcon width={16} height={16} /> حذف
              </Button>
              <Button
                onClick={() => {
                  setEditing(detail);
                  setDetail(null);
                }}
              >
                <EditIcon width={16} height={16} /> ویرایش
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit modal */}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title="ویرایش هزینه">
        {editing && (
          <ExpenseForm
            categories={categories}
            initial={editing}
            submitLabel="ذخیره"
            onSubmit={async (input) => {
              await updateExpense(editing.id, input);
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleting !== null}
        title="حذف هزینه"
        message={`«${deleting?.title ?? ''}» حذف شود؟ این عملیات قابل بازگشت نیست.`}
        confirmLabel="حذف"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteExpense(deleting.id);
          setDeleting(null);
          setDetail(null);
        }}
      />

      <MoveToNextMonthDialog
        open={transferOpen}
        expenses={expenses}
        categories={categories}
        year={year}
        month={month}
        initialSelectedIds={transferInitial}
        onClose={() => setTransferOpen(false)}
        onMoved={(target, count) => {
          setTransferOpen(false);
          setTransferInitial(undefined);
          if (count > 0) setMonth(target.year, target.month);
        }}
      />
    </div>
  );
}
