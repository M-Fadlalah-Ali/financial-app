import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { setCurrentLanguage, t, tParams } from '../../src/app/i18n';

/**
 * تأكيد الأرشفة باسم العنصر (الموجة 5 — د4): نص واحد موحّد في
 * النوافذ غير المحجورة (المحفظة والشخص والتصنيف وشاشة الدين) وزر
 * «تراجع»، والعملة مستثناة كما نصّت المواصفة. بيئة node: نص القاموس
 * بالاسم المدخل في اللغتين، وحارس على مواضع الاستعمال في المصدر.
 */

const APP = join(__dirname, '../../src/app');
const read = (rel: string) => readFileSync(join(APP, rel), 'utf8');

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

  it('الإنجليزية: الاسم داخل النص', () => {
    setCurrentLanguage('en');
    expect(tParams('archive.confirmF', { name: 'Main' })).toBe(
      'Archive ‹Main›? It disappears from the lists, its history stays complete in the reports, and you can restore it later.',
    );
    expect(tParams('debt.archiveConfirmDot', { name: 'Sara' })).toContain('Archive the debt of ‹Sara›?');
    setCurrentLanguage('ar');
  });

  it('زر التراجع: «تراجع» / Cancel', () => {
    expect(t('common.revert', 'ar')).toBe('تراجع');
    expect(t('common.revert', 'en')).toBe('Cancel');
  });
});

describe('حارس المواضع — النوافذ غير المحجورة تستعمل النص الموحّد', () => {
  it('المحفظة والتصنيف بالنص المؤنث، والشخص بالمذكر، والدين بنصه', () => {
    expect(read('components/WalletDialog.tsx')).toContain("tParams('archive.confirmF'");
    expect(read('components/CategoryDialog.tsx')).toContain("tParams('archive.confirmF'");
    expect(read('components/PersonDialog.tsx')).toContain("tParams('archive.confirmM'");
    expect(read('screens/DebtDetailsScreen.tsx')).toContain("tParams('debt.archiveConfirmDot'");
  });

  it('النص العام القديم لم يبقَ في هذه المواضع الأربعة، وزر التراجع معه', () => {
    for (const rel of [
      'components/WalletDialog.tsx',
      'components/PersonDialog.tsx',
      'components/CategoryDialog.tsx',
      'screens/DebtDetailsScreen.tsx',
    ]) {
      expect(read(rel)).not.toContain("'common.hideHint'");
      expect(read(rel)).not.toContain("'debt.archiveHintDot'");
      expect(read(rel)).toContain("'common.revert'");
    }
  });

  it('مفتاح الدين القديم حُذف من القاموس، والنص العام بقي للعملة المستثناة', () => {
    const dict = read('i18n.ts');
    expect(dict).not.toContain("'debt.archiveHintDot'");
    expect(dict).toContain("'debt.archiveConfirmDot'");
    expect(read('components/CurrencyDialog.tsx')).toContain("'common.hideHint'");
  });
});
