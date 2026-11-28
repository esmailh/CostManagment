import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { DongView } from '../hooks/useDongs';
import { usePeople } from '../hooks/usePeople';
import { addDong, normalizePersonName, updateDong, type DongInput } from '../services/dongs';
import { equalShares } from '../lib/dong';
import { formatRial } from '../lib/format';
import { todayJalali } from '../lib/jalaali';
import { AmountInput } from './ui/AmountInput';
import { Button } from './ui/Button';
import { Field } from './ui/Field';
import { Sheet } from './ui/Sheet';
import { TrashIcon } from './ui/Icons';
import { JalaliDateFields } from './JalaliDateFields';
import { PersonAvatar } from './PersonAvatar';

interface MemberDraft {
  key: string;
  /** Set when the row already points at a stored person. */
  personId: string | null;
  name: string;
  paid: string;
  share: string;
  isMe: boolean;
}

interface DongFormProps {
  open: boolean;
  onClose: () => void;
  /** When set the form edits this dong instead of creating one. */
  editing: DongView | null;
}

const digitsToNumber = (digits: string): number => {
  const value = Number(digits);
  return Number.isFinite(value) ? value : 0;
};

export function DongForm({ open, onClose, editing }: DongFormProps) {
  const people = usePeople();
  const today = useMemo(() => todayJalali(), []);
  const sequence = useRef(0);
  const nextKey = () => {
    sequence.current += 1;
    return `member-${sequence.current}`;
  };

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);
  const [members, setMembers] = useState<MemberDraft[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // `editing` is a new object on every live-query emission; reading it through a ref keeps the
  // reset effect from wiping the form while the user is still typing.
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const peopleRef = useRef(people);
  peopleRef.current = people;
  const editingId = editing?.dong.id ?? null;

  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    const current = editingRef.current;
    if (current) {
      const namesById = new Map(peopleRef.current.map((person) => [person.id, person.name]));
      const drafts = current.participants.map((participant) => ({
        key: participant.personId === null ? 'me' : nextKey(),
        personId: participant.personId,
        name: participant.personId === null
          ? 'من'
          : namesById.get(participant.personId) ?? 'شخص',
        paid: participant.paid > 0 ? String(participant.paid) : '',
        share: participant.share > 0 ? String(participant.share) : '',
        isMe: participant.personId === null,
      }));
      // The owner is always the first row; the detail view keeps that order, but a hand-edited
      // database should not be able to break the form.
      drafts.sort((a, b) => Number(b.isMe) - Number(a.isMe));
      setTitle(current.dong.title);
      setDescription(current.dong.description);
      setDate({ year: current.dong.year, month: current.dong.month, day: current.dong.day });
      setMembers(drafts.length > 0 ? drafts : [{ key: 'me', personId: null, name: 'من', paid: '', share: '', isMe: true }]);
    } else {
      setTitle('');
      setDescription('');
      setDate(today);
      setMembers([{ key: 'me', personId: null, name: 'من', paid: '', share: '', isMe: true }]);
    }
  }, [open, editingId, today]);

  const addPerson = (personId: string, name: string) => {
    setMembers((prev) => {
      if (prev.some((member) => member.personId === personId
        || (!member.isMe && normalizePersonName(member.name) === normalizePersonName(name)))) {
        return prev;
      }
      const emptyIndex = prev.findIndex((member) => !member.isMe && !member.name.trim());
      if (emptyIndex >= 0) {
        return prev.map((member, index) => index === emptyIndex
          ? { ...member, personId, name }
          : member);
      }
      return [...prev, { key: nextKey(), personId, name, paid: '', share: '', isMe: false }];
    });
  };

  const addEmptyMember = () => {
    setMembers((prev) => {
      if (prev.some((member) => !member.isMe && !member.name.trim())) return prev;
      return [...prev, { key: nextKey(), personId: null, name: '', paid: '', share: '', isMe: false }];
    });
  };

  const updateMember = (key: string, patch: Partial<MemberDraft>) => {
    setMembers((prev) => prev.map((member) => (member.key === key ? { ...member, ...patch } : member)));
  };

  const removeMember = (key: string) => {
    setMembers((prev) => prev.filter((member) => member.key !== key || member.isMe));
  };

  const totalPaid = members.reduce((sum, member) => sum + digitsToNumber(member.paid), 0);
  const totalShare = members.reduce((sum, member) => sum + digitsToNumber(member.share), 0);
  const difference = totalPaid - totalShare;

  const splitEqually = () => {
    const shares = equalShares(totalPaid, members.length);
    setMembers((prev) => prev.map((member, index) => ({ ...member, share: String(shares[index] ?? 0) })));
  };

  const balanceShares = () => {
    if (difference === 0) return;
    const meIndex = members.findIndex((member) => member.isMe);
    const meShare = meIndex >= 0 ? digitsToNumber(members[meIndex].share) : 0;
    if (meIndex >= 0 && meShare + difference >= 0) {
      setMembers((prev) => prev.map((member, index) => (index === meIndex
        ? { ...member, share: String(meShare + difference) }
        : member)));
      return;
    }
    let largestIndex = 0;
    for (let index = 1; index < members.length; index += 1) {
      if (digitsToNumber(members[index].share) > digitsToNumber(members[largestIndex].share)) {
        largestIndex = index;
      }
    }
    const nextShare = digitsToNumber(members[largestIndex].share) + difference;
    if (nextShare < 0) {
      setError('تطبیق خودکار ممکن نیست؛ سهم‌ها را دستی اصلاح کنید.');
      return;
    }
    setMembers((prev) => prev.map((member, index) => (index === largestIndex
      ? { ...member, share: String(nextShare) }
      : member)));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('عنوان دنگ را وارد کنید.');
      return;
    }
    if (members.length < 2) {
      setError('دنگ باید حداقل دو نفر داشته باشد.');
      return;
    }
    if (members.some((member) => !member.isMe && !member.name.trim())) {
      setError('نام همه افراد را وارد کنید.');
      return;
    }
    if (totalPaid <= 0) {
      setError('مبلغ پرداخت‌شده را وارد کنید.');
      return;
    }
    if (totalShare !== totalPaid) {
      setError('مجموع سهم‌ها باید با مجموع پرداخت‌ها برابر باشد.');
      return;
    }

    const payload: DongInput = {
      title,
      year: date.year,
      month: date.month,
      day: date.day,
      description,
      members: members.map((member) => ({
        personId: member.personId,
        isOwner: member.isMe,
        name: member.isMe ? 'من' : member.name,
        paid: digitsToNumber(member.paid),
        share: digitsToNumber(member.share),
      })),
    };

    setSaving(true);
    try {
      if (editingRef.current) await updateDong(editingRef.current.dong.id, payload);
      else await addDong(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ثبت دنگ ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const availablePeople = people.filter((person) => !members.some(
    (member) => member.personId === person.id
      || (!member.isMe && normalizePersonName(member.name) === normalizePersonName(person.name)),
  ));

  return (
    <Sheet open={open} onClose={onClose}>
      <h2 className="modal__title">{editing ? 'ویرایش دنگ' : 'دنگ جدید'}</h2>
      <form className="dong-form" onSubmit={submit}>
        <Field label="عنوان">
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="مثلاً شام رستوران"
          />
        </Field>

        <Field label="تاریخ">
          <JalaliDateFields value={date} onChange={setDate} />
        </Field>

        <Field label="توضیح (اختیاری)">
          <input
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="مثلاً تولد علی"
          />
        </Field>

        <div className="dong-form__section">
          <div className="dong-form__section-head">
            <span className="field__label">افراد</span>
            <span className="dong-form__hint">پرداختی و سهم هر نفر را جدا وارد کنید</span>
          </div>

          {availablePeople.length > 0 && (
            <div className="dong-form__chips">
              {availablePeople.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className="chip dong-form__chip"
                  onClick={() => addPerson(person.id, person.name)}
                >
                  <PersonAvatar name={person.name} size={18} />
                  {person.name}
                </button>
              ))}
            </div>
          )}

          <div className="dong-member-list">
            {members.map((member) => (
              <div className="dong-member-edit" key={member.key}>
                <div className="dong-member-edit__person">
                  <PersonAvatar
                    name={member.name || '؟'}
                    size={32}
                    muted={!member.isMe && !member.name.trim()}
                  />
                  {member.isMe ? (
                    <span className="dong-member-edit__me">من</span>
                  ) : (
                    <input
                      className="input dong-member-edit__name"
                      value={member.name}
                      placeholder="نام شخص"
                      onChange={(event) => updateMember(member.key, {
                        name: event.target.value,
                        personId: null,
                      })}
                    />
                  )}
                  {!member.isMe && (
                    <button
                      type="button"
                      className="dong-member-edit__remove"
                      aria-label="حذف این نفر"
                      onClick={() => removeMember(member.key)}
                    >
                      <TrashIcon width={15} height={15} />
                    </button>
                  )}
                </div>
                <div className="dong-member-edit__amounts">
                  <Field label="پرداخت کرده">
                    <AmountInput
                      className="input amount-input"
                      value={member.paid}
                      onChange={(digits) => updateMember(member.key, { paid: digits })}
                      placeholder="۰"
                    />
                  </Field>
                  <Field label="سهمش">
                    <AmountInput
                      className="input amount-input"
                      value={member.share}
                      onChange={(digits) => updateMember(member.key, { share: digits })}
                      placeholder="۰"
                    />
                  </Field>
                </div>
              </div>
            ))}
          </div>

          <Button type="button" variant="secondary" block small onClick={addEmptyMember}>
            + افزودن نفر
          </Button>
        </div>

        <div className="dong-totalbar">
          <div className="dong-totalbar__row">
            <span>جمع پرداخت‌ها</span>
            <b>{formatRial(totalPaid)}</b>
          </div>
          <div className={`dong-totalbar__row${difference === 0 ? '' : ' dong-totalbar__row--warn'}`}>
            <span>جمع سهم‌ها</span>
            <b>{formatRial(totalShare)}</b>
          </div>
          {difference !== 0 && (
            <p className="dong-totalbar__diff">
              {difference > 0
                ? `${formatRial(difference)} از سهم‌ها کم است`
                : `${formatRial(-difference)} به سهم‌ها اضافه شده`}
            </p>
          )}
          <div className="dong-totalbar__actions">
            <Button
              type="button"
              variant="secondary"
              small
              onClick={splitEqually}
              disabled={totalPaid <= 0 || members.length === 0}
            >
              تقسیم مساوی
            </Button>
            {difference !== 0 && (
              <Button type="button" variant="ghost" small onClick={balanceShares}>
                اصلاح خودکار
              </Button>
            )}
          </div>
        </div>

        {editing && editing.settlements.length > 0 && (
          <p className="dong-form__note">
            این دنگ تسویه ثبت‌شده دارد؛ اگر فردی را حذف کنید، تسویه‌های مربوط به او هم پاک می‌شود.
          </p>
        )}

        {error && <p className="dong-error">{error}</p>}

        <div className="modal__actions dong-form__actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'در حال ذخیره…' : editing ? 'ذخیره تغییرات' : 'ثبت دنگ'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
