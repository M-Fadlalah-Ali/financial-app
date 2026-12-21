import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { t } from '../i18n';
import {
  applyCalculatorInput,
  calculatorKeyToSymbol,
  calculatorResult,
  EMPTY_CALCULATOR_STATE,
  isInsertableCalculatorResult,
  type CalculatorState,
} from '../../domain/calculatorExpression';
import '../styles/calculator.css';

interface Props {
  open: boolean;
  onClose: () => void;
  /** ينادى بقيمة الناتج بوحدات العرض عندما يضغط المستخدم «إدراج الناتج في المبلغ». */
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

/**
 * ترتيب الأزرار بأسلوب الحاسبات المألوف: يُقرأ من اليسار إلى اليمين في
 * اللغتين — عمود العمليات عند اليمين، والصفوف ( ) % ÷ ثم 7 8 9 ثم
 * 4 5 6 ثم 1 2 3 ثم C 0 . (2.31.0 بأمر المالك: نقل عمود العمليات من
 * اليسار إلى اليمين، وتبديلات الأزواج؛ جعلها الشبكةُ نفسُها بالتوقف
 * عن الانعكاس في العربية، بلا تغيير ترتيب المصفوفة بين اللغتين).
 */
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
  { key: '=', label: '=', nameKey: 'calc.equals', kind: 'equals' },
];

/**
 * لوحة الحاسبة (الموجة 5 — 2.29.0): نافذة طافية فوق نافذة النموذج يفتحها
 * الزر الذي بجوار زر مسح المبلغ. تُقيَّم العملية بمقيّم `domain` بلا eval،
 * والناتج الحي يظهر أثناء الكتابة.
 *
 * 2.30.0 (بأمر المالك): فصلان لا فعل واحد. «=» يُظهر الناتج فقط ويبقي
 * اللوحة مفتوحة (يصير سطر العملية «12×4=» ويكبر الناتج مكانه)، فيمكن
 * المتابعة منه: رقم يبدأ عملية جديدة وعملية تكمل من الناتج. والإدراج
 * في الحقل فعل صريح منفصل: زر «إدراج الناتج في المبلغ» تحت الشبكة يكتب
 * الناتج مقرَّباً في الحقل ويغلق اللوحة. منطق الحالة كلها في
 * applyCalculatorInput (طبقة الحساب) وهذه اللوحة عرض وأزرار فقط.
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
  const [state, setState] = useState<CalculatorState>(EMPTY_CALCULATOR_STATE);
  const bodyRef = useRef<HTMLDivElement>(null);

  // كل فتح يبدأ بحاسبة فارغة، ويأخذ الصندوق التركيز لتلتقط لوحة المفاتيح.
  useEffect(() => {
    if (open) {
      setState(EMPTY_CALCULATOR_STATE);
      bodyRef.current?.focus();
    }
  }, [open]);

  // الإغلاق يفرّغ العملية فوراً (لا ينتظر الفتح التالي): فلا يومض تعبير
  // الجلسة السابقة لحظة إعادة الفتح. الطرق كلها تمر من هنا: × والطبقة
  // الخلفية وزر الرجوع (onClose من النافذة) وEscape والإدراج.
  const close = () => {
    setState(EMPTY_CALCULATOR_STATE);
    onClose();
  };

  const apply = (key: string) => setState((s) => applyCalculatorInput(s, key));

  const insert = () => {
    const value = calculatorResult(state);
    if (value === null || value < 0) return;
    onInsert(value);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Enter بعد «=» يدرج الناتج الظاهر (التأكيد الثاني)؛ وقبله يعمل عمل «=»
    if (e.key === 'Enter' && state.evaluated) {
      e.preventDefault();
      insert();
      return;
    }
    if (e.key === 'Enter' || e.key === '=') {
      e.preventDefault();
      apply('=');
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      apply('⌫');
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      apply('C');
      return;
    }
    const symbol = calculatorKeyToSymbol(e.key);
    if (symbol !== null) {
      e.preventDefault();
      apply(symbol);
    }
  };

  // الناتج الحي؛ سالبه يظهر ولا يُدرج (حقل المبلغ لا يقبل السالب)
  const preview = calculatorResult(state);
  const insertable = isInsertableCalculatorResult(preview);
  // بعد «=» يُذكر التعبير كما كُتب مع «=» في آخره كعادة الحاسبات
  const shownExpression = state.expression === '' ? '0' : state.evaluated ? `${state.expression}=` : state.expression;

  return (
    <Modal open={open} onClose={close} title={t('calc.title')}>
      <div
        className="calc-body"
        ref={bodyRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className={`calc-display${state.evaluated ? ' calc-display-evaluated' : ''}`} dir="ltr">
          <div className="calc-lines">
            <div className="calc-expr" aria-label={t('calc.expression')}>
              {shownExpression}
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
            disabled={state.expression === ''}
            onClick={() => apply('⌫')}
          >
            ⌫
          </button>
        </div>
        {/* 2.31.0: الشبكة يسار-إلى-يمين دائماً كصندوق العرض — في العربية
            كان العمود والصفوف ينعكسان فيصير عمود العمليات عند اليسار. */}
        <div className="calc-grid" dir="ltr">
          {KEYS.map((k) => {
            const name = k.nameKey !== undefined ? t(k.nameKey) : k.label;
            return (
              <button
                key={k.key}
                type="button"
                className={`calc-key calc-key-${k.kind}`}
                data-key={k.key}
                aria-label={name}
                disabled={k.kind === 'equals' && preview === null}
                onClick={() => apply(k.key)}
              >
                {k.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="calc-insert"
          disabled={!insertable}
          onClick={insert}
        >
          {t('calc.insert')}
        </button>
        <p className="calc-hint">{t('calc.hint')}</p>
      </div>
    </Modal>
  );
}
