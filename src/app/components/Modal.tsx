import { t } from '../i18n';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useBackHandler } from '../native/backButton';
import '../styles/modal.css';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /**
   * صحيح عندما تحوي النافذة تعديلات لم تُحفظ بعد.
   * الإغلاق حينئذٍ (زر ×/البخشة السوداء/زر الرجوع في أندرويد) يفتح
   * نافذة تأكيد بنص المواصفة 3.5 (المسلسل 1):
   * «ستُفقد التغييرات التي أجريتها. متابعة الإغلاق؟»
   */
  dirty?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  dirty = false,
}: Props) {
  const [confirmClose, setConfirmClose] = useState(false);

  // نُصفّي حالة التأكيد كلما أُغلقت النافذة، كي لا تعود النافذة
  // المفتوحة من جديد مشتعلة بنافذة تأكيد قديمة.
  useEffect(() => {
    if (!open) setConfirmClose(false);
  }, [open]);

  const requestClose = () => {
    if (dirty) {
      setConfirmClose(true);
      return;
    }
    onClose();
  };

  // زر الرجوع في أندرويد يُغلق النافذة المفتوحة قبل أي تنقّل آخر (أو
  // يمرّ من حارس التعديلات غير المحفوظة أولاً).
  useBackHandler(requestClose, open);

  if (!open) return null;
  return (
    <>
      <div className="modal-overlay" onClick={requestClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          {title !== undefined && (
            <div className="modal-header">
              <h2 className="modal-title">{title}</h2>
              <button
                type="button"
                className="modal-close"
                onClick={requestClose}
              >
                ×
              </button>
            </div>
          )}
          {children}
        </div>
      </div>
      {confirmClose && (
        <div className="modal-overlay" onClick={() => setConfirmClose(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: 15 }}>
                {t('plan.closeLoseChanges')}
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="modal-btn danger"
                onClick={() => {
                  setConfirmClose(false);
                  onClose();
                }}
              >
                {t('plan.closeContinue')}
              </button>
              <button
                type="button"
                className="modal-btn secondary"
                onClick={() => setConfirmClose(false)}
              >
                {/* تأكيد، لا نموذجاً: زرّه الثاني «تراجع» (2.30.0) */}
                {t('common.revert')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}