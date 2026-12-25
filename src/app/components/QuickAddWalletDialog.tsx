import {t, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { toStoredAmount } from '../../domain/mathService';
import { createWallet } from '../../services/walletService';
import {
  parseAmountInput,
} from '../utils/amountInput';
import { FloatingInput } from './FloatingInput';
import { AmountField } from './AmountField';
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
  const [success, setSuccess] = useState<string | null>(null);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2). خط
  // الأساس يُلتقط عند الفتح، وعند اختيار العملة الافتراضية برمجياً
  // (ليست تعديلاً من المستخدم)، وبعد حفظ ناجح.
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
      name,
      currencyId,
      allowNegative,
      initialBalance,
      notes,
    }) !== baseline;

  useEffect(() => {
    if (!open) return;
    setName('');
    setCurrencyId(null);
    setAllowNegative(false);
    setInitialBalance('');
    setNotes('');
    setError(null);
    setBusy(false);
    setSuccess(null);
    setBaseline(
      JSON.stringify({
        name: '',
        currencyId: null,
        allowNegative: false,
        initialBalance: '',
        notes: '',
      }),
    );
  }, [open]);

  // Default currency.
  useEffect(() => {
    if (!open || currencyId !== null) return;
    if (currencies && currencies.length > 0) {
      setCurrencyId(currencies[0].id);
      // اختيار برمجي لا تعديل من المستخدم — يُحدَّث الأساس معه.
      setBaseline(
        JSON.stringify({
          name: '',
          currencyId: currencies[0].id,
          allowNegative: false,
          initialBalance: '',
          notes: '',
        }),
      );
    }
  }, [open, currencies, currencyId]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmed = name.trim();
      if (trimmed === '') throw new Error(t('common.nameRequiredDot'));
      if (currencyId === null) throw new Error(t('tx.chooseCurrencyDot'));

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
      setSuccess(
        t('common.addedEditLater'),
      );
      setBaseline(
        JSON.stringify({
          name,
          currencyId,
          allowNegative,
          initialBalance,
          notes,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} dirty={dirty} title={t('wallet.add')}>
      <div className="modal-body">
        {success !== null && <div className="tx-success">{success}</div>}
        {error !== null && <div className="form-error">{error}</div>}

        <FloatingInput
          id="qa-wallet-name"
          label={t('common.name')}
          value={name}
          onChange={setName}
        />

        <div className="form-select">
          <label className="form-select-label" htmlFor="qa-wallet-currency">
            {t('common.currency')}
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
            <option value="">{t('common.chooseDash')}</option>
            {(currencies ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <AmountField
          id="qa-wallet-initial"
          label={t('wallet.openingBalanceOptional')}
          value={initialBalance}
          onValueChange={setInitialBalance}
        />

        <div className="form-select">
          <label className="form-select-label">
            <input
              type="checkbox"
              checked={allowNegative}
              onChange={(e) => setAllowNegative(e.target.checked)}
            />{' '}
            {t('wallet.allowNegativeLabel')}
          </label>
        </div>

        <FloatingInput
          id="qa-wallet-notes"
          label={t('common.notesOptional')}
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
          {busy ? '...' : t('common.save')}
        </button>
        <button
          type="button"
          className="modal-btn secondary"
          onClick={onClose}
          disabled={busy}
        >
          {t('common.cancel')}
        </button>
      </div>
    </Modal>
  );
}