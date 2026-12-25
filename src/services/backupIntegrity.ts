import type { BackupFile } from './backupService';
import { ValidationError } from '../db/errors';

/**
 * بصمة تحقق النسخة الاحتياطية (مغلق ع10 — المواصفة 03 §3).
 *
 * حقل اختياري `integrity` في BackupFile: SHA-256 للتمثيل الكانوني
 * (canonical JSON بمفاتيح مرتبة تكرارياً) للنسخة قبل إضافة الحقل.
 * الاستيراد يتحقق آلياً: حقل موجود غير مطابق = رفض «تالف أو عُدّل».
 * الملفات الأقدم بلا حقل تُتجاهَل البصمة لها (توافق خلفي — 03 §4).
 */

export interface BackupIntegrity {
  algorithm: 'sha256';
  value: string;
}

/**
 * تمثيل JSON قانوني مستقر: المفاتيح مرتبة أبجدياً في كل مستوى، والمصفوفات
 * بترتيبها. ضمان أن نفس المحتوى = نفس النص مهما اختلفت ترتيب المفاتيح
 * عند التخزين أو العرض.
 *
 * 2.11.0 §5 — الاستثناء الوحيد: مفتاح `budgets` بقيمة مصفوفة فارغة لا
 * يدخل البصمة، لأن غيابه (الملفات ≤ 2.10.0) وقيمته الفارغة (التصدير
 * الجديد بلا ميزانيات) محتوى واحد. أي قيمة غير فارغة تدخل كاملة —
 * فيظل فحص السلامة يكشف كل تعديل حقيقي على البيانات.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const body = keys
    .filter((k) => {
      if (obj[k] === undefined) return false;
      // باب التوافق الخلفي: القوائم الاختيارية الفارغة = محتوى غائب
      // عن البصمة (budgets من 2.11.0، وtags من 2.20.0).
      if (
        (k === 'budgets' || k === 'tags') &&
        Array.isArray(obj[k]) &&
        obj[k].length === 0
      ) {
        return false;
      }
      return true;
    })
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',');
  return `{${body}}`;
}

/** SHA-256 نصاً → hex صغير الحروف (WebCrypto، متاح في الويب والأصل والاختبار). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * يحسب حقل integrity لنسخة جاهزة (بلا الحقل). يُستدعى مرة واحدة عند
 * التصدير قبل التنزيل.
 */
export async function computeBackupIntegrity(
  backup: Omit<BackupFile, 'integrity'>,
): Promise<BackupIntegrity> {
  const value = await sha256Hex(canonicalJson(backup));
  return { algorithm: 'sha256', value };
}

/**
 * يتحقق من حقل integrity إن وُجد. غيابه = ملف أقدم، يمر بلا فحص (03 §4).
 * عدم المطابقة = الملف تالف أو عُدّل بعد التصدير (03 §3.2).
 */
export async function verifyBackupIntegrity(
  backup: BackupFile,
): Promise<void> {
  const field = backup.integrity;
  if (field === undefined) return;
  if (field === null || typeof field !== 'object' || field.algorithm !== 'sha256') {
    throw new ValidationError('Backup integrity field is malformed.');
  }
  const { integrity, ...rest } = backup;
  void integrity;
  // نسخ ما قبل 2.17 لا تحوي هذين المفتاحين، و validateBackup يضيفهما فارغين.
  const data = rest.data as unknown as Record<string, unknown>;
  const added = ['planTemplates', 'recurringTransactions'].filter(
    (k) => Array.isArray(data[k]) && (data[k] as unknown[]).length === 0,
  );
  const variants: string[][] = [[]];
  for (const k of added) variants.push(...variants.map((v) => [...v, k]));
  let matched = false;
  for (const omit of variants) {
    const candidate = {
      ...rest,
      data: Object.fromEntries(
        Object.entries(data).filter(([k]) => !omit.includes(k)),
      ),
    };
    if ((await sha256Hex(canonicalJson(candidate))) === field.value) {
      matched = true;
      break;
    }
  }
  if (!matched) {
    throw new ValidationError(
      'Backup integrity check failed: the file is corrupted or was modified after export.',
    );
  }
}
