import { useEffect, useMemo, useState } from 'react';
import { CategoryIcon } from '../CategoryIcon';
import { CheckIcon, ChevronDownIcon, CloseIcon, SearchIcon } from './Icons';

export interface PickerOption {
  value: string;
  label: string;
  /** Emoji, image URL or a short glyph shown in the option's bubble. */
  icon?: string | null;
}

interface PickerFieldProps {
  /** Sheet heading, e.g. «انتخاب دسته‌بندی». */
  title: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  /** Shown on the trigger while no option is selected. */
  placeholder?: string;
  className?: string;
  /** Search box in the sheet; defaults to on when the list is long. */
  searchable?: boolean;
  searchPlaceholder?: string;
}

/**
 * Modern replacement for a native <select> on lists with icons: the trigger shows the
 * current choice and tapping it opens a bottom sheet with a grid of options. The sheet
 * adds a search box for long lists, so categories stay easy to reach on a phone.
 */
export function PickerField({
  title,
  value,
  options,
  onChange,
  placeholder = 'انتخاب کنید',
  className = '',
  searchable,
  searchPlaceholder = 'جستجو…',
}: PickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchEnabled = searchable ?? options.length > 8;

  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onBack = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    // Every overlay on the page hears the back event; the sheets and dialogs skip it
    // while the picker is open, so only this handler closes the picker.
    window.addEventListener('app-back', onBack);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('app-back', onBack);
    };
  }, [open]);

  const visible = useMemo(() => {
    const needle = query.trim();
    if (!needle) return options;
    return options.filter((option) => option.label.includes(needle));
  }, [options, query]);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div className={`picker-field${open ? ' picker-field--open' : ''}${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        className="picker-field__trigger"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={selected?.label ?? placeholder}
      >
        <span className="picker-field__icon">
          <CategoryIcon icon={selected?.icon} alt={selected?.label} />
        </span>
        <span className={`picker-field__label${selected ? '' : ' picker-field__label--placeholder'}`}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDownIcon width={16} height={16} className="picker-field__chevron" />
      </button>

      {open && (
        <div className="picker-backdrop" onClick={() => setOpen(false)}>
          <div
            className="picker-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="picker-sheet__handle" />
            <div className="picker-sheet__head">
              <h3 className="picker-sheet__title">{title}</h3>
              <button type="button" className="picker-sheet__close" onClick={() => setOpen(false)} aria-label="بستن">
                <CloseIcon width={16} height={16} />
              </button>
            </div>

            {searchEnabled && (
              <div className="picker-search">
                <SearchIcon width={16} height={16} />
                <input
                  className="picker-search__input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label="جستجو در فهرست"
                />
              </div>
            )}

            {options.length === 0 ? (
              <p className="picker-empty">موردی برای انتخاب ثبت نشده است.</p>
            ) : visible.length === 0 ? (
              <p className="picker-empty">موردی با این نام پیدا نشد.</p>
            ) : (
              <div className="picker-options">
                {visible.map((option) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={`picker-option${isSelected ? ' picker-option--selected' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => choose(option.value)}
                    >
                      <span className="picker-option__icon">
                        <CategoryIcon icon={option.icon} alt={option.label} />
                      </span>
                      <span className="picker-option__label">{option.label}</span>
                      {isSelected && (
                        <span className="picker-option__check">
                          <CheckIcon width={11} height={11} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
