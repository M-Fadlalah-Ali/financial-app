import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { AmountField } from '../../src/app/components/AmountField';
import { CalculatorPanel } from '../../src/app/components/CalculatorPanel';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * اختبارات الحاسبة (الموجة 5 — البند 1): بيئة node تثبّت الرسم الأولي
 * (renderToString) — زر الحاسبة بجوار زر المسح في حقل المبلغ، وهيكل
 * اللوحة المفتوحة وأسماء أزرارها للقارئ الشاشة في اللغتين. حساب التعبير
 * نفسه في tests/domain/calculatorExpression.test.ts، وانتقالات الحالة
 * (2.30.0: «=» للناتج فقط وما بعده) في tests/domain/calculatorState.test.ts،
 * والتفاعل الحقيقي (الكتابة ثم الإدراج في الحقل) في روافع المتصفح
 * scripts/verify-calculator.mjs.
 */

// data-key يحمل رمز التعبير (× تُخزّن * و÷ تُخزّن /) — الرموز الظاهرة على الأزرار
// يثبّتها فحص المتصفح
const KEYS_ORDER = ['(', ')', '%', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', 'C', '0', '.', '='];

function keyNames(html: string): string[] {
  return [...html.matchAll(/data-key="([^"]+)" aria-label="([^"]*)"/g)].map((m) => `${m[1]}:${m[2]}`);
}

function gridKeys(html: string): string[] {
  // 2.31.0: الشبكة تحمل dir="ltr" الثابت؛ جرب المطابقة به ثم بلا سمة
  // (ترتيب الصفات في الرسم قد يتبع ترتيبها في المكوّن)
  const m =
    html.match(/<div class="calc-grid" dir="ltr">([\s\S]*?)<\/div>/) ??
    html.match(/<div dir="ltr" class="calc-grid">([\s\S]*?)<\/div>/)!;
  return [...m[1].matchAll(/data-key="([^"]+)"/g)].map((k) => k[1]);
}

describe('AmountField — زر الحاسبة بجوار زر المسح', () => {
  it('زر الحاسبة موجود بجوار زر المسح مع اسم للقارئ الشاشة', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(AmountField, { id: 'a', label: 'المبلغ', value: '', onValueChange: () => {} }),
    );
    expect(html).toMatch(/<button[^>]*class="amount-calc"[^>]*aria-label="افتح الحاسبة"/);
    expect(html).toMatch(/<button[^>]*class="amount-clear"[^>]*aria-label="مسح المبلغ"/);
    // رمز الحاسبة رمز رسومي مخفي عن القارئ (الاسم على الزر)
    expect(html).toMatch(/amount-calc"[^>]*>[\s\S]*?<svg[^>]*aria-hidden="true"/);
    setCurrentLanguage('ar');
  });

  it('الاسم يتبع لغة العرض', () => {
    setCurrentLanguage('en');
    const html = renderToString(
      createElement(AmountField, { id: 'a', label: 'Amount', value: '5', onValueChange: () => {} }),
    );
    expect(html).toMatch(/class="amount-calc"[^>]*aria-label="Open calculator"/);
    expect(html).toMatch(/class="amount-clear"[^>]*aria-label="Clear amount"/);
    setCurrentLanguage('ar');
  });

  it('الحقل المعطَّل أو المقروء فقط يعطّل زر الحاسبة', () => {
    const disabled = renderToString(
      createElement(AmountField, { id: 'a', label: 'المبلغ', value: '', onValueChange: () => {}, disabled: true }),
    );
    expect(disabled).toMatch(/class="amount-calc"[^>]*disabled/);
    const readOnly = renderToString(
      createElement(AmountField, { id: 'a', label: 'المبلغ', value: '', onValueChange: () => {}, readOnly: true }),
    );
    expect(readOnly).toMatch(/class="amount-calc"[^>]*disabled/);
  });

  it('حقل بلا تعطيل: الزر يعمل (بلا سمة disabled)', () => {
    const html = renderToString(
      createElement(AmountField, { id: 'a', label: 'المبلغ', value: '', onValueChange: () => {} }),
    );
    expect(html).not.toMatch(/class="amount-calc"[^>]*disabled/);
  });
});

