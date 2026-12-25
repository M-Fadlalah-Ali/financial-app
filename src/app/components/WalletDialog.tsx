import {t, tParams, resolveServiceError} from '../i18n';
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
import { AmountField } from './AmountField';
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

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2).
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
    const initial = wallet
      ? {
          name: wallet.name,
          currencyId: wallet.currencyId,
          allowNegative: wallet.allowNegative,
          initialBalance: '',
          notes: wallet.notes ?? '',
        }
      : {
          name: '',
          currencyId: null,
          allowNegative: false,
          initialBalance: '',
          notes: '',
        };
    setName(initial.name);
    setCurrencyId(initial.currencyId);
    setAllowNegative(initial.allowNegative);
    setInitialBalance(initial.initialBalance);
    setNotes(initial.notes);
    setError(null);
    setBaseline(JSON.stringify(initial));
  }, [open, wallet]);

  useEffect(() => {
    if (!open || !wallet) return;
    if (existingInitial === undefined) return;
    if (existingInitial === null || existingInitial === false) return;
    if (typeof existingInitial === 'object' && 'amount' in existingInitial) {
      const display = String(toDisplayAmount(existingInitial.amount));
      const loaded = formatAmountInput(display);
      setInitialBalance(loaded);
      // تحميل برمجي للرصيد الافتتاحي — يُحدَّث الأساس معه، لا يُحسب
      // تعديلاً من المستخدم.
      setBaseline(
        JSON.stringify({
          name: wallet.name,
          currencyId: wallet.currencyId,
          allowNegative: wallet.allowNegative,
          initialBalance: loaded,
          notes: wallet.notes ?? '',
        }),
      );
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
          throw new Error(t('tx.chooseCurrencyDot'));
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
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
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
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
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
        dirty={dirty}
        title={editing ? t('wallet.edit') : t('wallet.add')}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <FloatingInput
            id="wal-name"
            label={t('common.name')}
            value={name}
            onChange={setName}
          />

          <div className="form-select">
            <label className="form-select-label" htmlFor="wal-currency">
              {t('common.currency')}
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
              <option value="">{t('common.chooseDash')}</option>
              {(currencies ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <AmountField
            id="wal-initial"
            label={t('wallet.openingBalance')}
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
            id="wal-notes"
            label={t('common.notesOptional')}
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
                {wallet.isArchived ? t('common.unarchive') : t('common.archive')}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                style={{ flex: 1 }}
                onClick={() => setConfirmKind('delete')}
                disabled={busy}
              >
                {t('common.delete')}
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

      <ConfirmDialog
        open={confirmKind !== null}
        message={
          confirmKind === 'archive'
            ? tParams('archive.confirmF', { name: wallet?.name ?? '' })
            : confirmKind === 'unarchive'
            ? t('common.restoreHint')
            : t('common.deleteForeverHint')
        }
        confirmLabel={
          confirmKind === 'archive'
            ? t('common.archive')
            : confirmKind === 'unarchive'
            ? t('common.unarchive')
            : t('common.delete')
        }
        danger={confirmKind === 'delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}