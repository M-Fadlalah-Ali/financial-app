import { useEffect } from 'react';

import {
  dirOf,
  setCurrentLanguage,
  useLanguage,
} from '../i18n';

/**
 * مُطبِّق اللغة: يزامن لغة العرض لمسارات التنسيق (formatAmount والتواريخ)
 * أثناء الرسم، ويضبط lang وdir على عنصر الجذر بعد الرسم.
 * إعادة تركيب الشجرة عند تغيّر اللغة تتم عبر key في App.
 */
export function LanguageApplier() {
  const lang = useLanguage();

  // أثناء الرسم (لا في تأثير) حتى تُصاغ الأرقام بلغة جديدة من أول رسم.
  setCurrentLanguage(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  return null;
}
