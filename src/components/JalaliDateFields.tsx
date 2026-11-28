import { useEffect, useRef, useState } from 'react';
import {
  PERSIAN_MONTHS,
  formatMonthName,
  jalaliToGregorian,
  monthLength,
  todayJalali,
  toPersianDigits,
} from '../lib/jalaali';
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from './ui/Icons';

export interface JalaliDateValue { year: number; month: number; day: number }

interface Props {
  value: JalaliDateValue;
  onChange: (value: JalaliDateValue) => void;
  monthOnly?: boolean;
  minYear?: number;
  maxYear?: number;
}

type View = 'days' | 'months' | 'years';

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const WEEKDAY_NAMES = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

/** Years shown on one page of the year grid. */
const YEARS_PER_PAGE = 12;

/** Column of a day within a Persian week: Saturday is 0, Friday is 6. */
function weekdayIndex(year: number, month: number, day = 1): number {
  return (jalaliToGregorian(year, month, day).getDay() + 1) % 7;
}

/** Persian-calendar picker. Values are always valid Jalali dates. */
export function JalaliDateFields({ value, onChange, monthOnly = false, minYear, maxYear }: Props) {
  const today = todayJalali();
  const firstYear = minYear ?? today.year - 20;
  const lastYear = maxYear ?? today.year + 20;

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('days');
  const [cursor, setCursor] = useState({ year: value.year, month: value.month });
  const rootRef = useRef<HTMLDivElement>(null);

  // The picker grows inside a scrollable sheet; keep it in sight when it opens.
  useEffect(() => {
    if (open) rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  const clampYear = (year: number) => Math.min(lastYear, Math.max(firstYear, year));

  const toggle = () => {
    setCursor({ year: value.year, month: value.month });
    setView(monthOnly ? 'months' : 'days');
    setOpen((prev) => !prev);
  };

  const shift = (delta: number) => {
    if (view === 'years') {
      setCursor((c) => ({ ...c, year: clampYear(c.year + delta * YEARS_PER_PAGE) }));
      return;
    }
    if (view === 'months') {
      setCursor((c) => ({ ...c, year: clampYear(c.year + delta) }));
      return;
    }
    const index = cursor.year * 12 + (cursor.month - 1) + delta;
    const year = Math.floor(index / 12);
    const month = ((index % 12) + 12) % 12 + 1;
    if (year < firstYear || year > lastYear) return;
    setCursor({ year, month });
  };

  const pickDay = (day: number) => {
    onChange({ year: cursor.year, month: cursor.month, day });
    setOpen(false);
  };

  /** A year is only a step on the way to a month, so the grid folds back to months. */
  const pickYear = (year: number) => {
    setCursor((c) => ({ ...c, year }));
    setView('months');
  };

  const pickMonth = (month: number) => {
    if (monthOnly) {
      onChange({ year: cursor.year, month, day: 1 });
      setOpen(false);
      return;
    }
    setCursor((c) => ({ ...c, month }));
    setView('days');
  };

  const pickToday = () => {
    onChange(monthOnly ? { year: today.year, month: today.month, day: 1 } : today);
    setOpen(false);
  };

  const length = monthLength(cursor.year, cursor.month);
  const cells: (number | null)[] = [
    ...Array.from({ length: weekdayIndex(cursor.year, cursor.month, 1) }, () => null),
    ...Array.from({ length }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const isCurrentMonth = cursor.year === value.year && cursor.month === value.month;

  // Years are paged in blocks aligned to the first selectable year, so the arrows
  // jump a whole page instead of a single year like the month view does.
  const anchorYear = clampYear(cursor.year);
  const yearPageStart = firstYear + Math.floor((anchorYear - firstYear) / YEARS_PER_PAGE) * YEARS_PER_PAGE;
  const years = Array.from({ length: YEARS_PER_PAGE }, (_, i) => yearPageStart + i)
    .filter((year) => year >= firstYear && year <= lastYear);

  const title = view === 'days'
    ? formatMonthName(cursor.year, cursor.month)
    : view === 'months'
      ? toPersianDigits(cursor.year)
      : years.length > 0
        ? `${toPersianDigits(years[0])} تا ${toPersianDigits(years[years.length - 1])}`
        : toPersianDigits(cursor.year);

  const navLabel = view === 'years' ? 'سال‌های قبل' : view === 'months' ? 'سال قبل' : 'ماه قبل';

  return (
    <div className={`jalali-picker${open ? ' jalali-picker--open' : ''}`} ref={rootRef}>
      <button type="button" className="jalali-picker__trigger" onClick={toggle} aria-expanded={open}>
        <CalendarIcon width={18} height={18} className="jalali-picker__icon" />
        <span className="jalali-picker__value">
          {monthOnly
            ? formatMonthName(value.year, value.month)
            : `${toPersianDigits(value.day)} ${PERSIAN_MONTHS[value.month - 1]} ${toPersianDigits(value.year)}`}
        </span>
        {!monthOnly && (
          <span className="jalali-picker__weekday">{WEEKDAY_NAMES[weekdayIndex(value.year, value.month, value.day)]}</span>
        )}
        <ChevronDownIcon width={16} height={16} className="jalali-picker__chevron" />
      </button>

      {open && (
        <div className="jalali-cal">
          <div className="jalali-cal__head">
            <button type="button" className="jalali-cal__nav" onClick={() => shift(-1)} aria-label={navLabel}>
              <ChevronRightIcon width={18} height={18} />
            </button>
            {view === 'years' ? (
              <span className="jalali-cal__title jalali-cal__title--static">{title}</span>
            ) : (
              <button
                type="button"
                className="jalali-cal__title"
                onClick={() => setView(view === 'days' ? 'months' : 'years')}
                aria-label={view === 'days' ? 'انتخاب ماه و سال' : 'انتخاب سال'}
              >
                <span>{title}</span>
                <ChevronDownIcon width={14} height={14} />
              </button>
            )}
            <button
              type="button"
              className="jalali-cal__nav"
              onClick={() => shift(1)}
              aria-label={view === 'years' ? 'سال‌های بعد' : view === 'months' ? 'سال بعد' : 'ماه بعد'}
            >
              <ChevronLeftIcon width={18} height={18} />
            </button>
          </div>

          {view === 'days' && (
            <>
              <div className="jalali-cal__weekdays">
                {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
              </div>
              <div className="jalali-cal__grid">
                {cells.map((day, index) => day === null
                  ? <span key={`gap-${index}`} className="jalali-cal__day jalali-cal__day--empty" />
                  : (
                    <button
                      key={day}
                      type="button"
                      className={
                        'jalali-cal__day'
                        + (isCurrentMonth && day === value.day ? ' jalali-cal__day--selected' : '')
                        + (day === today.day && cursor.year === today.year && cursor.month === today.month ? ' jalali-cal__day--today' : '')
                        + (weekdayIndex(cursor.year, cursor.month, day) === 6 ? ' jalali-cal__day--holiday' : '')
                      }
                      aria-pressed={isCurrentMonth && day === value.day}
                      onClick={() => pickDay(day)}
                    >
                      {toPersianDigits(day)}
                    </button>
                  ))}
              </div>
            </>
          )}

          {view === 'months' && (
            <div className="jalali-cal__months">
              {PERSIAN_MONTHS.map((name, index) => (
                <button
                  key={name}
                  type="button"
                  className={
                    'jalali-cal__month'
                    + (cursor.year === value.year && index + 1 === value.month ? ' jalali-cal__month--selected' : '')
                  }
                  onClick={() => pickMonth(index + 1)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {view === 'years' && (
            <div className="jalali-cal__years">
              {years.map((year) => (
                <button
                  key={year}
                  type="button"
                  className={
                    'jalali-cal__year'
                    + (year === value.year ? ' jalali-cal__year--selected' : '')
                    + (year === today.year ? ' jalali-cal__year--today' : '')
                  }
                  aria-pressed={year === value.year}
                  onClick={() => pickYear(year)}
                >
                  {toPersianDigits(year)}
                </button>
              ))}
            </div>
          )}

          <div className="jalali-cal__foot">
            <button type="button" className="jalali-cal__quick" onClick={pickToday}>
              {monthOnly ? 'ماه جاری' : 'امروز'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
