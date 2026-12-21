/**
 * مقيّم تعبير الحاسبة (الموجة 5 — د1): تحليل نزولي تكراري بلا eval
 * ولا Function ولا أي تنفيذ لنص. التعبير رموزه: أرقام ونقطة عشرية،
 * والعمليات + - × ÷ (وقبول * / − بدائل)، والنسبة المئوية %، والأقواس.
 *
 * أولوية العمليات: الأقواس، ثم النسبة المئوية والإشارة، ثم الضرب
 * والقسمة، ثم الجمع والطرح — من اليسار إلى اليمين عند تساوي الأولوية.
 *
 * معنى النسبة المئوية كما في حاسبات الهواتف التي يعرفها المستخدم:
 *   1000 + 5%  → 1050   (خمسة بالمئة من الطرف الأيسر تُضاف إليه)
 *   1000 − 5%  → 950
 *   200 × 5%   → 10     (النسبة كسر: 0.05)
 *   200 ÷ 5%   → 4000
 * أما إذا كانت النسبة في طرف لا يسبقها شيء (5% + 1000) فتُقرأ كسر: 0.05.
 *
 * كل ما لا يُقيَّم يعيد null: تعبير فارغ أو ناقص (12+) أو فيه حرف
 * غريب أو قسمة على صفر أو ناتج غير منتهٍ.
 */

const MAX_RESULT = 1e15;

type BinaryOp = '+' | '-' | '*' | '/';

/** رمز يعني عملية حسابية، أو null لغيره. */
function toOp(ch: string): BinaryOp | null {
  switch (ch) {
    case '+':
      return '+';
    case '-':
    case '−':
      return '-';
    case '*':
    case '×':
      return '*';
    case '/':
    case '÷':
      return '/';
    default:
      return null;
  }
}

/** قسمة على صفر: تعبير لا ناتج له. */
class DivideByZero extends Error {}

interface Factor {
  value: number;
  /** العامل كُتب بعده % ولم يُحل بعد: معناه يعتمد على العملية السابقة. */
  percent: boolean;
}

class Parser {
  private pos = 0;

  constructor(private readonly src: string) {}

  parse(): number | null {
    try {
      const factor = this.parseExpr();
      if (this.pos !== this.src.length) return null;
      const value = factor.percent ? factor.value / 100 : factor.value;
      return Number.isFinite(value) && Math.abs(value) < MAX_RESULT
        ? value
        : null;
    } catch {
      return null;
    }
  }

  private peek(): string {
    return this.src[this.pos] ?? '';
  }

  private skipSpaces(): void {
    while (this.peek() === ' ') this.pos++;
  }

  /** جمع وطرح: النسبة في الطرف الأيمن نسبةٌ من الطرف الأيسر. */
  private parseExpr(): Factor {
    let left = this.resolve(this.parseTerm());
    for (;;) {
      this.skipSpaces();
      const op = toOp(this.peek());
      if (op !== '+' && op !== '-') return { value: left, percent: false };
      this.pos++;
      const right = this.parseTerm();
      const rightValue = right.percent ? (left * right.value) / 100 : this.resolve(right);
      left = op === '+' ? left + rightValue : left - rightValue;
    }
  }

  /**
   * ضرب وقسمة: النسبة في الطرف الأيمن كسر من مئة. عامل واحد وحده
   * (200%) يعود كما كُتب بعَلم نسبته، كي تعرف الجماعةُ والطرح أنه
   * نسبةٌ من الطرف الأيسر؛ وأي عملية تقع بعده تجعله رقماً صريحاً.
   */
  private parseTerm(): Factor {
    const first = this.parseFactor();
    let left = this.resolve(first);
    for (;;) {
      this.skipSpaces();
      const op = toOp(this.peek());
      if (op !== '*' && op !== '/') return first;
      this.pos++;
      const right = this.parseFactor();
      const rightValue = right.percent ? right.value / 100 : this.resolve(right);
      if (op === '/') {
        if (rightValue === 0) throw new DivideByZero();
        left /= rightValue;
      } else {
        left *= rightValue;
      }
      // عملية وقعت: ما بقي رقم صريح لا نسبة
      return this.parseTermRest(left);
    }
  }

  /** تتمة الضرب والقسمة بعد أول عملية (الناتج رقم صريح). */
  private parseTermRest(left: number): Factor {
    for (;;) {
      this.skipSpaces();
      const op = toOp(this.peek());
      if (op !== '*' && op !== '/') return { value: left, percent: false };
      this.pos++;
      const right = this.parseFactor();
      const rightValue = right.percent ? right.value / 100 : this.resolve(right);
      if (op === '/') {
        if (rightValue === 0) throw new DivideByZero();
        left /= rightValue;
      } else {
        left *= rightValue;
      }
    }
  }

