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
}

/**
 * حقل مبلغ موحّد لكل النوافذ (بند ب4):
 * — يطبّق تنسيق الأرقام وتطبيعها وأي نظام أرقام يكتبه المستخدم.
 * — زر «×» عند طرف السطر المقابل لبداية الحقل (الموجة 4: يسار الحقل في
 *   العربية ويمينه في الإنجليزية — كان يساراً في الاتجاهين فيجلس فوق
 *   بداية الرقم في الإنجليزية)، حجم لمسة 44×44 على الأقل، مع aria-label
 *   للقارئ الشاشة.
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
}: Props) {
  const format = plain ? formatPlainInput : formatAmountInput;
  return (
    <div className="floating-input amount-field">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onValueChange(format(e.target.value))}
        onFocus={(e) => e.target.select()}
        placeholder=" "
        autoComplete="off"
        disabled={disabled}
        readOnly={readOnly}
      />
      <label htmlFor={id}>{label}</label>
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
    </div>
  );
}
