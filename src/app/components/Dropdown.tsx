import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import '../styles/dropdown.css';

export interface DropdownOption {
  /** قيمة الخيار — تُمرر للاختيار كما هي. */
  value: string;
  /** نص الخيار المعروض. */
  label: string;
}

interface Props {
  /** نص زر الفتح. */
  triggerLabel: string;
  /** تسمية وصولية للزر (افتراضها triggerLabel). */
  triggerAriaLabel?: string;
  options: DropdownOption[];
  /** قيمة الخيار المحدد حالياً (تُعلَّم في القائمة). */
  value?: string;
  onPick: (value: string) => void;
  /** محتوى بديل لكل خيار (مثل أيقونة مع النص). */
  renderOption?: (option: DropdownOption) => ReactNode;
  id?: string;
}

/**
 * القائمة المنسدلة (الموجة 1 — المكوّنات المشتركة): زر يفتح قائمة
 * خيارات مضغوطة. أول استعمالاتها منتقي اللغة في شاشة الترحيب.
 *
 * قرار البيئة: <select> الأصلي مرفوض هنا لأن خيارات الترحيب تحتاج
 * تنسيقاً غنياً (اسم اللغة مع ملاحظة صغيرة)، والقائمة المخصصة تمنح
 * بوابات وصول كاملة: aria-haspopup/aria-expanded على الزر،
 * role=listbox/option مع aria-selected، إغلاق بـ Escape وبالضغط
 * خارجها، وتنقل لوحة المفاتيح (الأسهم) بين الخيارات.
 */
export function Dropdown({
  triggerLabel,
  triggerAriaLabel,
  options,
  value,
  onPick,
  renderOption,
  id,
}: Props) {
  const autoId = useId();
  const listId = id ?? autoId;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  // إغلاق بالضغط خارج القائمة.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // إغلاق بـ Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // إعادة المؤشر النشط عند كل فتح.
  useEffect(() => {
    if (open) {
      const initial = options.findIndex((o) => o.value === value);
      setActiveIndex(initial >= 0 ? initial : 0);
      // تحسينات: تركيز القائمة بعد الرسم لتشغيل تنقل الأسهم فوراً.
      requestAnimationFrame(() => listRef.current?.focus());
    } else {
      setActiveIndex(-1);
    }
  }, [open, options, value]);

  const pick = (v: string) => {
    setOpen(false);
    onPick(v);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      const next = (activeIndex + dir + options.length) % options.length;
      setActiveIndex(next);
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open && activeIndex >= 0) {
        e.preventDefault();
        pick(options[activeIndex].value);
      }
    }
  };

  return (
    <div
      className={`dropdown${open ? ' dropdown-open' : ''}`}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <button
        type="button"
        className="dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${listId}-list`}
        aria-label={triggerAriaLabel ?? triggerLabel}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="dropdown-trigger-label">{triggerLabel}</span>
        <svg
          className="dropdown-chevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <ul
          className="dropdown-list"
          role="listbox"
          id={`${listId}-list`}
          tabIndex={-1}
          ref={listRef}
        >
          {options.map((option, i) => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              className={`dropdown-option${
                i === activeIndex ? ' dropdown-option-active' : ''
              }`}
              onClick={() => pick(option.value)}
            >
              {renderOption ? renderOption(option) : option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
