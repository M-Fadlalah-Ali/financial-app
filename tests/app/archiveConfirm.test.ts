import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ChoiceDialog } from '../../src/app/components/ChoiceDialog';
import { ConfirmDialog } from '../../src/app/components/ConfirmDialog';
import { setCurrentLanguage, t, tParams } from '../../src/app/i18n';

/**
 * تأكيد الأرشفة باسم العنصر وزر «تراجع». الموجة 5 — د4 وحّدت النص في
 * النوافذ غير المحجورة (المحفظة والشخص والتصنيف وشاشة الدين). و2.30.0
 * (بأمر المالك: «نعم للتوحيد» ثم «نعم» لرفع الحجر عن الشاشتين) أكملت
 * التوحيدين:
 *  - «تراجع» صار افتراضي نافذة التأكيد كلها (الأرشفة والحذف والاسترجاع
 *    وتأكيد الإغلاق بتعديلات غير محفوظة)، فلم يبقَ موضع يمرّره بنفسه.
 *  - الخطة والوسم دخلتا النص الموحّد باسم العنصر (الوسم كان يؤرشف بلا
 *    تأكيد أصلاً).
 * بيئة node: نص القاموس في اللغتين، ورسم الزرين، وحارس على المواضع.
 * «إلغاء» تبقى لنوافذ النماذج وحوار الخيار.
 */

const APP = join(__dirname, '../../src/app');
const read = (rel: string) => readFileSync(join(APP, rel), 'utf8');

