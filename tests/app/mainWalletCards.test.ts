import 'fake-indexeddb/auto';

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MainWalletGrid } from '../../src/app/components/MainWalletGrid';
import { computeWalletsOverview } from '../../src/app/hooks/useWalletsOverview';
import {
  MAIN_WALLETS_CAP,
  amountWrapPieces,
  pickMainWallets,
  walletCardLines,
} from '../../src/app/utils/mainWalletCards';
import { db } from '../../src/db/database';
import type { Currency, Wallet } from '../../src/db/types';
import { createCurrency } from '../../src/services/currencyService';
import { archiveWallet, createWallet } from '../../src/services/walletService';

/**
 * الموجة 3 — بطاقة المحافظ (2.26.0).
 *
 * ثلاثة أسطر لكل بطاقة، ثلاثة بطاقات في السطر، سقف ست محافظ، «عرض الكل»،
 * ولا مجاميع على الرئيسية. اختبارات الدوال صرفة، وشبكة البطاقات تُختبر
 * برسمها الحقيقي (renderToString) لا بفحص المصدر وحده، والمصدر يحرس ما لا
 * يُرى في رسم المكوّن: حذف المجاميع ومفاتيحها وأنماطها، وربط «عرض الكل».
 */

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const APP = join(SRC, 'app');
const read = (path: string) => readFileSync(path, 'utf-8');
const rel = (path: string) => path.replace(ROOT, '');

function walk(dir: string, exts: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.test(name)) out.push(full);
  }
  return out;
}

const wallet = (id: number, name: string, currencyId = 1): Wallet =>
  ({ id, name, currencyId, allowNegative: false, isArchived: false, sortOrder: id }) as Wallet;

const currency = (patch: Partial<Currency> = {}): Currency =>
  ({
    id: 1,
    name: 'ريال سعودي',
    code: 'SAR',
    symbol: 'ر.س',
    decimalPlaces: 2,
    isArchived: false,
    sortOrder: 0,
    ...patch,
  }) as Currency;

const tileNames = (html: string) =>
  [...html.matchAll(/main-wallet-line-name">([^<]*)</g)].map((m) => m[1]);
/** نص الرصيد كاملاً كما يقرأه القارئ: وسوم مواضع الالتفاف تُنزع وحدها. */
const tileAmounts = (html: string) =>
  [...html.matchAll(/main-wallet-line-amount">([\s\S]*?)<\/span>(?=\s*<span class="main-wallet-line main-wallet-line-currency")/g)].map((m) =>
    m[1].replace(/<[^>]*>/g, ''),
  );

describe('pickMainWallets — سقف الست', () => {
  it('السقف ست محافظ: صفّان من ثلاث بطاقات', () => {
    expect(MAIN_WALLETS_CAP).toBe(6);
  });

  it('ثماني محافظ تعيد أول ست بترتيبها نفسه', () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ id: i + 1 }));
    expect(pickMainWallets(rows).map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('ست محافظ أو أقل تعود كلها، والقائمة الفارغة تعود فارغة', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: i + 1 }));
    expect(pickMainWallets(six)).toHaveLength(6);
    expect(pickMainWallets(six.slice(0, 2)).map((r) => r.id)).toEqual([1, 2]);
    expect(pickMainWallets([])).toEqual([]);
  });

  it('لا تعيد ترتيباً جديداً: ترتيب المعتمد (sortOrder) كما وصل', () => {
    const rows = [{ id: 9 }, { id: 4 }, { id: 7 }, { id: 1 }];
    expect(pickMainWallets(rows).map((r) => r.id)).toEqual([9, 4, 7, 1]);
  });
});

