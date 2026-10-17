import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Wallet } from '../../db/types';
import { toDisplayAmount, toStoredAmount } from '../../domain/mathService';
import {
  createInitialBalance,
  deleteInitialBalance,
  updateInitialBalance,
} from '../../services/eventService';
import {
  archiveWallet,
  createWallet,
  deleteWallet,
  unarchiveWallet,
  updateWallet,
} from '../../services/walletService';
import {
  formatAmountInput,
  parseAmountInput,
} from '../utils/amountInput';
import { ConfirmDialog } from './ConfirmDialog';
import { FloatingInput } from './FloatingInput';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  wallet: Wallet | null;
  onClose: () => void;
}

type ConfirmKind = 'archive' | 'unarchive' | 'delete' | null;

export function WalletDialog({ open, wallet, onClose }: Props) {
  const editing = wallet !== null;

  const currencies = useLiveQuery(
    () => db.table('currencies').filter((c) => !c.isArchived).toArray(),
    [],
  );

  const existingInitial = useLiveQuery(
    async () => {
      if (!open || !wallet) return undefined;
      return db
        .table('financialEvents')
        .where('initialBalanceMarker')
        .equals(wallet.id)
        .first();
    },
    [open, wallet?.id],
  );

  const [name, setName] = useState('');
  const [currencyId, setCurrencyId] = useState<number | null>(null);
  const [allowNegative, setAllowNegative] = useState(false);
  const [initialBalance, setInitialBalance] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);

  useEffect(() => {
    if (!open) return;
    if (wallet) {
      setName(wallet.name);
      setCurrencyId(wallet.currencyId);
      setAllowNegative(wallet.allowNegative);
      setNotes(wallet.notes ?? '');
      setInitialBalance('');
    } else {
      setName('');
      setCurrencyId(null);
      setAllowNegative(false);
      setInitialBalance('');
      setNotes('');
    }
    setError(null);
  }, [open, wallet]);

  useEffect(() => {
    if (!open || !wallet) return;
    if (existingInitial === undefined) return;
    if (existingInitial === null || existingInitial === false) return;
    if (typeof existingInitial === 'object' && 'amount' in existingInitial) {
      const display = String(toDisplayAmount(existingInitial.amount));
      setInitialBalance(formatAmountInput(display));
    }
  }, [open, wallet, existingInitial]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const cleanedBalance = parseAmountInput(initialBalance).trim();

      if (editing && wallet) {
        await updateWallet(wallet.id, {
          name: name.trim(),
          allowNegative,
          notes: notes.trim() || undefined,
        });

        const hasExisting =
          existingInitial !== undefined &&
          existingInitial !== null &&
          existingInitial !== false &&
          typeof existingInitial === 'object' &&
          'amount' in existingInitial;

        if (cleanedBalance === '') {
          if (hasExisting) {
            await deleteInitialBalance(wallet.id);
          }
        } else {
          const stored = toStoredAmount(cleanedBalance);
          if (
            hasExisting &&
            typeof existingInitial === 'object' &&
            'amount' in existingInitial
          ) {
            if (stored !== existingInitial.amount) {
              await updateInitialBalance(wallet.id, stored);
            }
          } else {
            await createInitialBalance(wallet.id, stored);
          }
        }
      } else {
        if (currencyId === null) {
          throw new Error('يجب اختيار عملة.');
        }
        await createWallet({
          name: name.trim(),
          currencyId,
          allowNegative,
          initialBalance: cleanedBalance === '' ? undefined : cleanedBalance,
          notes: notes.trim() || undefined,
        });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!wallet || confirmKind === null) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmKind === 'archive') {
        await archiveWallet(wallet.id);
      } else if (confirmKind === 'unarchive') {
        await unarchiveWallet(wallet.id);
      } else if (confirmKind === 'delete') {
        await deleteWallet(wallet.id);
      }
      setConfirmKind(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
      setConfirmKind(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? 'تعديل محفظة' : 'إضافة محفظة'}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <FloatingInput
            id="wal-name"
            label="الاسم"
            value={name}
            onChange={setName}
          />

          <div className="form-select">
            <label className="form-select-label" htmlFor="wal-currency">
              العملة
            </label>
            <select
              id="wal-currency"
              value={currencyId ?? ''}
              onChange={(e) =>
                setCurrencyId(
                  e.target.value === '' ? null : Number(e.target.value),
                )
              }
              disabled={editing}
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
            id="wal-initial"
            label="الرصيد البدئي"
            value={initialBalance}
            onChange={(v) => setInitialBalance(formatAmountInput(v))}
            type="text"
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
            id="wal-notes"
            label="ملاحظات (اختياري)"
            value={notes}
            onChange={setNotes}
          />

          {editing && wallet && (
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="modal-btn"
                style={{ flex: 1 }}
                onClick={() =>
                  setConfirmKind(wallet.isArchived ? 'unarchive' : 'archive')
                }
                disabled={busy}
              >
                {wallet.isArchived ? 'إلغاء الأرشفة' : 'أرشفة'}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                style={{ flex: 1 }}
                onClick={() => setConfirmKind('delete')}
                disabled={busy}
              >
                حذف
              </button>
            </div>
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
            : confirmKind === 'unarchive'
            ? 'سيعود هذا العنصر إلى العرض الافتراضي.'
            : 'سيتم حذف هذا العنصر نهائياً. لا يمكن التراجع.'
        }
        confirmLabel={
          confirmKind === 'archive'
            ? 'أرشفة'
            : confirmKind === 'unarchive'
            ? 'إلغاء الأرشفة'
            : 'حذف'
        }
        danger={confirmKind === 'delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}