/** نصوص أزرار نافذة confirm بالترتيب: زر الأمر ثم الزر الثاني. */
function confirmButtons(cancelLabel?: string): string[] {
  const html = renderToString(
    createElement(ConfirmDialog, {
      open: true,
      message: 'رسالة',
      cancelLabel,
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  return [...html.matchAll(/<button[^>]*class="modal-btn[^"]*"[^>]*>([^<]*)<\/button>/g)].map(
    (m) => m[1],
  );
}

describe('نص تأكيد الأرشفة — القاموس', () => {
  it('مؤنث: الاسم بين معلّمي التنصيص والمعنى الكامل (يختفي/التقارير/الاستعادة)', () => {
    setCurrentLanguage('ar');
    const msg = tParams('archive.confirmF', { name: 'المحفظة الرئيسية' });
    expect(msg).toBe(
      'أرشفة ‹المحفظة الرئيسية›؟ تختفي من القوائم ويبقى تاريخها كاملاً في التقارير، ويمكنك استعادتها لاحقاً.',
    );
    setCurrentLanguage('ar');
  });

  it('مذكر: صيغة الشخص (يختفي/تاريخه/استعادته)', () => {
    setCurrentLanguage('ar');
    const msg = tParams('archive.confirmM', { name: 'أحمد' });
    expect(msg).toBe(
      'أرشفة ‹أحمد›؟ يختفي من القوائم ويبقى تاريخه كاملاً في التقارير، ويمكنك استعادته لاحقاً.',
    );
    setCurrentLanguage('ar');
  });

  it('الدين: «أرشفة دين ‹الاسم›» بصيغة المذكر', () => {
    setCurrentLanguage('ar');
    expect(tParams('debt.archiveConfirmDot', { name: 'سارة' })).toBe(
      'أرشفة دين ‹سارة›؟ يختفي من القوائم ويبقى تاريخه كاملاً في التقارير، ويمكنك استعادته لاحقاً.',
    );
    setCurrentLanguage('ar');
  });

  it('2.30.0 — الخطة: «أرشفة خطة ‹الاسم›» بالقراءة فقط، وبالتجميد إن كانت نشطة', () => {
    setCurrentLanguage('ar');
    expect(tParams('plan.archiveConfirmF', { name: 'قسط الجهاز' })).toBe(
      'أرشفة خطة ‹قسط الجهاز›؟ تصبح للقراءة فقط وتختفي من القوائم، ويبقى تاريخها كاملاً في التقارير، ويمكنك استعادتها لاحقاً.',
    );
    expect(tParams('plan.archiveConfirmActive', { name: 'قسط الجهاز' })).toBe(
      'أرشفة خطة ‹قسط الجهاز›؟ ستُجمَّد تلقائياً وتصبح للقراءة فقط وتختفي من القوائم، ويبقى تاريخها كاملاً في التقارير، ويمكنك استعادتها لاحقاً.',
    );
    setCurrentLanguage('ar');
  });

  it('2.30.0 — الوسم: «أرشفة وسم ‹الاسم›» يُخفى من المنتقي ويبقى على حركاته', () => {
    setCurrentLanguage('ar');
    expect(tParams('tags.archiveConfirmName', { name: 'عمل' })).toBe(
      'أرشفة وسم ‹عمل›؟ يُخفى من المنتقي ويبقى على حركاته السابقة، ويمكنك استعادته لاحقاً.',
    );
    setCurrentLanguage('ar');
  });

  it('الإنجليزية: الاسم داخل النص', () => {
    setCurrentLanguage('en');
    expect(tParams('archive.confirmF', { name: 'Main' })).toBe(
      'Archive ‹Main›? It disappears from the lists, its history stays complete in the reports, and you can restore it later.',
    );
    expect(tParams('debt.archiveConfirmDot', { name: 'Sara' })).toContain('Archive the debt of ‹Sara›?');
    expect(tParams('plan.archiveConfirmF', { name: 'Rent' })).toContain('Archive the plan ‹Rent›? It becomes read-only');
    expect(tParams('plan.archiveConfirmActive', { name: 'Rent' })).toContain('It is frozen automatically');
    expect(tParams('tags.archiveConfirmName', { name: 'Work' })).toContain('Archive the tag ‹Work›?');
    setCurrentLanguage('ar');
  });

  it('زر التراجع: «تراجع» / Cancel', () => {
    expect(t('common.revert', 'ar')).toBe('تراجع');
    expect(t('common.revert', 'en')).toBe('Cancel');
  });
});

describe('2.30.0 — «تراجع» افتراضي نافذة التأكيد، و«إلغاء» للنماذج وحوار الخيار', () => {
  it('نافذة التأكيد بلا تسمية مرّرة: الأمر «تأكيد» والثاني «تراجع»', () => {
    setCurrentLanguage('ar');
    expect(confirmButtons()).toEqual(['تأكيد', 'تراجع']);
    setCurrentLanguage('ar');
  });

  it('الإنجليزية: Confirm / Cancel', () => {
    setCurrentLanguage('en');
    expect(confirmButtons()).toEqual(['Confirm', 'Cancel']);
    setCurrentLanguage('ar');
  });

  it('من يمرّر تسمية صريحة تُحترم (الباب يبقى مفتوحاً للحالات الخاصة)', () => {
    setCurrentLanguage('ar');
    expect(confirmButtons('ابقَ هنا')).toEqual(['تأكيد', 'ابقَ هنا']);
    setCurrentLanguage('ar');
  });

  it('حوار الخيار يبقى «إلغاء» (لا خيار، لا تراجع عن أمر)', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(ChoiceDialog, {
        open: true,
        options: [{ label: 'أولاً', value: 'a' }],
        onChoose: () => {},
        onCancel: () => {},
      }),
    );
    expect(html).toMatch(/class="modal-btn secondary">إلغاء<\/button>/);
    setCurrentLanguage('ar');
  });

  it('تأكيد الإغلاق بتعديلات غير محفوظة (داخل النافذة) زرّه الثاني «تراجع»', () => {
    expect(read('components/Modal.tsx')).toContain("{t('common.revert')}");
    expect(read('components/Modal.tsx')).not.toContain("'common.cancel'");
  });
});

describe('حارس المواضع — كل تأكيد أرشفة بالنص الموحّد وبلا تسمية مرّرة', () => {
  const SITES: Array<[string, string]> = [
    ['components/WalletDialog.tsx', "tParams('archive.confirmF'"],
    ['components/CategoryDialog.tsx', "tParams('archive.confirmF'"],
    ['components/PersonDialog.tsx', "tParams('archive.confirmM'"],
    ['screens/DebtDetailsScreen.tsx', "tParams('debt.archiveConfirmDot'"],
    ['screens/PlanDetailsScreen.tsx', "'plan.archiveConfirmActive'"],
    ['screens/PlanDetailsScreen.tsx', "'plan.archiveConfirmF'"],
    ['screens/SettingsScreen.tsx', "'tags.archiveConfirmName'"],
  ];

  it('كل موضع يستعمل نصّه الموحّد باسم العنصر', () => {
    for (const [rel, needle] of SITES) {
      expect(read(rel), rel).toContain(needle);
    }
  });

  const FILES = [
    'components/WalletDialog.tsx',
    'components/PersonDialog.tsx',
    'components/CategoryDialog.tsx',
    'screens/DebtDetailsScreen.tsx',
    'screens/PlanDetailsScreen.tsx',
    'screens/SettingsScreen.tsx',
  ];

  it('لا موضع يمرّر زر التراجع بنفسه: الافتراضي هو المصدر الوحيد', () => {
    for (const rel of FILES) {
      expect(read(rel), rel).not.toContain('cancelLabel');
    }
    expect(read('components/ConfirmDialog.tsx')).toContain("cancelLabel = t('common.revert')");
  });

  it('النص العام القديم لم يبقَ في المواضع الأربعة الأولى', () => {
    for (const rel of FILES.slice(0, 4)) {
      expect(read(rel), rel).not.toContain("'common.hideHint'");
      expect(read(rel), rel).not.toContain("'debt.archiveHintDot'");
    }
  });

  it('نصّا تأكيد الخطة القديمان (بلا اسم) حُذفا من القاموس ومن المصدر', () => {
    expect(read('i18n.ts')).not.toContain("'plan.archiveFreezes'");
    expect(read('i18n.ts')).not.toContain("'plan.archiveHintDot'");
    for (const rel of FILES) {
      expect(read(rel), rel).not.toContain("'plan.archiveFreezes'");
      expect(read(rel), rel).not.toContain("'plan.archiveHintDot'");
    }
  });

  it('نصّا الوسم: وصف الأرشفة تحت الوسم المؤرشف، وحذفه بتأكيد التطبيق (2.31.0)', () => {
    expect(read('i18n.ts')).toContain("'tags.archiveConfirm'");
    expect(read('i18n.ts')).toContain("'tags.deleteConfirmName'");
    expect(read('screens/SettingsScreen.tsx')).toContain("t('tags.archiveConfirm')");
    // 2.31.0: حذف الوسم بتأكيد التطبيق لا بتأكيد المتصفح الأصلي
    expect(read('screens/SettingsScreen.tsx')).toContain("tParams('tags.deleteConfirmName'");
    expect(read('screens/SettingsScreen.tsx')).not.toContain('window.confirm');
  });

  it('مفتاح الدين القديم حُذف من القاموس، والنص العام بقي للعملة المستثناة', () => {
    const dict = read('i18n.ts');
    expect(dict).not.toContain("'debt.archiveHintDot'");
    expect(dict).toContain("'debt.archiveConfirmDot'");
    expect(read('components/CurrencyDialog.tsx')).toContain("'common.hideHint'");
  });

  it('نوافذ النماذج تبقى على «إلغاء»', () => {
    for (const rel of ['components/WalletDialog.tsx', 'components/PersonDialog.tsx', 'components/CategoryDialog.tsx']) {
      expect(read(rel), rel).toContain("{t('common.cancel')}");
    }
    expect(read('components/ChoiceDialog.tsx')).toContain("cancelLabel = t('common.cancel')");
  });
});
