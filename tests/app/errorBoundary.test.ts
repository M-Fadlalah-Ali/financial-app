import { afterEach, describe, expect, it } from 'vitest';

import {
  ErrorBoundary,
} from '../../src/app/components/ErrorBoundary';
import { setCurrentLanguage, t } from '../../src/app/i18n';

/**
 * اختبار حاجز الأخطاء العام (R2 — جولة إصلاح QC 2.23.0).
 *
 * بيئة الاختبار node بلا DOM، لذا نختبر العقد الحاسم مباشرة:
 * الالتقاط (getDerivedStateFromError) يجمّد نصوص القاموس بلغة العرض
 * الحالية وقت الانهيار — عربية بالوضع العربي وإنجليزية بالإنجليزي —
 * وأن حالة «لا انهيار» تمرر الأبناء كما هم (تم تصميم الحاجز ليُختبر
 * هكذا: لا اعتماد على DOM في المنطق، والرسم طبقة CSS صرفة).
 */

describe('ErrorBoundary — R2 (2.23.0)', () => {
  afterEach(() => {
    setCurrentLanguage('ar');
  });

  it('عند الالتقاط: نصوص عربية بالوضع العربي', () => {
    setCurrentLanguage('ar');
    const state = ErrorBoundary.getDerivedStateFromError(new Error('boom'));
    expect(state.hasError).toBe(true);
    expect(state.title).toBe(t('common.crashTitle', 'ar'));
    expect(state.title).toBe('حدث خطأ غير متوقع');
    expect(state.body.length).toBeGreaterThan(10);
    expect(state.reloadLabel).toBe('إعادة التحميل');
  });

  it('عند الالتقاط: نصوص إنجليزية بالوضع الإنجليزي', () => {
    setCurrentLanguage('en');
    const state = ErrorBoundary.getDerivedStateFromError(new Error('boom'));
    expect(state.hasError).toBe(true);
    expect(state.title).toBe('An unexpected error occurred');
    expect(state.reloadLabel).toBe('Reload');
  });

  it('الحالة الابتدائية (بلا انهيار) تمرر الأبناء دون أي نص التقاء', () => {
    const boundary = new ErrorBoundary({ children: null });
    expect(boundary.state.hasError).toBe(false);
    expect(boundary.state.title).toBe('');
    // render بلا انهيار يعيد الأبناء أنفسهم (المقصود من الحاجز).
    expect(boundary.render()).toBe(null);
  });
});
