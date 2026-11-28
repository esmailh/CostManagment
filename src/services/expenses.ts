import { db } from '../db/db';
import type { Expense } from '../db/types';
import { uuid } from '../lib/id';
import { monthLength } from '../lib/jalaali';

/**
 * Daily expenses are the only ones whose month the user owns. A recurring expense is
 * regenerated from its template and a loan payment belongs to its installment, so moving
 * either would leave the source of truth behind in the old month.
 */
export function isMovableExpense(expense: Expense): boolean {
  return !expense.isRecurring && !expense.recurringExpenseId && !expense.loanId;
}

export interface MoveExpenseUpdate {
  id: string;
  /** New amount; omitted keeps the recorded one. */
  amount?: number;
  /** New day of the target month; omitted keeps the current day (clamped). */
  day?: number;
}

/**
 * Move daily expenses into the given month, optionally updating each amount and day.
 * Rows that turn out to be recurring or loan-bound are skipped, so a stale selection can
 * never detach a template or an installment from its month. Returns how many moved.
 */
export async function moveExpenses(
  year: number,
  month: number,
  updates: MoveExpenseUpdate[],
): Promise<number> {
  if (updates.length === 0) return 0;
  const monthDays = monthLength(year, month);
  const now = new Date().toISOString();
  let moved = 0;

  await db.transaction('rw', db.expenses, async () => {
    for (const update of updates) {
      const expense = await db.expenses.get(update.id);
      if (!expense || !isMovableExpense(expense)) continue;
      const next: Partial<Expense> = {
        year,
        month,
        day: Math.min(Math.max(1, update.day ?? expense.day), monthDays),
        updatedAt: now,
      };
      if (update.amount !== undefined && update.amount > 0) next.amount = update.amount;
      await db.expenses.update(expense.id, next);
      moved += 1;
    }
  });

  return moved;
}

export interface ExpenseInput {
  title: string;
  amount: number;
  categoryId: string;
  year: number;
  month: number;
  day: number;
  description?: string;
}

export async function addExpense(input: ExpenseInput): Promise<Expense> {
  const now = new Date().toISOString();
  const id = uuid();
  const expense: Expense = {
    id,
    title: input.title.trim(),
    amount: input.amount,
    categoryId: input.categoryId,
    year: input.year,
    month: input.month,
    day: input.day,
    description: input.description?.trim() ?? '',
    isRecurring: false,
    recurringExpenseId: null,
    generationKey: `d|${id}`,
    createdAt: now,
    updatedAt: now,
  };
  await db.expenses.add(expense);
  return expense;
}

export async function updateExpense(id: string, input: Partial<ExpenseInput>): Promise<void> {
  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (input.title !== undefined) updates.title = input.title.trim();
  if (input.amount !== undefined) updates.amount = input.amount;
  if (input.categoryId !== undefined) updates.categoryId = input.categoryId;
  if (input.year !== undefined) updates.year = input.year;
  if (input.month !== undefined) updates.month = input.month;
  if (input.day !== undefined) updates.day = input.day;
  if (input.description !== undefined) updates.description = input.description.trim();
  await db.expenses.update(id, updates);
}

/**
 * Deleting a loan's payment expense would otherwise leave the installment pointing at a row that
 * no longer exists, so the back-reference is cleared in the same transaction. `isPaid` is left
 * alone: the installment still records that a payment happened, and saving the loan again books
 * a fresh expense for it from the paid count the user enters.
 */
export async function deleteExpense(id: string): Promise<void> {
  await db.transaction('rw', db.expenses, db.loanInstallments, async () => {
    const expense = await db.expenses.get(id);
    if (!expense) return;
    await db.expenses.delete(id);
    if (!expense.loanInstallmentId) return;
    const installment = await db.loanInstallments.get(expense.loanInstallmentId);
    if (installment?.expenseId !== id) return;
    await db.loanInstallments.update(installment.id, {
      expenseId: null,
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function getExpense(id: string): Promise<Expense | undefined> {
  return db.expenses.get(id);
}
