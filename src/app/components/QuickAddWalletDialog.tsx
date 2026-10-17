import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { toStoredAmount } from '../../domain/mathService';
import { createWallet } from '../../services/walletService';
import {
  formatAmountInput,
  parseAmountInput,
} from '../utils/amountInput';
import { FloatingInput } from './FloatingInput';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  onCreated: (walletId: number) => void;
  onClose: () => void;
}

export function QuickAddWalletDialog({ open, onCreated, onClose }: Props) {
  const currencies = useLiveQuery(
    () => db.table('currencies').filter((c) => !c.isArchived).toArray(),
    [],
  );

  const [name, setName] = useState('');
  const [currencyId, setCurrencyId] = useState<number | null>(null);
  const [allowNegative, setAllowNegative] = useState(false);
  const [initialBalance, setInitialBalance] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setCurrencyId(null);
    setAllowNegative(false);
    setInitialBalance('');
    setNotes('');
    setError(null);
    setBusy(false);
  }, [open]);

  // Default currency.
  useEffect(() => {
    if (!open || currencyId !== null) return;
    if (currencies && currencies.length > 0) {
      setCurrencyId(currencies[0].id);
    }
  }, [open, currencies, currencyId]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmed = name.trim();
      if (trimmed === '') throw new Error('الاسم مطلوب.');
      if (currencyId === null) throw new Error('يجب اختيار عملة.');

      const cleanedBalance = parseAmountInput(initialBalance).trim();
      const initial: number | string | undefined =
        cleanedBalance === ''
          ? undefined
          : String(toStoredAmount(cleanedBalance));

      const id = await createWallet({
        name: trimmed,
        currencyId,
        allowNegative,
        initialBalance: initial,
        notes: notes.trim() || undefined,
      });
      onCreated(id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="إضافة محفظة">
      <div className="modal-body">
        {error !== null && <div className="form-error">{error}</div>}

        <FloatingInput
          id="qa-wallet-name"
          label="الاسم"
          value={name}
          onChange={setName}
        />

        <div className="form-select">
          <label className="form-select-label" htmlFor="qa-wallet-currency">
            العملة
          </label>
          <select
            id="qa-wallet-currency"
            value={currencyId ?? ''}
            onChange={(e) =>
              setCurrencyId(
                e.target.value === '' ? null : Number(e.target.value),
              )
            }
          >
            <option value="">— اختر —</option>
            {(currencies ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <FloatingInput
          id="qa-wallet-initial"
          label="الرصيد البدئي (اختياري)"
          value={initialBalance}
          onChange={(v) => setInitialBalance(formatAmountInput(v))}
        />

        <div className="form-select">
          <label className="form-select-label">
            <input
              type="checkbox"
              checked={allowNegative}
              onChange={(e) => setAllowNegative(e.target.checked)}
            />{' '}
            السماح بالرصيد السالب
          </label>
        </div>

        <FloatingInput
          id="qa-wallet-notes"
          label="ملاحظات (اختياري)"
          value={notes}
          onChange={setNotes}
        />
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
  );
}