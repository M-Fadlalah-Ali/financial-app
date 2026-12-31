import { useState } from 'react';
import { CalculatorPanel } from './CalculatorPanel';
import { InlineWarning } from './InlineWarning';
import { t } from '../i18n';
import {
  exceedsSafeStorageLimit,
  formatAmountInput,
} from '../utils/amountInput';

interface Props {
  id: string;
  label: string;
  value: string;
  onValueChange: (v: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
}

/**
 * حقل مبلغ موحّد لكل النوافذ (بند ب4):
 * — يطبّق تنسيق الأرقام وتطبيعها وأي نظام أرقام يكتبه المستخدم.
 * — تنسيق واحد للجميع (2.37.0): حقل سعر الصرف يُنسَّق كالمبالغ (بفواصل
 *   الآلاف) بعد أن كان وضعاً خاصاً بلا فواصل يختلف به شكله من حقل
 *   المبلغ في الحوار نفسه؛ وصار parseExchangeRate يقبل الفواصل بنفسه
 *   فلا حاجة للاستثناء. ناتج الحاسبة يُكتب بالتنسيق نفسه.
 * — تحذير حي لسقف التخزين (2.37.0): إذا تجاوزت القيمة المكتوبة الحد الآمن
 *   للتخزين الدقيق (03 §6.1) ظهر تحذير تحت الحقل فوراً (role=alert) وعُلمت
 *   الخانة aria-invalid مع وصف للقارئ الشاشة — قبل الضغط على الحفظ بدل
 *   خطأ بعده. الحد هو حد التخزين نفسه (يُحسب بطريق toStoredAmount عينه)
 *   فلا رقم اعتباطي، والحقل لا يعرف عملته فلا يقرّب ولا يقصّ الكسور.
 * — زر «×» عند طرف السطر المقابل لبداية الحقل (الموجة 4: يسار الحقل في
 *   العربية ويمينه في الإنجليزية — كان يساراً في الاتجاهين فيجلس فوق
 *   بداية الرقم في الإنجليزية)، حجم لمسة 44×44 على الأقل، مع aria-label
 *   للقارئ الشاشة.
 * — زر الحاسبة بجوار زر المسح عند الطرف نفسه (الموجة 5 — 2.29.0): يفتح
 *   لوحة الحاسبة الطافية، وناتجها يُكتب في الحقل بتنسيق الكتابة اليدوية
 *   نفسه (فواصل الآلاف). من لا يضغطه لا يرى فرقاً. الحقل لا يعرف عملته
 *   فلا يقرّب الناتج إلى منازلها: يُقرَّب إلى دقة التخزين (أربع منازل)
 *   والخدمات تعرضه بمنازل عملته كما تفعل مع أي رقم يكتبه المستخدم.
 * يبني على نمط .floating-input ذاته كي ينسجم ورفع التسمية في كل النوافذ.
 */
export function AmountField({
  id,
  label,
  value,
  onValueChange,
  disabled = false,
  readOnly = false,
}: Props) {
  const [calcOpen, setCalcOpen] = useState(false);
  const overLimit = exceedsSafeStorageLimit(value);
  const warningId = `${id}-limit`;

  return (
    <div
      className="floating-input amount-field"
      /* تحذير السقف متموضع تحت الحقل؛ يحجز الحقل هامشاً سفلياً حين يظهر
         فلا يغطي ما بعده في صفوف المبلغ التي بلا هامش أصلاً. */
      style={overLimit ? { marginBottom: 48 } : undefined}
    >
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onValueChange(formatAmountInput(e.target.value))}
        onFocus={(e) => e.target.select()}
        placeholder=" "
        autoComplete="off"
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={overLimit || undefined}
        aria-describedby={overLimit ? warningId : undefined}
      />
      <label htmlFor={id}>{label}</label>
      <button
        type="button"
        className="amount-calc"
        onClick={() => setCalcOpen(true)}
        disabled={disabled || readOnly}
        aria-label={t('calc.open')}
        title={t('calc.open')}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M8.5 7.5h7" />
          <path d="M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" />
        </svg>
      </button>
      <button
        type="button"
        className="amount-clear"
        onClick={() => onValueChange('')}
        disabled={disabled || value === ''}
        aria-label={t('common.clearAmount')}
        title={t('common.clearAmount')}
      >
        ×
      </button>
      {overLimit && (
        <div className="amount-field-warning" id={warningId} role="alert">
          <InlineWarning>{t('amount.overSafeLimit')}</InlineWarning>
        </div>
      )}
      <CalculatorPanel
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
        onInsert={(result) => onValueChange(formatAmountInput(String(result)))}
      />
    </div>
  );
}
