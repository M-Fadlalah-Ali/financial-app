import {t, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import type { Currency } from '../../db/types';
import {
  archiveCurrency,
  createCurrency,
  unarchiveCurrency,
  updateCurrency,
} from '../../services/currencyService';
import { ConfirmDialog } from './ConfirmDialog';
import { CurrencyCatalogModal } from './CurrencyCatalogModal';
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
  // 2.30.0: قائمة العملات الجاهزة (مشتركة مع شاشة الترحيب) في الإضافة وحدها
  const [pickerOpen, setPickerOpen] = useState(false);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
      name,
      code,
      symbol,
      fractionName,
      decimalPlaces,
    }) !== baseline;

  useEffect(() => {
    if (!open) {
      setPickerOpen(false);
      return;
    }
    const initial = currency
      ? {
          name: currency.name,
          code: currency.code,
          symbol: currency.symbol ?? '',
          fractionName: currency.fractionName ?? '',
          decimalPlaces: currency.decimalPlaces,
        }
      : {
          name: '',
          code: '',
          symbol: '',
          fractionName: '',
          decimalPlaces: 2,
        };
    setName(initial.name);
    setCode(initial.code);
    setSymbol(initial.symbol);
    setFractionName(initial.fractionName);
    setDecimalPlaces(initial.decimalPlaces);
    setError(null);
    setBaseline(JSON.stringify(initial));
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
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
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
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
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
        dirty={dirty}
        title={editing ? t('currency.edit') : t('currency.add')}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          {!editing && (
            <>
              <div className="form-select">
                <label className="form-select-label" htmlFor="cur-pick">
                  {t('currency.pickFromList')}
                </label>
                <button
                  type="button"
                  id="cur-pick"
                  className="onb-picker-btn"
                  disabled={busy}
                  onClick={() => setPickerOpen(true)}
                >
                  {t('currency.pickFromListBtn')}
                </button>
              </div>
              <div className="form-select-hint">{t('currency.pickHint')}</div>
            </>
          )}

          <FloatingInput
            id="cur-name"
            label={t('common.name')}
            value={name}
            onChange={setName}
          />

          {!editing && (
            <FloatingInput
              id="cur-code"
              label={t('currency.codeLabel')}
              value={code}
              onChange={setCode}
            />
          )}

          <FloatingInput
            id="cur-symbol"
            label={t('currency.symbolOptional')}
            value={symbol}
            onChange={setSymbol}
          />

          <FloatingInput
            id="cur-fraction"
            label={t('currency.fractionOptional')}
            value={fractionName}
            onChange={setFractionName}
          />

          <div className="form-select">
            <label className="form-select-label" htmlFor="cur-decimals">
              {t('currency.decimals')}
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
              {currency.isArchived ? t('common.unarchive') : t('common.archive')}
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

      <CurrencyCatalogModal
        open={!editing && pickerOpen}
        title={t('currency.chooseFromList')}
        onClose={() => setPickerOpen(false)}
        onPick={(c) => {
          // تُملأ الحقول ولا تُقفل: تبقى قابلة للتعديل بعدها
          setName(c.name);
          setCode(c.code);
          setSymbol(c.symbol ?? '');
          setDecimalPlaces(c.decimalPlaces);
          setError(null);
          setPickerOpen(false);
        }}
      />

      <ConfirmDialog
        open={confirmKind !== null}
        message={
          confirmKind === 'archive'
            ? t('common.hideHint')
            : t('common.restoreHint')
        }
        confirmLabel={confirmKind === 'archive' ? t('common.archive') : t('common.unarchive')}
        onConfirm={handleArchiveToggle}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}