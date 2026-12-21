// أداة تشخيص: بنية صف مرشحات شاشة الخطط كما تُرى في DOM (بعد فتح التبويب من الشاشة الرئيسية).
import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await p.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await p.waitForTimeout(900);
await p.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'م', initialBalance: 100, firstDayOfWeek: 0, themeMode: 'light',
  });
});
await p.reload({ waitUntil: 'networkidle' });
await p.waitForTimeout(800);
await p.locator('[data-tab="plans"]').click();
await p.waitForTimeout(700);
const info = await p.evaluate(() => {
  const rows = [...document.querySelectorAll('.filters-row')].map((r) => ({
    rowClass: r.className,
    cells: [...r.children].map((c) => ({
      cellClass: c.className,
      label: c.querySelector('.filter-label')?.textContent ?? null,
      selectClass: c.querySelector('select')?.className ?? null,
      options: c.querySelector('select') ? [...c.querySelectorAll('option')].map((o) => o.textContent) : null,
    })),
  }));
  return { rows, planRows: document.querySelectorAll('.plan-row').length };
});
console.log(JSON.stringify(info, null, 1).slice(0, 1500));
await b.close();
