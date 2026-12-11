import { ValidationError } from '../db/errors';

/**
 * تشفير النسخة الاحتياطية بكلمة مرور (مغلق ع2 — المواصفة 03 §2).
 *
 * WebCrypto فقط، بلا مكتبة خارجية:
 *   PBKDF2-HMAC-SHA256 (600,000 دورة، توصية OWASP لـSHA-256) → AES-256-GCM.
 * GCM يمنح السرية والسلامة معاً: كلمة مرور خاطئة أو ملف معدَّل = فشل فكّ
 * موحّد. كلمة المرور تُستعمل في الذاكرة ولا تُخزَّن ولا تُشتق منها أي
 * ذخيرة على الجهاز (03 §2.3).
 */

/** 600,000 دورة — عملية نادرة، والملف يعيش سنوات خارج الجهاز (03 §2.1). */
export const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BITS = 256;

/** الحد الأدنى لكلمة المرور (03 §2.2: 8 خانات، بلا حد أعلى). */
export const MIN_BACKUP_PASSWORD_LENGTH = 8;

/** علامة الغلاف: أي ملف بهذا الحقل يُقرأ مشفّراً. */
export const ENVELOPE_FORMAT = 'financial-backup-encrypted';

export interface EncryptedBackupEnvelope {
  app: 'financial-app';
  format: typeof ENVELOPE_FORMAT;
  envelopeVersion: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  cipher: 'AES-256-GCM';
  iv: string;
  createdAt: string;
  /** النص المسلّح: JSON لبنية BackupFile القياسية (03 §2.2). */
  data: string;
}

export function isBackupPasswordValid(password: string): boolean {
  return password.length >= MIN_BACKUP_PASSWORD_LENGTH;
}

/** هل الكائن غلاف نسخة مشفّرة؟ (فحص شكلي خفيف بلا استثناءات) */
export function isEncryptedBackupEnvelope(
  parsed: unknown,
): parsed is EncryptedBackupEnvelope {
  if (parsed === null || typeof parsed !== 'object') return false;
  const obj = parsed as Record<string, unknown>;
  return (
    obj.app === 'financial-app' &&
    obj.format === ENVELOPE_FORMAT &&
    typeof obj.salt === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.data === 'string'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      iterations,
    },
    keyMaterial,
    { name: 'AES-GCM', length: KEY_BITS },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * يشفر نص نسخة احتياطية (JSON) بكلمة مرور ويعيد الغلاف الجاهز للتنسيق.
 * يرفض كلمة المرور القصيرة قبل أي عمل تشفير (03 §2.2).
 */
export async function encryptBackupJson(
  plainJson: string,
  password: string,
): Promise<EncryptedBackupEnvelope> {
  if (!isBackupPasswordValid(password)) {
    throw new ValidationError(
      `Password must be at least ${MIN_BACKUP_PASSWORD_LENGTH} characters.`,
    );
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plainJson),
  );
  return {
    app: 'financial-app',
    format: ENVELOPE_FORMAT,
    envelopeVersion: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    cipher: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    createdAt: new Date().toISOString(),
    data: bytesToBase64(new Uint8Array(cipher)),
  };
}

/**
 * يفك الغلاف ويعيد نص JSON للنسخة. فشل كلمة المرور أو سلامة GCM =
 * خطأ موحّد واحد (03 §2.1) بلا تفصيل يفسد كلمة المرور من تلف الملف.
 */
export async function decryptBackupEnvelope(
  envelope: EncryptedBackupEnvelope,
  password: string,
): Promise<string> {
  try {
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const cipher = base64ToBytes(envelope.data);
    const iterations =
      typeof envelope.iterations === 'number' && envelope.iterations > 0
        ? envelope.iterations
        : PBKDF2_ITERATIONS;
    const key = await deriveKey(password, salt, iterations);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      cipher as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new ValidationError(
      'Wrong password or the file is corrupted.',
    );
  }
}

/** يغلّف الغلاف في نص JSON جاهز للتنزيل. */
export function envelopeToJson(envelope: EncryptedBackupEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}
