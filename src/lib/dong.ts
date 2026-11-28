import type { DongParticipant, DongSettlement } from '../db/types';

/** `null` stands for the app owner («من»); no fake person row is ever stored. */
const OWNER_KEY = '__owner__';

export type DongStatus = 'owed' | 'debt' | 'even';

export interface BalanceRow {
  personId: string | null;
  paid: number;
  share: number;
  /**
   * `paid - share`, adjusted by recorded settlements. Positive means the group still owes this
   * person money; negative means they still owe the group.
   */
  net: number;
}

export interface DongTransfer {
  fromPersonId: string | null;
  toPersonId: string | null;
  amount: number;
}

function keyOf(personId: string | null): string {
  return personId ?? OWNER_KEY;
}

export function balanceStatus(net: number): DongStatus {
  if (net > 0) return 'owed';
  if (net < 0) return 'debt';
  return 'even';
}

export function dongTotal(participants: DongParticipant[]): number {
  return participants.reduce((sum, participant) => sum + participant.paid, 0);
}

/**
 * Work out what everyone still owes (or is owed) after the payments already recorded. Rows keep
 * the participant order, with settlement-only people appended, so the caller can render a stable
 * list without re-sorting.
 */
export function computeBalances(
  participants: DongParticipant[],
  settlements: DongSettlement[],
): BalanceRow[] {
  const rows = new Map<string, BalanceRow>();
  const adjustments = new Map<string, number>();

  const ensure = (personId: string | null): BalanceRow => {
    const key = keyOf(personId);
    let row = rows.get(key);
    if (!row) {
      row = { personId, paid: 0, share: 0, net: 0 };
      rows.set(key, row);
    }
    return row;
  };

  for (const participant of participants) {
    const row = ensure(participant.personId);
    row.paid += participant.paid;
    row.share += participant.share;
  }

  for (const settlement of settlements) {
    const amount = Math.round(settlement.amount);
    // The payer handed money over, which clears that much of what they owed; the receiver has
    // therefore already been paid that much of what they were owed.
    adjustments.set(keyOf(settlement.fromPersonId), (adjustments.get(keyOf(settlement.fromPersonId)) ?? 0) + amount);
    adjustments.set(keyOf(settlement.toPersonId), (adjustments.get(keyOf(settlement.toPersonId)) ?? 0) - amount);
  }

  for (const [key, row] of rows) {
    row.paid = Math.round(row.paid);
    row.share = Math.round(row.share);
    row.net = Math.round(row.paid - row.share + (adjustments.get(key) ?? 0));
  }

  return [...rows.values()];
}

/**
 * Greedy smallest settlement plan: repeatedly match the biggest remaining debtor with the biggest
 * remaining creditor. It always produces at most `people - 1` transfers and leaves every balance
 * at zero, which is all a group chat needs.
 */
export function planTransfers(balances: BalanceRow[]): DongTransfer[] {
  const debtors = balances
    .filter((row) => row.net < 0)
    .map((row) => ({ personId: row.personId, amount: -row.net }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = balances
    .filter((row) => row.net > 0)
    .map((row) => ({ personId: row.personId, amount: row.net }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: DongTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.min(debtor.amount, creditor.amount);
    if (amount > 0) {
      transfers.push({ fromPersonId: debtor.personId, toPersonId: creditor.personId, amount });
    }
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount <= 0) debtorIndex += 1;
    if (creditor.amount <= 0) creditorIndex += 1;
  }

  return transfers;
}

/** Split a total into whole Rials; the first person absorbs the odd few (max people - 1). */
export function equalShares(total: number, count: number): number[] {
  if (count <= 0) return [];
  const rounded = Math.max(0, Math.round(total));
  const base = Math.floor(rounded / count);
  const remainder = rounded - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}
