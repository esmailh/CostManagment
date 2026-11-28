import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useDongs, type DongView } from '../hooks/useDongs';
import { usePeople } from '../hooks/usePeople';
import { balanceStatus } from '../lib/dong';
import { formatRial } from '../lib/format';
import { formatJalaliDate, toPersianDigits } from '../lib/jalaali';
import { DongDetail } from '../components/DongDetail';
import { DongForm } from '../components/DongForm';
import { PersonAvatar } from '../components/PersonAvatar';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ChevronLeftIcon } from '../components/ui/Icons';

export function Dongs() {
  const { addOpen, setAddOpen } = useApp();
  const dongs = useDongs();
  const people = usePeople();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    if (!addOpen) return;
    setEditingId(null);
    setDetailId(null);
    setFormOpen(true);
    setAddOpen(false);
  }, [addOpen, setAddOpen]);

  const detail = dongs.find((item) => item.dong.id === detailId) ?? null;
  const editing = dongs.find((item) => item.dong.id === editingId) ?? null;

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
  };

  const openCreate = () => {
    setEditingId(null);
    setFormOpen(true);
  };

  const openEdit = (view: DongView) => {
    setDetailId(null);
    setEditingId(view.dong.id);
    setFormOpen(true);
  };

  const summary = useMemo(() => {
    let myNet = 0;
    let myOwed = 0;
    let myDebt = 0;
    let totalSpent = 0;
    let openCount = 0;
    for (const item of dongs) {
      myNet += item.myNet;
      if (item.myNet > 0) myOwed += item.myNet;
      else if (item.myNet < 0) myDebt += -item.myNet;
      totalSpent += item.total;
      if (item.transfers.length > 0) openCount += 1;
    }
    return { myNet, myOwed, myDebt, totalSpent, openCount };
  }, [dongs]);

  const personTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of dongs) {
      for (const row of item.rows) {
        if (row.personId === null) continue;
        totals.set(row.personId, (totals.get(row.personId) ?? 0) + row.net);
      }
    }
    return people
      .map((person) => ({ person, net: totals.get(person.id) ?? 0 }))
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  }, [dongs, people]);

  const summaryStatus = balanceStatus(summary.myNet);

  return (
    <div className="dongs-page">
      <div className={`dong-hero dong-hero--${summaryStatus}`}>
        <div className="dong-hero__top">
          <span className="dong-hero__label">مانده حساب من</span>
          <span className="dong-hero__count">{toPersianDigits(summary.openCount)} دنگ باز</span>
        </div>
        <div className="dong-hero__value">{formatRial(Math.abs(summary.myNet))}</div>
        <div className="dong-hero__hint">
          {summaryStatus === 'owed'
            ? 'در مجموع به شما بدهکارند'
            : summaryStatus === 'debt'
              ? 'در مجموع شما بدهکارید'
              : 'همه حساب‌ها تسویه است'}
        </div>
        <div className="dong-hero__stats">
          <div>
            <span>جمع خرج‌ها</span>
            <b>{formatRial(summary.totalSpent)}</b>
          </div>
          <div>
            <span>طلب من</span>
            <b className="dong-hero__owed">{formatRial(summary.myOwed)}</b>
          </div>
          <div>
            <span>بدهی من</span>
            <b className="dong-hero__debt">{formatRial(summary.myDebt)}</b>
          </div>
        </div>
      </div>

      <div className="section-title">
        دنگ‌ها{dongs.length > 0 ? ` (${toPersianDigits(dongs.length)})` : ''}
      </div>

      {dongs.length === 0 ? (
        <EmptyState
          emoji="🧾"
          title="هنوز دنگی ثبت نشده"
          subtitle="خرج گروهی را ثبت کنید و سهم هر نفر را مشخص کنید."
        >
          <Button small onClick={openCreate}>+ دنگ جدید</Button>
        </EmptyState>
      ) : (
        <div className="dong-list">
          {dongs.map((item) => {
            const status = balanceStatus(item.myNet);
            return (
              <button
                type="button"
                className="dong-card"
                key={item.dong.id}
                onClick={() => setDetailId(item.dong.id)}
              >
                <span className="dong-card__head">
                  <span className="dong-card__title">{item.dong.title}</span>
                  <span className={`dong-pill dong-pill--${status}`}>
                    {status === 'owed' ? 'طلب شما' : status === 'debt' ? 'بدهی شما' : 'تسویه'}
                  </span>
                </span>
                <span className="dong-card__meta">
                  {formatJalaliDate(item.dong.year, item.dong.month, item.dong.day)}
                  {' · '}{toPersianDigits(item.rows.length)} نفر
                  {' · '}جمع {formatRial(item.total)}
                </span>
                <span className="dong-card__foot">
                  <span className={`dong-card__mine dong-card__mine--${status}`}>
                    {status === 'even'
                      ? 'حساب برابر است'
                      : `${status === 'owed' ? '+' : '−'} ${formatRial(Math.abs(item.myNet))}`}
                  </span>
                  <ChevronLeftIcon width={17} height={17} className="dong-card__chevron" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {personTotals.length > 0 && (
        <>
          <div className="section-title">افراد</div>
          <div className="card dong-people-list">
            {personTotals.map(({ person, net }) => {
              const status = balanceStatus(net);
              return (
                <div className="dong-person" key={person.id}>
                  <PersonAvatar name={person.name} size={34} />
                  <div className="dong-person__main">
                    <strong>{person.name}</strong>
                    <span>
                      {status === 'owed'
                        ? 'در مجموع طلبکار است'
                        : status === 'debt'
                          ? 'در مجموع بدهکار است'
                          : 'حسابش تسویه است'}
                    </span>
                  </div>
                  <span className={`dong-net dong-net--${status}`}>
                    <span>{status === 'owed' ? 'طلبکار' : status === 'debt' ? 'بدهکار' : 'تسویه'}</span>
                    {status !== 'even' && <b>{formatRial(Math.abs(net))}</b>}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <DongDetail
        view={detail}
        people={people}
        onClose={() => setDetailId(null)}
        onEdit={openEdit}
      />

      <DongForm open={formOpen} onClose={closeForm} editing={editing} />
    </div>
  );
}
