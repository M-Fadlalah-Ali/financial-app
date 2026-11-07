// د2: تهيئة ESLint (flat config — eslint 9).
// محافظة عمداً: الأخطاء (error) مخصصة للفجوات الخطيرة فقط
// (react-hooks/rules-of-hooks)، والممارسات الأخرى تحذيرات —
// لأن الفحص الأول الشامل ينتج ضجيجاً كثيراً لا يجب أن يمنع البناء.
// المرجع: خطة التعديلات المرحلة 2 — د2.
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'android/**',
      'node_modules/**',
    ],
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      // TypeScript المرموز يشمل فحص المتغيرات غير المعرفة —
      // الذكر الرسمي: no-undef زائدة في مشاريع TS.
      'no-undef': 'off',
      // قواعد الهوكات الحرجة: خطأ.
      'react-hooks/rules-of-hooks': 'error',
      // الاعتماديات: تحذير فقط (د2).
      'react-hooks/exhaustive-deps': 'warn',
      // تقييد unused-vars تحذيراً مع سماح prefix _
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // الممارسات الأخرى: تحذيرات لا معوقات.
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
);
