import { useState } from 'react';
import { CalculatorPanel } from './CalculatorPanel';
import { t } from '../i18n';
import {
  formatAmountInput,
  formatPlainInput,
} from '../utils/amountInput';

interface Props {
  id: string;
  label: string;
  value: string;
  onValueChange: (v: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  /**
   * صحيح لحقول سعر الصرف: تطبيع الأرقام بلا فواصل آلاف
   * لأن parseExchangeRate لا يقبلها.
   */
  plain?: boolean;
  /** الجولة 4 (2.34.0): تركيز تلقائي عند الفتح — لحقل المبلغ الأول. */
  autoFocus?: boolean;
  /** الجولة 4 (2.34.0): الحقل الكبير — المبلغ أولاً في شاشة التسجيل. */
  hero?: boolean;
}

/**
 * حقل مبلغ موحّد لكل النوافذ (بند ب4):
 * — يطبّق تنسيق الأرقام وتطبيعها وأي نظام أرقام يكتبه المستخدم.
 * — زر «×» عند طرف السطر المقابل لبداية الحقل (الموجة 4: يسار الحقل في
 *   العربية ويمينه في الإنجليزية — كان يساراً في الاتجاهين فيجلس فوق
 *   بداية الرقم في الإنجليزية)، حجم لمسة 44×44 على الأقل، مع aria-label
 *   للقارئ الشاشة.
 * — زر الحاسبة بجوار زر المسح عند الطرف نفسه (الموجة 5 — 2.29.0): يفتح
 *   لوحة الحاسبة الطافية، وناتجها يُكتب في الحقل بتنسيق الكتابة اليدوية
 *   نفسه (فواصل الآلاف، أو بلا فواصل في حقل سعر الصرف). من لا يضغطه لا
 *   يرى فرقاً. الحقل لا يعرف عملته فلا يقرّب الناتج إلى منازلها: يُقرَّب
 *   إلى دقة التخزين (أربع منازل) والخدمات تعرضه بمنازل عملته كما تفعل
 *   مع أي رقم يكتبه المستخدم.
 * يبني على نمط .floating-input ذاته كي ينسجم ورفع التسمية في كل النوافذ.
 */
export function AmountField({
  id,
  label,
  value,
  onValueChange,
  disabled = false,
  readOnly = false,
  plain = false,
  autoFocus = false,
  hero = false,
}: Props) {
  const format = plain ? formatPlainInput : formatAmountInput;
  const [calcOpen, setCalcOpen] = useState(false);

  return (
    <div
      className={`floating-input amount-field${hero ? ' amount-field-hero' : ''}`}
    >
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onValueChange(format(e.target.value))}
        onFocus={(e) => e.target.select()}
        placeholder=" "
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        readOnly={readOnly}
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
      <CalculatorPanel
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
        onInsert={(result) => onValueChange(format(String(result)))}
      />
    </div>
  );
}
