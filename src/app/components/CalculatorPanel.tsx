import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { t } from '../i18n';
import {
  appendCalculatorKey,
  calculatorKeyToSymbol,
  closeParens,
  deleteLastCalculatorKey,
  evaluateExpression,
  isInsertableCalculatorResult,
  roundCalculatorResult,
} from '../../domain/calculatorExpression';
import '../styles/calculator.css';

interface Props {
  open: boolean;
  onClose: () => void;
  /** ينادى بقيمة الناتج بوحدات العرض عندما يضغط المستخدم «=». */
  onInsert: (value: number) => void;
}

type KeyKind = 'digit' | 'op' | 'fn' | 'equals';

interface KeyDef {
  /** ما يُمرَّر لمقيّم التعبير (الرمز المحفوظ في التعبير). */
  key: string;
  /** ما يظهر على الزر. */
  label: string;
  /** اسم الزر لقارئ الشاشة؛ الرقم يُقرأ كما هو بلا اسم إضافي. */
  nameKey?: string;
  kind: KeyKind;
}

/** ترتيب الأزرار كما يقرأه المستخدم: أعمدة الشبكة تتبع اتجاه السطر. */
const KEYS: KeyDef[] = [
  { key: '(', label: '(', nameKey: 'calc.openParen', kind: 'fn' },
  { key: ')', label: ')', nameKey: 'calc.closeParen', kind: 'fn' },
  { key: '%', label: '%', nameKey: 'calc.percent', kind: 'fn' },
  { key: '/', label: '÷', nameKey: 'calc.divide', kind: 'op' },
  { key: '7', label: '7', kind: 'digit' },
  { key: '8', label: '8', kind: 'digit' },
  { key: '9', label: '9', kind: 'digit' },
  { key: '*', label: '×', nameKey: 'calc.multiply', kind: 'op' },
  { key: '4', label: '4', kind: 'digit' },
  { key: '5', label: '5', kind: 'digit' },
  { key: '6', label: '6', kind: 'digit' },
  { key: '-', label: '−', nameKey: 'calc.subtract', kind: 'op' },
  { key: '1', label: '1', kind: 'digit' },
  { key: '2', label: '2', kind: 'digit' },
  { key: '3', label: '3', kind: 'digit' },
  { key: '+', label: '+', nameKey: 'calc.add', kind: 'op' },
  { key: 'C', label: 'C', nameKey: 'calc.clear', kind: 'fn' },
  { key: '0', label: '0', kind: 'digit' },
  { key: '.', label: '.', nameKey: 'calc.point', kind: 'digit' },
  { key: '=', label: '=', nameKey: 'calc.insert', kind: 'equals' },
];

/**
 * لوحة الحاسبة (الموجة 5 — 2.29.0): نافذة طافية فوق نافذة النموذج يفتحها
 * الزر الذي بجوار زر مسح المبلغ. تُقيَّم العملية بمقيّم `domain` بلا eval،
 * والناتج الحي يظهر أثناء الكتابة، وزر «=» يسلّم الناتج مقرَّباً للحقل
 * ويغلق اللوحة.
 *
 * الأرقام في اللوحة لاتينية كما في حقل المبلغ الذي ستُكتب فيه (سياسة
 * الإدخال: التخزين لاتيني دائماً) — لا تخلط لوحةُ الإدخال نظامَي أرقام.
 * سطر العملية والناتج في صندوق يسار-إلى-يمين: رموز العمليات والنسب
 * رموز محايدة يتشتت ترتيبها في سطر عربي (يظهر «12+34» معكوساً)، فتُثبَّت
 * كتابةُ الأرقام والعمليات من اليسار إلى اليمين كعادة الحاسبات.
 *
 * تلتقط أيضاً لوحة مفاتيح فعلية (رقماً أو عملية أو Enter أو Backspace
 * أو Escape) على من يستعمل التطبيق في المتصفح.
 */
export function CalculatorPanel({ open, onClose, onInsert }: Props) {
  const [expression, setExpression] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);

  // كل فتح يبدأ بحاسبة فارغة، ويأخذ الصندوق التركيز لتلتقط لوحة المفاتيح.
  useEffect(() => {
    if (open) {
      setExpression('');
      bodyRef.current?.focus();
    }
  }, [open]);

  // الإغلاق يفرّغ العملية فوراً (لا ينتظر الفتح التالي): فلا يومض تعبير
  // الجلسة السابقة لحظة إعادة الفتح. الطرق كلها تمر من هنا: × والطبقة
  // الخلفية وزر الرجوع (onClose من النافذة) وEscape والإدراج.
  const close = () => {
    setExpression('');
    onClose();
  };

  const press = (key: string) => {
    if (key === 'C') {
      setExpression('');
      return;
    }
    if (key === '⌫') {
      setExpression((e) => deleteLastCalculatorKey(e));
      return;
    }
    if (key === '=') {
      insert();
      return;
    }
    setExpression((e) => appendCalculatorKey(e, key) ?? e);
  };

  const result = () =>
    roundCalculatorResult(evaluateExpression(closeParens(expression)));

  const insert = () => {
    const value = result();
    if (value === null || value < 0) return;
    onInsert(value);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === '=') {
      e.preventDefault();
      insert();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      setExpression((v) => deleteLastCalculatorKey(v));
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      setExpression('');
      return;
    }
    const symbol = calculatorKeyToSymbol(e.key);
    if (symbol !== null) {
      e.preventDefault();
      setExpression((v) => appendCalculatorKey(v, symbol) ?? v);
    }
  };

  // الناتج الحي؛ سالبه يظهر ولا يُدرج (حقل المبلغ لا يقبل السالب)
  const preview = result();
  const insertable = isInsertableCalculatorResult(preview);

  return (
    <Modal open={open} onClose={close} title={t('calc.title')}>
      <div
        className="calc-body"
        ref={bodyRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="calc-display" dir="ltr">
          <div className="calc-lines">
            <div className="calc-expr" aria-label={t('calc.expression')}>
              {expression === '' ? '0' : expression}
            </div>
            <div className="calc-result" aria-label={t('calc.result')}>
              = {preview === null ? '—' : String(preview)}
            </div>
          </div>
          <button
            type="button"
            className="calc-backspace"
            data-key="⌫"
            aria-label={t('calc.backspace')}
            disabled={expression === ''}
            onClick={() => press('⌫')}
          >
            ⌫
          </button>
        </div>
        <div className="calc-grid">
          {KEYS.map((k) => {
            const name = k.nameKey !== undefined ? t(k.nameKey) : k.label;
            return (
              <button
                key={k.key}
                type="button"
                className={`calc-key calc-key-${k.kind}`}
                data-key={k.key}
                aria-label={name}
                disabled={k.kind === 'equals' && !insertable}
                onClick={() => press(k.key)}
              >
                {k.label}
              </button>
            );
          })}
        </div>
        <p className="calc-hint">{t('calc.hint')}</p>
      </div>
    </Modal>
  );
}
