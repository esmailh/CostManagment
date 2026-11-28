import { useEffect, useState } from 'react';
import type { DongSettlement, Person } from '../db/types';
import type { DongView } from '../hooks/useDongs';
import { addSettlement, deleteDong, deleteSettlement } from '../services/dongs';
import { balanceStatus, type DongTransfer } from '../lib/dong';
import { formatRial } from '../lib/format';
import { formatJalaliDate, todayJalali, toPersianDigits } from '../lib/jalaali';
import { Button } from './ui/Button';
import { CloseIcon, TrashIcon } from './ui/Icons';
import { Sheet } from './ui/Sheet';
import { PersonAvatar } from './PersonAvatar';

interface DongDetailProps {
  view: DongView | null;
  people: Person[];
  onClose: () => void;
  onEdit: (view: DongView) => void;
}

function byDateDesc(a: DongSettlement, b: DongSettlement): number {
  return b.year * 10000 + b.month * 100 + b.day - (a.year * 10000 + a.month * 100 + a.day)
    || b.createdAt.localeCompare(a.createdAt);
}

export function DongDetail({ view, people, onClose, onEdit }: DongDetailProps) {
  const [pendingTransfer, setPendingTransfer] = useState<DongTransfer | null>(null);
  const [pendingSettlement, setPendingSettlement] = useState<DongSettlement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const viewId = view?.dong.id ?? null;

  useEffect(() => {
    setPendingTransfer(null);
    setPendingSettlement(null);
    setConfirmDelete(false);
    setSaving(false);
    setError('');
  }, [viewId]);

  if (!view) return null;

  const names = new Map(people.map((person) => [person.id, person.name]));
  const displayName = (personId: string | null) =>
    personId === null ? 'شما' : names.get(personId) ?? 'ناشناس';
  const settlementSentence = (transfer: DongTransfer) => {
    if (transfer.toPersonId === null) {
      return `${displayName(transfer.fromPersonId)} مبلغ ${formatRial(transfer.amount)} به شما پرداخت کرد؟`;
    }
    if (transfer.fromPersonId === null) {
      return `شما مبلغ ${formatRial(transfer.amount)} به ${displayName(transfer.toPersonId)} پرداخت کردید؟`;
    }
    return `${displayName(transfer.fromPersonId)} مبلغ ${formatRial(transfer.amount)} به ${displayName(transfer.toPersonId)} پرداخت کرد؟`;
  };

  const recordSettlement = async () => {
    if (!pendingTransfer) return;
    const now = todayJalali();
    setSaving(true);
    setError('');
    try {
      await addSettlement({
        dongId: view.dong.id,
        fromPersonId: pendingTransfer.fromPersonId,
        toPersonId: pendingTransfer.toPersonId,
        amount: pendingTransfer.amount,
        year: now.year,
        month: now.month,
        day: now.day,
      });
      setPendingTransfer(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ثبت تسویه ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const removeSettlement = async () => {
    if (!pendingSettlement) return;
    setError('');
    try {
      await deleteSettlement(pendingSettlement.id);
      setPendingSettlement(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حذف تسویه ناموفق بود.');
    }
  };

  const removeDong = async () => {
    setSaving(true);
    setError('');
    try {
      await deleteDong(view.dong.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حذف دنگ ناموفق بود.');
      setSaving(false);
    }
  };

  const status = balanceStatus(view.myNet);

  return (
    <Sheet open onClose={onClose}>
      <div className="dong-detail__head">
        <div className="dong-detail__heading">
          <h2 className="modal__title dong-detail__title">{view.dong.title}</h2>
          <p className="dong-detail__meta">
            {formatJalaliDate(view.dong.year, view.dong.month, view.dong.day)}
            {' · '}{toPersianDigits(view.rows.length)} نفر
            {' · '}جمع {formatRial(view.total)}
          </p>
        </div>
        <button type="button" className="dong-icon-btn" aria-label="بستن" onClick={onClose}>
          <CloseIcon width={16} height={16} />
        </button>
      </div>

      {view.dong.description && <p className="dong-detail__description">{view.dong.description}</p>}

      <div className={`dong-balance dong-balance--${status}`}>
        <span className="dong-balance__label">
          {status === 'owed' ? 'طلب شما' : status === 'debt' ? 'بدهی شما' : 'تسویه'}
        </span>
        <strong className="dong-balance__amount">{formatRial(Math.abs(view.myNet))}</strong>
        <span className="dong-balance__hint">
          {status === 'owed'
            ? 'در پایان این دنگ باید از گروه دریافت کنید'
            : status === 'debt'
              ? 'در پایان این دنگ باید به گروه بپردازید'
              : 'سهم شما با پرداختی‌تان برابر است'}
        </span>
      </div>

      <div className="dong-detail__section-title">افراد</div>
      <div className="dong-people-list">
        {view.rows.map((row) => {
          const rowStatus = balanceStatus(row.net);
          return (
            <div className="dong-person" key={row.personId ?? 'me'}>
              <PersonAvatar name={row.personId === null ? 'من' : displayName(row.personId)} size={34} />
              <div className="dong-person__main">
                <strong>
                  {row.personId === null ? 'من' : displayName(row.personId)}
                </strong>
                <span>پرداخت {formatRial(row.paid)} · سهم {formatRial(row.share)}</span>
              </div>
              <span className={`dong-net dong-net--${rowStatus}`}>
                <span>{rowStatus === 'owed' ? 'طلبکار' : rowStatus === 'debt' ? 'بدهکار' : 'تسویه'}</span>
                {rowStatus !== 'even' && <b>{formatRial(Math.abs(row.net))}</b>}
              </span>
            </div>
          );
        })}
      </div>

      <div className="dong-detail__section-title">تسویه حساب</div>
      {view.transfers.length === 0 ? (
        <p className="dong-settled">✅ همه حساب‌ها تسویه است.</p>
      ) : (
        <div className="dong-transfers">
          {view.transfers.map((transfer, index) => {
            const action = transfer.toPersonId === null
              ? 'دریافت کردم'
              : transfer.fromPersonId === null
                ? 'پرداخت کردم'
                : 'تسویه شد';
            return (
              <div className="dong-transfer" key={`${transfer.fromPersonId ?? 'me'}-${transfer.toPersonId ?? 'me'}-${index}`}>
                <div className="dong-transfer__main">
                  <span className="dong-transfer__flow">
                    <strong>{displayName(transfer.fromPersonId)}</strong>
                    <span className="dong-transfer__arrow" aria-hidden="true">←</span>
                    <strong>{displayName(transfer.toPersonId)}</strong>
                  </span>
                  <b className="dong-transfer__amount">{formatRial(transfer.amount)}</b>
                </div>
                <Button
                  small
                  variant={transfer.toPersonId === null ? 'primary' : 'secondary'}
                  onClick={() => {
                    setError('');
                    setPendingTransfer(transfer);
                  }}
                >
                  {action}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {pendingTransfer && (
        <div className="dong-confirm">
          <p>{settlementSentence(pendingTransfer)}</p>
          <div className="dong-confirm__actions">
            <Button small variant="secondary" disabled={saving} onClick={() => setPendingTransfer(null)}>
              انصراف
            </Button>
            <Button small disabled={saving} onClick={recordSettlement}>
              {saving ? 'در حال ثبت…' : 'ثبت تسویه'}
            </Button>
          </div>
        </div>
      )}

      {view.settlements.length > 0 && (
        <>
          <div className="dong-detail__section-title">تسویه‌های ثبت‌شده</div>
          <div className="dong-history">
            {view.settlements.slice().sort(byDateDesc).map((settlement) => (
              <div className="dong-history__row" key={settlement.id}>
                <div className="dong-history__text">
                  <strong>
                    {displayName(settlement.fromPersonId)}
                    <span className="dong-transfer__arrow" aria-hidden="true">←</span>
                    {displayName(settlement.toPersonId)}
                  </strong>
                  <span>{formatJalaliDate(settlement.year, settlement.month, settlement.day)}</span>
                </div>
                <b>{formatRial(settlement.amount)}</b>
                {pendingSettlement?.id === settlement.id ? (
                  <span className="dong-history__confirm">
                    <button type="button" onClick={removeSettlement}>حذف</button>
                    <button type="button" onClick={() => setPendingSettlement(null)}>نه</button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="dong-icon-btn"
                    aria-label="حذف تسویه"
                    onClick={() => setPendingSettlement(settlement)}
                  >
                    <TrashIcon width={14} height={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {error && <p className="dong-error">{error}</p>}

      {confirmDelete ? (
        <div className="dong-confirm dong-confirm--danger">
          <p>دنگ «{view.dong.title}» با همه افراد و تسویه‌هایش حذف شود؟</p>
          <div className="dong-confirm__actions">
            <Button small variant="secondary" disabled={saving} onClick={() => setConfirmDelete(false)}>
              انصراف
            </Button>
            <Button small variant="danger" disabled={saving} onClick={removeDong}>
              {saving ? 'در حال حذف…' : 'حذف دنگ'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="dong-detail__actions">
          <Button variant="secondary" onClick={() => onEdit(view)}>
            ویرایش
          </Button>
          <Button variant="danger-soft" onClick={() => setConfirmDelete(true)}>
            حذف دنگ
          </Button>
        </div>
      )}
    </Sheet>
  );
}
