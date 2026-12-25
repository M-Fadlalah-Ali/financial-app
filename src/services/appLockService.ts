import { db } from '../db/database';
import { SETTINGS_KEYS } from './settingsService';

/**
 * قفل التطبيق برقم سري (مغلق ع1 — المواصفة 02_ui_spec_2.8.0 §3.2).
 *
 * البروتوكول: لا يُخزَّن الرقم السري في أي صورة قابلة للاستعادة.
 * يُشتق «مرجع تحقق» منه بـ PBKDF2-HMAC-SHA256 (100,000 دورة، 256 بت)
 * مع salt عشوائي لكل تعيين، ويُخزَّن المرجع والملح في جدول الإعدادات
 * بصيغة base64:base64. التحقق إعادة اشتقاق ومقارنة زمن-ثابت.
 *
 * الغرض حماية الوصول العابر (شاشة القفل)، وليس تشفير قاعدة البيانات —
 * وهذا معلن للمستخدم في نص الإعدادات (§1 من المواصفة).
 */

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

/** طول الرقم السري: 4–8 خانات (§3.1). */
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;

/** صيغة الرقم: خانات رقمية فقط (تُقبل الأرقام العربية-الهندية أيضاً ثم تُطبَّع). */
const ARABIC_INDIC = /[\u0660-\u0669]/;

function toAsciiDigits(input: string): string {
  if (!ARABIC_INDIC.test(input)) return input;
  // ٠=0660 … ٩=0669 → '0'..'9'
  return input.replace(/[\u0660-\u0669]/g, (c) =>
    String(c.charCodeAt(0) - 0x0660),
  );
}

/** هل الرقم المدخل صالح شكلاً؟ (§3.1: 4–8 خانات، أرقام فقط) */
export function isValidPinFormat(pin: string): boolean {
  const normalized = toAsciiDigits(pin);
  return (
    /^[0-9]+$/.test(normalized) &&
    normalized.length >= PIN_MIN_LENGTH &&
    normalized.length <= PIN_MAX_LENGTH
  );
}

async function readRaw(key: string): Promise<string | undefined> {
  const row = await db.table('settings').get(key);
  return row?.value;
}