describe('CalculatorPanel — هيكل اللوحة', () => {
  it('مغلقة لا ترسم شيئاً', () => {
    const html = renderToString(
      createElement(CalculatorPanel, { open: false, onClose: () => {}, onInsert: () => {} }),
    );
    expect(html).toBe('');
  });

  it('مفتوحة: العنوان وسطر العرض يسار-إلى-يمين وزر الحذف والتلميح', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    expect(html).toContain('الحاسبة');
    expect(html).toMatch(/<div class="calc-display" dir="ltr">/);
    expect(html).toMatch(/class="calc-expr"[^>]*aria-label="العملية"/);
    expect(html).toMatch(/class="calc-result"[^>]*aria-label="الناتج"/);
    // فارغة: العملية 0 ولا ناتج (شرطة)
    expect(html).toMatch(/calc-expr"[^>]*>0<\/div>/);
    // renderToString يفصل بين النصين بتعليق <!-- -->
    expect(html).toMatch(/calc-result"[^>]*>= <!-- -->—<\/div>/);
    expect(html).toMatch(/class="calc-backspace"[^>]*aria-label="حذف آخر إدخال"[^>]*disabled/);
    expect(html).toContain('1000+5% = 1050');
    setCurrentLanguage('ar');
  });

  it('عشرون زراً بترتيب الشبكة المعتمد: أربعة أعمدة خمسة صفوف', () => {
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    expect(gridKeys(html)).toEqual(KEYS_ORDER);
  });

  it('2.31.0: الشبكة يسار-إلى-يمين دائماً — عمود العمليات عند اليمين في العربية أيضاً', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    // dir ثابت على الشبكة كصندوق العرض، فلا ينعكس عمود العمليات إلى اليسار
    expect(html).toMatch(/<div class="calc-grid" dir="ltr">/);
    expect(gridKeys(html)).toEqual(KEYS_ORDER);
    setCurrentLanguage('ar');
  });

  it('زر «=» معطَّل ما دام لا ناتج له (تعبير فارغ)', () => {
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    expect(html).toMatch(/class="calc-key calc-key-equals" data-key="=" aria-label="[^"]*" disabled/);
  });

  it('2.30.0: زر «إدراج الناتج في المبلغ» عريض تحت الشبكة ومعطَّل بلا ناتج، وتلميح يشرح الفصل', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    // الزر خارج شبكة الأزرار (لا يُحسب واحداً منها) وبعدها في الترتيب
    const gridEnd = html.indexOf('</div>', html.indexOf('<div class="calc-grid">'));
    const insertAt = html.indexOf('<button type="button" class="calc-insert"');
    expect(insertAt).toBeGreaterThan(gridEnd);
    expect(html).toMatch(/<button type="button" class="calc-insert" disabled="">إدراج الناتج في المبلغ<\/button>/);
    expect(html).toContain('زر = يُظهر الناتج ويُبقي الحاسبة مفتوحة');
    setCurrentLanguage('ar');
  });

  it('2.30.0: زر الإدراج باسمه في الإنجليزية', () => {
    setCurrentLanguage('en');
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    expect(html).toMatch(/<button type="button" class="calc-insert"[^>]*>Insert the result into the amount<\/button>/);
    setCurrentLanguage('ar');
  });

  it('أسماء الأزرار للقارئ الشاشة بالعربية: الرقم اسمه نفسه والعملية اسمها', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    const names = keyNames(html);
    expect(names).toContain('*:ضرب');
    expect(names).toContain('/:قسمة');
    expect(names).toContain('+:جمع');
    expect(names).toContain('-:طرح');
    expect(names).toContain('%:نسبة مئوية');
    expect(names).toContain('C:مسح الحاسبة');
    expect(names).toContain('.:فاصلة عشرية');
    expect(names).toContain('=:يساوي');
    expect(names).toContain('7:7');
    setCurrentLanguage('ar');
  });

  it('أسماء الأزرار تتبع لغة العرض (الإنجليزية)', () => {
    setCurrentLanguage('en');
    const html = renderToString(
      createElement(CalculatorPanel, { open: true, onClose: () => {}, onInsert: () => {} }),
    );
    const names = keyNames(html);
    expect(names).toContain('*:Multiply');
    expect(names).toContain('=:Equals');
    expect(html).toContain('<h2 class="modal-title">Calculator</h2>');
    setCurrentLanguage('ar');
  });
});