describe('walletCardLines — أسطر البطاقة الثلاثة', () => {
  it('الاسم ثم الرصيد بلا رمز ثم اسم العملة', () => {
    const lines = walletCardLines(wallet(1, 'نقد'), 1_234_567_890, currency());
    expect(lines).toEqual({
      name: 'نقد',
      amount: '١٢٣,٤٥٦.٧٩',
      currency: 'ريال سعودي',
    });
  });

  it('الرصيد يتبع عدد منازل عملته: عملة بلا كسور تعرض رقماً صحيحاً', () => {
    expect(walletCardLines(wallet(1, 'نقد'), 5_000_000, currency({ decimalPlaces: 0 })).amount).toBe('٥٠٠');
  });

  it('رصيد سالب (محفظة تسمح بالسالب) يظهر بعلامة السالب', () => {
    const lines = walletCardLines(
      wallet(1, 'بطاقة', 1),
      -1_500_000,
      currency(),
    );
    expect(lines.amount.replace(/^[-−]/, '')).toBe('١٥٠.٠٠');
    expect(lines.amount.startsWith('-') || lines.amount.startsWith('−')).toBe(true);
  });

  it('الرصيد صفر يظهر صفراً بمنازل العملة', () => {
    expect(walletCardLines(wallet(1, 'نقد'), 0, currency()).amount).toBe('٠.٠٠');
  });

  it('سطر العملة: الاسم أولاً ثم الرمز احتياطاً ثم الرمز المختصر', () => {
    expect(walletCardLines(wallet(1, 'نقد'), 0, currency({ name: '  ' })).currency).toBe('ر.س');
    expect(
      walletCardLines(wallet(1, 'نقد'), 0, currency({ name: '', symbol: undefined })).currency,
    ).toBe('SAR');
  });

  it('عملة مؤرشفة تبقى محفظتها معروضة باسمها وبعدد منازلها', () => {
    const lines = walletCardLines(wallet(1, 'نقد'), 250_000, currency({ isArchived: true }));
    expect(lines.amount).toBe('٢٥.٠٠');
    expect(lines.currency).toBe('ريال سعودي');
  });

  it('عملة مفقودة تماماً: المبلغ كما خُزِّن وسطر العملة شرطة', () => {
    const lines = walletCardLines(wallet(1, 'نقد'), 250_000, undefined);
    expect(lines.amount).toBe('250000');
    expect(lines.currency).toBe('—');
  });
});

describe('amountWrapPieces — مواضع الالتفاف الرخو بعد كل فاصلة آلاف', () => {
  it('كل قطعة تنتهي بالفاصلة التي تليها والكسور تبقى مع المجموعة الأخيرة', () => {
    expect(amountWrapPieces('١,٢٣٤,٥٦٧.٨٩')).toEqual(['١,', '٢٣٤,', '٥٦٧.٨٩']);
    expect(amountWrapPieces('٩٨,٧٦٥.٤٣')).toEqual(['٩٨,', '٧٦٥.٤٣']);
    expect(amountWrapPieces('٥٠,٠٠٠')).toEqual(['٥٠,', '٠٠٠']);
  });

  it('رصيد بلا فواصل قطعة واحدة: الرقم والسالب والصفر', () => {
    expect(amountWrapPieces('٧٥٠.٠٠')).toEqual(['٧٥٠.٠٠']);
    expect(amountWrapPieces('-١٥٠.٠٠')).toEqual(['-١٥٠.٠٠']);
    expect(amountWrapPieces('٠.٠٠')).toEqual(['٠.٠٠']);
    // المبلغ الخام الاحتياطي (عملة مفقودة) بلا فواصل
    expect(amountWrapPieces('250000')).toEqual(['250000']);
  });

  it('لا يُفقد حرف ولا يُكرر: concatenation القطع هو الرصيد نفسه', () => {
    for (const amount of ['١,٢٣٤,٥٦٧.٨٩', '٩٨,٧٦٥.٤٣', '5,000', '7', '']) {
      expect(amountWrapPieces(amount).join('')).toBe(amount);
    }
  });
});

