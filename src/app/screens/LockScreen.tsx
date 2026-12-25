import { useEffect, useRef, useState } from 'react';
import '../styles/lock.css';
import { Capacitor } from '@capacitor/core';
import { registerPlugin } from '@capacitor/core';
import { useT, tParams } from '../i18n';
import { useBackHandler } from '../native/backButton';
import {
  clearAppLockAttempts,
  getAppLockAttempts,
  recordAppLockFailure,
  verifyAppLockPin,
} from '../../services/appLockService';
import type { AppLockAttemptState } from '../../services/appLockService';

/**
 * جسر البصمة (02_ui_spec_2.8.0 §3.3): منفذان فقط، بلا تخزين.
 * في الويب يردّ unavailable — الخيار يظهر في الأصل فقط.
 */
interface AppLockPluginInterface {
  isBiometricAvailable(): Promise<{ available: boolean; reason?: string }>;
  authenticate(options: { reason: string }): Promise<void>;
}
const AppLock = registerPlugin<AppLockPluginInterface>('AppLock');

interface Props {
  onUnlock: () => void;
}

/**
 * شاشة قفل التطبيق (مغلق ع1 — 02_ui_spec_2.8.0 §3.4).
 * تظهر قبل أي محتوى عند الإقلاع إن كان القفل مفعّلاً.
 * زر الرجوع يُستهلك ولا يفعل شيئاً — لا التفاف على القفل (§2 القرار 5).
 */
export function LockScreen({ onUnlock }: Props) {
  const t = useT();
  const [pin, setPin] = useState('');
  // الجولة 3 (2.33.0): سياسة المحاولات المتصاعدة — الحالة محفوظة في
  // قاعدة البيانات فلا يصفرها إغلاق التطبيق، ويصفرها الدخول الصحيح وحده.
  const [attemptState, setAttemptState] = useState<AppLockAttemptState>({
    failed: 0,
    lockedUntil: 0,
  });
  const [nowMs, setNowMs] = useState(Date.now());
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // زر الرجوع يُستهلك — لا خروج ولا التفاف (§2 القرار 5)
  useBackHandler(() => {
    /* استهلاك مقصود: لا شيء */
  });

  useEffect(() => {
    // فحص توفر البصمة عند التركيب — الأصل فقط، وفشل الجسر يُخفيها بصمت (§3.3)
    if (!Capacitor.isNativePlatform()) return;
    let alive = true;
    AppLock.isBiometricAvailable()
      .then((r) => {
        if (alive) setBiometricAvailable(r.available);
      })
      .catch(() => {
        if (alive) setBiometricAvailable(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // استرجاع حالة المحاولات المحفوظة: انتظار سارٍ عاد بعد إغلاق التطبيق؟
  useEffect(() => {
    let alive = true;
    void getAppLockAttempts().then((state) => {
      if (alive) setAttemptState(state);
    });
    return () => {
      alive = false;
    };
  }, []);

  const lockedMs = attemptState.lockedUntil - nowMs;
  const locked = lockedMs > 0;

  // نبضة كل ثانية أثناء الانتظار وحده — إذا انتهى توقف العدّاد بنفسه.
  useEffect(() => {
    if (!locked) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [locked]);

  const handleVerify = async (candidate: string) => {
    if (busy || locked) return;
    setBusy(true);
    try {
      const ok = await verifyAppLockPin(candidate);
      if (ok) {
        void clearAppLockAttempts();
        onUnlock();
        return;
      }
      // المحاولة الخاطئة تُسجَّل في القاعدة: الانتظار المتصاعد باقٍ ولو
      // أُغلق التطبيق أثرها (قراءة تجربة المستخدم — الجولة 3).
      const next = await recordAppLockFailure();
      setAttemptState(next);
      setNowMs(Date.now());
      setPin('');
      setShake(true);
      window.setTimeout(() => setShake(false), 400);
    } finally {
      setBusy(false);
    }
  };

  const handleChange = (raw: string) => {
    // إدخال رقمي فقط (أرقام إنكليزية أو عربية-هندية تُطبَّع)
    const normalized = raw.replace(/[٠-٩]/g, (c) =>
      String(c.charCodeAt(0) - 0x0660),
    );
    const digits = normalized.replace(/[^0-9]/g, '');
    if (digits.length > 8) return;
    setPin(digits);
  };

  const handleBiometric = async () => {
    if (busy || !biometricAvailable) return;
    setBusy(true);
    try {
      await AppLock.authenticate({ reason: t('lock.subtitle') });
      onUnlock();
    } catch {
      // فشل أو إلغاء البصمة → العودة للرقم، بلا عداد (§2 القرار 4)
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (pin.length >= 4) void handleVerify(pin);
    }
  };

  return (
    <div className="lock-screen" dir="auto">
      <div className="lock-card">
        <div className="lock-icon" aria-hidden="true">
          🔒
        </div>
        <h1 className="lock-title">{t('lock.title')}</h1>
        <p className="lock-subtitle">{t('lock.subtitle')}</p>

        <div className={shake ? 'lock-input-wrap shake' : 'lock-input-wrap'}>
          <input
            ref={inputRef}
            className="lock-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoCorrect="off"
            autoFocus
            disabled={busy || locked}
            value={pin}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label={t('lock.subtitle')}
            placeholder="••••"
          />
          {pin.length >= 4 && !busy && !locked && (
            <button
              type="button"
              className="lock-unlock-btn"
              onClick={() => void handleVerify(pin)}
            >
              {t('common.continue')}
            </button>
          )}
        </div>

        {locked ? (
          <p className="lock-attempts" role="status">
            {lockedMs > 60_000
              ? tParams('lock.waitMinutes', {
                  n: Math.ceil(lockedMs / 60_000),
                })
              : tParams('lock.waitSeconds', {
                  n: Math.ceil(lockedMs / 1_000),
                })}
          </p>
        ) : attemptState.failed > 0 ? (
          <p className="lock-attempts" role="status">
            {attemptState.failed === 1
              ? t('lock.wrongPin')
              : tParams('lock.attempts', { n: attemptState.failed })}
          </p>
        ) : null}

        {biometricAvailable && (
          <button
            type="button"
            className="lock-biometric-btn"
            onClick={() => void handleBiometric()}
            disabled={busy}
          >
            {t('lock.biometric')}
          </button>
        )}
      </div>
    </div>
  );
}
