import { useEffect, useState } from 'react';
import type { Currency } from '../../db/types';
import {
  archiveCurrency,
  createCurrency,
  unarchiveCurrency,
  updateCurrency,
} from '../../services/currencyService';
import { ConfirmDialog } from './ConfirmDialog';
import { FloatingInput } from './FloatingInput';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  currency: Currency | null;
  onClose: () => void;
}

export function CurrencyDialog({ open, currency, onClose }: Props) {
  const editing = currency !== null;

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [symbol, setSymbol] = useState('');
  const [fractionName, setFractionName] = useState('');
  const [decimalPlaces, setDecimalPlaces] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<
    'archive' | 'unarchive' | null
  >(null);

  useEffect(() => {
    if (!open) return;
    if (currency) {
      setName(currency.name);
      setCode(currency.code);
      setSymbol(currency.symbol ?? '');
      setFractionName(currency.fractionName ?? '');
      setDecimalPlaces(currency.decimalPlaces);
    } else {
      setName('');
      setCode('');
      setSymbol('');
      setFractionName('');
      setDecimalPlaces(2);
    }
    setError(null);
  }, [open, currency]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      if (editing && currency) {
        await updateCurrency(currency.id, {
          name: name.trim(),
          symbol: symbol.trim() || undefined,
          fractionName: fractionName.trim() || undefined,
          decimalPlaces,
        });
      } else {
        await createCurrency({
          name: name.trim(),
          code: code.trim(),
          symbol: symbol.trim() || undefined,
          fractionName: fractionName.trim() || undefined,
          decimalPlaces,
        });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!currency) return;
    setBusy(true);
    setError(null);
    try {
      if (currency.isArchived) {
        await unarchiveCurrency(currency.id);
      } else {
        await archiveCurrency(currency.id);
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
      setConfirmKind(null);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? 'تعديل عملة' : 'إضافة عملة'}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <FloatingInput
            id="cur-name"
            label="الاسم"
            value={name}
            onChange={setName}
          />

          {!editing && (
            <FloatingInput
              id="cur-code"
              label="الكود (مثال: USD)"
              value={code}
              onChange={setCode}
            />
          )}

          <FloatingInput
            id="cur-symbol"
            label="الرمز (اختياري)"
            value={symbol}
            onChange={setSymbol}
          />

          <FloatingInput
            id="cur-fraction"
            label="اسم الجزء الكسري (اختياري)"
            value={fractionName}
            onChange={setFractionName}
          />

          <div className="form-select">
            <label className="form-select-label" htmlFor="cur-decimals">
              الخانات العشرية للعرض
            </label>
            <select
              id="cur-decimals"
              value={String(decimalPlaces)}
              onChange={(e) => setDecimalPlaces(Number(e.target.value))}
            >
              <option value="0">0</option>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </div>

          {editing && currency && (
            <button
              type="button"
              className="modal-btn"
              style={{ width: '100%' }}
              onClick={() =>
                setConfirmKind(currency.isArchived ? 'unarchive' : 'archive')
              }
              disabled={busy}
            >
              {currency.isArchived ? 'إلغاء الأرشفة' : 'أرشفة'}
            </button>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleSave}
            disabled={busy}
          >
            {busy ? '...' : 'حفظ'}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            إلغاء
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmKind !== null}
        message={
          confirmKind === 'archive'
            ? 'سيُخفى هذا العنصر من العرض الافتراضي. يمكن استرجاعه لاحقاً.'
            : 'سيعود هذا العنصر إلى العرض الافتراضي.'
        }
        confirmLabel={confirmKind === 'archive' ? 'أرشفة' : 'إلغاء الأرشفة'}
        onConfirm={handleArchiveToggle}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}