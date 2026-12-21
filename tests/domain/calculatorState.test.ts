import { describe, expect, it } from 'vitest';

import {
  applyCalculatorInput,
  calculatorResult,
  EMPTY_CALCULATOR_STATE,
  type CalculatorState,
} from '../../src/domain/calculatorExpression';

/**
 * انتقالات حالة الحاسبة (2.30.0 — بأمر المالك: «المساواة للمساواة فقط
 * دون الإدراج» مع زر إدراج منفصل). الدالة نقية: تُطبَّق سلسلة دخلات على
 * الحالة الفارغة ويُفحص ما ينتج. الفعل الحقيقي للإدراج (كتابة الحقل
 * وإغلاق اللوحة) خارج الدالة، وتثبته روافع المتصفح.
 */

// يطبّق سلسلة رموز، محرفاً محرفاً، على حالة البداية المعطاة (الرموز
// وحرفية: أرقام و= وعمليات الجمع والطرح؛ الضرب والقسمة بمفتاحيهما * و/ في calc)
function run(keys: string, from: CalculatorState = EMPTY_CALCULATOR_STATE): CalculatorState {
  return keys.split('').reduce((s, k) => applyCalculatorInput(s, k), from);
}

function calc(keys: Array<string>): CalculatorState {
  return keys.reduce((s, k) => applyCalculatorInput(s, k), EMPTY_CALCULATOR_STATE);
}

// يكتب العملية ثم يضغط «=» عليها: الحالة التي يعنوها قسم «المتابعة بعد =»
function evaluated(keys: Array<string>): CalculatorState {
  return applyCalculatorInput(calc(keys), '=');
}

describe('applyCalculatorInput — «=» للناتج فقط', () => {
  it('«=» لا يستبدل التعبير ولا يفرّغه: يعلّم الحالة أنه قُيّم فقط', () => {
    const after = evaluated(['1', '2', '*', '3']);
    expect(after.expression).toBe('12×3');
    expect(after.evaluated).toBe(true);
    expect(calculatorResult(after)).toBe(36);
  });

  it('«=» بلا ناتج (تعبير فارغ أو قسمة على صفر) لا يغيّر الحالة', () => {
    expect(applyCalculatorInput(EMPTY_CALCULATOR_STATE, '=')).toBe(EMPTY_CALCULATOR_STATE);
    const zeroDiv = calc(['5', '/', '0']);
    expect(applyCalculatorInput(zeroDiv, '=')).toBe(zeroDiv);
  });

  it('الناتج السالب يُقيَّم أيضاً (يظهر ولا يُدرج)', () => {
    const after = evaluated(['5', '-', '1', '0']);
    expect(after.evaluated).toBe(true);
    expect(calculatorResult(after)).toBe(-5);
  });

  it('تكرار «=» لا يغيّر شيئاً', () => {
    const once = evaluated(['7', '+', '8']);
    expect(applyCalculatorInput(once, '=')).toEqual(once);
  });
});

describe('applyCalculatorInput — المتابعة بعد «=»', () => {
  it('رقم بعد «=» يبدأ عملية جديدة ولا يُلصق بالتعبير السابق', () => {
    const first = applyCalculatorInput(evaluated(['2', '+', '3']), '1');
    expect(first).toEqual({ expression: '1', evaluated: false });
    expect(run('23', first).expression).toBe('123');
  });

  it('فاصلة بعد «=» تبدأ عدداً عشرياً جديداً', () => {
    const after = applyCalculatorInput(evaluated(['2', '+', '3']), '.');
    expect(after).toEqual({ expression: '0.', evaluated: false });
  });

  it('عملية بعد «=» تكمل من الناتج: 12×4= ثم +3 تعطي 48+3 ناتجها 51', () => {
    const after = run('+3', evaluated(['1', '2', '*', '4']));
    expect(after).toEqual({ expression: '48+3', evaluated: false });
    expect(calculatorResult(after)).toBe(51);
  });

  it('الضرب بعد «=» يُخزَّن برمزه × كما في الشبكة', () => {
    const after = applyCalculatorInput(evaluated(['6', '+', '3']), '*');
    expect(after.expression).toBe('9×');
  });

  it('تكملة من ناتج كسري أو سالب أو صفر', () => {
    expect(applyCalculatorInput(evaluated(['1', '0', '/', '4']), '+').expression).toBe('2.5+');
    expect(applyCalculatorInput(evaluated(['5', '-', '1', '0']), '+').expression).toBe('-5+');
    expect(applyCalculatorInput(evaluated(['5', '-', '5']), '+').expression).toBe('0+');
  });

  it('قوس مفتوح بعد «=» مرفوض (لا ضرب ضمني) فيبقى الناتج تعبيراً', () => {
    const after = applyCalculatorInput(evaluated(['2', '+', '3']), '(');
    expect(after).toEqual({ expression: '5', evaluated: false });
  });

  it('حذف بعد «=» يعيد الناتج تعبيراً ثم يحذف آخر رقم: 12+3= ← 1', () => {
    const after = applyCalculatorInput(evaluated(['1', '2', '+', '3']), '⌫');
    expect(after).toEqual({ expression: '1', evaluated: false });
    expect(calculatorResult(after)).toBe(1);
  });

  it('ناتج من رقم واحد يفرّغه الحذف بعد «=» (2+3= ثم ⌫ ← فراغ)', () => {
    expect(applyCalculatorInput(evaluated(['2', '+', '3']), '⌫')).toEqual({
      expression: '',
      evaluated: false,
    });
  });

  it('مسح بعد «=» يفرّغ الحاسبة', () => {
    expect(applyCalculatorInput(evaluated(['2', '+', '3']), 'C')).toEqual(EMPTY_CALCULATOR_STATE);
  });
});

describe('applyCalculatorInput — قبل «=»', () => {
  it('الكتابة تُتراكم والحذف يزيل رمزاً واحداً (الضرب رمز واحد)', () => {
    const typed = calc(['1', '2', '*', '3']);
    expect(applyCalculatorInput(typed, '⌫').expression).toBe('12×');
    expect(applyCalculatorInput(applyCalculatorInput(typed, '⌫'), '⌫').expression).toBe('12');
  });

  it('إدخال مرفوض لا يغيّر الحالة', () => {
    const typed = calc(['5', '+']);
    expect(applyCalculatorInput(typed, '+')).toEqual(typed);
    expect(applyCalculatorInput(typed, ')')).toEqual(typed);
  });

  it('الحالة الفارغة: كل شيء صفر بلا ناتج', () => {
    expect(EMPTY_CALCULATOR_STATE).toEqual({ expression: '', evaluated: false });
    expect(calculatorResult(EMPTY_CALCULATOR_STATE)).toBeNull();
  });
});
