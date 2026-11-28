import { db } from '../db/db';
import type { Dong, DongParticipant, DongSettlement, Person } from '../db/types';
import { uuid } from '../lib/id';
import { monthLength } from '../lib/jalaali';

/** Names that mean the app owner rather than a stored person. */
const OWNER_NAMES = new Set(['من', 'خودم', 'شما']);

/**
 * Names are matched loosely (Arabic Yeh/Kaf unified, zero-width non-joiners treated as spaces) so
 * «علي» typed today and «علی» typed last month are the same person instead of two entries.
 */
export function normalizePersonName(name: string): string {
  return name
    .replace(/\u064a/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DongMemberInput {
  /** Existing person id, or null for the owner / a person typed by name. */
  personId: string | null;
  /** Marks the app owner's line, whose `personId` is null and whose name may be blank. */
  isOwner?: boolean;
  /** Name for a person that may not exist yet; ignored when `personId` is set. */
  name?: string;
  paid: number;
  share: number;
}

export interface DongInput {
  title: string;
  year: number;
  month: number;
  day: number;
  description?: string;
  members: DongMemberInput[];
}

export interface SettlementInput {
  dongId: string;
  fromPersonId: string | null;
  toPersonId: string | null;
  amount: number;
  year: number;
  month: number;
  day: number;
}

async function ensurePerson(name: string): Promise<Person> {
  const normalized = normalizePersonName(name);
  if (!normalized) throw new Error('نام شخص را وارد کنید.');
  const existing = await db.people.filter((person) => normalizePersonName(person.name) === normalized).first();
  if (existing) return existing;
  const now = new Date().toISOString();
  const person: Person = { id: uuid(), name: normalized, createdAt: now, updatedAt: now };
  await db.people.add(person);
  return person;
}

async function resolveMembers(members: DongMemberInput[]): Promise<DongParticipant[]> {
  const seen = new Set<string>();
  const resolved: DongParticipant[] = [];

  for (const member of members) {
    let personId = member.personId;
    const normalized = normalizePersonName(member.name ?? '');

    if (member.isOwner) {
      personId = null;
    } else if (!personId) {
      if (!normalized) throw new Error('نام همه افراد را وارد کنید.');
      if (!OWNER_NAMES.has(normalized)) personId = (await ensurePerson(normalized)).id;
    }

    const key = personId ?? '__owner__';
    if (seen.has(key)) throw new Error('هر نفر فقط یک بار می‌تواند در دنگ باشد.');
    seen.add(key);

    const paid = Math.round(member.paid);
    const share = Math.round(member.share);
    if (!Number.isFinite(paid) || paid < 0) throw new Error('مبلغ پرداختی نامعتبر است.');
    if (!Number.isFinite(share) || share < 0) throw new Error('سهم هر نفر نامعتبر است.');

    resolved.push({ id: uuid(), dongId: '', personId, paid, share });
  }

  if (resolved.length < 2) throw new Error('دنگ باید حداقل دو نفر داشته باشد.');
  const totalPaid = resolved.reduce((sum, member) => sum + member.paid, 0);
  const totalShare = resolved.reduce((sum, member) => sum + member.share, 0);
  if (totalPaid <= 0) throw new Error('مبلغ پرداخت‌شده را وارد کنید.');
  if (totalShare !== totalPaid) throw new Error('مجموع سهم‌ها باید با مجموع پرداخت‌ها برابر باشد.');

  return resolved;
}

function assertDongDate(year: number, month: number, day: number): void {
  if (!Number.isInteger(year) || year < 1200 || year > 1600) throw new Error('تاریخ دنگ نامعتبر است.');
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('تاریخ دنگ نامعتبر است.');
  if (!Number.isInteger(day) || day < 1 || day > monthLength(year, month)) throw new Error('تاریخ دنگ نامعتبر است.');
}

/** Create a dong and its participant lines in one transaction (people included). */
export async function addDong(input: DongInput): Promise<Dong> {
  const title = input.title.trim();
  if (!title) throw new Error('عنوان دنگ را وارد کنید.');
  assertDongDate(input.year, input.month, input.day);
  const now = new Date().toISOString();
  const dong: Dong = {
    id: uuid(),
    title,
    year: input.year,
    month: input.month,
    day: input.day,
    description: input.description?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };

  return db.transaction('rw', db.dongs, db.dongParticipants, db.people, async () => {
    const members = await resolveMembers(input.members);
    await db.dongs.add(dong);
    await db.dongParticipants.bulkAdd(members.map((member) => ({ ...member, dongId: dong.id })));
    return dong;
  });
}

/**
 * Replace a dong's details and participant lines. Settlements that name someone removed from the
 * dong are dropped in the same transaction; keeping them would leave a balance for a person the
 * dong no longer contains.
 */
export async function updateDong(id: string, input: DongInput): Promise<void> {
  const title = input.title.trim();
  if (!title) throw new Error('عنوان دنگ را وارد کنید.');
  assertDongDate(input.year, input.month, input.day);

  await db.transaction(
    'rw',
    db.dongs,
    db.dongParticipants,
    db.dongSettlements,
    db.people,
    async () => {
      const dong = await db.dongs.get(id);
      if (!dong) throw new Error('دنگ پیدا نشد.');
      const members = await resolveMembers(input.members);

      await db.dongs.update(id, {
        title,
        year: input.year,
        month: input.month,
        day: input.day,
        description: input.description?.trim() ?? '',
        updatedAt: new Date().toISOString(),
      });

      await db.dongParticipants.where('dongId').equals(id).delete();
      await db.dongParticipants.bulkAdd(members.map((member) => ({ ...member, dongId: id })));

      const keptPeople = new Set(
        members
          .map((member) => member.personId)
          .filter((personId): personId is string => personId !== null),
      );
      const settlements = await db.dongSettlements.where('dongId').equals(id).toArray();
      const orphaned = settlements.filter(
        (settlement) =>
          (settlement.fromPersonId !== null && !keptPeople.has(settlement.fromPersonId))
          || (settlement.toPersonId !== null && !keptPeople.has(settlement.toPersonId)),
      );
      if (orphaned.length > 0) {
        await db.dongSettlements.bulkDelete(orphaned.map((settlement) => settlement.id));
      }
    },
  );
}

export async function deleteDong(id: string): Promise<void> {
  await db.transaction('rw', db.dongs, db.dongParticipants, db.dongSettlements, async () => {
    await db.dongParticipants.where('dongId').equals(id).delete();
    await db.dongSettlements.where('dongId').equals(id).delete();
    await db.dongs.delete(id);
  });
}

/** Record that `fromPersonId` handed `amount` Rial to `toPersonId` for this dong. */
export async function addSettlement(input: SettlementInput): Promise<DongSettlement> {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('مبلغ تسویه نامعتبر است.');
  if (input.fromPersonId === input.toPersonId) throw new Error('پرداخت‌کننده و دریافت‌کننده یکسان است.');
  assertDongDate(input.year, input.month, input.day);

  return db.transaction(
    'rw',
    db.dongs,
    db.dongParticipants,
    db.dongSettlements,
    async () => {
      const dong = await db.dongs.get(input.dongId);
      if (!dong) throw new Error('دنگ پیدا نشد.');
      const participants = await db.dongParticipants.where('dongId').equals(input.dongId).toArray();
      const people = new Set(participants.map((participant) => participant.personId));
      if (!people.has(input.fromPersonId) || !people.has(input.toPersonId)) {
        throw new Error('این افراد عضو دنگ نیستند.');
      }

      const settlement: DongSettlement = {
        id: uuid(),
        dongId: input.dongId,
        fromPersonId: input.fromPersonId,
        toPersonId: input.toPersonId,
        amount,
        year: input.year,
        month: input.month,
        day: input.day,
        createdAt: new Date().toISOString(),
      };
      await db.dongSettlements.add(settlement);
      return settlement;
    },
  );
}

export async function deleteSettlement(id: string): Promise<void> {
  await db.dongSettlements.delete(id);
}
