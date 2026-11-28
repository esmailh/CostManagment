import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Dong, DongParticipant, DongSettlement } from '../db/types';
import {
  balanceStatus,
  computeBalances,
  dongTotal,
  planTransfers,
  type BalanceRow,
  type DongStatus,
  type DongTransfer,
} from '../lib/dong';

export interface DongView {
  dong: Dong;
  participants: DongParticipant[];
  settlements: DongSettlement[];
  /** Everyone with a line in the dong, including the owner (null id). */
  rows: BalanceRow[];
  /** Who should pay whom to finish settling this dong. Empty when everything is even. */
  transfers: DongTransfer[];
  total: number;
  myRow: BalanceRow;
  /** Positive: the group owes the owner. Negative: the owner owes the group. */
  myNet: number;
  myStatus: DongStatus;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

/**
 * Live dong list, newest first, with balances and the settlement plan already worked out. The
 * owner's row is always first so the detail sheet opens on "me".
 */
export function useDongs(): DongView[] {
  return (
    useLiveQuery(async () => {
      const [dongs, participants, settlements] = await Promise.all([
        db.dongs.toArray(),
        db.dongParticipants.toArray(),
        db.dongSettlements.toArray(),
      ]);
      const participantsByDong = groupBy(participants, (item) => item.dongId);
      const settlementsByDong = groupBy(settlements, (item) => item.dongId);

      return dongs
        .slice()
        .sort((a, b) => b.year * 10000 + b.month * 100 + b.day - (a.year * 10000 + a.month * 100 + a.day)
          || b.createdAt.localeCompare(a.createdAt))
        .map((dong) => {
          const lines = (participantsByDong.get(dong.id) ?? []).slice().sort((a, b) => {
            if (a.personId === null) return -1;
            if (b.personId === null) return 1;
            return b.paid - a.paid;
          });
          const history = settlementsByDong.get(dong.id) ?? [];
          const rows = computeBalances(lines, history);
          const myRow = rows.find((row) => row.personId === null)
            ?? { personId: null, paid: 0, share: 0, net: 0 };
          return {
            dong,
            participants: lines,
            settlements: history,
            rows,
            transfers: planTransfers(rows),
            total: dongTotal(lines),
            myRow,
            myNet: myRow.net,
            myStatus: balanceStatus(myRow.net),
          };
        });
    }, []) ?? []
  );
}
