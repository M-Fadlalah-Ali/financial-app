import { describe, expect, it } from 'vitest';

import {
  eventAmountWithinRange,
  parseAmountBound,
  parseAmountRange,
} from '../../src/app/utils/amountRange';

/** وحدات العرض ← وحدات التخزين (×10^4) */
const S = (display: number) => Math.round(display * 10_000);

describe('parseAmountBound — نص الخانة إلى حدّ بوحدات التخزين', () => {
  it('مبلغ بوحدات العرض يصير بوحدات التخزين', () => {
    expect(parseAmountBound('500')).toBe(S(500));
    expect(parseAmountBound('1,050.75')).toBe(S(1050.75));
    expect(parseAmountBound('0.5')).toBe(S(0.5));
    expect(parseAmountBound('0')).toBe(0);
  });

  it('أي نظام أرقام والفواصل العربية', () => {
    expect(parseAmountBound('٥٠٠')).toBe(S(500));
    expect(parseAmountBound('۱٬۰۵۰')).toBe(S(1050));
    expect(parseAmountBound('12٫5')).toBe(S(12.5));
  });

  it('النقطة في آخر العدد مقبولة أثناء الكتابة، والفراغ حول الرقم لا يضر', () => {
    expect(parseAmountBound('12.')).toBe(S(12));
    expect(parseAmountBound(' 500 ')).toBe(S(500));
  });

  it('فارغ أو غير رقمي أو سالب: لا حدّ (null)', () => {
    expect(parseAmountBound('')).toBeNull();
    expect(parseAmountBound('   ')).toBeNull();
    expect(parseAmountBound('abc')).toBeNull();
    expect(parseAmountBound('-500')).toBeNull();
    expect(parseAmountBound('1..5')).toBeNull();
    expect(parseAmountBound('99999999999999999999')).toBeNull();
  });
});

describe('parseAmountRange — الحدان معاً', () => {
  it('كل طرف مستقل: الفارغ لا حدّ له', () => {
    expect(parseAmountRange('100', '1,000')).toEqual({ min: S(100), max: S(1000) });
    expect(parseAmountRange('', '')).toEqual({ min: null, max: null });
    expect(parseAmountRange('100', '')).toEqual({ min: S(100), max: null });
    expect(parseAmountRange('', '100')).toEqual({ min: null, max: S(100) });
  });
});

describe('eventAmountWithinRange — التصفية على المبالغ المخزّنة', () => {
  const both = parseAmountRange('100', '1,000');
  const fromOnly = parseAmountRange('100', '');
  const toOnly = parseAmountRange('', '1,000');

  it('بلا حدود يمرّ كل شيء', () => {
    const none = parseAmountRange('', '');
    expect(eventAmountWithinRange(S(5), undefined, none)).toBe(true);
    expect(eventAmountWithinRange(S(50_000), undefined, none)).toBe(true);
  });

  it('النطاق مغلق: الطرفان يدخلان وما خارجهما يُستبعد', () => {
    expect(eventAmountWithinRange(S(100), undefined, both)).toBe(true);
    expect(eventAmountWithinRange(S(1000), undefined, both)).toBe(true);
    expect(eventAmountWithinRange(S(500), undefined, both)).toBe(true);
    expect(eventAmountWithinRange(S(99.99), undefined, both)).toBe(false);
    expect(eventAmountWithinRange(S(1000.01), undefined, both)).toBe(false);
  });

  it('طرف واحد: «من» وحدها أو «إلى» وحدها', () => {
    expect(eventAmountWithinRange(S(99), undefined, fromOnly)).toBe(false);
    expect(eventAmountWithinRange(S(100), undefined, fromOnly)).toBe(true);
    expect(eventAmountWithinRange(S(999_999), undefined, fromOnly)).toBe(true);
    expect(eventAmountWithinRange(S(1001), undefined, toOnly)).toBe(false);
    expect(eventAmountWithinRange(S(1000), undefined, toOnly)).toBe(true);
    expect(eventAmountWithinRange(S(0), undefined, toOnly)).toBe(true);
  });

  it('التحويل بين عملتين: يمّر بمبلغ المصدر أو مبلغ الوجهة', () => {
    // المصدر داخل النطاق والوجهة خارجه
    expect(eventAmountWithinRange(S(500), S(9000), both)).toBe(true);
    // المصدر خارجه والوجهة داخله
    expect(eventAmountWithinRange(S(50), S(800), both)).toBe(true);
    // كلاهما خارج النطاق وإن كان بينهما (50 → 5000 عبر النطاق لا يمرّ)
    expect(eventAmountWithinRange(S(50), S(5000), both)).toBe(false);
  });

  it('نطاق معكوس (من أكبر من إلى) لا يمرّ به شيء — لا صفّ يطابق', () => {
    const inverted = parseAmountRange('1,000', '100');
    expect(eventAmountWithinRange(S(500), undefined, inverted)).toBe(false);
    expect(eventAmountWithinRange(S(2000), undefined, inverted)).toBe(false);
  });
});
