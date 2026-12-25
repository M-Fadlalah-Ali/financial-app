import { ValidationError } from '../db/errors';
import { EVENT_TYPE } from '../db/types';
import type { BackupData } from './backupService';

/** يرفض النسخة كاملة قبل مسح أي شيء إن فسد صف مالي واحد.
 *  الرسائل عربية مفهومة للمستخدم (2.32.0) ومسجلة في خريطة رسائل
 *  الخدمات فيترجمها حلّ الرسائل للإنجليزية — كانت نصاً إنجليزياً خاماً. */
export function assertBackupRows(d: BackupData): void {
  const fail = (what: string): never => {
    throw new ValidationError(what);
  };
  const money = (v: unknown, min = 1) => Number.isSafeInteger(v) && (v as number) >= min;
  const currencies = new Set(d.currencies.map((c) => c.id));
  const wallets = new Set(d.wallets.map((w) => w.id));
  const types = new Set<string>(Object.values(EVENT_TYPE));
  for (const w of d.wallets) {
    if (!currencies.has(w.currencyId)) fail('فشل فحص سلامة النسخة: مرجع محفظة غير صالح.');
  }
  for (const e of d.financialEvents) {
    if (
      !types.has(e.type) ||
      !money(e.amount) ||
      !wallets.has(e.sourceWalletId) ||
      (e.type === 'TRANSFER' &&
        (!wallets.has(e.destinationWalletId as number) || !money(e.destinationAmount)))
    ) fail('فشل فحص سلامة النسخة: حركة بمبالغ أو مراجع غير صالحة.');
  }
  for (const debt of d.debts) {
    if (!money(debt.originalAmount) || !money(debt.remainingAmount, 0)) fail('فشل فحص سلامة النسخة: دين بمبالغ غير صالحة.');
  }
}