describe('MainWalletGrid — الرسم الحقيقي للشبكة', () => {
  const byId = (list: Currency[]) => new Map(list.map((c) => [c.id, c]));
  const render = (rows: { wallet: Wallet; balance: number }[], currencies: Currency[] = [currency()]) =>
    renderToString(createElement(MainWalletGrid, { rows, currencyById: byId(currencies) }));

  it('ثماني محافظ ترسم الست الأولى فقط', () => {
    const html = render(
      Array.from({ length: 8 }, (_, i) => ({ wallet: wallet(i + 1, `محفظة ${i + 1}`), balance: 0 })),
    );
    expect(html.match(/main-wallet-card/g)).toHaveLength(6);
    expect(tileNames(html)).toEqual(['محفظة 1', 'محفظة 2', 'محفظة 3', 'محفظة 4', 'محفظة 5', 'محفظة 6']);
    expect(html).not.toContain('محفظة 7');
    expect(html).not.toContain('محفظة 8');
  });

  it('كل بطاقة ثلاثة أسطر بترتيب الاسم فالرصيد فالعملة', () => {
    const html = render([{ wallet: wallet(1, 'نقد'), balance: 7_500_000 }]);
    const order = [...html.matchAll(/main-wallet-line-(name|amount|currency)"/g)].map((m) => m[1]);
    expect(order).toEqual(['name', 'amount', 'currency']);
    expect(tileAmounts(html)).toEqual(['٧٥٠.٠٠']);
    expect(html).toContain('main-wallet-line-currency">ريال سعودي</span>');
  });

  it('الرصيد نص واحد متصل: بعد كل فاصلة موضع التفاف رخو فقط، لا صناديق منفصلة (2.29.0)', () => {
    const html = render([{ wallet: wallet(1, 'بنك'), balance: 987_654_300 }]);
    expect(html).toMatch(/main-wallet-line-amount">٩٨,<wbr\/>٧٦٥\.٤٣<\/span>/);
    expect(tileAmounts(html)).toEqual(['٩٨,٧٦٥.٤٣']);
    // لا صندوق مستقل لكل مجموعة: صناديق الآلاف والآحاد كانت تُرتَّب يميناً
    // فيساراً في العربية فيظهر الرصيد معكوساً
    expect(html).not.toContain('main-wallet-amount-group');
    expect(html.match(/<wbr\/>/g)).toHaveLength(1);
  });

  it('رصيد بلا فاصلة آلاف: نص واحد بلا أي موضع التفاف', () => {
    const html = render([{ wallet: wallet(1, 'نقد'), balance: 7_500_000 }]);
    expect(html).toContain('main-wallet-line-amount">٧٥٠.٠٠</span>');
    expect(html).not.toContain('<wbr');
  });

  it('اسم المحفظة الكامل في سمة title للاطلاع عند الاختصار', () => {
    const html = render([{ wallet: wallet(1, 'محفظة طويلة جداً لا تتسع لها البطاقة'), balance: 0 }]);
    expect(html).toContain('title="محفظة طويلة جداً لا تتسع لها البطاقة"');
  });

  it('محفظتان ترسمان بطاقتين: لا خلايا فارغة ولا رسالة زائدة', () => {
    const html = render([
      { wallet: wallet(1, 'نقد'), balance: 0 },
      { wallet: wallet(2, 'بنك'), balance: 0 },
    ]);
    expect(html.match(/main-wallet-card/g)).toHaveLength(2);
    expect(html.match(/main-wallet-grid/g)).toHaveLength(1);
  });

  it('اسم المحفظة يُهرَّب ولا يُحقن كوسم', () => {
    const html = render([{ wallet: wallet(1, '<b>اسم</b>'), balance: 0 }]);
    expect(html).not.toContain('<b>اسم</b>');
    expect(html).toContain('&lt;b&gt;اسم&lt;/b&gt;');
  });
});

describe('من قاعدة حقيقية: أول ست محافظ بترتيبها المعتمد', () => {
  beforeEach(async () => {
    await db.table('financialEvents').clear();
    await db.table('wallets').clear();
    await db.table('currencies').clear();
  });

  afterEach(async () => {
    await db.table('financialEvents').clear();
    await db.table('wallets').clear();
    await db.table('currencies').clear();
  });

  it('الرئيسية تعرض أول ست محافظ بترتيب إنشائها وبأرصدتها الصحيحة', async () => {
    const sarId = await createCurrency({ name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 });
    for (let i = 1; i <= 8; i++) {
      await createWallet({ name: `محفظة ${i}`, currencyId: sarId, initialBalance: i * 100 });
    }

    const data = await computeWalletsOverview();
    const html = renderToString(
      createElement(MainWalletGrid, {
        rows: data.wallets,
        currencyById: new Map([[sarId, (await db.table('currencies').get(sarId))!]]),
      }),
    );

    expect(tileNames(html)).toEqual(['محفظة 1', 'محفظة 2', 'محفظة 3', 'محفظة 4', 'محفظة 5', 'محفظة 6']);
    expect(tileAmounts(html)).toEqual(['١٠٠.٠٠', '٢٠٠.٠٠', '٣٠٠.٠٠', '٤٠٠.٠٠', '٥٠٠.٠٠', '٦٠٠.٠٠']);
    // المجموع ما زال محسوباً لنظرة المحافظ (خلف «عرض الكل») — لم يُحذف من البيانات.
    // (١+…+٨)×١٠٠ = ٣٦٠٠ وحدة عرض ×١٠^٤ = ٣٦٠٠٠٠٠٠ وحدة تخزين.
    expect(data.totals).toHaveLength(1);
    expect(data.totals[0].total).toBe(36_000_000);
  });

  it('المحفظة المؤرشفة لا تحسب من الست', async () => {
    const sarId = await createCurrency({ name: 'ريال سعودي', code: 'SAR', decimalPlaces: 2 });
    const ids: number[] = [];
    for (let i = 1; i <= 7; i++) {
      ids.push(await createWallet({ name: `محفظة ${i}`, currencyId: sarId, initialBalance: i }));
    }
    await archiveWallet(ids[0]);

    const data = await computeWalletsOverview();
    const html = renderToString(
      createElement(MainWalletGrid, {
        rows: data.wallets,
        currencyById: new Map([[sarId, (await db.table('currencies').get(sarId))!]]),
      }),
    );
    expect(tileNames(html)).toEqual(['محفظة 2', 'محفظة 3', 'محفظة 4', 'محفظة 5', 'محفظة 6', 'محفظة 7']);
  });
});

describe('حارس نطاق الموجة 3 — ما خرج من الشاشة الرئيسية', () => {
  it('سطر الإجماليات (الجولة 5 — 2.35.0) بدل كتلة المجاميع القديمة: الكتلة القديمة ما زالت محذوفة والسطر المقر موجود', () => {
    const main = read(join(APP, 'screens', 'MainScreen.tsx'));
    // الموجة 3 حذفت كتلة المجاميع الكبيرة؛ الجولة 5 (بأمر المالك) أعادت
    // سطراً مقرّاً واحداً لكل عملة (الرصيد ومصروف الشهر) — فتحرس هذه
    // القواعد بقاءَ الكتلة القديمة محذوفة وتثبّت وجود السطر الجديد.
    for (const marker of [
      'main-totals',
      'main.sumOf',
      'main-wallet-row',
      'formatAmountWithSymbol',
      'currencyOfTotalsById',
    ]) {
      expect(main, marker).not.toContain(marker);
    }
    expect(main).toContain('home-totals');
    expect(main).toContain("tParams('main.totalsLine'");
    expect(main).toContain('getMonthExpenseTotals');
  });

  it('الرئيسية ترسم شبكة البطاقات وتصل «عرض الكل» بفتح نظرة المحافظ', () => {
    const main = read(join(APP, 'screens', 'MainScreen.tsx'));
    expect(main).toContain('<MainWalletGrid');
    expect(main).toContain("from '../components/MainWalletGrid'");
    // «عرض الكل» زر حقيقي في رأس بطاقة المحافظ مرتبط بفتح نظرة المحافظ.
    const viewAll = main.match(
      /className="main-card-view-all"\s+onClick=\{onOpenWallets\}/,
    );
    expect(viewAll).not.toBeNull();
    expect(main).toContain("t('common.viewAll')");
    expect(main).toContain('aria-hidden="true"');
  });

  it('شبكة البطاقات موجودة في الرئيسية وحدها', () => {
    const files = walk(SRC, /\.tsx$/).filter((file) => read(file).includes('<MainWalletGrid'));
    expect(files.map(rel)).toEqual(['/src/app/screens/MainScreen.tsx']);
  });

  it('الأنماط: ثلاثة أعمدة متساوية وأطراف منطقية في قواعد البطاقة', () => {
    const css = read(join(APP, 'styles', 'main.css'));
    const grid = css.match(/\.main-wallet-grid\s*\{[^}]*\}/)?.[0] ?? '';
    expect(grid).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    const tiles = css.slice(
      css.indexOf('.main-wallet-grid {'),
      css.indexOf("/* ---------- Today's events"),
    );
    expect(tiles.length).toBeGreaterThan(200);
    // لا محاذاة مثبّتة بيمين/يسار في قواعد البطاقة: تتبع اتجاه السطر.
    expect(tiles).not.toMatch(/(?<!inline-)(?<!border-)(left|right)\s*:/);
    expect(tiles).toContain('text-align: start');
    expect(tiles).toContain('text-overflow: ellipsis');
    expect(tiles).toContain('overflow-wrap: anywhere');
    // قاعدة صناديق المجموعات القديمة حُذفت: الرصيد نص واحد متصل
    expect(css).not.toContain('main-wallet-amount-group');
    // ورقة الشاشة الضيقة داخل قواعد البطاقة ولم تخرج عنها
    expect(tiles).toContain('@media (max-width: 360px)');
  });

  it('قواعد المجاميع ورؤوس البطاقات القديمة حُذفت من الأنماط', () => {
    const css = read(join(APP, 'styles', 'main.css'));
    for (const dead of [
      'main-totals',
      'main-events-header',
      'main-events-title',
      'main-events-view-all',
      'main-card-header',
    ]) {
      expect(css, dead).not.toContain(dead);
    }
    for (const file of walk(APP, /\.tsx$/)) {
      for (const dead of ['main-card-header', 'main-events-view-all', 'main-events-title']) {
        expect(read(file), `${dead} في ${rel(file)}`).not.toContain(dead);
      }
    }
  });

  it('صفوف المحافظ القديمة بقيت لنظرة المحافظ وحدها', () => {
    expect(
      walk(SRC, /\.tsx$/)
        .filter((file) => read(file).includes('main-wallet-row'))
        .map(rel),
    ).toEqual(['/src/app/screens/WalletsOverviewScreen.tsx']);
  });

  it('مفاتيح القاموس الميتة حُذفت و«عرض الكل» بنصين', () => {
    const dict = read(join(APP, 'i18n.ts'));
    expect(dict).not.toContain("'main.sumOf'");
    expect(dict).not.toContain("'common.viewAllArrow'");
    expect(dict).toContain("'common.viewAll': { ar: 'عرض الكل', en: 'View all' }");
  });
});
