import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import '../styles/collapse.css';

interface Props {
  /** عنوان المقطع — يظهر دائماً. */
  title: string;
  /**
   * المحتوى القابل للطي. اختياري في النوع: قد يُبنى المقطع فارغاً
   * مؤقتاً (تحميل بيانات) فيُرسم رأسه الطافي فوق فراغ — الرسم يتعامل
   * معه كمحتوى فارغ بلا أخطاء.
   */
  children?: ReactNode;
  /**
   * الحالة الابتدائية فقط (غير مُسيطَرة). أول استعمال مرتقب:
   * قسم «المحافظ المؤرشفة» مطويّاً افتراضياً (الموجة 5).
   */
  defaultOpen?: boolean;
  /** عند توفيره يعمل المكوّن مُسيطَراً: القيمة الخارجية هي الحكم. */
  open?: boolean;
  /** يُستدعى عند كل ضغطة (مفيد للحفاظ على حالة خارجية). */
  onToggle?: (nextOpen: boolean) => void;
  /** عدد اختياري يظهر بجانب العنوان (مثل عدد المحافظ المؤرشفة). */
  count?: number;
  /** معرّف اختياري للاستهداف من الاختبارات والقارئات. */
  id?: string;
}

/**
 * مكوّن الطي (الموجة 1 — المكوّنات المشتركة): مقطع بعنوان قابل
 * للضغط يُظهر محتواه ويخفيه. جوهر فكرته الإخفاء حتى يطلبه المستخدم،
 * وبيئته الأولى قسم «المحافظ المؤرشفة» أسفل سجل المحافظ.
 *
 * قرار الوصول (نمط details/summary الأصلي منسدماً مع RTL):
 * — زر العنوان يحمل aria-expanded وaria-controls.
 * — المحتوى مخفي بـ hidden عندما يكون المقطع مطوياً (يُرفع من
 *   شجرة الوصول كلياً لا مجرد إخفاء بصري).
 * — سهم الاتجاه يدور بالفتح، ويلتزم بمنطق البداية/النهاية فيظهر
 *   في نهاية السطر (يسار العربية) بلا أي ترميز اتجاهي صريح.
 */
export function Collapse({
  title,
  children,
  defaultOpen = false,
  open,
  onToggle,
  count,
  id,
}: Props) {
  const autoId = useId();
  const sectionId = id ?? autoId;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;

  const toggle = () => {
    const next = !isOpen;
    if (!isControlled) setUncontrolledOpen(next);
    onToggle?.(next);
  };

  return (
    <section className="collapse" id={sectionId}>
      <button
        type="button"
        className="collapse-toggle"
        aria-expanded={isOpen}
        aria-controls={`${sectionId}-content`}
        onClick={toggle}
      >
        <span className="collapse-title">{title}</span>
        {count !== undefined && (
          <span className="collapse-count">{count}</span>
        )}
        <svg
          className="collapse-chevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div
        className="collapse-content"
        id={`${sectionId}-content`}
        hidden={!isOpen}
      >
        {children}
      </div>
    </section>
  );
}
