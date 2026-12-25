import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { t } from '../i18n';

/** يرمي خطأ إن لم يُكتب الملف أو أُلغيت المشاركة: لا نجاح صامت —
 *  وإلغاء المشاركة يرمي رسالة مترجمة مفهومة لا نص المتصفح الخام (2.32.0). */
export async function saveTextFile(
  text: string,
  filename: string,
  mimeType = 'application/json',
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
    } catch (err) {
      // إلغاء المستخدم لورقة المشاركة ليس فشلاً صامتاً: رسالة واضحة.
      if (err instanceof Error && /cancel/i.test(err.message)) {
        throw new Error(t('native.shareCanceled'));
      }
      throw err;
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