async function writeRaw(key: string, value: string): Promise<void> {
  await db.table('settings').put({
    key,
    value,
    updatedAt: Date.now(),
  });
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

/** هل بيئة التشفير متاحة؟ (HTTP غير الآمن بلا subtle — §3.2) */
export function isCryptoAvailable(): boolean {
  return (
    typeof crypto !== 'undefined' &&
    typeof crypto.subtle !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  );
}

async function deriveHash(
  pin: string,
  salt: Uint8Array,
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/* ---- الحالة ---- */

/** هل القفل مفعّل وذا مرجع تحقق صالح؟ */
export async function isAppLockEnabled(): Promise<boolean> {
  const enabled = await readRaw(SETTINGS_KEYS.APP_LOCK_ENABLED);
  if (enabled !== '1') return false;
  const reference = await readRaw(SETTINGS_KEYS.APP_LOCK_HASH);
  return reference !== undefined && reference.includes(':');
}

/**
 * تعيين الرقم السري وتفعيل القفل.
 * يرفض الصيغة غير الصالحة (§3.1) وغياب بيئة التشفير (§3.2).
 */
export async function setupAppLock(pin: string): Promise<void> {
  if (!isCryptoAvailable()) {
    throw new Error('crypto-unavailable');
  }
  const normalized = toAsciiDigits(pin);
  if (!isValidPinFormat(normalized)) {
    throw new Error('invalid-pin');
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await deriveHash(normalized, salt);
  await writeRaw(SETTINGS_KEYS.APP_LOCK_ENABLED, '1');
  await writeRaw(
    SETTINGS_KEYS.APP_LOCK_HASH,
    `${bytesToBase64(salt)}:${bytesToBase64(hash)}`,
  );
}

/**
 * التحقق من رقم مدخل ضد المرجع المخزَّن.
 * مقارنة زمن-ثابت (كل البايتات تُقرأ دائماً — §3.2).
 */
export async function verifyAppLockPin(pin: string): Promise<boolean> {
  const enabled = await readRaw(SETTINGS_KEYS.APP_LOCK_ENABLED);
  if (enabled !== '1') return false;
  const reference = await readRaw(SETTINGS_KEYS.APP_LOCK_HASH);
  if (reference === undefined || !reference.includes(':')) return false;

  const [saltB64, hashB64] = reference.split(':');
  const normalized = toAsciiDigits(pin);
  if (!/^[0-9]+$/.test(normalized)) return false;

  try {
    const salt = base64ToBytes(saltB64);
    const expected = base64ToBytes(hashB64);
    const actual = await deriveHash(normalized, salt);
    if (expected.length !== actual.length) return false;
    // مقارنة زمن-ثابت: لا تتوقف عند أول اختلاف.
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= expected[i] ^ actual[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}

/** إطفاء القفل: يُمحى العلم والمرجع معاً (§3.1)، وحالة المحاولات معهما. */
export async function disableAppLock(): Promise<void> {
  await db.table('settings').delete(SETTINGS_KEYS.APP_LOCK_ENABLED);
  await db.table('settings').delete(SETTINGS_KEYS.APP_LOCK_HASH);
  await clearAppLockAttempts();
}

/* ---------- سياسة محاولات الدخول (الجولة 3 — 2.33.0) ---------- */

/**
 * انتظار متصاعد بعد المحاولات الخاطئة المتتالية (قراءة تجربة
 * المستخدم + المراجعة العدائية ح7): الأربع الأولى حرّات بأمر المالك
 * (2.34.0 — كانت الثالثة قبلها)، ومن الخامسة يبدأ الانتظار ويتضاعف
 * حتى سقف عشر دقائق. الحالة محفوظة في جدول الإعدادات فلا يصفرها
 * إغلاق التطبيق، ولا تسافر مع النسخة الاحتياطية — يصفرها الدخول
 * الصحيح أو إطفاء القفل وحده.
 */
export function lockoutMsAfterFailures(failed: number): number {
  if (failed < 5) return 0;
  if (failed === 5) return 30_000;
  if (failed === 6) return 60_000;
  if (failed === 7) return 120_000;
  if (failed === 8) return 300_000;
  return 600_000;
}

/** حالة المحاولات: العدد الخاطئ المتتالي، ولحظة انتهاء الانتظار. */
export interface AppLockAttemptState {
  failed: number;
  /** 0 = لا انتظار؛ غيرها = زمن Unix بالميلي ثانية. */
  lockedUntil: number;
}

const NO_ATTEMPTS: AppLockAttemptState = { failed: 0, lockedUntil: 0 };

/** قراءة الحالة — كل قيمة غير سليمة تُقرأ «بلا محاولات» بلا رمي. */
export async function getAppLockAttempts(): Promise<AppLockAttemptState> {
  const raw = await readRaw(SETTINGS_KEYS.APP_LOCK_ATTEMPTS);
  if (raw === undefined) return { ...NO_ATTEMPTS };
  try {
    const parsed = JSON.parse(raw) as Partial<AppLockAttemptState>;
    if (
      typeof parsed.failed !== 'number' ||
      !Number.isFinite(parsed.failed) ||
      parsed.failed < 0 ||
      typeof parsed.lockedUntil !== 'number' ||
      !Number.isFinite(parsed.lockedUntil) ||
      parsed.lockedUntil < 0
    ) {
      return { ...NO_ATTEMPTS };
    }
    return { failed: parsed.failed, lockedUntil: parsed.lockedUntil };
  } catch {
    return { ...NO_ATTEMPTS };
  }
}

/**
 * تسجيل محاولة خاطئة: يزيد العدد ويضبط الانتظار المتصاعد، ويردّ
 * الحالة المحدثة لتُعرض على شاشة القفل فوراً.
 */
export async function recordAppLockFailure(): Promise<AppLockAttemptState> {
  const current = await getAppLockAttempts();
  const failed = current.failed + 1;
  const waitMs = lockoutMsAfterFailures(failed);
  const state: AppLockAttemptState = {
    failed,
    lockedUntil: waitMs > 0 ? Date.now() + waitMs : 0,
  };
  await writeRaw(SETTINGS_KEYS.APP_LOCK_ATTEMPTS, JSON.stringify(state));
  return state;
}

/** تصفير المحاولات — عند الدخول الصحيح أو إطفاء القفل. */
export async function clearAppLockAttempts(): Promise<void> {
  await db.table('settings').delete(SETTINGS_KEYS.APP_LOCK_ATTEMPTS);
}