  /** عامل: إشارات متقدمة، ثم رقم أو قوس، ثم نسبة مئوية تلحقه. */
  private parseFactor(): Factor {
    let negative = false;
    for (;;) {
      const op = toOp(this.peek());
      if (op !== '+' && op !== '-') break;
      if (op === '-') negative = !negative;
      this.pos++;
    }
    const value = this.parsePrimary();
    let percent = false;
    while (this.peek() === '%') {
      percent = true;
      this.pos++;
    }
    // القيمة كما كُتبت (50 لـ 50%): معنى النسبة يعرفها موضعها، والكسر
    // (÷100) يحلّه resolve حيث تُقرأ نسبةً مجردة.
    return { value: negative ? -value : value, percent };
  }

  private parsePrimary(): number {
    this.skipSpaces();
    if (this.peek() === '(') {
      this.pos++;
      const inner = this.parseExpr();
      if (this.peek() !== ')') throw new SyntaxError('unclosed parenthesis');
      this.pos++;
      return this.resolve(inner);
    }
    const rest = this.src.slice(this.pos);
    const match = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(rest);
    if (!match) throw new SyntaxError('number expected');
    this.pos += match[0].length;
    return Number(match[0]);
  }

  /** عامل انتهى (ليس نسبة معلّقة) قيمته كما هي؛ والنسبة المعلّقة كسر. */
  private resolve(factor: Factor): number {
    return factor.percent ? factor.value / 100 : factor.value;
  }
}

/** قيمة تعبير حسابي، أو null إن لم يكن له ناتج. */
export function evaluateExpression(expression: string): number | null {
  if (expression.trim() === '') return null;
  return new Parser(expression).parse();
}

/**
 * ناتج الحاسبة بوحدات العرض: مقرَّب إلى أربع منازل (دقة التخزين ×10^4)
 * فلا يظهر ضجيج الفاصلة العائمة (0.1+0.2 ← 0.3)، أو null إن لم يكن
 * للناتج قيمة صالحة.
 */
export function roundCalculatorResult(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const rounded = Number(value.toFixed(4));
  if (!Number.isFinite(rounded) || Math.abs(rounded) >= MAX_RESULT) return null;
  return rounded;
}

/**
 * ناتج يصلح للكتابة في حقل المبلغ: قيمة موجبة. حقل المبلغ لا يقبل
 * الإشارة السالبة (المبالغ مقادير موجبة والصرف يحدد نوع الحركة)، فناتج
 * سالب (5−10) لا يُكتب — وإلا أسقط الحقلُ الإشارةَ وصار
 * «5» خطأً. اللوحة تعطّل زر «إدراج الناتج في المبلغ» ويبقى الناتج ظاهراً
 * ليفهم المستخدم (2.30.0).
 */
export function isInsertableCalculatorResult(value: number | null): boolean {
  return value !== null && value >= 0;
}

/**
 * يربط الزر التالي بالتعبير الحالي ويعيد التعبير الجديد، أو null إن كان
 * الإدخال لا معنى له في موضعه (فلا يتغير التعبير). قواعده صغيرة
 * تمنع الأخطاء الشائعة: لا صفر مكرر في أول العدد، ولا نقطتين في عدد
 * واحد، ولا قوس يغلق بلا قوس يفتحه، ولا عمليتين متتاليتين (الثانية
 * تحل محل الأولى).
 */
export function appendCalculatorKey(expression: string, key: string): string | null {
  const last = expression[expression.length - 1] ?? '';
  const beforeLast = expression[expression.length - 2] ?? '';
  const lastIsOp = toOp(last) !== null;

  if (/^[0-9]$/.test(key)) {
    // الصفر في أول العدد لا يتكرر: 0 ثم 5 ← 5 (لا 05)
    if (last === '0' && !/[0-9.]/.test(beforeLast)) {
      return expression.slice(0, -1) + key;
    }
    return expression + key;
  }
  if (key === '.') {
    // نقطة واحدة في العدد الجاري
    if (/[0-9]*\.[0-9]*$/.test(expression)) return null;
    if (/[0-9]/.test(last)) return expression + key;
    // بعد عملية أو قوس أو في البداية: صفر قبل النقطة (5+. ← 5+0.)
    if (last === ')' || last === '%') return null;
    return expression + '0.';
  }
  if (key === '%') {
    if (!/[0-9)%]/.test(last)) return null;
    return expression + key;
  }
  if (key === '(') {
    // لا ضرب ضمني: قوس بعد رقم أو قوس مغلق يُرفض ليبقى التعبير صريحاً
    if (/[0-9)%]/.test(last)) return null;
    return expression + key;
  }
  if (key === ')') {
    if (countUnmatchedParens(expression) === 0) return null;
    if (last === '(' || lastIsOp || last === '.') return null;
    return expression + key;
  }
  if (lastIsOp || toOp(key) !== null) {
    const symbol =
      key === '*' ? '×' : key === '/' ? '÷' : key === '−' ? '-' : key;
    if (expression === '') {
      // الطرح في البداية إشارة سالبة؛ غيره لا يبدأ تعبيراً
      return symbol === '-' ? '-' : null;
    }
    if (last === '(') {
      return symbol === '-' ? expression + symbol : null;
    }
    // عملية بعد عملية: الأخيرة تحل محل السابقة (لا ++ ولا +×)
    if (lastIsOp) return expression.slice(0, -1) + symbol;
    if (last === '.') return expression + '0' + symbol;
    return expression + symbol;
  }
  return null;
}

