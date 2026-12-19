import { Component, type ErrorInfo, type ReactNode } from 'react';

import { getCurrentLanguage, t } from '../i18n';

/**
 * حاجز الأخطاء العام (R2 — جولة إصلاح QC 2.23.0).
 *
 * قبل هذا الحاجز كان أي انهيار غير متوقع في الواجهة يترك المستخدم أمام
 * شاشة بيضاء بلا رسالة ولا مخرج — وفي تطبيق مالي أول ما يُقنع المستخدم
 * أن أمواله ضاعت. الحاجز يمسك الانهاء عند حدود الشجرة المحيطة به ويعرض
 * رسالة مطمئنة صادقة: بياناتك في قاعدة البيانات سليمة (الانهيار في طبقة
 * العرض لا في التخزين)، مع زر إعادة تحميل.
 *
 * - النصوص من القاموس (ar/en) بلغة العرض الحالية وقت الانهيار —
 *   اللغة تُقرأ مرة عند الالتقاط لأن إعادة الرسم نفسها قد تكون مصدر العطب.
 * - الحاجز في الطبقة العليا (main.tsx)؛ لو انهار محتواه فهذا العطب
 *   نفسه يظهر هنا.
 * - الإسهاب في console مطلوب: هو ما يظهر في «شاشة التشخيص» للمطور.
 */

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  title: string;
  body: string;
  reloadLabel: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    title: '',
    body: '',
    reloadLabel: '',
  };

  static getDerivedStateFromError(
    _error: unknown,
  ): State {
    // النصوص تُحل هنا بلغة العرض الحالية (خارج دورة الرسم المعطوبة).
    const lang = getCurrentLanguage();
    return {
      hasError: true,
      title: t('common.crashTitle', lang),
      body: t('common.crashBody', lang),
      reloadLabel: t('common.crashReload', lang),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="crash-screen" role="alert">
        <div className="crash-card">
          <div className="crash-title">{this.state.title}</div>
          <p className="crash-body">{this.state.body}</p>
          <button
            type="button"
            className="crash-reload"
            onClick={() => window.location.reload()}
          >
            {this.state.reloadLabel}
          </button>
        </div>
      </div>
    );
  }
}
