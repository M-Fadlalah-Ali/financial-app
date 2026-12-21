import { describe, expect, it } from 'vitest';

import {
  appendCalculatorKey,
  calculatorKeyToSymbol,
  closeParens,
  countUnmatchedParens,
  deleteLastCalculatorKey,
  evaluateExpression,
  isInsertableCalculatorResult,
  roundCalculatorResult,
} from '../../src/domain/calculatorExpression';

describe('evaluateExpression — أولوية العمليات والأقواس', () => {
  it('الضرب والقسمة قبل الجمع والطرح', () => {
    expect(evaluateExpression('2+3×4')).toBe(14);
    expect(evaluateExpression('2×3+4')).toBe(10);
    expect(evaluateExpression('10-4÷2')).toBe(8);
    expect(evaluateExpression('12÷3÷2')).toBe(2);
  });

  it('الأقواس تغيّر الأولوية وتتعشّق', () => {
    expect(evaluateExpression('(2+3)×4')).toBe(20);
    expect(evaluateExpression('((1+2)×(3+4))')).toBe(21);
    expect(evaluateExpression('2×(3+4÷2)')).toBe(10);
  });

  it('الإشارة السالبة قبل الرقم أو القوس', () => {
    expect(evaluateExpression('-5+3')).toBe(-2);
    expect(evaluateExpression('2×-3')).toBe(-6);
    expect(evaluateExpression('-(2+3)')).toBe(-5);
    expect(evaluateExpression('5--3')).toBe(8);
  });

  it('الكسور العشرية والرموز البديلة للعمليات', () => {
    expect(evaluateExpression('1.5+2.25')).toBe(3.75);
    expect(evaluateExpression('1.5*2')).toBe(3);
    expect(evaluateExpression('7/2')).toBe(3.5);
    expect(evaluateExpression('3−1')).toBe(2);
    expect(evaluateExpression('100 - 25')).toBe(75);
  });

  it('رقم بلا ناتج: تعبير فارغ أو ناقص أو غريب أو قسمة على صفر', () => {
    expect(evaluateExpression('')).toBeNull();
    expect(evaluateExpression('12+')).toBeNull();
    expect(evaluateExpression('12×')).toBeNull();
    expect(evaluateExpression('(12+5')).toBeNull();
    expect(evaluateExpression('5÷0')).toBeNull();
    expect(evaluateExpression('1/0')).toBeNull();
    expect(evaluateExpression('abc')).toBeNull();
    expect(evaluateExpression('12 3')).toBeNull();
    expect(evaluateExpression('5)(3')).toBeNull();
    expect(evaluateExpression('2**3')).toBeNull();
    expect(evaluateExpression('1e5')).toBeNull();
  });

  it('لا eval: نص برمجي لا يُنفَّذ ويعاد null', () => {
    expect(evaluateExpression('alert(1)')).toBeNull();
    expect(evaluateExpression('constructor')).toBeNull();
    expect(evaluateExpression('${1+1}')).toBeNull();
  });

  it('ناتج ضخم أو غير منتهٍ لا يُقبل', () => {
    expect(evaluateExpression('9'.repeat(20))).toBeNull();
    expect(evaluateExpression('999999999999999×999999999999999')).toBeNull();
  });
});

describe('evaluateExpression — النسبة المئوية كحاسبات الهواتف', () => {
  it('بعد الجمع والطرح: نسبة من الطرف الأيسر', () => {
    expect(evaluateExpression('1000+5%')).toBe(1050);
    expect(evaluateExpression('1000-5%')).toBe(950);
    expect(evaluateExpression('250000+15%')).toBe(287500);
  });

  it('بعد الضرب والقسمة: النسبة كسر من مئة', () => {
    expect(evaluateExpression('200×5%')).toBe(10);
    expect(evaluateExpression('200÷5%')).toBe(4000);
  });

  it('نسبة في أول التعبير أو بعد قوس تُقرأ كسر', () => {
    expect(evaluateExpression('5%+1000')).toBe(1000.05);
    expect(evaluateExpression('(20+30)%×2')).toBe(1);
    expect(evaluateExpression('50%')).toBe(0.5);
  });

  it('نسبة تلحق ناتج قوس: قيمة القوس هي التي تُؤخذ نسبة', () => {
    // القوس 200×10% = 20 يضاف صريحاً (النسبة حُلّت داخل القوس)
    expect(evaluateExpression('500+(200×10%)')).toBe(520);
    // (200+50)% = 250% من الطرف الأيسر 1000 = 2500 (كحاسبات الهواتف)
    expect(evaluateExpression('1000+(200+50)%')).toBe(3500);
  });
});

