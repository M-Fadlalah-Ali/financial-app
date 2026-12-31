import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { AmountField } from '../../src/app/components/AmountField';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * تحذير سقف التخزين الحي (2.37.0): يظهر داخل الحقل الموحّد نفسه حين
 * تتجاوز القيمة المكتوبة الحد الآمن للتخزين الدقيق، مع aria-invalid ووصف
 * للقارئ الشاشة، ويختفي للقيم المعتادة — بلا الحاجة إلى لمس أي حوار:
 * كل حقول المبلغ في التطبيق تورثه من المكوّن الواحد. الحساب نفسه
 * (الحد بالضبط) في tests/app/amountInput.test.ts.
 */

const OVER = '1,000,000,000,000';

describe('AmountField — تحذير سقف التخزين الحي (2.37.0)', () => {
  it('لا تحذير ولا aria-invalid للقيمة المعتادة', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(AmountField, { id: 'a', label: 'المبلغ', value: '1,000', onValueChange: () => {} }),
    );
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('aria-invalid');
    expect(html).not.toContain('amount-field-warning');
  });

  it('فوق السقف: تحذير بالعربية مع aria-invalid ووصف للقارئ الشاشة', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(AmountField, { id: 'a', label: 'المبلغ', value: OVER, onValueChange: () => {} }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="a-limit"');
    expect(html).toContain('id="a-limit"');
    expect(html).toContain('الحد الآمن للحفظ الدقيق');
    // الحقل يحجز هامشاً سفلياً للتحذير كي لا يغطي ما بعده
    expect(html).toContain('margin-bottom:48px');
  });

  it('فوق السقف: التحذير بالإنجليزية حين تكون الواجهة إنجليزية', () => {
    setCurrentLanguage('en');
    const html = renderToString(
      createElement(AmountField, { id: 'b', label: 'Amount', value: OVER, onValueChange: () => {} }),
    );
    expect(html).toContain('safe limit');
    expect(html).toContain('aria-describedby="b-limit"');
  });
});
