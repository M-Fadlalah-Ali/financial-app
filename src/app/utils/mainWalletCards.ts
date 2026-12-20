import type { Currency, Wallet } from '../../db/types';
import { formatAmount } from './format';

/**
 * سقف بطاقات المحافظ على الشاشة الرئيسية (الموجة 3 — 2.26.0): صفّان من
 * ثلاث بطاقات. ما زاد على الست يُترك لنظرة المحافظ خلف «عرض الكل».
 */
export const MAIN_WALLETS_CAP = 6;

/**
 * بطاقات الرئيسية: أول ست محافظ بترتيبها المعتمد (sortOrder) كما يردها
 * نظرة المحافظ — بلا فرز إضافي، فالبطاقة الأولى هي أول محفظة في النظرة.
 */
export function pickMainWallets<T>(rows: readonly T[]): T[] {
  return rows.slice(0, MAIN_WALLETS_CAP);
}

export interface WalletCardLines {
  /** السطر الأول: اسم المحفظة. */
  name: string;
  /** السطر الثاني: الرصيد بعملة المحفظة رقماً وحده، بلا رمز. */
  amount: string;
  /**
   * الرصيد نفسه مقسّماً إلى مجموعات الآلاف، الفاصلة تُلحق بمجموعتها:
   * «٩٨,» و«٧٦٥.٤٣». بطاقة بعرض الثلث قد لا تتسع للرقم في سطر واحد،
   * فيلتف بين مجموعتين لا داخل رقم — فلا ينكسر الرصيد إلى نصفي رقم.
   */
  amountGroups: string[];
  /** السطر الثالث: اسم العملة، ثم رمزها أو رمزها المختصر احتياطاً. */
  currency: string;
}

/** تقسيم رقم معروض إلى مجموعات يصح الالتفاف بينها وبينها وحدها. */
export function splitAmountGroups(amount: string): string[] {
  const groups: string[] = [];
  let current = '';
  for (const ch of amount) {
    current += ch;
    if (ch === ',') {
      groups.push(current);
      current = '';
    }
  }
  if (current !== '') groups.push(current);
  return groups.length > 0 ? groups : [amount];
}

/**
 * أسطر بطاقة المحفظة الثلاثة (الموجة 3 — 2.26.0). المبلغ بلا رمز العملة
 * لأن اسم العملة يسكن السطر الثالث تحته: بطاقة بعرض الثلث لا تتسع
 * للمبلغ ورمزه في سطر واحد.
 *
 * عملة مؤرشفة تبقى معروضة باسمها وعدد منازلها المخزنين — المحفظة مال
 * قائم فلا تُخفى بينما اسم عملتها معروف. أما العملة المفقودة تماماً من
 * الجدول (صف محذوف — حالة دفاعية لا ينبغي أن تصل إليها بيانات سليمة):
 * يبقى المبلغ كما هو مخزَّن ويُترك سطر العملة شرطة، فلا يُخترع اسم عملة
 * ولا عدد منازل.
 */
export function walletCardLines(
  wallet: Wallet,
  balance: number,
  currency: Currency | undefined,
): WalletCardLines {
  const amount = currency
    ? formatAmount(balance, currency.decimalPlaces)
    : String(balance);
  const currencyLabel = currency
    ? currency.name.trim() || currency.symbol || currency.code
    : '—';
  return {
    name: wallet.name,
    amount,
    amountGroups: splitAmountGroups(amount),
    currency: currencyLabel,
  };
}
