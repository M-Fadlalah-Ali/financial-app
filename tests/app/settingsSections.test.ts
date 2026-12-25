import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * حارس نطاق الجولة 6 (2.36.0 — تقسيم الإعدادات): الأقسام الأربعة
 * المقرّة بقرار المالك (من وثيقة قراءة تجربة المستخدم): الأمان والنسخ،
 * العرض واللغة، البيانات، التنبيهات.
 *
 * يحرس القواعد الثلاث التي لا تثبت برسم مكوّن وحده:
 *   1. التبويبات أربعة بالاسم المقرّ — لا تبويب «عمومي» ولا تبويبات
 *      البيانات الأربعة على مستوى الشاشة.
 *   2. تبويبات إدارة البيانات الأربعة السابقة (المحافظ والعملات
 *      والتصنيفات والأشخاص) أقسام داخل «البيانات» بمحتواها نفسه.
 *   3. لا بقايا: لا مكوّن GeneralTab ولا مفاتيح قاموسه الميتة.
 */

const ROOT = process.cwd();
const SCREEN = join(ROOT, 'src', 'app', 'screens', 'SettingsScreen.tsx');
const I18N = join(ROOT, 'src', 'app', 'i18n.ts');

function read(p: string): string {
  return readFileSync(p, 'utf8');
}

describe('حارس نطاق الجولة 6 — الأقسام الأربعة المقرّة', () => {
  it('التبويبات أربعة: الأمان والنسخ، العرض واللغة، البيانات، التنبيهات', () => {
    const src = read(SCREEN);
    for (const key of [
      'settings.tab.security',
      'settings.tab.display',
      'settings.tab.data',
      'settings.tab.notifications',
    ]) {
      expect(src, key).toContain(`t('${key}')`);
    }
    expect(src).toContain("<SecurityTab />");
    expect(src).toContain('<DisplayTab />');
    expect(src).toContain('<DataTab />');
    expect(src).toContain('<NotificationsTab />');
  });

  it('لا تبويب «عمومي» ولا تبويبات بيانات على مستوى الشاشة — بقاياها ماتت', () => {
    const src = read(SCREEN);
    expect(src).not.toContain('GeneralTab');
    expect(src).not.toContain("'settings.tab.general'");
    expect(src).not.toContain("'settings.section.general'");
    expect(src).not.toContain("tab === 'wallets'");
    expect(src).not.toContain("tab === 'currencies'");
    expect(src).not.toContain("tab === 'categories'");
    expect(src).not.toContain("tab === 'people'");
    const dict = read(I18N);
    for (const dead of [
      "'settings.tab.general'",
      "'settings.tab.wallets'",
      "'settings.tab.currencies'",
      "'settings.tab.categories'",
      "'settings.tab.people'",
      "'settings.section.general'",
    ]) {
      expect(dict, dead).not.toContain(dead);
    }
  });

  it('تبويبات إدارة البيانات الأربعة السابقة أقسام داخل «البيانات»', () => {
    const src = read(SCREEN);
    expect(src).toContain('function DataTab() {');
    // داخل DataTab فقط — الترتيب نفسه: محافظ فعملات فتصنيفات فأشخاص.
    const dataTab = src.slice(
      src.indexOf('function DataTab() {'),
      src.indexOf('function NotificationsTab() {'),
    );
    const order = [
      dataTab.indexOf('<WalletsTab />'),
      dataTab.indexOf('<CurrenciesTab />'),
      dataTab.indexOf('<CategoriesTab />'),
      dataTab.indexOf('<PeopleTab />'),
    ];
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // والأقسام الأربعة مذكورة مرة واحدة على مستوى الشاشة لا أكثر.
    for (const comp of ['WalletsTab', 'CurrenciesTab', 'CategoriesTab', 'PeopleTab']) {
      expect(src.match(new RegExp(`<${comp} />`, 'g'))?.length).toBe(1);
    }
  });

  it('الأمان والنسخ في قسم واحد: القفل والنسخ الاحتياطي معاً', () => {
    const src = read(SCREEN);
    const securityTab = src.slice(
      src.indexOf('function SecurityTab() {'),
      src.indexOf('function DisplayTab() {'),
    );
    // القفل بأزراره الإدارية + تصدير النسخة واستيرادها في القسم نفسه —
    // لا يُدفن النسخ الاحتياطي بعد اليوم (قراءة تجربة المستخدم).
    expect(securityTab).toContain("t('lock.settingsToggle')");
    expect(securityTab).toContain("t('settings.backup.export')");
    expect(securityTab).toContain("t('settings.backup.import')");
    expect(securityTab).toContain('<AppLockSetupDialog');
    expect(securityTab).toContain('<BackupImportDialog');
  });

  it('التنبيهات: التذكير وإذن الإشعارات في قسمها', () => {
    const src = read(SCREEN);
    const notificationsTab = src.slice(
      src.indexOf('function NotificationsTab() {'),
    );
    expect(notificationsTab).toContain("t('reminders.toggle.title')");
    expect(notificationsTab).toContain("t('reminders.permission')");
  });
});
