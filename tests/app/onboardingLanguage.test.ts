import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

// بيئة node بلا استعلام حي: لغة العرض والنصوص الحية تُقرآن من متغير
// الذاكرة الذي يضبطه setCurrentLanguage — نفس ما يغيّره LanguageApplier.
vi.mock('../../src/app/i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/app/i18n')>();
  return {
    ...actual,
    useLanguage: () => actual.getCurrentLanguage(),
    useT: () => (key: string, params?: Record<string, string | number>) =>
      actual.tParams(key, params ?? {}, actual.getCurrentLanguage()),
  };
});

import {
  OnboardingScreen,
  resetOnboardingDraft,
} from '../../src/app/screens/OnboardingScreen';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * صف اللغة أعلى الترحيب وحقل الرصيد الظاهر دائماً (الموجة 5 — د5):
 * بيئة node تثبّت الرسم الأولي — موضع الصف الأول، الزر المختار بلغة
 * العرض، أسماء اللغتين الأصلية في الحالتين، وزر «المزيد من الخيارات»
 * و منتقي الوضع لم يعودا. حفظ الاختيارات عبر تغيير اللغة (إعادة تركيب
 * الشجرة) في فحص المتصفح.
 */

const read = (rel: string) => readFileSync(join(__dirname, '../../src/app', rel), 'utf8');

const render = () => renderToString(createElement(OnboardingScreen, { onDone: () => {} }));

describe('OnboardingScreen — صف اللغة (الموجة 5)', () => {
  it('العربية افتراضياً: الصف أول عنصر قبل العنوان، والزر العربي مختار', () => {
    setCurrentLanguage('ar');
    resetOnboardingDraft();
    const html = render();
    const langAt = html.indexOf('class="onb-lang"');
    const titleAt = html.indexOf('class="onboarding-title"');
    expect(langAt).toBeGreaterThan(-1);
    expect(langAt).toBeLessThan(titleAt);
    expect(html).toMatch(/class="onb-lang-btn active" lang="ar" aria-pressed="true"/);
    expect(html).toMatch(/class="onb-lang-btn" lang="en" aria-pressed="false"/);
    // الاسم الافتراضي للمحفظة بالعربية ما لم يكتب المستخدم اسماً
    expect(html).toMatch(/id="onb-wallet-name"[^>]*value="الصندوق"/);
    setCurrentLanguage('ar');
  });

  it('أسماء اللغتين بلغتهما الأصلية في الحالتين', () => {
    setCurrentLanguage('ar');
    expect(render()).toMatch(/lang="ar" aria-pressed="true">العربية<\/button>/);
    expect(render()).toMatch(/lang="en" aria-pressed="false">English<\/button>/);
    setCurrentLanguage('en');
    expect(render()).toMatch(/lang="ar" aria-pressed="false">العربية<\/button>/);
    expect(render()).toMatch(/lang="en" aria-pressed="true">English<\/button>/);
    setCurrentLanguage('ar');
  });

  it('الإنجليزية: الزر الإنجليزي مختار والعنوان مترجم والاسم الافتراضي يتبع', () => {
    setCurrentLanguage('en');
    resetOnboardingDraft();
    const html = render();
    expect(html).toMatch(/class="onb-lang-btn active" lang="en" aria-pressed="true"/);
    expect(html).toContain('Welcome to the Financial App');
    expect(html).toMatch(/id="onb-wallet-name"[^>]*value="Cash box"/);
    setCurrentLanguage('ar');
    resetOnboardingDraft();
  });

  it('حقل الرصيد ظاهر دائماً، ولا زر «المزيد من الخيارات» ولا منتقي وضع', () => {
    resetOnboardingDraft();
    const html = render();
    expect(html).toContain('id="onb-balance"');
    expect(html).not.toContain('onb-more');
    expect(html).not.toContain('onb-theme');
    expect(html).not.toContain('المزيد من الخيارات');
  });

  it('المفاتيح الميتة حُذفت من القاموس والأنماط', () => {
    const dict = read('i18n.ts');
    for (const key of [
      "'common.moreOptionsDown'",
      "'common.hideOptionsUp'",
      "'settings.themeMode'",
      "'settings.system'",
      "'settings.light'",
      "'settings.dark'",
    ]) {
      expect(dict).not.toContain(key);
    }
    const css = read('styles/onboarding.css');
    expect(css).not.toContain('.onb-more');
    expect(css).not.toContain('.onb-theme');
    expect(css).toContain('.onb-lang-btn.active');
  });
});