describe('roundCalculatorResult — الناتج بوحدات العرض', () => {
  it('يقرّب إلى أربع منازل فلا يظهر ضجيج الفاصلة العائمة', () => {
    expect(roundCalculatorResult(evaluateExpression('0.1+0.2'))).toBe(0.3);
    expect(roundCalculatorResult(evaluateExpression('10÷3'))).toBe(3.3333);
    expect(roundCalculatorResult(evaluateExpression('10÷4'))).toBe(2.5);
    expect(roundCalculatorResult(evaluateExpression('2+2'))).toBe(4);
  });

  it('null وغير المنتهي يبقيان null', () => {
    expect(roundCalculatorResult(null)).toBeNull();
    expect(roundCalculatorResult(Number.POSITIVE_INFINITY)).toBeNull();
    expect(roundCalculatorResult(Number.NaN)).toBeNull();
  });
});

describe('appendCalculatorKey — قواعد الإدخال الصغير', () => {
  const type = (keys: string, start = '') =>
    [...keys].reduce<string>((expr, k) => appendCalculatorKey(expr, k) ?? expr, start);

  it('الأرقام والعمليات تترتب كما كُتبت', () => {
    expect(type('12×3')).toBe('12×3');
    expect(type('1.5+2')).toBe('1.5+2');
  });

  it('الصفر لا يتكرر في أول العدد', () => {
    expect(type('05')).toBe('5');
    expect(type('10')).toBe('10');
    expect(type('0.5')).toBe('0.5');
    expect(type('5+05')).toBe('5+5');
  });

  it('نقطة واحدة في العدد، وبعد عملية تصبح 0.', () => {
    expect(type('1.5.')).toBe('1.5');
    expect(type('5+.')).toBe('5+0.');
    expect(type('(.5')).toBe('(0.5');
    expect(type('.5')).toBe('0.5');
  });

  it('العملية الثانية تحل محل الأولى، والطرح يبدأ التعبير', () => {
    expect(type('5++')).toBe('5+');
    expect(type('5+×')).toBe('5×');
    expect(type('×5')).toBe('5');
    expect(type('-5')).toBe('-5');
    expect(type('5.×')).toBe('5.0×');
  });

  it('قوس يغلق بلا قوس يفتحه يُرفض، وقوس بعد رقم يُرفض', () => {
    expect(type('5)')).toBe('5');
    expect(type('5(3')).toBe('53');
    expect(type('(5)')).toBe('(5)');
    expect(type('(5+)')).toBe('(5+');
  });

  it('النسبة بعد رقم أو قوس مغلق فقط', () => {
    expect(type('5%')).toBe('5%');
    expect(type('+%')).toBe('');
    expect(type('(5)%')).toBe('(5)%');
  });

  it('حذف آخر إدخال يزيل رمزاً واحداً', () => {
    expect(deleteLastCalculatorKey('12×3')).toBe('12×');
    expect(deleteLastCalculatorKey('5')).toBe('');
  });

  it('عد الأقواس المفتوحة وإغلاقها تلقائياً', () => {
    expect(countUnmatchedParens('(1+2')).toBe(1);
    expect(countUnmatchedParens('(1+2)×(3')).toBe(1);
    expect(countUnmatchedParens('(1+2)')).toBe(0);
    expect(closeParens('(1+2×(3+4')).toBe('(1+2×(3+4))');
  });

  it('مفاتيح لوحة مفاتيح فعلية: الرموز المقابلة، وغيرها null', () => {
    expect(calculatorKeyToSymbol('7')).toBe('7');
    expect(calculatorKeyToSymbol('*')).toBe('*');
    expect(calculatorKeyToSymbol(',')).toBe('.');
    expect(calculatorKeyToSymbol('Enter')).toBeNull();
    expect(calculatorKeyToSymbol('a')).toBeNull();
  });
});

describe('isInsertableCalculatorResult — ما يصلح للكتابة في حقل المبلغ', () => {
  it('الموجب والصفر يُدرجان، والسالب وnull لا', () => {
    expect(isInsertableCalculatorResult(1050)).toBe(true);
    expect(isInsertableCalculatorResult(0)).toBe(true);
    expect(isInsertableCalculatorResult(0.5)).toBe(true);
    expect(isInsertableCalculatorResult(-5)).toBe(false);
    expect(isInsertableCalculatorResult(null)).toBe(false);
  });
});