/** يحذف آخر إدخال: رقماً أو رمزاً واحداً. */
export function deleteLastCalculatorKey(expression: string): string {
  return expression.slice(0, -1);
}

/** الأقواس المفتوحة التي لم تُغلق بعد. */
export function countUnmatchedParens(expression: string): number {
  let opens = 0;
  for (const ch of expression) {
    if (ch === '(') opens++;
    else if (ch === ')' && opens > 0) opens--;
  }
  return opens;
}

/** يغلق الأقواس المفتوقة تلقائياً قبل التقييم. */
export function closeParens(expression: string): string {
  return expression + ')'.repeat(countUnmatchedParens(expression));
}

/**
 * مفتاح لوحة مفاتيح فعلية يعادل زراً في الحاسبة: رمز التعبير المقابل،
 * أو null لمفتاح لا تلتقطه الحاسبة (تتركه للصفحة).
 */
export function calculatorKeyToSymbol(key: string): string | null {
  if (/^[0-9]$/.test(key)) return key;
  if (key === '.' || key === ',') return '.';
  if (key === '+' || key === '-' || key === '*' || key === '/' || key === '%') return key;
  if (key === '(' || key === ')') return key;
  return null;
}

/** حالة الحاسبة: ما كُتب، وهل ضُغط «=» عليه. */
export interface CalculatorState {
  /** التعبير برموزه كما يظهر في سطر العملية (الضرب × والقسمة ÷). */
  expression: string;
  /**
   * true بعد «=» (2.30.0): التعبير بقي كما كُتب ولم يُستبدل بالناتج،
   * والناتج هو قيمته المحسوبة. يعرضه سطر العملية بـ«=» في آخره.
   */
  evaluated: boolean;
}

export const EMPTY_CALCULATOR_STATE: CalculatorState = { expression: '', evaluated: false };

/** ناتج الحالة بوحدات العرض (مقرَّب)، أو null إن لم يكن لها ناتج. */
export function calculatorResult(state: CalculatorState): number | null {
  return roundCalculatorResult(evaluateExpression(closeParens(state.expression)));
}

/**
 * يطبّق دخلاً واحداً على الحاسبة ويعيد الحالة الجديدة (2.30.0 — بأمر
 * المالك: «المساواة للمساواة فقط دون الإدراج»). الدخل رمز تعبير (رقم
 * أو عملية أو قوس أو نسبة) أو أحد الأزرار الخاصة: C و⌫ و=.
 *
 * «=» لا يُدرج شيئاً ولا يغلق اللوحة: يحسب الناتج فقط ويُعلِم الحالة
 * أنه قُيّمت، والإدراج في المبلغ فعل منفصل تناديه اللوحة بزر «إدراج
 * الناتج في المبلغ». بعد «=»:
 *   · رقم أو فاصلة يبدأ عملية جديدة (يكتب فوق القيمة السابقة)؛
 *   · عملية تكمل من الناتج (12×4= ثم +3 تعطي 51+3)؛
 *   · الحذف يعيد الناتج تعبيراً قابلاً للتحرير ثم يحذف آخر رقم فيه.
 * ما لا معنى له في موضعه لا يغيّر الحالة (قسمة على صفر ثم «=»، أو
 * إدخال رفضته قواعد appendCalculatorKey).
 */
export function applyCalculatorInput(state: CalculatorState, key: string): CalculatorState {
  if (key === 'C') return EMPTY_CALCULATOR_STATE;
  if (key === '=') {
    return calculatorResult(state) === null ? state : { ...state, evaluated: true };
  }
  if (key === '⌫') {
    if (!state.evaluated) {
      return { ...state, expression: deleteLastCalculatorKey(state.expression) };
    }
    const value = calculatorResult(state);
    return {
      expression: value === null ? '' : deleteLastCalculatorKey(String(value)),
      evaluated: false,
    };
  }
  if (!state.evaluated) {
    return { ...state, expression: appendCalculatorKey(state.expression, key) ?? state.expression };
  }
  const value = calculatorResult(state);
  const seed = /^[0-9.]$/.test(key) || value === null ? '' : String(value);
  return {
    expression: appendCalculatorKey(seed, key) ?? seed,
    evaluated: false,
  };
}
