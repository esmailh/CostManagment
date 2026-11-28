import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Person } from '../db/types';

/** Every person the user has shared a dong with, sorted by name. */
export function usePeople(): Person[] {
  return (
    useLiveQuery(async () => {
      const people = await db.people.toArray();
      return people.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    }, []) ?? []
  );
}
